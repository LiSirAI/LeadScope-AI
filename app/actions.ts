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
