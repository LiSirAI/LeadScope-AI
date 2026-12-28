import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createWebsiteStore, setWebsiteTracking, signOut } from "@/app/actions";

type Membership = { tenant_id: string; role: string };
type Tenant = { id: string; name: string; created_at: string };
type WebsiteStore = {
  id: string;
  tenant_id: string;
  platform: string;
  name: string;
  domain: string | null;
  public_key: string;
  tracking_enabled: boolean;
  consent_required: boolean;
  created_at: string;
};

type SourcesProps = {
  searchParams: Promise<{ error?: string; created?: string; updated?: string }>;
};

export default async function WebsiteSources({ searchParams }: SourcesProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: membershipData, error: membershipError } = await supabase
    .from("tenant_members")
    .select("tenant_id,role")
    .eq("user_id", user.id);

  const memberships = (membershipData ?? []) as Membership[];
  const tenantIds = [...new Set(memberships.map((item) => item.tenant_id))];

  let tenants: Tenant[] = [];
  let stores: WebsiteStore[] = [];
  let tenantError: string | null = null;
  let storeError: string | null = null;

  if (tenantIds.length > 0) {
    const { data: tenantData, error: tenantQueryError } = await supabase
      .from("tenants")
      .select("id,name,created_at")
      .in("id", tenantIds)
      .order("created_at", { ascending: true });

    const rawTenants = (tenantData ?? []) as Tenant[];
    const nameCounts = new Map<string, number>();
    for (const tenant of rawTenants) {
      const key = tenant.name.trim().toLocaleLowerCase();
      nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
    }
    tenants = rawTenants.map((tenant) => {
      const duplicateName = (nameCounts.get(tenant.name.trim().toLocaleLowerCase()) ?? 0) > 1;
      return { ...tenant, name: duplicateName ? tenant.name + ' · ' + tenant.id.slice(0, 6) : tenant.name };
    });
    tenantError = tenantQueryError?.message ?? null;

    const { data: storeData, error: storeQueryError } = await supabase
      .from("stores")
      .select("id,tenant_id,platform,name,domain,public_key,tracking_enabled,consent_required,created_at")
      .in("tenant_id", tenantIds)
      .eq("platform", "website")
      .order("created_at", { ascending: false });

    stores = (storeData ?? []) as WebsiteStore[];
    storeError = storeQueryError?.message ?? null;
  }

  return (
    <main className="dashboard">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">⌘</span>
          <strong>LeadScope <i>AI</i></strong>
        </div>
        <div className="user-area">
          <Link href="/">Dashboard</Link>
          <Link href="/analytics">Analytics</Link>
          <span>{user.email}</span>
          <form action={signOut}>
            <button className="ghost-button">Sign out</button>
          </form>
        </div>
      </header>

      <section className="content">
        <p className="eyebrow">PHASE 3 · DATA SOURCES</p>
        <h1>Website sources</h1>
        <p className="muted">
          Register a website, then use its tracking code and tracking switch below. Adding a website does not start collection automatically.
        </p>
        <section className="setup-card tracking-overview">
          <h2>Tracking installation &amp; controls</h2>
          <p className="muted">After a website is registered, its card below displays the installation snippet, consent requirements, current tracking status, and Enable/Disable control.</p>
          <nav className="tracking-overview-steps" aria-label="Website tracking setup steps"><Link className="tracking-step-link" href="#add-website">1. Add website <span>↓</span></Link><Link className="tracking-step-link" href="#install-code">2. Copy install code <span>↓</span></Link><Link className="tracking-step-link" href="#connect-consent">3. Connect consent <span>↓</span></Link><Link className="tracking-step-link" href="#tracking-control">4. Enable tracking <span>↓</span></Link></nav>
        </section>

        {(membershipError || tenantError || storeError) && (
          <p className="notice error">Data loading error: {membershipError?.message ?? tenantError ?? storeError}</p>
        )}
        {params.error && <p className="notice error">{params.error}</p>}
        {params.created && (
          <p className="notice success">Website source created successfully.</p>
        )}
        {params.updated && (
          <p className="notice success">Tracking {params.updated}.</p>
        )}

        {tenants.length === 0 ? (
          <section className="setup-card">
            <h2>No workspace found</h2>
            <p className="muted">Create or join a workspace before adding a website.</p>
            <Link className="action-link" href="/">Return to dashboard ↗</Link>
          </section>
        ) : (
          <section className="setup-card" id="add-website">
            <h2>Add a website</h2>
            <p className="muted">
              Enter the website name and domain, for example example.com.
            </p>
            <form action={createWebsiteStore} className="form">
              <label>
                Workspace
                <select name="tenant_id" required defaultValue={tenants[0]?.id}>
                  {tenants.map((tenant) => (
                    <option key={tenant.id} value={tenant.id}>{tenant.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Website name
                <input name="name" required minLength={2} maxLength={100}
                  placeholder="e.g. Main company website" />
              </label>
              <label>
                Website domain
                <input name="domain" required maxLength={255}
                  placeholder="example.com" />
              </label>
              <button className="primary">Add website ↗</button>
            </form>
          </section>
        )}

        <section className="source-section">
          <div className="section-heading">
            <h2>Registered websites</h2>
            <span className="count-pill">{stores.length}</span>
          </div>

          {stores.length === 0 ? (
            <div className="empty-state" id="install-code">
              <h3>No registered website to configure</h3>
              <p className="muted" id="connect-consent">First add a website above. Once saved, its tracking installation code and tracking on/off switch will appear here automatically.</p>
              <p className="muted" id="tracking-control">After adding a website, its tracking controls will appear here. Tracking stays OFF until you enable it.</p>
            </div>
          ) : (
            <div className="source-grid">
              {stores.map((store, index) => (
                <article className="source-card" key={store.id}>
                  <div className="source-card-top">
                    <div>
                      <p className="eyebrow">WEBSITE SOURCE</p>
                      <h3>{store.name}</h3>
                      <p className="muted">{store.domain ?? "No domain"}</p>
                    </div>
                    <span className={store.tracking_enabled ? "status-pill active" : "status-pill"}>
                      {store.tracking_enabled ? "Tracking active" : "Tracking off"}
                    </span>
                  </div>
                  <div className="source-details">
                    <span>Consent required</span>
                    <strong>{store.consent_required ? "Yes" : "No"}</strong>
                  </div>
                  <div className="source-details">
                    <span>Public source ID</span>
                    <code>{store.public_key}</code>
                  </div>
                  <div className="tracking-install" id={index === 0 ? "install-code" : undefined}>
                    <strong>1 · INSTALL CODE</strong>
                    <pre>{`<script src="https://leadscopeai.netlify.app/leadscope.js" data-site-key="${store.public_key}"></script>`}</pre>
                    <p className="fineprint" id={index === 0 ? "connect-consent" : undefined}>
                      After your cookie/analytics banner records a visitor&apos;s choice, dispatch
                      <code> leadscope:consent </code> with <code>{'{ granted: true }'}</code>
                      when accepted, or <code>{'{ granted: false }'}</code> when declined.
                      The script does not read or write visitor storage before consent.
                    </p>
                  </div>
                  <div className="tracking-control-panel" id={index === 0 ? "tracking-control" : undefined}><strong>2 · TRACKING CONTROL</strong><p className="fineprint">Current status: {store.tracking_enabled ? "ON" : "OFF"} · Consent required: {store.consent_required ? "YES" : "NO"}</p>
                  <form action={setWebsiteTracking} className="tracking-toggle">
                    <input type="hidden" name="store_id" value={store.id} />
                    <input type="hidden" name="enabled" value={store.tracking_enabled ? "false" : "true"} />
                    <button className={store.tracking_enabled ? "ghost-button" : "primary"} type="submit">
                      {store.tracking_enabled ? "Disable tracking" : "Enable tracking"}
                    </button>
                  </form></div>
                  <p className="fineprint">
                    Only enable tracking after the consent event is correctly connected on your website.
                    Do not collect insurance application details, health information, payment data, or other sensitive personal data.
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="privacy-note">
          <strong>Privacy and safety</strong>
          <p className="muted">
            Do not install a tracking script yet. Before collecting visitor events,
            LeadScope AI must validate the website origin, enforce consent choices,
            limit abusive requests, and provide data retention and deletion controls.
          </p>
        </div>
      </section>
    </main>
  );
}
