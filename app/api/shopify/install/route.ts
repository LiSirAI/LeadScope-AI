import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createOAuthState, validShopDomain } from "@/lib/shopify/security";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const shop = (request.nextUrl.searchParams.get("shop") || "").toLowerCase();
  const tenantId = request.nextUrl.searchParams.get("workspace") || "";
  if (!validShopDomain(shop) || !/^[0-9a-f-]{36}$/i.test(tenantId)) {
    return NextResponse.json({ error: "A valid myshopify.com domain and workspace are required." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    // Preserve the install request so sign-in resumes the Shopify OAuth handoff.
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  const { data: membership } = await supabase.from("tenant_members")
    .select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    return NextResponse.json({ error: "Only workspace owners and admins can connect Shopify." }, { status: 403 });
  }

  const requiredConfig = {
    SHOPIFY_API_KEY: getRuntimeSecret("SHOPIFY_API_KEY"),
    SHOPIFY_API_SECRET: getRuntimeSecret("SHOPIFY_API_SECRET")
  };
  const missingConfig = Object.entries(requiredConfig)
    .filter(([, value]) => !value)
    .map(([name]) => name);
  if (missingConfig.length > 0) {
    return NextResponse.json({
      error: "Shopify server configuration is incomplete.",
      missing: missingConfig
    }, { status: 503 });
  }
  const clientId = requiredConfig.SHOPIFY_API_KEY!;
  // Use the active app origin when NEXT_PUBLIC_SITE_URL is not explicitly set.
  const siteUrl = (getRuntimeSecret("NEXT_PUBLIC_SITE_URL") || request.nextUrl.origin).replace(/\/+$/, "");
  const secret = requiredConfig.SHOPIFY_API_SECRET!;

  const state = createOAuthState();
  const callback = siteUrl.replace(/\/$/, "") + "/api/shopify/callback";
  const scopes = getRuntimeSecret("SHOPIFY_SCOPES") || "read_orders";
  const authorize = new URL("https://" + shop + "/admin/oauth/authorize");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("scope", scopes);
  authorize.searchParams.set("redirect_uri", callback);
  authorize.searchParams.set("state", state);

  const jar = await cookies();
  jar.set("leadscope_shopify_state", state, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  jar.set("leadscope_shopify_tenant", tenantId, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  jar.set("leadscope_shopify_shop", shop, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 600 });
  return NextResponse.redirect(authorize);
}
