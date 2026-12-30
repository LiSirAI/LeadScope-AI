import { redirect } from "next/navigation";
import Link from "next/link";
import AppNavigation from "@/app/app-navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createWebsiteStore, setWebsiteTracking } from "@/app/actions";
import ShopifySync from "@/app/sources/shopify-sync";
import ShopifyBillingActions from "@/app/sources/shopify-billing";
import { getLocale, translate } from "@/lib/i18n";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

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
  searchParams: Promise<{ error?: string; created?: string; updated?: string; shopify?: string; webhooks?: string; shopify_billing?: string }>;
};

export default async function WebsiteSources({ searchParams }: SourcesProps) {
  const params = await searchParams;
  const locale = await getLocale();
  const shopifyConfigured = Boolean(
    getRuntimeSecret("SHOPIFY_API_KEY") &&
    getRuntimeSecret("SHOPIFY_API_SECRET") &&
    getRuntimeSecret("SHOPIFY_TOKEN_ENCRYPTION_KEY") &&
    getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")
  );
  const serviceRoleConfigured = Boolean(getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY"));
  const rateLimitConfigured = Boolean(getRuntimeSecret("LEADSCOPE_RATE_LIMIT_SECRET"));
  const turnstileConfigured = Boolean(getRuntimeSecret("TURNSTILE_SECRET_KEY") && getRuntimeSecret("NEXT_PUBLIC_TURNSTILE_SITE_KEY"));
  const shopifyAppHandleConfigured = Boolean(getRuntimeSecret("SHOPIFY_APP_HANDLE"));
  const shopifyPartnerConfigured = Boolean(
    getRuntimeSecret("SHOPIFY_PARTNER_ID") &&
    getRuntimeSecret("SHOPIFY_APP_GID") &&
    getRuntimeSecret("SHOPIFY_PARTNER_API_TOKEN")
  );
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
  let shopifyConnections: Array<{ shop_domain: string; tenant_id: string; status: string; last_order_sync_at: string | null; plan_key?: string; billing_status?: string }> = [];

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

    if (serviceRoleConfigured) {
      try {
        const admin = createAdminClient();
        const { data: connectedRows } = await admin.from("shopify_installations")
          .select("shop_domain,tenant_id,status,last_order_sync_at")
          .in("tenant_id", tenantIds).order("created_at", { ascending: false });
        const { data: billingRows } = await supabase.from("shopify_billing_subscriptions")
          .select("shop_domain,plan_key,status").in("tenant_id", tenantIds);
        const billingByShop = new Map((billingRows ?? []).map((row) => [row.shop_domain, row]));
        shopifyConnections = (connectedRows ?? []).map((shop) => ({
          ...shop,
          plan_key: billingByShop.get(shop.shop_domain)?.plan_key || "free",
          billing_status: billingByShop.get(shop.shop_domain)?.status || "not subscribed"
        }));
      } catch {
        shopifyConnections = [];
      }
    }
  }

  return (
    <main className="dashboard">
      <AppNavigation email={user.email ?? ""} activePath="/sources" />

      <section className="content">
        <p className="eyebrow">PHASE 3 · DATA SOURCES</p>
        <h1>{translate(locale,"sourcesTitle")}</h1>
        <p className="muted">Connect Shopify to sync store orders, or register a website as a data source. Website tracking setup is handled separately by your technical team; no installation code is shown in this dashboard.</p>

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

        {params.shopify === "connected" && <p className={params.webhooks === "registered" ? "notice success" : "notice"}>Shopify store connected. {params.webhooks === "registered" ? "Order, uninstall and app subscription webhook subscriptions are registered. Delivery still needs a real-event check." : "Webhook registration is pending. The scheduled maintenance job will retry automatically."}</p>}
        {params.shopify_billing === "active" && <p className="notice success">Shopify subscription is active.</p>}
        {params.shopify_billing === "not_active" && <p className="notice">Shopify did not activate the selected subscription.</p>}
        <section className="setup-card" id="shopify-connect">
          <div className="section-heading"><h2>{translate(locale,"connectShopify")}</h2><span className="count-pill">Shopify integration</span></div>
          <p className="muted">Connect a merchant store using Shopify OAuth. LeadScope requests the read_orders scope and stores only order totals, currency, dates and financial status—not customer names, email addresses or delivery addresses. Shopify&apos;s default read_orders window covers orders from the last 60 days; older orders require separate approval for read_all_orders.</p>
          <p className="notice">Developer preview only: this standalone flow is for controlled test-store integration. A public Shopify App Store release still needs Shopify-initiated installation, embedded App Bridge/session-token authentication and a no-manual-domain install flow.</p>
          <p className="fineprint">One active Shopify store is supported per LeadScope workspace. Use a separate workspace for each additional store.</p>
          {!shopifyConfigured && <p className="notice">Shopify OAuth is disabled until the server API key, app secret, token encryption key and Supabase service key are configured.</p>}
          <form action="/api/shopify/install" method="get" className="form">
            <label>{translate(locale,"workspace")}<select name="workspace" required defaultValue={tenants[0]?.id}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
            <label>{translate(locale,"shopifyDomain")}<input name="shop" required pattern="[a-zA-Z0-9][a-zA-Z0-9-]*[.]myshopify[.]com" placeholder="your-store.myshopify.com"/></label>
            <button className="primary" type="submit" disabled={!shopifyConfigured}>{translate(locale,"connectShopifyButton")} ↗</button>
          </form>
          {!!shopifyConnections.length && <div className="source-section"><h3>Connected Shopify stores</h3>{shopifyConnections.map((shop) => <article className="lead-card" key={shop.shop_domain}><div className="section-heading"><strong>{shop.shop_domain}</strong><span className="status-pill">{shop.status}</span></div><p className="fineprint">Last order sync: {shop.last_order_sync_at ? new Date(shop.last_order_sync_at).toLocaleString() : "Waiting for first order webhook"}</p><ShopifySync workspaceId={shop.tenant_id} shopDomain={shop.shop_domain}/><ShopifyBillingActions workspaceId={shop.tenant_id} shopDomain={shop.shop_domain} currentPlan={shop.plan_key || "free"} status={shop.billing_status || "not subscribed"} pricingConfigured={Boolean(shopifyAppHandleConfigured && serviceRoleConfigured)} partnerConfigured={shopifyPartnerConfigured}/></article>)}</div>}
          <p className="fineprint">Shopify Dev Dashboard credentials and an encryption key must be configured on the server before connecting. Public App Store release also requires Shopify review and any required protected-customer-data approval.</p>
        </section>

        {tenants.length === 0 ? (
          <section className="setup-card">
            <h2>No workspace found</h2>
            <p className="muted">Create or join a workspace before adding a website.</p>
            <Link className="action-link" href="/">Return to dashboard ↗</Link>
          </section>
        ) : (
          <section className="setup-card" id="add-website">
            <h2>{translate(locale,"addWebsite")}</h2>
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
            <h2>{translate(locale,"registeredWebsites")}</h2>
            <span className="count-pill">{stores.length}</span>
          </div>

          {stores.length === 0 ? (
            <div className="source-step-stack">
              <section className="setup-card source-step-placeholder">
                <h3>No websites registered</h3>
                <p className="muted">Add a website above to register it as a data source. Technical installation is not displayed in the merchant dashboard.</p>
              </section>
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

                  <p className="fineprint">Custom website tracking and enquiry-form integration require technical installation. This dashboard does not expose implementation snippets. Tracking remains OFF until installation and consent handling have been completed.</p>
                  <div className="tracking-control-panel"><strong>4 · TRACKING CONTROL</strong><p className="fineprint">Current status: {store.tracking_enabled ? "ON" : "OFF"} · Consent required: YES</p>
                  <form action={setWebsiteTracking} className="tracking-toggle">
                    <input type="hidden" name="store_id" value={store.id} />
                    <input type="hidden" name="enabled" value={store.tracking_enabled ? "false" : "true"} />
                    <button className={store.tracking_enabled ? "ghost-button" : "primary"} type="submit">
                      {store.tracking_enabled ? "Disable tracking" : "Enable tracking"}
                    </button>
                  </form></div>
                  <p className="fineprint">
                    Enable tracking only after your technical team confirms installation and visitor-consent handling on your website.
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
            Before enabling tracking, deploy the current release and configure the required server-side Supabase service-role and rate-limit secrets in the hosting environment. Install the script, connect both consent actions to your real cookie banner, and publish your privacy notice. Tracking is OFF by default and events are accepted only after explicit consent.
          </p>
        </div>
      </section>
    </main>
  );
}
