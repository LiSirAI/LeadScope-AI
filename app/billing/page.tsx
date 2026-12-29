import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions";
import BillingActions from "./billing-actions";
import { getLocale, translate } from "@/lib/i18n";

type Tenant = { id: string; name: string };
type Subscription = { plan_key: string; status: string; current_period_end: string | null; stripe_customer_id: string | null; cancel_at_period_end: boolean };
type Usage = { metric_key: string; quantity: number };

const limits: Record<string, Record<string, number>> = {
  free: { tracked_sessions: 1000, tracked_events: 10000, leads: 100, ai_reports: 10, shopify_orders_synced: 0 },
  starter: { tracked_sessions: 10000, tracked_events: 100000, leads: 1000, ai_reports: 100, shopify_orders_synced: 1000 },
  growth: { tracked_sessions: 100000, tracked_events: 1000000, leads: 10000, ai_reports: 500, shopify_orders_synced: 10000 },
  scale: { tracked_sessions: 1000000, tracked_events: 10000000, leads: 100000, ai_reports: 5000, shopify_orders_synced: 100000 }
};
const metricNames: Record<string,string> = { tracked_sessions: "Tracked sessions", tracked_events: "Tracked events", leads: "Leads", ai_reports: "AI reports", shopify_orders_synced: "Shopify orders synced" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ workspace?: string; checkout?: string }> }) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberRows } = await supabase.from("tenant_members").select("tenant_id,role").eq("user_id", user.id);
  const memberships = memberRows ?? [];
  const ids = memberships.map((m) => m.tenant_id);
  if (!ids.length) return <main className="dashboard"><section className="content"><h1>Billing</h1><p className="muted">Create a workspace first.</p><Link href="/">Back to dashboard</Link></section></main>;
  const { data: tenantRows } = await supabase.from("tenants").select("id,name").in("id", ids).order("created_at");
  const tenants = (tenantRows ?? []) as Tenant[];
  const tenantId = ids.includes(params.workspace || "") ? params.workspace! : ids[0];
  const myRole = memberships.find((m) => m.tenant_id === tenantId)?.role || "member";
  const canManage = ["owner","admin"].includes(myRole);
  const [{ data: subscriptionRow }, { data: usageRows }, { data: shopifyBillingRows }] = await Promise.all([
    supabase.from("workspace_subscriptions").select("plan_key,status,current_period_end,stripe_customer_id,cancel_at_period_end").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("workspace_usage_monthly").select("metric_key,quantity").eq("tenant_id", tenantId).eq("period_start", new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10)),
    supabase.from("shopify_billing_subscriptions").select("plan_key,status").eq("tenant_id", tenantId)
  ]);
  const subscription = (subscriptionRow || { plan_key: "free", status: "active", current_period_end: null, stripe_customer_id: null, cancel_at_period_end: false }) as Subscription;
  const usage = (usageRows ?? []) as Usage[];
  const plan = limits[subscription.plan_key] ? subscription.plan_key : "free";
  const shopifyPlanLimits: Record<string,number> = { free: 0, starter: 1000, growth: 10000, scale: 100000 };
  const activeShopifyPlanLimit = Math.max(0, ...((shopifyBillingRows ?? []).filter((row) => row.status === "active").map((row) => shopifyPlanLimits[row.plan_key] ?? 0)));
  return <main className="dashboard"><header className="topbar"><div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div><div className="user-area"><Link href="/">{translate(locale,"dashboard")}</Link><Link href="/analytics">{translate(locale,"analytics")}</Link><Link href="/leads">{translate(locale,"leads")}</Link><Link href="/sources">{translate(locale,"sources")}</Link><Link href="/privacy">{translate(locale,"privacy")}</Link><Link href="/team">{translate(locale,"team")}</Link><span>{user.email}</span><form action={signOut}><button className="ghost-button">{translate(locale,"signOut")}</button></form></div></header>
    <section className="content"><p className="eyebrow">COMMERCIAL PLAN</p><h1>{translate(locale,"billingTitle")}</h1><p className="muted">Plan limits are enforced server-side for metered features. Stripe manages card details and subscription changes.</p>
      <div className="setup-card"><div className="section-heading"><div><h2>{tenants.find(t => t.id === tenantId)?.name}</h2><p className="muted">Current plan: <strong>{plan.toUpperCase()}</strong></p></div><span className="status-pill">{subscription.status}</span></div>
        {subscription.current_period_end && <p className="fineprint">Current period ends {new Date(subscription.current_period_end).toLocaleDateString()} {subscription.cancel_at_period_end ? "· cancellation scheduled" : ""}</p>}
        {params.checkout === "success" && <p className="notice success">Checkout completed. Subscription status will update when Stripe confirms the webhook.</p>}
        {params.checkout === "cancelled" && <p className="notice">Checkout was cancelled. No subscription change was made.</p>}
      </div>
      <section className="setup-card"><h2>{translate(locale,"usageThisMonth")}</h2><p className="fineprint">Shopify order quota is based on the active Shopify App Subscription for connected stores; other quotas use the independent SaaS plan.</p><div className="usage-grid">{Object.entries(limits[plan]).map(([key,limit]) => { const current = usage.find((item) => item.metric_key === key)?.quantity ?? 0; const effectiveLimit = key === "shopify_orders_synced" && activeShopifyPlanLimit > 0 ? activeShopifyPlanLimit : limit; const percent = effectiveLimit ? Math.min(100,Math.round(current/effectiveLimit*100)) : 0; return <article className="usage-card" key={key}><div className="section-heading"><strong>{metricNames[key]}</strong><span>{current.toLocaleString()} / {effectiveLimit.toLocaleString()}</span></div><div className="usage-track"><span style={{width: percent + "%"}}/></div></article>; })}</div></section>
      {canManage ? <section className="setup-card"><h2>{translate(locale,"choosePlan")}</h2><p className="muted">Prices are configured in your Stripe account. No card data is stored by LeadScope.</p><BillingActions workspaceId={tenantId} hasCustomer={Boolean(subscription.stripe_customer_id)} configured={Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_STARTER && process.env.STRIPE_PRICE_GROWTH && process.env.STRIPE_PRICE_SCALE)}/></section> : <p className="notice">Only workspace owners and admins can change billing.</p>}
      <p className="fineprint">Plan limits shown here are product quotas, not advertised prices. Set and test the matching Stripe Price IDs before enabling checkout.</p>
    </section>
  </main>;
}
