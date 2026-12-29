import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { encryptShopifyToken, validShopDomain, verifyShopifyQuery, safeEqual } from "@/lib/shopify/security";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const shop = (params.get("shop") || "").toLowerCase();
  const code = params.get("code");
  const state = params.get("state");
  const timestamp = Number(params.get("timestamp") || 0);
  const secret = process.env.SHOPIFY_API_SECRET;
  const clientId = process.env.SHOPIFY_API_KEY;
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const jar = await cookies();
  const expectedState = jar.get("leadscope_shopify_state")?.value || "";
  const tenantId = jar.get("leadscope_shopify_tenant")?.value || "";
  const expectedShop = jar.get("leadscope_shopify_shop")?.value || "";

  const clearState = () => {
    for (const name of ["leadscope_shopify_state", "leadscope_shopify_tenant", "leadscope_shopify_shop"]) {
      jar.set(name, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
    }
  };

  if (!secret || !clientId || !siteUrl) return NextResponse.json({ error: "Shopify integration is not configured." }, { status: 503 });
  if (!validShopDomain(shop) || !code || !state || !tenantId || !expectedState || !expectedShop ||
      !safeEqual(state, expectedState) || !safeEqual(shop, expectedShop) ||
      !Number.isFinite(timestamp) || Math.abs(Date.now() / 1000 - timestamp) > 300 ||
      !verifyShopifyQuery(params, secret)) {
    clearState();
    return NextResponse.json({ error: "Shopify authorization could not be verified." }, { status: 401 });
  }

  const tokenResponse = await fetch(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: clientId, client_secret: secret, code }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!tokenResponse?.ok) {
    clearState();
    return NextResponse.json({ error: "Shopify token exchange failed." }, { status: 502 });
  }

  const tokenData = await tokenResponse.json() as { access_token?: string; scope?: string };
  if (!tokenData.access_token) {
    clearState();
    return NextResponse.json({ error: "Shopify did not return an access token." }, { status: 502 });
  }

  try {
    const admin = createAdminClient();
    const { error } = await admin.from("shopify_installations").upsert({
      tenant_id: tenantId,
      shop_domain: shop,
      encrypted_access_token: encryptShopifyToken(tokenData.access_token),
      scopes: (tokenData.scope || "").split(",").map((scope) => scope.trim()).filter(Boolean),
      api_version: process.env.SHOPIFY_API_VERSION || "2026-01",
      status: "active",
      uninstalled_at: null,
      updated_at: new Date().toISOString()
    }, { onConflict: "shop_domain" });
    if (error) throw error;
  } catch {
    clearState();
    return NextResponse.json({ error: "Shopify was authorized, but its encrypted connection could not be saved. Check server encryption and database configuration." }, { status: 500 });
  }

  clearState();
  return NextResponse.redirect(new URL("/sources?shopify=connected", siteUrl));
}
