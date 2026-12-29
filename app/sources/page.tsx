import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createWebsiteStore, setWebsiteTracking, signOut } from "@/app/actions";
import SourceSetupTools from "@/app/sources/source-tools";
import ShopifySync from "@/app/sources/shopify-sync";
import ShopifyBillingActions from "@/app/sources/shopify-billing";
import { getLocale, translate } from "@/lib/i18n";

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
  const shopifyConfigured = Boolean(process.env.SHOPIFY_API_KEY && process.env.SHOPIFY_API_SECRET && process.env.SHOPIFY_TOKEN_ENCRYPTION_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY);
  const complianceWebhooksMarkedConfigured = process.env.SHOPIFY_COMPLIANCE_WEBHOOKS_CONFIGURED === "true";
  const trackerBaseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://leadscope-ai.136515088.workers.dev").replace(/\/+$/, "");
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

    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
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
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">⌘</span>
          <strong>LeadScope <i>AI</i></strong>
        </div>
        <div className="user-area">
          <Link href="/">{translate(locale,"dashboard")}</Link>
          <Link href="/analytics">{translate(locale,"analytics")}</Link>
          <Link href="/leads">{translate(locale,"leads")}</Link><Link href="/privacy">{translate(locale,"privacy")}</Link><Link href="/team">{translate(locale,"team")}</Link><Link href="/billing">{translate(locale,"billing")}</Link>
          <span>{user.email}</span>
          <form action={signOut}>
            <button className="ghost-button">{translate(locale,"signOut")}</button>
          </form>
        </div>
      </header>

      <section className="content">
        <p className="eyebrow">PHASE 3 · DATA SOURCES</p>
        <h1>{translate(locale,"sourcesTitle")}</h1>
        <p className="muted">
          Register a website, then use its tracking code and tracking switch below. Adding a website does not start collection automatically.
        </p>
        <section className="setup-card tracking-overview">
          <h2>{translate(locale,"trackingControls")}</h2>
          <p className="muted">After a website is registered, its card below displays the installation snippet, consent requirements, current tracking status, and Enable/Disable control.</p>
          {!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.LEADSCOPE_RATE_LIMIT_SECRET ? <p className="notice">Website event collection is fail-closed until SUPABASE_SERVICE_ROLE_KEY and LEADSCOPE_RATE_LIMIT_SECRET are configured on the server.</p> : null}
          {!process.env.TURNSTILE_SECRET_KEY || !process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? <p className="notice">Public lead capture remains disabled until both Cloudflare Turnstile keys are configured.</p> : null}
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

        {params.shopify === "connected" && <p className="notice success">Shopify store connected. Store-specific order/uninstall webhooks: {params.webhooks === "registered" ? "registered" : "pending; check the store webhook subscriptions"}. Mandatory app-level privacy webhooks (customers/data_request, customers/redact, shop/redact): {complianceWebhooksMarkedConfigured ? "marked configured by the operator; verify the deployed app version in Shopify Dev Dashboard" : "not yet confirmed; deploy the app configuration and verify all three topics in Shopify Dev Dashboard"}.</p>}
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
          {!!shopifyConnections.length && <div className="source-section"><h3>Connected Shopify stores</h3>{shopifyConnections.map((shop) => <article className="lead-card" key={shop.shop_domain}><div className="section-heading"><strong>{shop.shop_domain}</strong><span className="status-pill">{shop.status}</span></div><p className="fineprint">Last order sync: {shop.last_order_sync_at ? new Date(shop.last_order_sync_at).toLocaleString() : "Waiting for first order webhook"}</p><ShopifySync workspaceId={shop.tenant_id} shopDomain={shop.shop_domain}/><ShopifyBillingActions workspaceId={shop.tenant_id} shopDomain={shop.shop_domain} currentPlan={shop.plan_key || "free"} status={shop.billing_status || "not subscribed"} pricingConfigured={Boolean(process.env.SHOPIFY_APP_HANDLE && process.env.SUPABASE_SERVICE_ROLE_KEY)} partnerConfigured={Boolean(process.env.SHOPIFY_PARTNER_ID && process.env.SHOPIFY_APP_GID && process.env.SHOPIFY_PARTNER_API_TOKEN)}/></article>)}</div>}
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
              <section className="setup-card source-step-placeholder" id="install-code">
                <p className="eyebrow">STEP 2 · INSTALL TRACKING CODE</p>
                <h3>Website installation</h3>
                <p className="muted">This section will show the unique LeadScope tracking script and a Copy code button for each registered website.</p>
                <p className="fineprint">Unavailable until you add and save a website in Step 1.</p>
              </section>
              <section className="setup-card source-step-placeholder" id="connect-consent">
                <p className="eyebrow">STEP 3 · CONNECT VISITOR CONSENT</p>
                <h3>Consent integration</h3>
                <p className="muted">This section will provide separate Accept and Reject code snippets, with individual copy buttons, to connect to your website cookie banner.</p>
                <p className="fineprint">Unavailable until you add and save a website in Step 1. Consent must never be assumed or enabled automatically.</p>
              </section>
              <section className="setup-card source-step-placeholder" id="tracking-control">
                <p className="eyebrow">STEP 4 · TRACKING CONTROL</p>
                <h3>Enable or disable tracking</h3>
                <p className="muted">This section will show the tracking status and the Enable/Disable control for each registered website.</p>
                <p className="fineprint">Unavailable until you add and save a website in Step 1. Tracking will remain OFF by default.</p>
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
                  <div className="source-details">
                    <span>Public source ID</span>
                    <code>{store.public_key}</code>
                  </div>
                  <SourceSetupTools publicKey={store.public_key} trackerBaseUrl={trackerBaseUrl} />
                  <div className="consent-setup">
                    <h4>Customer enquiry form integration</h4>
                    <p className="muted">Use this example with your own website form. It submits a lead after the visitor explicitly agrees to be contacted. Tracking consent is separate and optional; visitor IDs are attached only when tracking consent was granted. Replace the sample form fields and connect this handler to your actual form.</p>
                    <pre className="consent-code-card">{"<!-- Submit only after the visitor explicitly agrees to be contacted. -->\n<form id=\"leadscope-lead-form\">\n  <input name=\"name\" placeholder=\"Name\">\n  <input name=\"email\" type=\"email\" required placeholder=\"Email\">\n  <input name=\"phone\" placeholder=\"Phone\">\n  <textarea name=\"message\" placeholder=\"How can we help?\"></textarea>\n  <label><input name=\"consent\" type=\"checkbox\" required> I agree that this business may contact me about this enquiry.</label>\n  <div class=\"cf-turnstile\" data-sitekey=\"TURNSTILE_SITE_KEY\"></div>\n  <button type=\"submit\">Send enquiry</button>\n</form>\n<script src=\"https://challenges.cloudflare.com/turnstile/v0/api.js\" async defer></script>\n<script>\ndocument.getElementById(\"leadscope-lead-form\").addEventListener(\"submit\", async (event) => {\n  event.preventDefault();\n  const form = event.currentTarget;\n  const fields = new FormData(form);\n  const captcha = fields.get(\"cf-turnstile-response\");\n  const context = window.LeadScopeAI?.getContext?.();\n  const response = await fetch(\"LEADSCOPE_API_ENDPOINT\", {\n    method: \"POST\",\n    headers: { \"Content-Type\": \"application/json\" },\n    body: JSON.stringify({\n      publicKey: \"PLACEHOLDER\",\n      turnstileToken: captcha,\n      name: fields.get(\"name\"), email: fields.get(\"email\"),\n      phone: fields.get(\"phone\"), message: fields.get(\"message\"),\n      visitorId: context?.visitorId, sessionId: context?.sessionId, consent: fields.get(\"consent\") === \"on\"\n    })\n  });\n  if (!response.ok) { alert(\"Your enquiry could not be sent. Please try again.\"); return; }\n  form.reset(); alert(\"Thank you. Your enquiry has been received.\");\n});\n</script>".replace("PLACEHOLDER", store.public_key).replace("TURNSTILE_SITE_KEY", process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? "YOUR_TURNSTILE_SITE_KEY").replace("LEADSCOPE_API_ENDPOINT", trackerBaseUrl + "/api/leads")}</pre>
                    <p className="fineprint">The form must be submitted only after valid consent where required by your local law. Never collect health records, insurance application details, payment card data or other sensitive information through this endpoint.</p>
                  </div>
                  <div className="tracking-control-panel" id={index === 0 ? "tracking-control" : undefined}><strong>4 · TRACKING CONTROL</strong><p className="fineprint">Current status: {store.tracking_enabled ? "ON" : "OFF"} · Consent required: YES</p>
                  <form action={setWebsiteTracking} className="tracking-toggle">
                    <input type="hidden" name="store_id" value={store.id} />
                    <input type="hidden" name="enabled" value={store.tracking_enabled ? "false" : "true"} />
                    <button className={store.tracking_enabled ? "ghost-button" : "primary"} type="submit">
                      {store.tracking_enabled ? "Disable tracking" : "Enable tracking"}
                    </button>
                  </form></div>
                  <p className="fineprint">
                    Enable tracking only after installing the script and connecting both consent actions on your website.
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
