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
  let shopifyConnections: Array<{ shop_domain: string; tenant_id: string; status: string; last_order_sync_at: string | null; plan_key?: string; sync_plan_key?: string; billing_status?: string }> = [];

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
        const { data: workspaceBillingRows } = await supabase.from("workspace_subscriptions")
          .select("tenant_id,plan_key,status").in("tenant_id", tenantIds);
        const billingByShop = new Map((billingRows ?? []).map((row) => [row.shop_domain, row]));
        const workspaceBillingByTenant = new Map((workspaceBillingRows ?? []).map((row) => [row.tenant_id, row]));
        shopifyConnections = (connectedRows ?? []).map((shop) => {
          const billing = billingByShop.get(shop.shop_domain);
          const workspaceBilling = workspaceBillingByTenant.get(shop.tenant_id);
          const activePlan = billing?.status === "active" ? billing.plan_key || "free" : "free";
          const workspacePlan = ["active", "trialing"].includes(workspaceBilling?.status || "") &&
            ["starter", "growth", "scale"].includes(workspaceBilling?.plan_key || "")
            ? workspaceBilling?.plan_key || "free"
            : "free";
          return {
            ...shop,
            plan_key: activePlan,
            sync_plan_key: billing?.status === "active" ? activePlan : workspacePlan,
            billing_status: billing?.status || "not subscribed"
          };
        });
      } catch {
        shopifyConnections = [];
      }
    }
  }

  return (
    <main className="dashboard">
      <AppNavigation email={user.email ?? ""} activePath="/sources" />

      <section className="content">
        <p className="eyebrow">{translate(locale,"phaseDataSources")}</p>
        <h1>{translate(locale,"sourcesTitle")}</h1>
        <p className="muted">{translate(locale,"sourcesIntro")}</p>

        {(membershipError || tenantError || storeError) && (
          <p className="notice error">{translate(locale,"dataLoadingError")}: {membershipError?.message ?? tenantError ?? storeError}</p>
        )}
        {params.error && <p className="notice error">{params.error}</p>}
        {params.created && (
          <p className="notice success">{translate(locale,"websiteSourceCreated")}</p>
        )}
        {params.updated && (
          <p className="notice success">{translate(locale,"trackingLabel")} {params.updated}.</p>
        )}

        {params.shopify === "connected" && <p className={params.webhooks === "registered" ? "notice success" : "notice"}>{translate(locale,"shopifyConnected")} {params.webhooks === "registered" ? translate(locale,"webhookRegistered") : translate(locale,"webhookPending")}</p>}
        {params.shopify_billing === "active" && <p className="notice success">{translate(locale,"shopifySubscriptionActive")}</p>}
        {params.shopify_billing === "not_active" && <p className="notice">{translate(locale,"shopifySubscriptionInactive")}</p>}
        <section className="setup-card" id="shopify-connect">
          <div className="section-heading"><h2>{translate(locale,"connectShopify")}</h2><span className="count-pill">{translate(locale,"shopifyIntegration")}</span></div>
          <p className="muted">{translate(locale,"shopifyConnectIntro")}</p>
          <p className="notice">{translate(locale,"developerPreview")}</p>
          <p className="fineprint">{translate(locale,"oneStorePerWorkspace")}</p>
          {!shopifyConfigured && <p className="notice">{translate(locale,"shopifyOAuthDisabled")}</p>}
          <form action="/api/shopify/install" method="get" className="form">
            <label>{translate(locale,"workspace")}<select name="workspace" required defaultValue={tenants[0]?.id}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></label>
            <label>{translate(locale,"shopifyDomain")}<input name="shop" required pattern="[a-zA-Z0-9][a-zA-Z0-9-]*[.]myshopify[.]com" placeholder="your-store.myshopify.com"/></label>
            <button className="primary" type="submit" disabled={!shopifyConfigured}>{translate(locale,"connectShopifyButton")} ↗</button>
          </form>
          {!!shopifyConnections.length && <div className="source-section"><h3>{translate(locale,"connectedShopifyStores")}</h3>{shopifyConnections.map((shop) => <article className="lead-card" key={shop.shop_domain}><div className="section-heading"><strong>{shop.shop_domain}</strong><span className="status-pill">{shop.status}</span></div><p className="fineprint">{translate(locale,"lastOrderSync")}: {shop.last_order_sync_at ? new Date(shop.last_order_sync_at).toLocaleString() : translate(locale,"waitingFirstWebhook")}</p><ShopifySync workspaceId={shop.tenant_id} shopDomain={shop.shop_domain} locale={locale} canSyncOrders={shop.sync_plan_key !== "free"}/><ShopifyBillingActions workspaceId={shop.tenant_id} shopDomain={shop.shop_domain} currentPlan={shop.plan_key || "free"} status={shop.billing_status || "not subscribed"} pricingConfigured={Boolean(shopifyAppHandleConfigured && serviceRoleConfigured)} partnerConfigured={shopifyPartnerConfigured} locale={locale}/></article>)}</div>}
          <p className="fineprint">{translate(locale,"shopifySetupFineprint")}</p>
        </section>

        {tenants.length === 0 ? (
          <section className="setup-card">
            <h2>{translate(locale,"noWorkspace")}</h2>
            <p className="muted">{translate(locale,"createOrJoinWorkspace")}</p>
            <Link className="action-link" href="/">{translate(locale,"returnDashboard")} ↗</Link>
          </section>
        ) : (
          <section className="setup-card" id="add-website">
            <h2>{translate(locale,"addWebsite")}</h2>
            <p className="muted">
              {translate(locale,"addWebsiteIntro")}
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
                {translate(locale,"websiteNameLabel")}
                <input name="name" required minLength={2} maxLength={100}
                  placeholder="e.g. Main company website" />
              </label>
              <label>
                {translate(locale,"websiteDomainLabel")}
                <input name="domain" required maxLength={255}
                  placeholder="example.com" />
              </label>
              <button className="primary">{translate(locale,"addWebsiteButton")} ↗</button>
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
                <h3>{translate(locale,"noWebsites")}</h3>
                <p className="muted">{translate(locale,"addWebsiteToRegister")}</p>
              </section>
            </div>
          ) : (
            <div className="source-grid">
              {stores.map((store) => (
                <article className="source-card" key={store.id}>
                  <div className="source-card-top">
                    <div>
                      <p className="eyebrow">{translate(locale,"websiteSourceLabel")}</p>
                      <h3>{store.name}</h3>
                      <p className="muted">{store.domain ?? "No domain"}</p>
                    </div>
                    <span className={store.tracking_enabled ? "status-pill active" : "status-pill"}>
                      {store.tracking_enabled ? translate(locale,"trackingActive") : translate(locale,"trackingOff")}
                    </span>
                  </div>
                  <div className="source-details">
                    <span>{translate(locale,"consentRequired")}</span>
                    <strong>{store.consent_required ? translate(locale,"yes") : translate(locale,"no")}</strong>
                  </div>

                  <p className="fineprint">{translate(locale,"trackingTechNotice")}</p>
                  <div className="tracking-control-panel"><strong>{translate(locale,"trackingControl")}</strong><p className="fineprint">{translate(locale,"currentStatus")}: {store.tracking_enabled ? translate(locale,"on") : translate(locale,"off")} · {translate(locale,"consentRequired")}: {translate(locale,"yes")}</p>
                  <form action={setWebsiteTracking} className="tracking-toggle">
                    <input type="hidden" name="store_id" value={store.id} />
                    <input type="hidden" name="enabled" value={store.tracking_enabled ? "false" : "true"} />
                    <button className={store.tracking_enabled ? "ghost-button" : "primary"} type="submit">
                      {store.tracking_enabled ? translate(locale,"disableTracking") : translate(locale,"enableTracking")}
                    </button>
                  </form></div>
                  <p className="fineprint">
                    {translate(locale,"trackingEnableWarning")}
                    {translate(locale,"sensitiveDataWarning")}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <div className="privacy-note">
          <strong>{translate(locale,"privacySafety")}</strong>
          <p className="muted">
            {translate(locale,"trackingPrerequisites")}
          </p>
        </div>
      </section>
    </main>
  );
}
