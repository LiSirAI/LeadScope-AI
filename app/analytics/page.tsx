import { redirect } from "next/navigation";
import Link from "next/link";
import AppNavigation from "@/app/app-navigation";
import { createClient } from "@/lib/supabase/server";
import AiInsights from "./ai-insights";
import { getLocale, translate } from "@/lib/i18n";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

type Tenant = { id: string; name: string; created_at: string };
type SessionRow = { id: string; started_at: string; active_duration_seconds: number; source: string | null; medium: string | null; campaign: string | null; landing_page: string | null };
type EventRow = { id: string; event_type: string; page_path: string | null; occurred_at: string };
type LeadRow = { id: string; status: string; created_at: string };
type StoreRow = { id: string; name: string; domain: string | null };
type ShopifyOrderRow = { id: string; total_amount: number; currency: string; financial_status: string | null };

type AnalyticsProps = { searchParams: Promise<{ workspace?: string }> };

function Metric({ label, value, note }: { label: string; value: number | string; note: string }) {
  return <article className="metric-card"><span className="metric-label">{label}</span><strong className="metric-value">{typeof value === "number" ? value.toLocaleString("en-US") : value}</strong><span className="metric-note">{note}</span></article>;
}

function TrendChart({ rows }: { rows: { label: string; value: number }[] }) {
  const width = 720;
  const height = 220;
  const padX = 28;
  const padY = 24;
  const max = Math.max(1, ...rows.map((row) => row.value));
  const points = rows.map((row, index) => {
    const x = padX + (index * (width - padX * 2)) / Math.max(1, rows.length - 1);
    const y = height - padY - (row.value / max) * (height - padY * 2);
    return { x, y };
  });
  const line = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = points.length ? `${padX},${height - padY} ${line} ${width - padX},${height - padY}` : "";
  return (
    <div className="trend-chart-wrap">
      <svg className="trend-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Sessions over the last 14 days">
        {[0, 1, 2, 3].map((step) => {
          const y = padY + step * ((height - padY * 2) / 3);
          return <line key={step} x1={padX} x2={width - padX} y1={y} y2={y} className="chart-gridline" />;
        })}
        {points.length > 1 && <polygon points={area} className="chart-area" />}
        {points.length > 1 && <polyline points={line} className="chart-line" />}
        {points.map((point, index) => <circle key={rows[index].label} cx={point.x} cy={point.y} r="4" className="chart-dot"><title>{rows[index].label}: {rows[index].value} sessions</title></circle>)}
      </svg>
      <div className="chart-axis-labels"><span>{rows[0]?.label ?? ""}</span><span>{rows[Math.floor(rows.length / 2)]?.label ?? ""}</span><span>{rows[rows.length - 1]?.label ?? ""}</span></div>
    </div>
  );
}

function Breakdown({ title, rows, empty }: { title: string; rows: { label: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <section className="analytics-panel breakdown-panel">
      <div className="section-heading"><h2>{title}</h2></div>
      {rows.length === 0 ? <p className="muted analytics-empty">{empty}</p> : <div className="breakdown-list">{rows.map((row) => (
        <div className="breakdown-row" key={row.label}>
          <div className="breakdown-label"><span>{row.label}</span><strong>{row.value.toLocaleString("en-US")}</strong></div>
          <div className="breakdown-track"><span style={{ width: `${Math.max(3, (row.value / max) * 100)}%` }} /></div>
        </div>
      ))}</div>}
    </section>
  );
}

export default async function AnalyticsPage({ searchParams }: AnalyticsProps) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membershipData, error: membershipError } = await supabase.from("tenant_members").select("tenant_id").eq("user_id", user.id);
  const tenantIds = [...new Set((membershipData ?? []).map((item) => item.tenant_id))];
  let tenants: Tenant[] = [];
  if (tenantIds.length) {
    const { data } = await supabase.from("tenants").select("id,name,created_at").in("id", tenantIds).order("created_at", { ascending: true });
    tenants = (data ?? []) as Tenant[];
  }

  if (!tenants.length) {
    return <main className="dashboard"><AppNavigation email={user.email ?? ""} activePath="/analytics" /><section className="content"><p className="eyebrow">PHASE 4 · ANALYTICS</p><h1>{translate(locale,"analyticsTitle")}</h1><p className="notice error">{membershipError?.message ?? "No workspace is connected to this account yet."}</p><Link className="action-link" href="/">Return to dashboard ↗</Link></section></main>;
  }

  const selectedTenant = tenants.find((tenant) => tenant.id === params.workspace) ?? tenants[0];
  const tenantId = selectedTenant.id;
  const since = new Date();
  since.setDate(since.getDate() - 13);
  since.setHours(0, 0, 0, 0);
  const sinceIso = since.toISOString();

  const [visitorResult, sessionCountResult, eventCountResult, leadResult, conversionResult, sessionRowsResult, eventRowsResult, storeResult, shopifyOrderResult] = await Promise.all([
    supabase.from("visitors").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("events").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("leads").select("id,status,created_at", { count: "exact" }).eq("tenant_id", tenantId).order("created_at", { ascending: false }).range(0, 999),
    supabase.from("conversions").select("id,value,currency", { count: "exact" }).eq("tenant_id", tenantId).order("converted_at", { ascending: false }).range(0, 999),
    supabase.from("sessions").select("id,started_at,active_duration_seconds,source,medium,campaign,landing_page").eq("tenant_id", tenantId).gte("started_at", sinceIso).order("started_at", { ascending: true }).limit(2000),
    supabase.from("events").select("id,event_type,page_path,occurred_at").eq("tenant_id", tenantId).gte("occurred_at", sinceIso).order("occurred_at", { ascending: false }).limit(2000),
    supabase.from("stores").select("id,name,domain").eq("tenant_id", tenantId).eq("platform", "website"),
    supabase.from("shopify_orders").select("id,total_amount,currency,financial_status", { count: "exact" }).eq("tenant_id", tenantId).order("created_at_shopify", { ascending: false }).range(0, 999)
  ]);

  const sessions = (sessionRowsResult.data ?? []) as SessionRow[];
  const events = (eventRowsResult.data ?? []) as EventRow[];
  const leads = (leadResult.data ?? []) as LeadRow[];
  const conversions = [...(conversionResult.data ?? [])];
  const stores = (storeResult.data ?? []) as StoreRow[];
  const shopifyOrders = [...(shopifyOrderResult.data ?? [])] as ShopifyOrderRow[];

  // Supabase's default API row limit can truncate large workspaces. Page through
  // all CRM and conversion rows so pipeline and revenue figures remain accurate.
  let leadPageFrom = 1000;
  let conversionPageFrom = 1000;
  let pagedQueryError: { message: string } | null = null;
  while (leads.length >= leadPageFrom) {
    const { data, error } = await supabase.from("leads")
      .select("id,status,created_at").eq("tenant_id", tenantId)
      .order("created_at", { ascending: false }).range(leadPageFrom, leadPageFrom + 999);
    if (error) { pagedQueryError = error; break; }
    const page = (data ?? []) as LeadRow[];
    leads.push(...page);
    if (page.length < 1000) break;
    leadPageFrom += 1000;
  }
  while (!pagedQueryError && conversions.length >= conversionPageFrom) {
    const { data, error } = await supabase.from("conversions")
      .select("id,value,currency").eq("tenant_id", tenantId)
      .order("converted_at", { ascending: false }).range(conversionPageFrom, conversionPageFrom + 999);
    if (error) { pagedQueryError = error; break; }
    const page = data ?? [];
    conversions.push(...page);
    if (page.length < 1000) break;
    conversionPageFrom += 1000;
  }

  let shopifyPageFrom = 1000;
  while (!pagedQueryError && shopifyOrders.length >= shopifyPageFrom) {
    const { data, error } = await supabase.from("shopify_orders")
      .select("id,total_amount,currency,financial_status").eq("tenant_id", tenantId)
      .order("created_at_shopify", { ascending: false }).range(shopifyPageFrom, shopifyPageFrom + 999);
    if (error) { pagedQueryError = error; break; }
    const page = (data ?? []) as ShopifyOrderRow[];
    shopifyOrders.push(...page);
    if (page.length < 1000) break;
    shopifyPageFrom += 1000;
  }

  // Page through the full 14-day traffic sample instead of silently truncating
  // engagement metrics and trend charts at the API's 2,000-row request limit.
  let sessionPageFrom = 2000;
  while (!pagedQueryError && sessions.length >= sessionPageFrom) {
    const { data, error } = await supabase.from("sessions")
      .select("id,started_at,active_duration_seconds,source,medium,campaign,landing_page")
      .eq("tenant_id", tenantId).gte("started_at", sinceIso)
      .order("started_at", { ascending: true })
      .range(sessionPageFrom, sessionPageFrom + 1999);
    if (error) { pagedQueryError = error; break; }
    const page = (data ?? []) as SessionRow[];
    sessions.push(...page);
    if (page.length < 2000) break;
    sessionPageFrom += 2000;
  }
  let eventPageFrom = 2000;
  while (!pagedQueryError && events.length >= eventPageFrom) {
    const { data, error } = await supabase.from("events")
      .select("id,event_type,page_path,occurred_at").eq("tenant_id", tenantId)
      .gte("occurred_at", sinceIso).order("occurred_at", { ascending: false })
      .range(eventPageFrom, eventPageFrom + 1999);
    if (error) { pagedQueryError = error; break; }
    const page = (data ?? []) as EventRow[];
    events.push(...page);
    if (page.length < 2000) break;
    eventPageFrom += 2000;
  }

  const queryError = visitorResult.error ?? sessionCountResult.error ?? eventCountResult.error ?? leadResult.error ?? conversionResult.error ?? sessionRowsResult.error ?? eventRowsResult.error ?? storeResult.error ?? shopifyOrderResult.error ?? pagedQueryError;
  const sessionTotal = sessionCountResult.count ?? 0;
  const leadTotal = leadResult.count ?? leads.length;
  const conversionTotal = conversionResult.count ?? conversions.length;
  const shopifyOrderTotal = shopifyOrderResult.count ?? shopifyOrders.length;
  const averageActiveSeconds = sessions.length
    ? Math.round(sessions.reduce((total, session) => total + (session.active_duration_seconds ?? 0), 0) / sessions.length)
    : 0;
  const averageActiveTime = sessions.length
    ? averageActiveSeconds >= 60
      ? `${Math.floor(averageActiveSeconds / 60)}m ${averageActiveSeconds % 60}s`
      : `${averageActiveSeconds}s`
    : "—";
  const revenueByCurrency = new Map<string, number>();
  for (const conversion of conversions) {
    if (conversion.value !== null) {
      const currency = (conversion.currency || "EUR").trim();
      revenueByCurrency.set(currency, (revenueByCurrency.get(currency) ?? 0) + Number(conversion.value));
    }
  }
  const revenueSummary = revenueByCurrency.size === 0 ? "—" : [...revenueByCurrency.entries()].map(([currency, amount]) => new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount)).join(" · ");
  const shopifyPaidByCurrency = new Map<string, number>();
  for (const order of shopifyOrders) {
    if (order.financial_status === "PAID") {
      const currency = (order.currency || "EUR").trim();
      shopifyPaidByCurrency.set(currency, (shopifyPaidByCurrency.get(currency) ?? 0) + Number(order.total_amount));
    }
  }
  const shopifyPaidSummary = shopifyPaidByCurrency.size === 0 ? "—" : [...shopifyPaidByCurrency.entries()].map(([currency, amount]) => new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 0 }).format(amount)).join(" · ");
  const dailyMap = new Map<string, number>();
  for (let i = 0; i < 14; i++) {
    const date = new Date(since);
    date.setDate(since.getDate() + i);
    dailyMap.set(date.toISOString().slice(0, 10), 0);
  }
  for (const session of sessions) {
    const key = new Date(session.started_at).toISOString().slice(0, 10);
    if (dailyMap.has(key)) dailyMap.set(key, (dailyMap.get(key) ?? 0) + 1);
  }
  const trendRows = [...dailyMap.entries()].map(([key, value]) => ({ label: new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`)), value }));
  const sourceMap = new Map<string, number>();
  for (const session of sessions) {
    const source = session.source?.trim() || "Direct / unknown";
    sourceMap.set(source, (sourceMap.get(source) ?? 0) + 1);
  }
  const sourceRows = [...sourceMap.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  const pageMap = new Map<string, number>();
  for (const event of events) {
    if (event.event_type === "page_view") {
      const path = event.page_path || "(unknown page)";
      pageMap.set(path, (pageMap.get(path) ?? 0) + 1);
    }
  }
  const pageRows = [...pageMap.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  const eventMap = new Map<string, number>();
  for (const event of events) eventMap.set(event.event_type, (eventMap.get(event.event_type) ?? 0) + 1);
  const trackedClicks = events.filter((event) => event.event_type === "click").length;
  const clickEngagementRate = sessions.length > 0
    ? `${((trackedClicks / sessions.length) * 100).toFixed(1)}%`
    : "—";
  const eventRows = [...eventMap.entries()].map(([label, value]) => ({ label: label.replaceAll("_", " "), value })).sort((a, b) => b.value - a.value);
  const leadStatuses = ["new", "contacted", "qualified", "won", "lost"].map((status) => ({ label: status[0].toUpperCase() + status.slice(1), value: leads.filter((lead) => lead.status === status).length })).filter((row) => row.value > 0);
  const recentEvents = events.slice(0, 12);
  const conversionRate = sessionTotal > 0 ? `${((conversionTotal / sessionTotal) * 100).toFixed(1)}%` : "—";
  const formatDate = (value: string) => new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin" }).format(new Date(value));

  // Transparent observations from recorded data only; never presented as forecasts.
  const performanceSignals: { title: string; detail: string; tone: "neutral" | "attention" }[] = [];
  if (sessionTotal === 0) {
    performanceSignals.push({
      title: "Tracking data not available yet",
      detail: "No sessions have been recorded. Ask your technical team to verify the website integration, visitor-consent flow, and workspace tracking settings.",
      tone: "attention"
    });
  } else {
    if (sourceRows.length > 0) {
      const leadingSource = sourceRows[0];
      const share = Math.round((leadingSource.value / Math.max(1, sessions.length)) * 100);
      if (share >= 60) {
        performanceSignals.push({
          title: "Traffic is concentrated in one source",
          detail: `${leadingSource.label} accounts for about ${share}% of sessions in the displayed 14-day sample. Review channel diversification before increasing spend.`,
          tone: "neutral"
        });
      }
    }
    const openLeads = leads.filter((lead) => lead.status === "new" || lead.status === "contacted").length;
    if (openLeads > 0) {
      performanceSignals.push({
        title: "Leads may need follow-up",
        detail: `${openLeads.toLocaleString("en-US")} leads are currently marked New or Contacted. Review the CRM queue and update statuses after each follow-up.`,
        tone: "attention"
      });
    }
    if (trackedClicks === 0) {
      performanceSignals.push({
        title: "No engagement clicks recorded",
        detail: "No consented CTA or outbound-link click events were recorded in the displayed 14-day sample. Add the LeadScope tracker to key pages and mark important calls to action with data-leadscope-track.",
        tone: "attention"
      });
    }
    if (conversionTotal === 0) {
      performanceSignals.push({
        title: "No conversions recorded",
        detail: "Sessions exist, but no conversion records are available. Confirm that your team records won outcomes or that your conversion integration is connected.",
        tone: "attention"
      });
    }
    if (averageActiveSeconds > 0 && averageActiveSeconds < 10 && sessions.length >= 5) {
      performanceSignals.push({
        title: "Short average active time",
        detail: `Average active time is ${averageActiveSeconds} seconds across the available 14-day session sample. Check landing-page relevance and ask your technical team to verify tracking coverage across the site.`,
        tone: "neutral"
      });
    }
  }
  if (performanceSignals.length === 0) {
    performanceSignals.push({
      title: "No material signal detected",
      detail: "The current sample does not meet the dashboard's simple signal thresholds. Continue collecting consented data; these indicators are descriptive, not predictive.",
      tone: "neutral"
    });
  }

  return (
    <main className="dashboard">
      <AppNavigation email={user.email ?? ""} activePath="/analytics" />
      <section className="content">
        <p className="eyebrow">PHASE 4 · ANALYTICS</p>
        <h1>{translate(locale,"analyticsTitle")}</h1>
        <p className="muted">Real recorded activity for the selected workspace. Trend and breakdown charts cover the last 14 days.</p>
        <form method="get" className="workspace-filter"><label htmlFor="workspace">{translate(locale,"workspace")}</label><select id="workspace" name="workspace" defaultValue={tenantId}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select><button className="ghost-button" type="submit">{translate(locale,"viewWorkspace")}</button></form>
        {queryError && <p className="notice error">Some analytics data could not be loaded: {queryError.message}</p>}
        <div className="metrics-grid">
          <Metric label={translate(locale,"visitors")} value={visitorResult.count ?? 0} note="All-time consented anonymous visitors" />
          <Metric label={translate(locale,"sessions")} value={sessionTotal} note="All-time recorded visits" />
          <Metric label={translate(locale,"avgActive")} value={averageActiveTime} note="Per session · last 14 days" />
          <Metric label={translate(locale,"events")} value={eventCountResult.count ?? 0} note="All-time recorded website events" />
          <Metric label="Tracked engagement clicks" value={trackedClicks} note="Last 14 days · consented CTA and outbound-link clicks" />
          <Metric label="Clicks per session" value={clickEngagementRate} note="Last 14 days · clicks divided by recorded sessions; not a unique-user rate" />
          <Metric label={translate(locale,"leads")} value={leadTotal} note="All-time saved business enquiries" />
          <Metric label={translate(locale,"conversions")} value={conversionTotal} note="Recorded business outcomes" />
          <Metric label={translate(locale,"shopifyOrders")} value={shopifyOrderTotal} note="Orders imported from connected stores" />
          <Metric label={translate(locale,"conversionsPerSessions")} value={conversionRate} note="Recorded conversions divided by all-time sessions; not unique-converter rate" />
          <Metric label={translate(locale,"recordedRevenue")} value={revenueSummary} note="CRM conversion values; currencies shown separately" />
          <Metric label={translate(locale,"paidShopifyValue")} value={shopifyPaidSummary} note="Gross totals of orders with PAID status; currencies shown separately" />
        </div>
        <section className="analytics-panel">
          <div className="section-heading"><h2>{translate(locale,"performanceSignals")}</h2><span className="count-pill">Rule-based · 14 days + CRM</span></div>
          <p className="muted">Transparent observations from recorded data. These are not AI-generated forecasts, causal conclusions, or financial advice.</p>
          <div className="signal-list">
            {performanceSignals.map((signal) => (
              <article className={signal.tone === "attention" ? "signal-card signal-attention" : "signal-card"} key={signal.title}>
                <strong>{signal.title}</strong>
                <p className="muted">{signal.detail}</p>
              </article>
            ))}
          </div>
        </section>
        <AiInsights workspaceId={tenantId} initialLocale={locale} configured={Boolean(getRuntimeSecret("OPENAI_API_KEY") && getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY"))} />
        <section className="analytics-panel">
          <div className="section-heading"><h2>{translate(locale,"trafficTrend")}</h2><span className="count-pill">Last 14 days</span></div>
          <div className="chart-panel"><div className="chart-summary"><strong>{sessions.length.toLocaleString("en-US")}</strong><span>sessions in the displayed period</span></div>{sessions.length ? <TrendChart rows={trendRows} /> : <p className="muted analytics-empty">No sessions recorded in this period yet. Once the tracker receives consented website visits, the trend will appear here.</p>}</div>
        </section>
        <div className="analytics-two-column">
          <Breakdown title="Traffic sources" rows={sourceRows} empty="No source attribution recorded yet. UTM-tagged visits will be grouped here; untagged visits appear as Direct / unknown." />
          <Breakdown title="Top pages" rows={pageRows} empty="No page views recorded in the last 14 days." />
        </div>
        <div className="analytics-two-column">
          <Breakdown title="Event mix · 14 days" rows={eventRows} empty="No events recorded in the last 14 days." />
          <Breakdown title="Lead pipeline" rows={leadStatuses} empty="No leads have been saved in this workspace yet." />
        </div>
        <section className="analytics-panel">
          <div className="section-heading"><h2>{translate(locale,"recentActivity")}</h2><span className="count-pill">{recentEvents.length} latest</span></div>
          {recentEvents.length === 0 ? <div className="empty-state"><h3>No activity recorded yet</h3><p className="muted">This will populate after your technical team verifies the website integration, visitor-consent flow, and workspace tracking settings.</p><Link className="action-link" href="/sources">Configure website tracking ↗</Link></div> : <div className="activity-list">{recentEvents.map((event) => <article className="activity-row" key={event.id}><span className="activity-type">{event.event_type.replaceAll("_", " ")}</span><span className="activity-path">{event.page_path ?? "—"}</span><time>{formatDate(event.occurred_at)}</time></article>)}</div>}
        </section>
        <section className="analytics-panel"><div className="section-heading"><h2>{translate(locale,"connectedWebsites")}</h2><span className="count-pill">{stores.length}</span></div>{stores.length === 0 ? <p className="muted">No websites registered in this workspace.</p> : <div className="activity-list">{stores.map((store) => <article className="activity-row" key={store.id}><strong>{store.name}</strong><span className="activity-path">{store.domain ?? "Domain not set"}</span></article>)}</div>}</section>
      </section>
    </main>
  );
}
