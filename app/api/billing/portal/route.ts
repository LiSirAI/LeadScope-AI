import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { readLimitedBody } from "@/lib/read-limited-body";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const secret = getRuntimeSecret("STRIPE_SECRET_KEY");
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
  let body: { workspaceId?: unknown };
  try {
    body = JSON.parse(bodyRead.body) as { workspaceId?: unknown };
    if (!body || Array.isArray(body) || typeof body !== "object") throw new Error("Invalid body");
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tenantId)) {
    return NextResponse.json({ error: "A valid workspace ID is required." }, { status: 400 });
  }
  const { data: member } = await supabase.from("tenant_members").select("role").eq("tenant_id", tenantId).eq("user_id", user.id).maybeSingle();
  if (!member || !["owner","admin"].includes(member.role)) return NextResponse.json({ error: "Billing access denied." }, { status: 403 });
  const { data: subscription } = await supabase.from("workspace_subscriptions").select("stripe_customer_id").eq("tenant_id", tenantId).maybeSingle();
  if (!subscription?.stripe_customer_id) return NextResponse.json({ error: "No Stripe customer is linked to this workspace yet." }, { status: 404 });
  const base = (process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin).replace(/\/$/, "");
  const params = new URLSearchParams({ customer: subscription.stripe_customer_id, return_url: `${base}/billing?workspace=${tenantId}` });
  const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params, cache: "no-store", signal: AbortSignal.timeout(15000)
  }).catch(() => null);
  if (!response?.ok) return NextResponse.json({ error: "Stripe billing portal could not be opened." }, { status: 502 });
  let session: { url?: string };
  try {
    session = await response.json() as { url?: string };
  } catch {
    return NextResponse.json({ error: "Stripe returned an unreadable portal response." }, { status: 502 });
  }
  if (!session.url) return NextResponse.json({ error: "Stripe returned no portal URL." }, { status: 502 });
  let portalUrl: URL;
  try { portalUrl = new URL(session.url); } catch { return NextResponse.json({ error: "Stripe returned an invalid portal URL." }, { status: 502 }); }
  if (portalUrl.protocol !== "https:" || portalUrl.hostname !== "billing.stripe.com") return NextResponse.json({ error: "Stripe returned an untrusted portal URL." }, { status: 502 });
  return NextResponse.json({ url: portalUrl.toString() }, { headers: { "Cache-Control": "no-store" } });
}
