import Link from "next/link";
import AppNavigation from "@/app/app-navigation";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getLocale, translate } from "@/lib/i18n";
import { getRuntimeSecret } from "@/lib/cloudflare-env";
import CampaignBuilder from "./campaign-builder";
import MarketingContentStudio from "./marketing-content-studio";

type Tenant = { id: string; name: string };
type SessionRow = { id: string; store_id: string; source: string | null; medium: string | null; campaign: string | null };
type LeadAttributionRow = { session_id: string | null; store_id: string; status: string };
type OrderRow = { total_amount: number; currency: string; financial_status: string | null };
type Recommendation = { priority: "high" | "medium"; title: string; evidence: string; action: string; href: string; linkLabel: string };

type GrowthProps = { searchParams: Promise<{ campaign_created?: string; error?: string; workspace?: string }> };

export default async function GrowthPage({ searchParams }: GrowthProps) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membershipData, error: membershipError } = await supabase.from("tenant_members").select("tenant_id").eq("user_id", user.id);
  const tenantIds = [...new Set((membershipData ?? []).map((row) => row.tenant_id))];
  const tenantResult = tenantIds.length
    ? await supabase.from("tenants").select("id,name").in("id", tenantIds).order("created_at", { ascending: true })
    : { data: [], error: null };
  const tenants = (tenantResult.data ?? []) as Tenant[];
  if (!tenants.length) redirect("/");

  const selectedTenant = tenants.find((tenant) => tenant.id === params.workspace) ?? tenants[0];
  const tenantId = selectedTenant.id;
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const [sessionCount, leadCount, orderCount, storeResult, sessionRows, orderRows, leadAttributionRows] = await Promise.all([
    supabase.from("sessions").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).gte("started_at", since),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).gte("created_at", since).neq("status", "deleted"),
    supabase.from("shopify_orders").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).gte("created_at_shopify", since),
    supabase.from("stores").select("id,name,platform").eq("tenant_id", tenantId),
    supabase.from("sessions").select("id,store_id,source,medium,campaign").eq("tenant_id", tenantId).gte("started_at", since).order("started_at", { ascending: false }).limit(1000),
    supabase.from("shopify_orders").select("total_amount,currency,financial_status").eq("tenant_id", tenantId).gte("created_at_shopify", since).limit(1000),
    supabase.from("leads").select("session_id,store_id,status").eq("tenant_id", tenantId).gte("created_at", since).neq("status", "deleted").not("session_id", "is", null).limit(1000)
  ]);

  const sessions = sessionCount.count ?? 0;
  const leads = leadCount.count ?? 0;
  const orders = orderCount.count ?? 0;
  const campaignStores = (storeResult.data ?? []).map((store) => ({ id: store.id, name: store.name }));
  // Shopify OAuth connections live in shopify_installations, not in the
  // website tracking sources table. Check the authoritative installation
  // table so the growth recommendations do not falsely claim Shopify is absent.
  // null means the server could not reliably determine the connection state.
  // Do not tell users to connect Shopify when the privileged lookup is unavailable.
  let hasShopify: boolean | null = null;
  let shopifyLookupError: { message: string } | null = null;
  if (getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY")) {
    try {
      const admin = createAdminClient();
      const { data: installations, error } = await admin.from("shopify_installations")
        .select("shop_domain").eq("tenant_id", tenantId).eq("status", "active").limit(1);
      if (error) shopifyLookupError = { message: "Shopify connection status could not be checked." };
      else hasShopify = Boolean(installations?.length);
    } catch {
      // A privileged lookup is optional for rendering Growth Center.
      // Keep the connection state unknown rather than crashing the page.
      hasShopify = null;
      shopifyLookupError = { message: "Shopify connection status is temporarily unavailable." };
    }
  }
  const sourceRows = (sessionRows.data ?? []) as SessionRow[];
  const orderData = (orderRows.data ?? []) as OrderRow[];
  const attributedLeads = (leadAttributionRows.data ?? []) as LeadAttributionRow[];
  const sessionById = new Map(sourceRows.map((row) => [row.id, row]));
  const taggedSessions = sourceRows.filter((row) => Boolean(row.source || row.medium || row.campaign)).length;
  const campaignMap = new Map<string, { campaign: string; source: string; medium: string; storeId: string; sessions: number; leads: number }>();
  for (const row of sourceRows) {
    const campaign = row.campaign?.trim() || "";
    if (!campaign) continue;
    const source = row.source || "—";
    const medium = row.medium || "—";
    const key = [row.store_id, campaign, source, medium].join("|");
    const current = campaignMap.get(key) ?? { campaign, source, medium, storeId: row.store_id, sessions: 0, leads: 0 };
    current.sessions += 1;
    campaignMap.set(key, current);
  }
  for (const lead of attributedLeads) {
    if (!lead.session_id) continue;
    const session = sessionById.get(lead.session_id);
    if (!session || session.store_id !== lead.store_id || !session.campaign?.trim()) continue;
    const key = [session.store_id, session.campaign.trim(), session.source || "—", session.medium || "—"].join("|");
    const campaign = campaignMap.get(key);
    if (campaign) campaign.leads += 1;
  }
  const campaignBreakdown = [...campaignMap.values()]
    .sort((a, b) => b.sessions - a.sessions).slice(0, 5);
  const paidRevenue = new Map<string, number>();
  for (const order of orderData) {
    if (order.financial_status === "PAID") {
      const currency = (order.currency || "EUR").toUpperCase();
      paidRevenue.set(currency, (paidRevenue.get(currency) ?? 0) + Number(order.total_amount || 0));
    }
  }
  const revenueLabel = paidRevenue.size
    ? [...paidRevenue.entries()].map(([currency, value]) => {
        const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : "";
        try {
          if (!safeCurrency) return `${value.toFixed(2)} ${currency}`;
          return new Intl.NumberFormat(locale === "de" ? "de-DE" : locale === "zh" ? "zh-CN" : "en-US", {
            style: "currency", currency: safeCurrency, maximumFractionDigits: 0
          }).format(value);
        } catch {
          return `${value.toFixed(2)} ${currency}`;
        }
      }).join(" · ")
    : "—";

  const dataError = membershipError ?? tenantResult.error ?? sessionCount.error ?? leadCount.error ?? orderCount.error ?? storeResult.error ?? sessionRows.error ?? orderRows.error ?? leadAttributionRows.error ?? shopifyLookupError;
  const recommendations: Recommendation[] = [];
  if (!dataError) {
  if (hasShopify === false) recommendations.push({
    priority: "high",
    title: locale === "zh" ? "连接 Shopify，打通商品与订单数据" : locale === "de" ? "Shopify verbinden und Produkt- und Bestelldaten verknüpfen" : "Connect Shopify to unlock store growth data",
    evidence: locale === "zh" ? "当前工作空间尚未检测到已连接的 Shopify 商店。" : locale === "de" ? "In diesem Arbeitsbereich wurde kein verbundener Shopify-Shop gefunden." : "No connected Shopify store was found in this workspace.",
    action: locale === "zh" ? "连接后才能把营销活动与真实商品、订单和收入关联。" : locale === "de" ? "Erst danach lassen sich Kampagnen mit Produkten, Bestellungen und Umsatz verknüpfen." : "Connect a store before attributing campaigns to real products, orders and revenue.",
    href: "/sources", linkLabel: translate(locale, "connectShopify")
  });
  if (sessions < 100) recommendations.push({
    priority: "high",
    title: locale === "zh" ? "优先建立稳定的合格流量来源" : locale === "de" ? "Zuerst verlässliche Quellen für qualifizierten Traffic aufbauen" : "Build a reliable source of qualified traffic",
    evidence: locale === "zh" ? "过去 14 天记录到 " + sessions + " 个会话。" : locale === "de" ? sessions + " Sitzungen wurden in den letzten 14 Tagen erfasst." : sessions + " sessions were recorded in the last 14 days.",
    action: locale === "zh" ? "先安装并验证追踪，再使用带 UTM 的推广链接区分 SEO、社交媒体和广告流量。" : locale === "de" ? "Tracking prüfen und UTM-Links nutzen, um SEO-, Social- und Anzeigen-Traffic zu unterscheiden." : "Verify tracking, then use tagged campaign links to distinguish SEO, social and paid traffic.",
    href: "/sources", linkLabel: translate(locale, "sources")
  });
  else if (orders === 0) recommendations.push({
    priority: "high",
    title: locale === "zh" ? "检查商品页和结账转化路径" : locale === "de" ? "Produktseiten und Checkout prüfen" : "Review product pages and the checkout journey",
    evidence: locale === "zh" ? "有 " + sessions + " 个会话，但同期没有同步到 Shopify 订单。" : locale === "de" ? sessions + " Sitzungen, aber keine synchronisierten Shopify-Bestellungen im Zeitraum." : sessions + " sessions were recorded, but no Shopify orders were synced for this period.",
    action: locale === "zh" ? "检查商品信息、配送说明、信任信息、价格和移动端结账体验。先确认订单同步正常，再判断转化表现。" : locale === "de" ? "Produktinformationen, Versand, Vertrauenssignale, Preise und mobilen Checkout prüfen. Zuerst die Bestellsynchronisierung bestätigen." : "Review product details, shipping clarity, trust signals, pricing and mobile checkout. Confirm order sync before judging conversion.",
    href: "/analytics", linkLabel: translate(locale, "analytics")
  });
  if (leads > 0) recommendations.push({
    priority: "medium",
    title: locale === "zh" ? "及时跟进已有潜在客户" : locale === "de" ? "Vorhandene Leads zeitnah nachverfolgen" : "Follow up with existing leads",
    evidence: locale === "zh" ? "过去 14 天新增 " + leads + " 条线索。" : locale === "de" ? leads + " neue Leads in den letzten 14 Tagen." : leads + " new leads were captured in the last 14 days.",
    action: locale === "zh" ? "按客户意向和状态排序，优先联系高意向客户，并记录跟进结果。" : locale === "de" ? "Leads nach Absicht und Status priorisieren und Kontaktverläufe dokumentieren." : "Prioritize leads by intent and status, contact high-intent prospects first, and record outcomes.",
    href: "/leads", linkLabel: translate(locale, "leads")
  });
  if (sourceRows.length > 0 && taggedSessions / sourceRows.length < 0.25) recommendations.push({
    priority: "medium",
    title: locale === "zh" ? "改善营销渠道归因" : locale === "de" ? "Kanalzuordnung verbessern" : "Improve campaign attribution",
    evidence: locale === "zh" ? "当前加载会话中约 " + Math.round((taggedSessions / sourceRows.length) * 100) + "% 带有来源、媒介或活动标记。" : locale === "de" ? "Etwa " + Math.round((taggedSessions / sourceRows.length) * 100) + " % der geladenen Sitzungen enthalten Quellen-, Medium- oder Kampagnen-Tags." : "About " + Math.round((taggedSessions / sourceRows.length) * 100) + "% of loaded sessions contain source, medium or campaign tags.",
    action: locale === "zh" ? "为每个社交帖子、邮件和广告使用独立 UTM 链接，避免把营销预算花在无法衡量的渠道上。" : locale === "de" ? "Für jeden Social-Beitrag, jede E-Mail und Anzeige eigene UTM-Links verwenden." : "Use distinct UTM links for each social post, email and ad so channel performance can be measured.",
    href: "/analytics", linkLabel: translate(locale, "analytics")
  });
  if (orders > 0) recommendations.push({
    priority: "medium",
    title: locale === "zh" ? "从已成交订单寻找复购机会" : locale === "de" ? "Wiederkäufe aus bestehenden Bestellungen entwickeln" : "Find repeat-purchase opportunities",
    evidence: locale === "zh" ? "过去 14 天同步到 " + orders + " 笔 Shopify 订单；已付款订单金额合计 " + revenueLabel + "。" : locale === "de" ? orders + " Shopify-Bestellungen synchronisiert; bezahlter Bestellwert: " + revenueLabel + "." : orders + " Shopify orders synced; paid order value: " + revenueLabel + ".",
    action: locale === "zh" ? "识别适合补货或搭配购买的商品，设计客户回访活动。营销联系必须先核实客户许可。" : locale === "de" ? "Produkte für Nachkauf oder Cross-Selling identifizieren. Marketing nur mit gültiger Einwilligung." : "Identify replenishment and cross-sell opportunities. Confirm marketing consent before contacting customers.",
    href: "/leads", linkLabel: translate(locale, "leads")
  });


  }
  return (
    <main className="dashboard">
      <AppNavigation email={user.email ?? ""} activePath="/growth" />
      <section className="content">
        <p className="eyebrow">LEADSCOPE AI · GROWTH CENTER</p>
        <h1>{translate(locale, "growthTitle")}</h1>
        <p className="muted">{translate(locale, "growthIntro")}</p>
        {tenants.length > 1 && <form method="get" className="workspace-filter"><label htmlFor="growth-workspace">{translate(locale, "workspace")}</label><select id="growth-workspace" name="workspace" defaultValue={tenantId}>{tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select><button type="submit" className="ghost-button">{translate(locale, "openWorkspace")}</button></form>}
        {dataError && <p className="notice error">{dataError.message}</p>}
        {params.campaign_created && <p className="notice success">{translate(locale, "campaignCreated")}</p>}
        {params.error && <p className="notice error">{params.error}</p>}
        <div className="metrics-grid growth-metrics">
          <article className="metric-card"><span className="metric-label">{translate(locale, "sessions")}</span><strong className="metric-value">{dataError ? "—" : sessions.toLocaleString()}</strong><span className="metric-note">{translate(locale, "last14Days")}</span></article>
          <article className="metric-card"><span className="metric-label">{translate(locale, "leads")}</span><strong className="metric-value">{dataError ? "—" : leads.toLocaleString()}</strong><span className="metric-note">{translate(locale, "last14Days")}</span></article>
          <article className="metric-card"><span className="metric-label">{translate(locale, "shopifyOrders")}</span><strong className="metric-value">{dataError ? "—" : orders.toLocaleString()}</strong><span className="metric-note">{translate(locale, "last14Days")}</span></article>
          <article className="metric-card"><span className="metric-label">{translate(locale, "paidShopifyValue")}</span><strong className="metric-value growth-revenue">{dataError ? "—" : revenueLabel}</strong><span className="metric-note">{translate(locale, "paidOrdersSynced")}</span></article>
        </div>
        <section className="analytics-panel growth-campaign-performance">
          <div className="section-heading"><div><h2>{translate(locale, "campaignPerformanceTitle")}</h2><p className="muted">{translate(locale, "campaignPerformanceIntro")}</p></div></div>
          {dataError ? <p className="notice error">{translate(locale, "growthDataUnavailable")}</p> : campaignBreakdown.length ? (
            <div className="growth-campaign-list">
              {campaignBreakdown.map((item) => <div className="growth-campaign-row" key={item.campaign}>
                <div><strong>{item.campaign}</strong><span>{item.source} · {item.medium}</span></div>
                <div className="growth-campaign-results"><strong>{item.sessions.toLocaleString()} <small>{translate(locale, "sessions")}</small></strong><strong>{item.leads.toLocaleString()} <small>{translate(locale, "attributedLeads")}</small></strong><strong>{item.sessions ? ((item.leads / item.sessions) * 100).toFixed(1) : "0.0"}% <small>{translate(locale, "leadRate")}</small></strong></div>
              </div>)}
            </div>
          ) : <p className="muted">{translate(locale, "campaignPerformanceEmpty")}</p>}
          <p className="fineprint">{translate(locale, "campaignPerformanceSample")}</p>
        </section>
        <div className="section-heading growth-heading"><div><h2>{translate(locale, "growthActions")}</h2><p className="muted">{translate(locale, "growthActionsIntro")}</p></div><span className="status-pill">{recommendations.length} {translate(locale, "recommendations")}</span></div>
        {dataError ? (
          <section className="analytics-panel"><h2>{translate(locale, "growthDataUnavailable")}</h2><p className="muted">{translate(locale, "growthDisclaimer")}</p></section>
        ) : recommendations.length === 0 ? (
          <section className="analytics-panel"><h2>{translate(locale, "growthNoActions")}</h2><p className="muted">{translate(locale, "growthNoActionsIntro")}</p><Link className="action-link" href="/analytics">{translate(locale, "analytics")} ↗</Link></section>
        ) : (
          <div className="growth-recommendations">
            {recommendations.map((item, index) => (
              <article className="analytics-panel growth-card" key={item.title}>
                <div className="growth-card-top"><span className={item.priority === "high" ? "growth-priority high" : "growth-priority"}>{item.priority === "high" ? translate(locale, "highPriority") : translate(locale, "mediumPriority")}</span><span className="fineprint">{translate(locale, "actionNumber")} {index + 1}</span></div>
                <h2>{item.title}</h2><p className="growth-evidence">{item.evidence}</p><p className="muted">{item.action}</p>
                <Link className="action-link" href={item.href}>{item.linkLabel} ↗</Link>
              </article>
            ))}
          </div>
        )}
        <CampaignBuilder tenantId={tenantId} stores={campaignStores} labels={{
          title: translate(locale, "campaignBuilderTitle"),
          intro: translate(locale, "campaignBuilderIntro"),
          store: translate(locale, "campaignStore"),
          name: translate(locale, "campaignName"),
          key: translate(locale, "campaignKey"),
          destination: translate(locale, "campaignDestination"),
          source: translate(locale, "campaignSource"),
          medium: translate(locale, "campaignMedium"),
          contentVariant: translate(locale, "campaignContentVariant"),
          contentVariantPlaceholder: translate(locale, "campaignContentVariantPlaceholder"),
          keywordSegment: translate(locale, "campaignKeywordSegment"),
          keywordPlaceholder: translate(locale, "campaignKeywordPlaceholder"),
          copied: translate(locale, "campaignCopied"),
          preview: translate(locale, "campaignPreview"),
          copy: translate(locale, "campaignCopy"),
          create: translate(locale, "campaignCreate"),
          noStores: translate(locale, "campaignNoStores"),
          invalidUrl: translate(locale, "campaignInvalidUrl")
        }} />
        <MarketingContentStudio workspaceId={tenantId} language={locale} labels={{
          title: translate(locale, "contentStudioTitle"),
          intro: translate(locale, "contentStudioIntro"),
          product: translate(locale, "contentProduct"),
          seo: translate(locale, "contentSeo"),
          traffic: locale === "zh" ? "流量增长计划" : locale === "de" ? "Traffic-Plan" : "Traffic plan",
          social: translate(locale, "contentSocial"),
          email: translate(locale, "contentEmail"),
          ads: translate(locale, "contentAds"),
          productName: translate(locale, "contentProductName"),
          audience: translate(locale, "contentAudience"),
          features: translate(locale, "contentFeatures"),
          offer: translate(locale, "contentOffer"),
          tone: translate(locale, "contentTone"),
          generate: translate(locale, "contentGenerate"),
          generating: translate(locale, "contentGenerating"),
          copy: translate(locale, "contentCopy"),
          copied: translate(locale, "contentCopied"),
          placeholder: translate(locale, "contentPlaceholder"),
          config: translate(locale, "contentConfig"),
          platforms: locale === "zh" ? "选择发布平台" : locale === "de" ? "Plattformen auswählen" : "Choose platforms"
        }} />
        <p className="fineprint">{translate(locale, "growthDisclaimer")}</p>
      </section>
    </main>
  );
}
