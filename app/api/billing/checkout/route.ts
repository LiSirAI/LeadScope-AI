import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/read-limited-body";

export const runtime = "nodejs";

const priceEnv: Record<string, string | undefined> = {
  starter: process.env.STRIPE_PRICE_STARTER,
  growth: process.env.STRIPE_PRICE_GROWTH,
  scale: process.env.STRIPE_PRICE_SCALE
};

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "Stripe billing is not configured." }, { status: 503 });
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
  let body: { workspaceId?: unknown; plan?: unknown };
  try {
    body = JSON.parse(bodyRead.body) as { workspaceId?: unknown; plan?: unknown };
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const plan = typeof body.plan === "string" ? body.plan : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId) || !["starter","growth","scale"].includes(plan)) {
    return NextResponse.json({ error: "Choose a valid workspace and plan." }, { status: 400 });
  }
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Only workspace owners and admins can manage billing." }, { status: 403 });
  const { data: currentSubscription } = await supabase.from("workspace_subscriptions")
    .select("status,stripe_customer_id,stripe_subscription_id").eq("tenant_id", tenantId).maybeSingle();
  if (currentSubscription?.stripe_subscription_id && ["active","trialing","past_due"].includes(currentSubscription.status)) {
    return NextResponse.json({ error: "This workspace already has a subscription. Use Manage subscription in Billing to change or cancel it." }, { status: 409 });
  }
  const price = priceEnv[plan];
  if (!price) return NextResponse.json({ error: `Stripe price for ${plan} is not configured.` }, { status: 503 });

  const base = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
  const params = new URLSearchParams({
    mode: "subscription",
    "line_items[0][price]": price,
    "line_items[0][quantity]": "1",
    success_url: `${base}/billing?workspace=${tenantId}&checkout=success`,
    cancel_url: `${base}/billing?workspace=${tenantId}&checkout=cancelled`,
    client_reference_id: tenantId,
    "metadata[tenant_id]": tenantId,
    "metadata[plan_key]": plan,
    "subscription_data[metadata][tenant_id]": tenantId,
    "subscription_data[metadata][plan_key]": plan,
    ...(currentSubscription?.stripe_customer_id ? { customer: currentSubscription.stripe_customer_id } : { customer_email: user.email || "" })
  });
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded", "Idempotency-Key": randomUUID() },
    body: params,
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "Stripe could not create a checkout session. Verify the configured price and account." }, { status: 502 });
  let session: { url?: string };
  try {
    session = await response.json() as { url?: string };
  } catch {
    return NextResponse.json({ error: "Stripe returned an unreadable checkout response." }, { status: 502 });
  }
  if (!session.url) return NextResponse.json({ error: "Stripe returned no checkout URL." }, { status: 502 });
  let checkoutUrl: URL;
  try { checkoutUrl = new URL(session.url); } catch { return NextResponse.json({ error: "Stripe returned an invalid checkout URL." }, { status: 502 }); }
  if (checkoutUrl.protocol !== "https:" || checkoutUrl.hostname !== "checkout.stripe.com") return NextResponse.json({ error: "Stripe returned an untrusted checkout URL." }, { status: 502 });
  return NextResponse.json({ url: checkoutUrl.toString() }, { headers: { "Cache-Control": "no-store" } });
}
