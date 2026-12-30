import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const bodyRead = await readLimitedBody(request, 4_000);
  if (!bodyRead.ok) {
    return NextResponse.json(
      { error: bodyRead.reason === "too_large" ? "Request body is too large." : "Request body could not be read." },
      { status: bodyRead.reason === "too_large" ? 413 : 400 }
    );
  }
  let body: { workspaceId?: unknown; shopDomain?: unknown };
  try {
    body = JSON.parse(bodyRead.body) as { workspaceId?: unknown; shopDomain?: unknown };
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const shop = typeof body.shopDomain === "string" ? body.shopDomain.toLowerCase() : "";
  if (!/^[0-9a-f-]{36}$/i.test(tenantId) || !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop)) {
    return NextResponse.json({ error: "Invalid workspace or Shopify domain." }, { status: 400 });
  }
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Only workspace owners and admins can manage Shopify billing." }, { status: 403 });
  if (!getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) return NextResponse.json({ error: "Shopify store integration is not configured." }, { status: 503 });
  const appHandle = getRuntimeSecret("SHOPIFY_APP_HANDLE") || "";
  if (!/^[a-z0-9-]{2,100}$/.test(appHandle)) return NextResponse.json({ error: "Shopify App Store handle is not configured." }, { status: 503 });

  const admin = createAdminClient();
  const { data: installation } = await admin.from("shopify_installations")
    .select("store_handle").eq("tenant_id", tenantId).eq("shop_domain", shop).eq("status", "active").maybeSingle();
  if (!installation?.store_handle || !/^[a-z0-9][a-z0-9-]*$/i.test(installation.store_handle)) {
    return NextResponse.json({ error: "The Shopify store identity is unavailable. Reconnect the store." }, { status: 503 });
  }

  const pricingUrl = new URL(`https://admin.shopify.com/store/${installation.store_handle}/charges/${appHandle}/pricing_plans`);
  return NextResponse.json({ url: pricingUrl.toString() }, { headers: { "Cache-Control": "no-store" } });
}
