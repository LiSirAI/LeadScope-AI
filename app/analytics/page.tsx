import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { signOut } from "@/app/actions";

type Tenant = { id: string; name: string; created_at: string };
type EventRow = {
  id: string;
  event_type: string;
  page_path: string | null;
  occurred_at: string;
};

type AnalyticsProps = {
  searchParams: Promise<{ workspace?: string }>;
};

function Metric({ label, value, note }: { label: string; value: number; note: string }) {
  return (
    <article className="metric-card">
      <span className="metric-label">{label}</span>
      <strong className="metric-value">{value.toLocaleString("en-US")}</strong>
      <span className="metric-note">{note}</span>
    </article>
  );
}

export default async function AnalyticsPage({ searchParams }: AnalyticsProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membershipData, error: membershipError } = await supabase
    .from("tenant_members")
    .select("tenant_id")
    .eq("user_id", user.id);

  const tenantIds = [...new Set((membershipData ?? []).map((item) => item.tenant_id))];
  let tenants: Tenant[] = [];

  if (tenantIds.length) {
    const { data } = await supabase
      .from("tenants")
      .select("id,name,created_at")
      .in("id", tenantIds)
      .order("created_at", { ascending: true });
    tenants = (data ?? []) as Tenant[];
  }

  if (!tenants.length) {
    return (
      <main className="dashboard">
        <header className="topbar">
          <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
          <div className="user-area"><Link href="/">Dashboard</Link><form action={signOut}><button className="ghost-button">Sign out</button></form></div>
        </header>
        <section className="content">
          <p className="eyebrow">PHASE 4 · ANALYTICS</p>
          <h1>Analytics overview</h1>
          <p className="notice error">{membershipError?.message ?? "No workspace is connected to this account yet."}</p>
          <Link className="action-link" href="/">Return to dashboard ↗</Link>
        </section>
      </main>
    );
  }

  const selectedTenant = tenants.find((tenant) => tenant.id === params.workspace) ?? tenants[0];
  const tenantId = selectedTenant.id;

  const [visitorResult, sessionResult, eventResult, leadResult, conversionResult, recentResult, storeResult] = await Promise.all([
    supabase.from("visitors").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("events").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("conversions").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("events").select("id,event_type,page_path,occurred_at").eq("tenant_id", tenantId).order("occurred_at", { ascending: false }).limit(10),
    supabase.from("stores").select("id,name,domain").eq("tenant_id", tenantId).eq("platform", "website")
  ]);

  const queryError = visitorResult.error ?? sessionResult.error ?? eventResult.error ??
    leadResult.error ?? conversionResult.error ?? recentResult.error ?? storeResult.error;

  const recentEvents = (recentResult.data ?? []) as EventRow[];
  const websiteCount = storeResult.data?.length ?? 0;
  const formatDate = (value: string) => new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Berlin"
  }).format(new Date(value));

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
        <div className="user-area">
          <Link href="/">Dashboard</Link>
          <Link href="/sources">Website sources</Link>
          <span>{user.email}</span>
          <form action={signOut}><button className="ghost-button">Sign out</button></form>
        </div>
      </header>

      <section className="content">
        <p className="eyebrow">PHASE 4 · ANALYTICS</p>
        <h1>Analytics overview</h1>
        <p className="muted">A live summary of consented website activity, sessions, leads and recorded conversions.</p>

        <form method="get" className="workspace-filter">
          <label htmlFor="workspace">Workspace</label>
          <select id="workspace" name="workspace" defaultValue={tenantId}>
            {tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
          </select>
          <button className="ghost-button" type="submit">View workspace</button>
        </form>

        {queryError && <p className="notice error">Some analytics data could not be loaded: {queryError.message}</p>}

        <div className="metrics-grid">
          <Metric label="Visitors" value={visitorResult.count ?? 0} note="Consented anonymous visitors" />
          <Metric label="Sessions" value={sessionResult.count ?? 0} note="Recorded website visits" />
          <Metric label="Events" value={eventResult.count ?? 0} note="Page views and tracked clicks" />
          <Metric label="Leads" value={leadResult.count ?? 0} note="Saved business enquiries" />
          <Metric label="Conversions" value={conversionResult.count ?? 0} note="Recorded business outcomes" />
          <Metric label="Websites" value={websiteCount} note="Registered website sources" />
        </div>

        <section className="analytics-panel">
          <div className="section-heading"><h2>Recent activity</h2><span className="count-pill">{recentEvents.length} latest</span></div>
          {recentEvents.length === 0 ? (
            <div className="empty-state">
              <h3>No activity recorded yet</h3>
              <p className="muted">This is expected until a website is registered, the tracking code is installed, valid visitor consent is connected, and tracking is enabled.</p>
              <Link className="action-link" href="/sources">Configure website tracking ↗</Link>
            </div>
          ) : (
            <div className="activity-list">
              {recentEvents.map((event) => (
                <article className="activity-row" key={event.id}>
                  <span className="activity-type">{event.event_type.replaceAll("_", " ")}</span>
                  <span className="activity-path">{event.page_path ?? "—"}</span>
                  <time>{formatDate(event.occurred_at)}</time>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="analytics-panel">
          <div className="section-heading"><h2>Connected websites</h2><span className="count-pill">{websiteCount}</span></div>
          {websiteCount === 0 ? <p className="muted">No websites registered in this workspace.</p> : (
            <div className="activity-list">
              {(storeResult.data ?? []).map((store) => (
                <article className="activity-row" key={store.id}>
                  <strong>{store.name}</strong><span className="activity-path">{store.domain ?? "Domain not set"}</span>
                </article>
              ))}
            </div>
          )}
        </section>
      </section>
    </main>
  );
}
