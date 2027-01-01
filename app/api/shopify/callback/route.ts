import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { encryptShopifyToken, validShopDomain, verifyShopifyQuery, safeEqual } from "@/lib/shopify/security";
import { getRuntimeSecret } from "@/lib/cloudflare-env";
import { ensureShopifyWebhookSubscriptions } from "@/lib/shopify/webhooks";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const shop = (params.get("shop") || "").toLowerCase();
  const code = params.get("code");
  const state = params.get("state");
  const timestamp = Number(params.get("timestamp") || 0);
  const secret = getRuntimeSecret("SHOPIFY_API_SECRET");
  const clientId = getRuntimeSecret("SHOPIFY_API_KEY");
  const siteUrl = (getRuntimeSecret("NEXT_PUBLIC_SITE_URL") || request.nextUrl.origin).replace(/\/+$/, "");
  const jar = await cookies();
  const expectedState = jar.get("leadscope_shopify_state")?.value || "";
  const tenantId = jar.get("leadscope_shopify_tenant")?.value || "";
  const expectedShop = jar.get("leadscope_shopify_shop")?.value || "";

  const clearState = () => {
    for (const name of ["leadscope_shopify_state", "leadscope_shopify_tenant", "leadscope_shopify_shop"]) {
      jar.set(name, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
    }
  };

  if (!secret || !clientId) return NextResponse.json({ error: "Shopify integration is not configured." }, { status: 503 });
  const encryptionKey = getRuntimeSecret("SHOPIFY_TOKEN_ENCRYPTION_KEY");
  if (!encryptionKey || Buffer.from(encryptionKey, "base64").length !== 32) {
    return NextResponse.json({
      error: "Shopify token encryption is not configured correctly. Set SHOPIFY_TOKEN_ENCRYPTION_KEY to a base64-encoded 32-byte key before connecting a store."
    }, { status: 503 });
  }
  if (!validShopDomain(shop) || !code || !state || !tenantId || !expectedState || !expectedShop ||
      !safeEqual(state, expectedState) || !safeEqual(shop, expectedShop) ||
      !Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 ||
      !verifyShopifyQuery(params, secret)) {
    clearState();
    return NextResponse.json({ error: "Shopify authorization could not be verified." }, { status: 401 });
  }

  // Confirm the initiating workspace session before exchanging Shopify's
  // one-time authorization code. If the browser session expired while the
  // merchant approved the app, preserve the callback URL and OAuth state so
  // sign-in can resume this callback without consuming the code first.
  const sessionClient = await createClient();
  const { data: { user } } = await sessionClient.auth.getUser();
  if (!user) {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(login);
  }
  const { data: membership } = await sessionClient.from("tenant_members").select("role")
    .eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!membership || !["owner", "admin"].includes(membership.role)) {
    clearState();
    return NextResponse.json({ error: "Workspace authorization expired. Start the Shopify connection again." }, { status: 403 });
  }

  // New Shopify apps must use expiring offline access tokens. The refresh
  // token is rotated on every refresh and must be stored encrypted alongside
  // the access token.
  const tokenRequest = new URLSearchParams({
    client_id: clientId,
    client_secret: secret,
    code,
    expiring: "1"
  });
  const tokenResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
    body: tokenRequest,
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!tokenResponse?.ok) {
    clearState();
    return NextResponse.json({ error: "Shopify token exchange failed." }, { status: 502 });
  }

  let tokenData: { access_token?: string; refresh_token?: string; expires_in?: number; refresh_token_expires_in?: number; scope?: string };
  try {
    tokenData = await tokenResponse.json() as typeof tokenData;
  } catch {
    clearState();
    return NextResponse.json({ error: "Shopify returned an unreadable token response." }, { status: 502 });
  }
  if (typeof tokenData.access_token !== "string" || !tokenData.access_token ||
      typeof tokenData.refresh_token !== "string" || !tokenData.refresh_token ||
      !Number.isFinite(tokenData.expires_in) || (tokenData.expires_in ?? 0) <= 0 ||
      !Number.isFinite(tokenData.refresh_token_expires_in) || (tokenData.refresh_token_expires_in ?? 0) <= 0) {
    clearState();
    return NextResponse.json({ error: "Shopify did not return a valid access token." }, { status: 502 });
  }

  const grantedScopes = (tokenData.scope || "").split(",").map((scope) => scope.trim()).filter(Boolean);
  const requiredScopes = (getRuntimeSecret("SHOPIFY_SCOPES") || "read_orders").split(",").map((scope) => scope.trim()).filter(Boolean);
  const missingScopes = requiredScopes.filter((scope) => !grantedScopes.includes(scope));
  if (missingScopes.length > 0) {
    clearState();
    return NextResponse.json({
      error: "Shopify authorization did not grant all permissions required by LeadScope. Reinstall the app and approve the requested permissions.",
      missingScopes
    }, { status: 403 });
  }

  const shopInfoResponse = await fetch(`https://${shop}/admin/api/${getRuntimeSecret("SHOPIFY_API_VERSION") || "2026-10"}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": tokenData.access_token },
    body: JSON.stringify({ query: "query { shop { id myshopifyDomain } }" }),
    cache: "no-store",
    signal: AbortSignal.timeout(12000)
  }).catch(() => null);
  if (!shopInfoResponse?.ok) {
    clearState();
    return NextResponse.json({ error: "Shopify store identity could not be verified." }, { status: 502 });
  }
  let shopInfoResult: { data?: { shop?: { id?: string; myshopifyDomain?: string } }; errors?: unknown[] };
  try {
    shopInfoResult = await shopInfoResponse.json() as typeof shopInfoResult;
  } catch {
    clearState();
    return NextResponse.json({ error: "Shopify returned an unreadable store identity response." }, { status: 502 });
  }
  if (shopInfoResult.errors?.length) {
    clearState();
    return NextResponse.json({ error: "Shopify could not verify the authorized store identity." }, { status: 502 });
  }
  const shopifyShopGid = shopInfoResult.data?.shop?.id || "";
  const storeHandle = shopInfoResult.data?.shop?.myshopifyDomain?.replace(/\.myshopify\.com$/i, "") || "";
  if (!/^gid:\/\/shopify\/Shop\//.test(shopifyShopGid) || storeHandle !== shop.replace(/\.myshopify\.com$/i, "")) {
    clearState();
    return NextResponse.json({ error: "Shopify store identity did not match the authorized domain." }, { status: 502 });
  }

  try {
    const admin = createAdminClient();
    const { data: activeWorkspaceStore, error: activeStoreError } = await admin.from("shopify_installations")
      .select("shop_domain").eq("tenant_id", tenantId).eq("status", "active").maybeSingle();
    if (activeStoreError) throw activeStoreError;
    if (activeWorkspaceStore && activeWorkspaceStore.shop_domain !== shop) {
      clearState();
      return NextResponse.json({ error: "Each LeadScope workspace can connect one active Shopify store. Create a separate workspace for another store." }, { status: 409 });
    }
    const { data: existingInstallation, error: existingError } = await admin.from("shopify_installations")
      .select("tenant_id").eq("shop_domain", shop).maybeSingle();
    if (existingError) throw existingError;
    if (existingInstallation && existingInstallation.tenant_id !== tenantId) {
      clearState();
      return NextResponse.json({ error: "This Shopify store is already linked to another LeadScope workspace. Contact support before moving it." }, { status: 409 });
    }
    const { error } = await admin.from("shopify_installations").upsert({
      tenant_id: tenantId,
      shop_domain: shop,
      shopify_shop_gid: shopifyShopGid,
      store_handle: storeHandle,
      encrypted_access_token: encryptShopifyToken(tokenData.access_token),
      encrypted_refresh_token: encryptShopifyToken(tokenData.refresh_token),
      access_token_expires_at: new Date(Date.now() + tokenData.expires_in! * 1000).toISOString(),
      refresh_token_expires_at: new Date(Date.now() + tokenData.refresh_token_expires_in! * 1000).toISOString(),
      refresh_lock_until: null,
      scopes: grantedScopes,
      api_version: getRuntimeSecret("SHOPIFY_API_VERSION") || "2026-10",
      status: "active",
      uninstalled_at: null,
      updated_at: new Date().toISOString()
    }, { onConflict: "shop_domain" });
    if (error) throw error;
  } catch {
    clearState();
    return NextResponse.json({ error: "Shopify was authorized, but its encrypted connection could not be saved. Check server encryption and database configuration." }, { status: 500 });
  }

  // This app intentionally retains its existing OAuth installation flow.
  // Non-compliance topics are therefore registered as shop-specific
  // subscriptions through the Admin GraphQL API. Compliance topics remain
  // configured in shopify.app.toml.
  let webhookStatus: "registered" | "pending" = "pending";
  try {
    const webhookResult = await ensureShopifyWebhookSubscriptions({
      shopDomain: shop,
      accessToken: tokenData.access_token,
      apiVersion: getRuntimeSecret("SHOPIFY_API_VERSION") || "2026-10",
      appUrl: siteUrl
    });
    webhookStatus = webhookResult.failedTopics.length === 0 ? "registered" : "pending";
  } catch {
    // The installation remains usable; scheduled maintenance retries webhook
    // registration and the UI clearly reports the pending state.
  }

  clearState();
  return NextResponse.redirect(new URL(`/sources?shopify=connected&webhooks=${webhookStatus}`, siteUrl));
}
