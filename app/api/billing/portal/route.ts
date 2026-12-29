import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "Stripe billing is not configured." }, { status: 503 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body: { workspaceId?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const tenantId = typeof body.workspaceId === "string" ? body.workspaceId : "";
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
  const session = await response.json() as { url?: string };
  if (!session.url) return NextResponse.json({ error: "Stripe returned no portal URL." }, { status: 502 });
  let portalUrl: URL;
  try { portalUrl = new URL(session.url); } catch { return NextResponse.json({ error: "Stripe returned an invalid portal URL." }, { status: 502 }); }
  if (portalUrl.protocol !== "https:" || portalUrl.hostname !== "billing.stripe.com") return NextResponse.json({ error: "Stripe returned an untrusted portal URL." }, { status: 502 });
  return NextResponse.json({ url: portalUrl.toString() });
}
