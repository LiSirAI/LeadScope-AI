import { redirect } from "next/navigation";
import Link from "next/link";
import AppNavigation from "@/app/app-navigation";
import { createClient } from "@/lib/supabase/server";
import { getLocale, translate } from "@/lib/i18n";

type Tenant = { id: string; name: string };
type Subscription = { plan_key: string; status: string; current_period_end: string | null; cancel_at_period_end: boolean };
type Usage = { metric_key: string; quantity: number };

const limits: Record<string, Record<string, number>> = {
  free: { tracked_sessions: 1000, tracked_events: 10000, leads: 100, ai_reports: 10, shopify_orders_synced: 0 },
  starter: { tracked_sessions: 10000, tracked_events: 100000, leads: 1000, ai_reports: 100, shopify_orders_synced: 1000 },
  growth: { tracked_sessions: 100000, tracked_events: 1000000, leads: 10000, ai_reports: 500, shopify_orders_synced: 10000 },
  scale: { tracked_sessions: 1000000, tracked_events: 10000000, leads: 100000, ai_reports: 5000, shopify_orders_synced: 100000 }
};
const planCopy = {
  en: { eyebrow:"COMMERCIAL PLAN", intro:"Plan limits are enforced server-side. The Free plan is available now; paid checkout is not active yet.", noWorkspace:"No workspace", createWorkspaceFirst:"Create a workspace first.", backDashboard:"Back to dashboard", periodEnds:"Current period ends", cancellationScheduled:"cancellation scheduled", ownerAdminOnly:"{copy.ownerAdminOnly}", usageNote:"{copy.usageNote}", quotasFootnote:"{copy.quotasFootnote}", trackedSessions:"Tracked sessions", trackedEvents:"Tracked events", free:"Free", freePrice:"€0 / month", freeDescription:"Start using LeadScope AI without payment details.", included:"Included monthly limits", active:"Your current plan", paid:"Paid plans", coming:"Coming soon", paidNote:"Paid checkout is not active yet. These tiers are shown for transparency; no payment can be taken from this page.", shopifyZero:"Shopify order import is not included in Free. Connect a store and upgrade when order syncing is needed.", current:"Current", sessions:"sessions", events:"events", leads:"leads", reports:"AI reports", orders:"Shopify orders" },
  de: { eyebrow:"TARIFÜBERSICHT", intro:"Die Tariflimits werden serverseitig durchgesetzt. Der kostenlose Tarif ist verfügbar; der kostenpflichtige Checkout ist noch nicht aktiv.", noWorkspace:"Kein Arbeitsbereich", createWorkspaceFirst:"Erstellen Sie zuerst einen Arbeitsbereich.", backDashboard:"Zurück zum Dashboard", periodEnds:"Der aktuelle Zeitraum endet am", cancellationScheduled:"Kündigung vorgemerkt", ownerAdminOnly:"Nur Inhaber und Administratoren des Arbeitsbereichs können Abrechnungsänderungen verwalten.", usageNote:"Das Shopify-Bestelllimit basiert auf dem aktiven Shopify-App-Abonnement verbundener Shops; andere Limits richten sich nach dem Workspace-Tarif.", quotasFootnote:"Die angezeigten Limits sind Produktkontingente. Kostenpflichtige Tarife werden nach Einrichtung und End-to-End-Test der Zahlung aktiviert.", trackedSessions:"Erfasste Sitzungen", trackedEvents:"Erfasste Ereignisse", free:"Kostenlos", freePrice:"0 € / Monat", freeDescription:"Starten Sie mit LeadScope AI ohne Zahlungsdaten.", included:"Enthaltene Monatslimits", active:"Ihr aktueller Tarif", paid:"Kostenpflichtige Tarife", coming:"Demnächst", paidNote:"Der kostenpflichtige Checkout ist noch nicht aktiv. Die Tarife werden transparent angezeigt; auf dieser Seite wird keine Zahlung ausgelöst.", shopifyZero:"Der Shopify-Import ist im kostenlosen Tarif nicht enthalten. Verbinden Sie einen Shop und führen Sie bei Bedarf ein Upgrade durch.", current:"Aktuell", sessions:"Sitzungen", events:"Ereignisse", leads:"Leads", reports:"KI-Berichte", orders:"Shopify-Bestellungen" },
  zh: { eyebrow:"套餐与计费", intro:"套餐额度由服务器强制执行。免费套餐现已开放；付费结账尚未启用。", noWorkspace:"尚无工作区", createWorkspaceFirst:"请先创建一个工作区。", backDashboard:"返回控制台", periodEnds:"当前周期结束时间", cancellationScheduled:"已安排取消", ownerAdminOnly:"只有工作区所有者和管理员可以管理账单变更。", usageNote:"已连接商店的 Shopify 订单额度取决于有效的 Shopify 应用订阅；其他额度取决于工作区套餐。", quotasFootnote:"这里显示的是产品使用额度。完成付款设置和端到端测试后才会开放付费套餐。", trackedSessions:"访问会话", trackedEvents:"追踪事件", free:"免费套餐", freePrice:"€0 / 月", freeDescription:"无需填写付款信息，即可开始使用 LeadScope AI。", included:"每月包含额度", active:"您当前的套餐", paid:"付费套餐", coming:"即将开放", paidNote:"付费结账尚未启用。这里先透明展示各档套餐；当前页面不会发起收费。", shopifyZero:"免费套餐不包含 Shopify 订单导入。需要同步订单时，可连接商店并升级套餐。", current:"当前使用", sessions:"访问会话", events:"追踪事件", leads:"线索", reports:"AI 报告", orders:"Shopify 订单" }
} as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ workspace?: string; checkout?: string }> }) {
  const params = await searchParams;
  const locale = await getLocale();
  const copy = planCopy[locale] || planCopy.en;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: memberRows } = await supabase.from("tenant_members").select("tenant_id,role").eq("user_id", user.id);
  const memberships = memberRows ?? [];
  const ids = memberships.map((m) => m.tenant_id);
  if (!ids.length) return <main className="dashboard"><section className="content"><h1>{copy.noWorkspace}</h1><p className="muted">{copy.createWorkspaceFirst}</p><Link href="/">{copy.backDashboard}</Link></section></main>;
  const { data: tenantRows } = await supabase.from("tenants").select("id,name").in("id", ids).order("created_at");
  const tenants = (tenantRows ?? []) as Tenant[];
  const tenantId = ids.includes(params.workspace || "") ? params.workspace! : ids[0];
  const myRole = memberships.find((m) => m.tenant_id === tenantId)?.role || "member";
  const canManage = ["owner","admin"].includes(myRole);
  const [{ data: subscriptionRow }, { data: usageRows }, { data: shopifyBillingRows }] = await Promise.all([
    supabase.from("workspace_subscriptions").select("plan_key,status,current_period_end,cancel_at_period_end").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("workspace_usage_monthly").select("metric_key,quantity").eq("tenant_id", tenantId).eq("period_start", new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10)),
    supabase.from("shopify_billing_subscriptions").select("plan_key,status").eq("tenant_id", tenantId)
  ]);
  const subscription = (subscriptionRow || { plan_key: "free", status: "active", current_period_end: null, cancel_at_period_end: false }) as Subscription;
  const usage = (usageRows ?? []) as Usage[];
  const plan = limits[subscription.plan_key] ? subscription.plan_key : "free";
  const shopifyPlanLimits: Record<string,number> = { free: 0, starter: 1000, growth: 10000, scale: 100000 };
  const activeShopifyPlanLimit = Math.max(0, ...((shopifyBillingRows ?? []).filter((row) => row.status === "active").map((row) => shopifyPlanLimits[row.plan_key] ?? 0)));
  const planNames = ["starter","growth","scale"] as const;
  const metricLabels = [copy.sessions,copy.events,copy.leads,copy.reports,copy.orders];
  return <main className="dashboard"><AppNavigation email={user.email ?? ""} activePath="/billing" />
    <section className="content"><p className="eyebrow">{copy.eyebrow}</p><h1>{translate(locale,"billingTitle")}</h1><p className="muted">{copy.intro}</p>
      <div className="setup-card"><div className="section-heading"><div><h2>{tenants.find(t => t.id === tenantId)?.name}</h2><p className="muted">{copy.active}: <strong>{plan.toUpperCase()} · {plan === "free" ? copy.freePrice : subscription.status}</strong></p></div><span className="status-pill">{plan === "free" ? copy.free : subscription.status}</span></div>
        {subscription.current_period_end && <p className="fineprint">{copy.periodEnds} {new Date(subscription.current_period_end).toLocaleDateString(locale === "zh" ? "zh-CN" : locale === "de" ? "de-DE" : "en-US")} {subscription.cancel_at_period_end ? `· ${copy.cancellationScheduled}` : ""}</p>}
      </div>
      <section className="setup-card"><h2>{translate(locale,"choosePlan")}</h2><div className="plan-grid">
        <article className="plan-card"><div className="section-heading"><h3>{copy.free}</h3>{plan === "free" && <span className="status-pill">{copy.current}</span>}</div><p className="plan-price">{copy.freePrice}</p><p className="muted">{copy.freeDescription}</p><p className="fineprint">{copy.included}</p><ul>{Object.entries(limits.free).map(([key,value],i)=><li key={key}>{value.toLocaleString()} {metricLabels[i]}</li>)}</ul><p className="fineprint">{copy.shopifyZero}</p></article>
        {planNames.map((name)=><article className="plan-card" key={name}><h3>{name[0].toUpperCase()+name.slice(1)}</h3><p className="plan-price">{copy.coming}</p><p className="muted">{limits[name].tracked_sessions.toLocaleString()} {copy.sessions} · {limits[name].leads.toLocaleString()} {copy.leads}</p><p className="fineprint">{limits[name].shopify_orders_synced.toLocaleString()} {copy.orders} / month</p><button className="ghost-button" type="button" disabled>{copy.coming}</button></article>)}
      </div><p className="notice">{copy.paidNote}</p>{!canManage && <p className="fineprint">Only workspace owners and admins can manage billing changes.</p>}</section>
      <section className="setup-card"><h2>{translate(locale,"usageThisMonth")}</h2><p className="fineprint">Shopify order quota is based on the active Shopify App Subscription for connected stores; other quotas use the workspace plan.</p><div className="usage-grid">{Object.entries(limits[plan]).map(([key,limit]) => { const current = usage.find((item) => item.metric_key === key)?.quantity ?? 0; const effectiveLimit = key === "shopify_orders_synced" && activeShopifyPlanLimit > 0 ? activeShopifyPlanLimit : limit; const percent = effectiveLimit ? Math.min(100,Math.round(current/effectiveLimit*100)) : 0; return <article className="usage-card" key={key}><div className="section-heading"><strong>{key === "tracked_sessions" ? copy.trackedSessions : key === "tracked_events" ? copy.trackedEvents : key === "leads" ? copy.leads : key === "ai_reports" ? copy.reports : copy.orders}</strong><span>{current.toLocaleString()} / {effectiveLimit.toLocaleString()}</span></div><div className="usage-track"><span style={{width: percent + "%"}}/></div></article>; })}</div></section>
      <p className="fineprint">Displayed limits are product quotas. Paid plan activation will be announced after payment setup and end-to-end testing.</p>
    </section>
  </main>;
}
