import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { eraseVisitorData, setStoreAnalyticsRetention, signOut } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

type Store = { id: string; tenant_id: string; name: string; domain: string | null; analytics_retention_days: number };
type Visitor = { id: string; store_id: string; anonymous_id: string; consent_status: string; last_seen_at: string };

export default async function PrivacyPage({
  searchParams
}: {
  searchParams: Promise<{ error?: string; retention_updated?: string; visitor_erased?: string; workspace?: string }>
}) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: memberships } = await supabase.from("tenant_members").select("tenant_id,role").eq("user_id", user.id);
  const adminMemberships = (memberships ?? []).filter((item) => item.role === "owner" || item.role === "admin");
  if (!adminMemberships.length) {
    return <main className="dashboard"><section className="content"><h1>{translate(locale,"privacyTitle")}</h1><p className="muted">Only workspace owners and admins can view visitor records or manage retention and erasure.</p><Link href="/">Return to dashboard</Link></section></main>;
  }

  const tenantIds = [...new Set(adminMemberships.map((item) => item.tenant_id))];
  const tenantId = tenantIds.includes(params.workspace ?? "") ? params.workspace! : tenantIds[0];
  const { data: storeRows, error: storeError } = await supabase
    .from("stores")
    .select("id,tenant_id,name,domain,analytics_retention_days")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false });
  const stores = (storeRows ?? []) as Store[];
  const { data: visitorRows, error: visitorError } = await supabase
    .from("visitors")
    .select("id,store_id,anonymous_id,consent_status,last_seen_at")
    .eq("tenant_id", tenantId)
    .order("last_seen_at", { ascending: false })
    .limit(100);
  const visitors = (visitorRows ?? []) as Visitor[];
  const storeName = (storeId: string) => stores.find((store) => store.id === storeId)?.name ?? "Website";

  return <main className="dashboard">
    <header className="topbar">
      <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
      <div className="user-area"><Link href="/">{translate(locale,"dashboard")}</Link><Link href="/sources">{translate(locale,"sources")}</Link><Link href="/analytics">{translate(locale,"analytics")}</Link><Link href="/leads">{translate(locale,"leads")}</Link><Link href="/team">{translate(locale,"team")}</Link><Link href="/billing">{translate(locale,"billing")}</Link><span>{user.email}</span><form action={signOut}><button className="ghost-button">{translate(locale,"signOut")}</button></form></div>
    </header>
    <section className="content">
      <p className="eyebrow">PRIVACY · DATA GOVERNANCE</p>
      <h1>{translate(locale,"privacyTitle")}</h1>
      <p className="muted">Configure analytics retention and erase pseudonymous visitor records or CRM personal data. These controls support your privacy process; they do not by themselves certify legal compliance.</p>
      {params.error && <p className="notice error">{params.error}</p>}
      {params.retention_updated && <p className="notice success">Retention setting updated.</p>}
      {params.visitor_erased && <p className="notice success">Visitor history erased.</p>}
      {storeError && <p className="notice error">Could not load website retention settings: {storeError.message}. Check the Supabase connection and workspace permissions.</p>}
      <section className="source-section">
        <div className="section-heading"><h2>{translate(locale,"analyticsRetention")}</h2><span className="count-pill">{stores.length} websites</span></div>
        <p className="fineprint">Default retention is 180 days. Choose 30–730 days for each website. Expired events, sessions and visitor identifiers are removed only when the scheduled purge function runs.</p>
        {stores.map((store) => <article className="setup-card" key={store.id}>
          <div className="section-heading"><div><h3>{store.name}</h3><p className="muted">{store.domain ?? "No domain"}</p></div><span className="status-pill">{store.analytics_retention_days} days</span></div>
          <form action={setStoreAnalyticsRetention} className="tracking-toggle">
            <input type="hidden" name="store_id" value={store.id}/>
            <label>{translate(locale,"analyticsRetention")}<select name="retention_days" defaultValue={String(store.analytics_retention_days)}><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days</option><option value="180">180 days</option><option value="365">365 days</option><option value="730">730 days</option></select></label>
            <button className="ghost-button">{translate(locale,"saveRetention")}</button>
          </form>
        </article>)}
      </section>
      <section className="source-section">
        <div className="section-heading"><h2>{translate(locale,"visitorData")}</h2><span className="count-pill">Latest {visitors.length} · max 100</span></div>
        <p className="fineprint">Erasing a visitor deletes that visitor record and cascades to its sessions and events. When a visitor withdraws tracking consent through your connected cookie banner, the tracker also sends a session-verified server-side deletion request; if the browser is offline, the configured retention schedule remains the fallback. Any CRM lead remains, but its visitor/session links are cleared. Contact consent is separate, so erase lead personal data separately from Leads &amp; CRM.</p>
        {visitorError && <p className="notice error">Could not load visitor records: {visitorError.message}</p>}
        {!visitors.length ? <div className="empty-state"><p className="muted">No visitor records found for this workspace.</p></div> :
          <div className="lead-list">{visitors.map((visitor) => <article className="setup-card" key={visitor.id}>
            <div className="section-heading"><div><h3>{storeName(visitor.store_id)}</h3><p className="muted">Visitor ID: <code>{visitor.anonymous_id}</code></p></div><span className="status-pill">{visitor.consent_status}</span></div>
            <p className="fineprint">Last seen: {new Date(visitor.last_seen_at).toLocaleString("en-GB")}</p>
            <form action={eraseVisitorData} className="tracking-toggle">
              <input type="hidden" name="store_id" value={visitor.store_id}/>
              <input type="hidden" name="visitor_id" value={visitor.id}/>
              <label className="fineprint"><input type="checkbox" name="confirm" value="erase" required/> Confirm permanent erasure of this visitor history.</label>
              <button className="ghost-button" type="submit">{translate(locale,"eraseVisitorData")}</button>
            </form>
          </article>)}</div>}
      </section>
      <section className="privacy-note">
        <strong>Important</strong>
        <p className="muted">Supabase Cron is configured to run <code>public.purge_expired_analytics_data()</code> every day at 03:15 UTC. It removes expired events, sessions, visitor records and old rate-limit entries according to each website’s retention setting. Individual runs can be checked under Supabase Integrations → Cron. CRM lead erasure is restricted to workspace owners/admins and preserves non-identifying conversion totals.</p>
      </section>
    </section>
  </main>;
}
