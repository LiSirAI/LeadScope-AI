import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getLocale, translate } from "@/lib/i18n";

type GrowthProps = { searchParams: Promise<{ workspace?: string }> };

export default async function GrowthPage({ searchParams }: GrowthProps) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login");

  const { data: memberships, error: membershipError } = await supabase
    .from("tenant_members").select("tenant_id").eq("user_id", user.id);
  if (membershipError) throw new Error("Growth Center could not load workspace access.");

  const tenantIds = [...new Set((memberships ?? []).map((row) => row.tenant_id))];
  if (!tenantIds.length) redirect("/");

  const { data: tenants, error: tenantError } = await supabase
    .from("tenants").select("id,name").in("id", tenantIds).order("created_at", { ascending: true });
  if (tenantError) throw new Error("Growth Center could not load workspace details.");
  if (!tenants?.length) redirect("/");

  const selectedTenant = tenants.find((tenant) => tenant.id === params.workspace) ?? tenants[0];
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const [sessionCount, leadCount, orderCount] = await Promise.all([
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("tenant_id", selectedTenant.id).gte("started_at", since),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", selectedTenant.id).gte("created_at", since).neq("status", "deleted"),
    supabase.from("shopify_orders").select("id", { count: "exact", head: true }).eq("tenant_id", selectedTenant.id).gte("created_at_shopify", since)
  ]);

  const metrics = [
    { label: translate(locale, "sessions"), value: sessionCount.count ?? 0, error: sessionCount.error },
    { label: translate(locale, "leads"), value: leadCount.count ?? 0, error: leadCount.error },
    { label: translate(locale, "shopifyOrders"), value: orderCount.count ?? 0, error: orderCount.error }
  ];

  return (
    <main className="dashboard">
      <header className="topbar app-topbar">
        <Link href="/" className="brand app-brand"><strong>LeadScope <i>AI</i></strong></Link>
        <nav className="app-primary-nav" aria-label="Main navigation">
          <Link href="/">{translate(locale, "dashboard")}</Link>
          <Link href="/leads">{translate(locale, "leads")}</Link>
          <Link href="/analytics">{translate(locale, "analytics")}</Link>
          <Link href="/sources">{translate(locale, "sources")}</Link>
        </nav>
      </header>
      <section className="content">
        <p className="eyebrow">LEADSCOPE AI · GROWTH CENTER</p>
        <h1>{translate(locale, "growthTitle")}</h1>
        <p className="muted">{translate(locale, "growthIntro")}</p>
        {tenants.length > 1 ? (
          <form method="get" className="workspace-filter">
            <label htmlFor="growth-workspace">{translate(locale, "workspace")}</label>
            <select id="growth-workspace" name="workspace" defaultValue={selectedTenant.id}>
              {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
            </select>
            <button type="submit" className="ghost-button">Open workspace</button>
          </form>
        ) : <p className="fineprint">{selectedTenant.name}</p>}
        <div className="metrics-grid growth-metrics">
          {metrics.map((metric) => (
            <article className="metric-card" key={metric.label}>
              <span className="metric-label">{metric.label}</span>
              <strong className="metric-value">{metric.value.toLocaleString()}</strong>
              <span className="metric-note">Last 14 days</span>
              {metric.error ? <span className="fineprint">Metric temporarily unavailable</span> : null}
            </article>
          ))}
        </div>
        <section className="analytics-panel">
          <h2>Growth Center recovery check</h2>
          <p className="muted">The core workspace session and metric queries have loaded. We are isolating the remaining Growth Center sections before restoring the full experience.</p>
          <p className="fineprint">Your workspace data and Shopify connection have not been changed.</p>
          <div className="growth-studio-types">
            <Link className="action-link" href="/sources">{translate(locale, "sources")} ↗</Link>
            <Link className="action-link" href="/leads">{translate(locale, "leads")} ↗</Link>
            <Link className="action-link" href="/analytics">{translate(locale, "analytics")} ↗</Link>
          </div>
        </section>
      </section>
    </main>
  );
}
