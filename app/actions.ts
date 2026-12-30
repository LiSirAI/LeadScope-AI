"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getRuntimeSecret } from "@/lib/cloudflare-env";
import { createHash, randomBytes } from "node:crypto";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

// Passwords are secrets, not labels: preserve every character exactly as entered.
function passwordValue(formData: FormData) {
  return String(formData.get("password") ?? "");
}

function validEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function friendlyAuthError(error: { code?: string; message: string }) {
  if (error.code === "over_email_send_rate_limit" || /email rate limit exceeded/i.test(error.message)) {
    return "Too many emails were requested. Wait a few minutes, then use only the newest email link.";
  }
  if (error.code === "same_password" || /different from the old password/i.test(error.message)) {
    return "Choose a new password that is different from your current password.";
  }
  if (error.code === "invalid_credentials" || /invalid login credentials/i.test(error.message)) {
    return "The email or password is incorrect. Check them and try again.";
  }
  return error.message;
}

export async function signUp(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  const password = passwordValue(formData);
  const supabase = await createClient();

  if (!validEmail(email) || password.length < 8) {
    redirect("/signup?error=Please%20enter%20a%20valid%20email%20and%20a%20password%20of%20at%20least%208%20characters");
  }

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${siteUrl}/auth/callback` }
  });

  if (error) redirect(`/signup?error=${encodeURIComponent(friendlyAuthError(error))}`);
  if (data.session) redirect("/");
  redirect("/check-email");
}

export async function signIn(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  const password = passwordValue(formData);
  if (!validEmail(email) || !password) redirect("/login?error=Please%20enter%20a%20valid%20email%20and%20password");
  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=${encodeURIComponent(friendlyAuthError(error))}`);
  const next = value(formData, "next");
  redirect(next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function createWorkspace(formData: FormData) {
  const name = value(formData, "name");
  if (name.length < 2 || name.length > 80) {
    redirect("/?error=Workspace%20name%20must%20be%202%20to%2080%20characters");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("create_workspace_for_current_user", {
    workspace_name: name
  });

  if (error) {
    redirect(`/?error=${encodeURIComponent(error.message)}`);
  }
  redirect("/?created=1");
}

export async function createWebsiteStore(formData: FormData) {
  const tenantId = value(formData, "tenant_id");
  const name = value(formData, "name");
  const domain = value(formData, "domain");

  if (!tenantId || name.length < 2 || name.length > 100 || !domain) {
    redirect("/sources?error=Please%20complete%20all%20website%20fields");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("create_website_store", {
    p_tenant_id: tenantId,
    p_name: name,
    p_domain: domain
  });

  if (error) {
    redirect(`/sources?error=${encodeURIComponent(error.message)}`);
  }

  redirect("/sources?created=1");
}


export async function setWebsiteTracking(formData: FormData) {
  const storeId = value(formData, "store_id");
  const enabled = value(formData, "enabled") === "true";

  if (!/^[0-9a-f-]{36}$/i.test(storeId)) {
    redirect("/sources?error=Invalid%20website%20source");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("set_website_tracking", {
    p_store_id: storeId,
    p_enabled: enabled
  });

  if (error) {
    redirect(`/sources?error=${encodeURIComponent(error.message)}`);
  }

  redirect(`/sources?updated=${enabled ? "enabled" : "disabled"}`);
}


export async function createLead(formData: FormData) {
  const tenantId = value(formData, "tenant_id");
  const storeId = value(formData, "store_id");
  const name = value(formData, "full_name");
  const email = value(formData, "email").toLowerCase();
  const phone = value(formData, "phone");
  const message = value(formData, "message");
  if (!tenantId || !storeId || (!email && !phone) || name.length > 160 || email.length > 254 || phone.length > 50 || message.length > 3000) {
    redirect("/leads?error=Please%20provide%20a%20name%20and%20at%20least%20an%20email%20or%20phone");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: member } = await supabase.from("tenant_members").select("tenant_id,role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member) redirect("/leads?error=Workspace%20access%20denied");
  if (!["owner", "admin", "sales"].includes(member.role)) redirect("/leads?error=Your%20workspace%20role%20is%20read-only%20for%20CRM%20changes");
  const { data: store } = await supabase.from("stores").select("id").eq("id", storeId).eq("tenant_id", tenantId).maybeSingle();
  if (!store) redirect("/leads?error=Invalid%20website%20source");
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) redirect("/leads?error=Lead%20quota%20service%20is%20not%20configured");
  const admin = createAdminClient();
  // Capture the UTC quota month before reserving usage so a month boundary
  // cannot make a failed lead insert refund the following month's allowance.
  const usagePeriodStart = `${new Date().toISOString().slice(0, 7)}-01`;
  const { data: quotaAllowed, error: quotaError } = await admin.rpc("consume_workspace_usage", {
    p_tenant_id: tenantId, p_metric_key: "leads", p_quantity: 1
  });
  if (quotaError || !quotaAllowed) redirect("/leads?error=" + encodeURIComponent(quotaError ? "Lead quota could not be checked" : "Monthly lead limit reached. Upgrade your plan to add more leads"));
  const { error } = await supabase.from("leads").insert({
    tenant_id: tenantId, store_id: storeId, full_name: name || null,
    email: email || null, phone: phone || null, message: message || null,
    source: "manual", status: "new",
    contact_data: { name: name || null, email: email || null, phone: phone || null }
  });
  if (error) {
    const { data: refunded, error: refundError } = await admin.rpc("refund_workspace_usage", {
      p_tenant_id: tenantId,
      p_metric_key: "leads",
      p_period_start: usagePeriodStart,
      p_quantity: 1
    });
    const quotaWarning = refundError || refunded !== true ? " Lead quota refund is pending; contact support if the allowance does not recover." : "";
    redirect("/leads?error=" + encodeURIComponent(error.message + quotaWarning));
  }
  redirect("/leads?created=1");
}

export async function updateLeadStatus(formData: FormData) {
  const leadId = value(formData, "lead_id");
  const status = value(formData, "status");
  if (!/^[0-9a-f-]{36}$/i.test(leadId) || !["new", "contacted", "qualified", "won", "lost", "deleted"].includes(status)) {
    redirect("/leads?error=Invalid%20lead%20or%20status");
  }

  const amountText = value(formData, "estimated_value");
  const currency = value(formData, "currency").toUpperCase() || "EUR";
  const amount = amountText ? Number(amountText) : null;
  if (amountText && (!Number.isFinite(amount) || amount! < 0 || amount! > 1000000000 || !/^[A-Z]{3}$/.test(currency))) {
    redirect("/leads?error=Enter%20a%20valid%20conversion%20amount");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { error } = await supabase.rpc("update_lead_status_and_conversion", {
    p_lead_id: leadId,
    p_status: status,
    p_estimated_value: amount,
    p_currency: currency
  });

  if (error) redirect("/leads?error=" + encodeURIComponent(error.message));
  redirect("/leads?updated=1");
}

export async function addLeadNote(formData: FormData) {
  const leadId = value(formData, "lead_id");
  const body = value(formData, "body");
  if (!/^[0-9a-f-]{36}$/i.test(leadId) || body.length < 1 || body.length > 5000) redirect("/leads?error=Note%20must%20be%201-5000%20characters");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: lead } = await supabase.from("leads").select("id,tenant_id").eq("id", leadId).maybeSingle();
  if (!lead) redirect("/leads?error=Lead%20not%20found");
  const { data: membership } = await supabase.from("tenant_members").select("role").eq("tenant_id", lead.tenant_id).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin", "sales"].includes(membership.role)) redirect("/leads?error=Your%20workspace%20role%20cannot%20add%20CRM%20notes");
  const { error } = await supabase.from("lead_notes").insert({ tenant_id: lead.tenant_id, lead_id: lead.id, author_user_id: user.id, body });
  if (error) redirect("/leads?error=" + encodeURIComponent(error.message));
  redirect("/leads?note_added=1");
}

export async function eraseLeadPersonalData(formData: FormData) {
  const leadId = value(formData, "lead_id");
  const confirmation = value(formData, "confirm");
  if (!/^[0-9a-f-]{36}$/i.test(leadId) || confirmation !== "erase") {
    redirect("/leads?error=Confirm%20permanent%20personal%20data%20erasure");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("erase_lead_personal_data", { p_lead_id: leadId });
  if (error) redirect("/leads?error=" + encodeURIComponent(error.message));
  redirect("/leads?erased=1");
}

export async function setStoreAnalyticsRetention(formData: FormData) {
  const storeId = value(formData, "store_id");
  const days = Number(value(formData, "retention_days"));
  if (!/^[0-9a-f-]{36}$/i.test(storeId) || !Number.isInteger(days) || days < 30 || days > 730) {
    redirect("/privacy?error=Retention%20must%20be%20between%2030%20and%20730%20days");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("set_store_analytics_retention", {
    p_store_id: storeId,
    p_retention_days: days
  });
  if (error) redirect("/privacy?error=" + encodeURIComponent(error.message));
  redirect("/privacy?retention_updated=1");
}

export async function eraseVisitorData(formData: FormData) {
  const storeId = value(formData, "store_id");
  const visitorId = value(formData, "visitor_id");
  if (!/^[0-9a-f-]{36}$/i.test(storeId) || !/^[0-9a-f-]{36}$/i.test(visitorId) || value(formData, "confirm") !== "erase") {
    redirect("/privacy?error=Confirm%20visitor%20data%20erasure");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { error } = await supabase.rpc("erase_visitor_data", {
    p_store_id: storeId,
    p_visitor_id: visitorId
  });
  if (error) redirect("/privacy?error=" + encodeURIComponent(error.message));
  redirect("/privacy?visitor_erased=1");
}


export async function createCampaign(formData: FormData) {
  const tenantId = value(formData, "tenant_id");
  const storeId = value(formData, "store_id");
  const name = value(formData, "name");
  const campaignKey = value(formData, "campaign_key").toLowerCase();

  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[0-9a-f-]{36}$/i.test(storeId) ||
      name.length < 2 || name.length > 100 || !/^[a-z0-9][a-z0-9_-]{1,63}$/.test(campaignKey)) {
    redirect("/growth?error=Check%20the%20campaign%20name%20and%20key");
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membership } = await supabase.from("tenant_members")
    .select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin", "sales"].includes(membership.role)) {
    redirect("/growth?error=You%20do%20not%20have%20permission%20to%20create%20campaigns");
  }

  const { data: store } = await supabase.from("stores")
    .select("id").eq("id", storeId).eq("tenant_id", tenantId).maybeSingle();
  if (!store) redirect("/growth?error=The%20selected%20store%20does%20not%20belong%20to%20this%20workspace");

  const { error } = await supabase.from("campaigns").insert({
    tenant_id: tenantId,
    store_id: storeId,
    name,
    campaign_key: campaignKey
  });
  if (error) redirect("/growth?error=Campaign%20could%20not%20be%20saved.%20Check%20whether%20the%20campaign%20key%20already%20exists");
  redirect("/growth?campaign_created=1");
}

export async function requestPasswordReset(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  if (!validEmail(email)) redirect("/forgot-password?error=Please%20enter%20a%20valid%20email%20address");
  const supabase = await createClient();
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/+$/, "");

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/update-password`
  });
  if (error) redirect(`/forgot-password?error=${encodeURIComponent(friendlyAuthError(error))}`);
  redirect("/check-email");
}

export async function updatePassword(formData: FormData) {
  const password = passwordValue(formData);
  if (password.length < 8) redirect("/update-password?error=Password%20must%20be%20at%20least%208%20characters");

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect(`/update-password?error=${encodeURIComponent(friendlyAuthError(error))}`);
  redirect("/?password_updated=1");
}


export async function inviteWorkspaceMember(formData: FormData) {
  const tenantId = value(formData, "tenant_id");
  const email = value(formData, "email").toLowerCase();
  const role = value(formData, "role");
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !validEmail(email) || !["admin", "analyst", "sales"].includes(role)) {
    redirect("/team?error=Enter%20a%20valid%20email%20and%20role");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: membership } = await supabase.from("tenant_members").select("role")
    .eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin"].includes(membership.role)) redirect("/team?error=Only%20workspace%20owners%20and%20admins%20can%20invite%20members");

  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) redirect("/team?error=Invitation%20service%20is%20not%20configured");
  const admin = createAdminClient();
  const { error: saveError } = await admin.from("workspace_invitations").upsert({
    tenant_id: tenantId, email, role, invited_by: user.id, status: "pending",
    expires_at: new Date(Date.now() + 7 * 86400000).toISOString(), accepted_at: null, token_hash: tokenHash
  }, { onConflict: "tenant_id,email" });
  if (saveError) redirect("/team?error=" + encodeURIComponent(saveError.message));

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const acceptPath = `/team/accept?token=${token}`;
  const inviteUrl = `${siteUrl.replace(/\/$/, "")}${acceptPath}`;
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${siteUrl.replace(/\/$/, "")}/auth/callback?next=${encodeURIComponent(acceptPath)}`
  });

  // Existing Supabase accounts cannot receive a second Auth invite; the signed,
  // one-time invitation URL remains available for the workspace admin to share.
  const inviteNote = inviteError ? "existing_account" : "email_sent";
  redirect(`/team?workspace=${tenantId}&invite=${encodeURIComponent(inviteUrl)}&invite_status=${inviteNote}`);
}

export async function acceptWorkspaceInvitation(formData: FormData) {
  const token = value(formData, "token");
  if (!/^[a-f0-9]{64}$/i.test(token)) redirect("/team?error=Invalid%20invitation%20link");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !user.email) redirect("/login?next=" + encodeURIComponent(`/team/accept?token=${token}`));

  const tokenHash = createHash("sha256").update(token).digest("hex");
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) redirect("/team?error=Invitation%20service%20is%20not%20configured");
  const admin = createAdminClient();
  const { data: invitation, error } = await admin.from("workspace_invitations").select("id,tenant_id,email,role,status,expires_at")
    .eq("token_hash", tokenHash).maybeSingle();
  if (error || !invitation || invitation.email.toLowerCase() !== user.email.toLowerCase()) {
    redirect("/team?error=Invitation%20not%20found%20or%20email%20does%20not%20match");
  }
  if (invitation.status === "pending" && new Date(invitation.expires_at).getTime() > Date.now()) {
    const { error: memberError } = await admin.from("tenant_members").upsert({
      tenant_id: invitation.tenant_id, user_id: user.id, role: invitation.role
    }, { onConflict: "tenant_id,user_id" });
    if (memberError) redirect("/team?error=" + encodeURIComponent(memberError.message));
    await admin.from("workspace_invitations").update({ status: "accepted", accepted_at: new Date().toISOString() }).eq("id", invitation.id);
  } else if (invitation.status === "accepted") {
    const { data: existingMembership } = await admin.from("tenant_members").select("user_id")
      .eq("tenant_id", invitation.tenant_id).eq("user_id", user.id).maybeSingle();
    if (!existingMembership) redirect("/team?error=This%20invitation%20has%20already%20been%20used");
  } else {
    redirect("/team?error=This%20invitation%20has%20expired%20or%20was%20revoked");
  }
  redirect("/team?workspace=" + invitation.tenant_id + "&accepted=1");
}

export async function updateWorkspaceMemberRole(formData: FormData) {
  const tenantId = value(formData, "tenant_id");
  const userId = value(formData, "user_id");
  const role = value(formData, "role");
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[0-9a-f-]{36}$/i.test(userId) || !["admin", "analyst", "sales"].includes(role)) redirect("/team?error=Invalid%20member%20role");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: actor } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!actor || !["owner", "admin"].includes(actor.role)) redirect("/team?error=Permission%20denied");
  const { error } = await supabase.from("tenant_members").update({ role }).eq("tenant_id", tenantId).eq("user_id", userId).neq("role", "owner");
  if (error) redirect("/team?error=" + encodeURIComponent(error.message));
  redirect("/team?workspace=" + tenantId + "&updated=1");
}

export async function removeWorkspaceMember(formData: FormData) {
  const tenantId = value(formData, "tenant_id");
  const userId = value(formData, "user_id");
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[0-9a-f-]{36}$/i.test(userId)) redirect("/team?error=Invalid%20member");
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: actor } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!actor || !["owner", "admin"].includes(actor.role)) redirect("/team?error=Permission%20denied");
  const { error } = await supabase.from("tenant_members").delete().eq("tenant_id", tenantId).eq("user_id", userId).neq("role", "owner");
  if (error) redirect("/team?error=" + encodeURIComponent(error.message));
  redirect("/team?workspace=" + tenantId + "&removed=1");
}
