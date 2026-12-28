"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function value(formData: FormData, key: string) {
  return String(formData.get(key) ?? "").trim();
}

export async function signUp(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  const password = value(formData, "password");
  const supabase = await createClient();

  if (!email || password.length < 8) {
    redirect("/signup?error=Please%20enter%20a%20valid%20email%20and%20a%20password%20of%20at%20least%208%20characters");
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${siteUrl}/auth/callback` }
  });

  if (error) redirect(`/signup?error=${encodeURIComponent(error.message)}`);
  if (data.session) redirect("/");
  redirect("/check-email");
}

export async function signIn(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  const password = value(formData, "password");
  const supabase = await createClient();

  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) redirect(`/login?error=${encodeURIComponent(error.message)}`);
  redirect("/");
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
  const { error } = await supabase.from("leads").insert({
    tenant_id: tenantId, store_id: storeId, full_name: name || null,
    email: email || null, phone: phone || null, message: message || null,
    source: "manual", status: "new",
    contact_data: { name: name || null, email: email || null, phone: phone || null }
  });
  if (error) redirect("/leads?error=" + encodeURIComponent(error.message));
  redirect("/leads?created=1");
}

export async function updateLeadStatus(formData: FormData) {
  const leadId = value(formData, "lead_id");
  const status = value(formData, "status");
  if (!/^[0-9a-f-]{36}$/i.test(leadId) || !["new","contacted","qualified","won","lost","deleted"].includes(status)) {
    redirect("/leads?error=Invalid%20lead%20or%20status");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const amountText = value(formData, "estimated_value");
  const currency = value(formData, "currency").toUpperCase() || "EUR";
  const amount = amountText ? Number(amountText) : null;
  if (amountText && (!Number.isFinite(amount) || amount! < 0 || amount! > 1000000000 || !/^[A-Z]{3}$/.test(currency))) {
    redirect("/leads?error=Enter%20a%20valid%20conversion%20amount");
  }
  const { data: lead } = await supabase.from("leads").select("id,tenant_id,store_id").eq("id", leadId).maybeSingle();
  if (!lead) redirect("/leads?error=Lead%20not%20found");
  const { data: membership } = await supabase.from("tenant_members").select("role").eq("tenant_id", lead.tenant_id).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin", "sales"].includes(membership.role)) redirect("/leads?error=Your%20workspace%20role%20cannot%20change%20CRM%20records");
  const { error } = await supabase.from("leads").update({
    status, updated_at: new Date().toISOString(),
    ...(amount !== null ? { estimated_value: amount, currency } : {})
  }).eq("id", leadId);
  if (error) redirect("/leads?error=" + encodeURIComponent(error.message));
  if (status === "won" && amount !== null) {
    const { data: existing } = await supabase.from("conversions").select("id")
      .eq("lead_id", leadId).eq("conversion_type", "lead_won")
      .order("converted_at", { ascending: false }).limit(1).maybeSingle();
    if (existing) {
      const { error: conversionError } = await supabase.from("conversions").update({ value: amount, currency, converted_at: new Date().toISOString() }).eq("id", existing.id);
      if (conversionError) redirect("/leads?error=" + encodeURIComponent(conversionError.message));
    } else {
      const { error: conversionError } = await supabase.from("conversions").insert({
        tenant_id: lead.tenant_id, store_id: lead.store_id, lead_id: lead.id,
        conversion_type: "lead_won", value: amount, currency, attribution_model: "last_non_direct"
      });
      if (conversionError) redirect("/leads?error=" + encodeURIComponent(conversionError.message));
    }
  }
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

export async function requestPasswordReset(formData: FormData) {
  const email = value(formData, "email").toLowerCase();
  const supabase = await createClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl}/auth/callback?next=/update-password`
  });
  if (error) redirect(`/forgot-password?error=${encodeURIComponent(error.message)}`);
  redirect("/check-email");
}

export async function updatePassword(formData: FormData) {
  const password = value(formData, "password");
  if (password.length < 8) redirect("/update-password?error=Password%20must%20be%20at%20least%208%20characters");

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) redirect(`/update-password?error=${encodeURIComponent(error.message)}`);
  redirect("/?password_updated=1");
}
