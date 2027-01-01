import { redirect } from "next/navigation";
import Link from "next/link";
import AppNavigation from "@/app/app-navigation";
import { createClient } from "@/lib/supabase/server";
import { addLeadNote, createLead, eraseLeadPersonalData, updateLeadStatus } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

type Tenant = { id: string; name: string };
type Store = { id: string; tenant_id: string; name: string; domain: string | null };
type Lead = {
  id: string; tenant_id: string; store_id: string; full_name: string | null;
  email: string | null; phone: string | null; message: string | null;
  source: string | null; status: string; created_at: string; updated_at: string;
};
type Note = { id: string; lead_id: string; body: string; created_at: string };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ error?: string; created?: string; updated?: string; note_added?: string; erased?: string; workspace?: string; q?: string; priority?: string; status?: string }> }) {
  const params = await searchParams;
  const locale = await getLocale();
  const dateLocale = locale === "de" ? "de-DE" : locale === "zh" ? "zh-CN" : "en-GB";
  const supabase = await createClient();
  const adminServiceConfigured = Boolean(getRuntimeSecret("SUPABASE_SERVICE_ROLE_KEY"));
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: memberships } = await supabase.from("tenant_members").select("tenant_id").eq("user_id", user.id);
  const tenantIds = [...new Set((memberships ?? []).map((m) => m.tenant_id))];
  if (!tenantIds.length) return <main className="dashboard"><AppNavigation email={user.email ?? ""} activePath="/leads" /><section className="content"><h1>Leads</h1><p className="muted">{translate(locale,"noWorkspaceLeads")}</p><Link href="/">{translate(locale,"returnDashboard")}</Link></section></main>;

  const { data: tenantRows } = await supabase.from("tenants").select("id,name").in("id", tenantIds).order("created_at");
  const tenants = (tenantRows ?? []) as Tenant[];
  const tenantId = tenantIds.includes(params.workspace ?? "") ? params.workspace! : tenantIds[0];
  const { data: storeRows } = await supabase.from("stores").select("id,tenant_id,name,domain").eq("tenant_id", tenantId).order("created_at", { ascending: false });
  const stores = (storeRows ?? []) as Store[];
  const [totalCountResult, newCountResult, contactedCountResult, qualifiedCountResult, wonCountResult, lostCountResult] = await Promise.all([
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).neq("status", "deleted"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "new"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "contacted"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "qualified"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "won"),
    supabase.from("leads").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("status", "lost")
  ]);
  const countError = totalCountResult.error ?? newCountResult.error ?? contactedCountResult.error ?? qualifiedCountResult.error ?? wonCountResult.error ?? lostCountResult.error;
  let leadQuery = supabase.from("leads").select("id,tenant_id,store_id,full_name,email,phone,message,source,status,created_at,updated_at").eq("tenant_id", tenantId).neq("status","deleted").order("created_at", { ascending: false }).limit(200);
  const q = (params.q ?? "").replace(/[(),%]/g, " ").trim().slice(0,100);
  if (q) leadQuery = leadQuery.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
  const allowedStatuses = ["new", "contacted", "qualified", "won", "lost"];
  const selectedStatus = allowedStatuses.includes(params.status ?? "") ? params.status! : "";
  const selectedPriority = ["high", "medium", "low"].includes(params.priority ?? "") ? params.priority! : "";
  if (selectedStatus) leadQuery = leadQuery.eq("status", selectedStatus);
  const { data: leadRows, error: leadError } = await leadQuery;
  const leads = (leadRows ?? []) as Lead[];
  const { data: noteRows } = leads.length ? await supabase.from("lead_notes").select("id,lead_id,body,created_at").in("lead_id", leads.map((l) => l.id)).order("created_at", { ascending: false }) : { data: [] as Note[] };
  const notes = (noteRows ?? []) as Note[];
  const storeName = (id: string) => stores.find((s) => s.id === id)?.name ?? "Website";
  const getLeadPriority = (lead: Lead) => {
    const ageDays = Math.max(0, (Date.now() - new Date(lead.created_at).getTime()) / 86400000);
    let score = 0;
    if (lead.status === "new") score += 25;
    else if (lead.status === "qualified") score += 25;
    else if (lead.status === "contacted") score += 12;
    else if (lead.status === "won") score += 5;
    if (lead.email || lead.phone) score += 15;
    if (lead.message?.trim()) score += 15;
    if (lead.full_name?.trim()) score += 5;
    if (lead.source?.trim()) score += 5;
    if (ageDays <= 1) score += 20;
    else if (ageDays <= 3) score += 12;
    else if (ageDays <= 7) score += 5;
    else if (lead.status === "new" && ageDays > 14) score -= 10;
    if (lead.status === "lost") score = 0;
    score = Math.max(0, Math.min(100, score));
    return { score, priority: score >= 65 ? "high" : score >= 40 ? "medium" : "low" };
  };
  const statusCounts: Record<string, number | null> = {
    new: newCountResult.count,
    contacted: contactedCountResult.count,
    qualified: qualifiedCountResult.count,
    won: wonCountResult.count,
    lost: lostCountResult.count
  };
  const count = (status: string) => statusCounts[status] ?? leads.filter((l) => l.status === status).length;
  return <main className="dashboard">
    <AppNavigation email={user.email ?? ""} activePath="/leads" />
    <section className="content">
      <p className="eyebrow">{translate(locale,"phaseCrm")}</p><div className="section-heading leads-page-heading"><h1>{translate(locale,"leadsTitle")}</h1><Link className="action-link" href="/sources">{translate(locale,"sourcesTitle")} →</Link></div>
      <p className="muted">{translate(locale,"leadsIntro")}</p>
      {params.error && <p className="notice error">{params.error}</p>}
      {params.created && <p className="notice success">{translate(locale,"leadCreated")}</p>}
      {params.updated && <p className="notice success">{translate(locale,"leadUpdated")}</p>}
      {params.note_added && <p className="notice success">{translate(locale,"noteSaved")}</p>}{params.erased && <p className="notice success">{translate(locale,"leadErased")}</p>}
      <form method="get" className="workspace-filter"><label htmlFor="workspace">{translate(locale,"workspace")}</label><select id="workspace" name="workspace" defaultValue={tenantId}>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select><input name="q" defaultValue={q} placeholder={translate(locale,"searchLeads")} /><label htmlFor="status-filter">{translate(locale,"leadStatus")}</label><select id="status-filter" name="status" defaultValue={selectedStatus}><option value="">{translate(locale,"allStatuses")}</option><option value="new">{translate(locale,"statusNew")}</option><option value="contacted">{translate(locale,"statusContacted")}</option><option value="qualified">{translate(locale,"statusQualified")}</option><option value="won">{translate(locale,"statusWon")}</option><option value="lost">{translate(locale,"statusLost")}</option></select><label htmlFor="priority-filter">{translate(locale,"followupPriority")}</label><select id="priority-filter" name="priority" defaultValue={selectedPriority}><option value="">{translate(locale,"allPriorities")}</option><option value="high">{translate(locale,"priorityHigh")}</option><option value="medium">{translate(locale,"priorityMedium")}</option><option value="low">{translate(locale,"priorityLow")}</option></select><button className="ghost-button">{translate(locale,"filter")}</button><a className="action-link" href={`/api/leads/export?workspace=${encodeURIComponent(tenantId)}&q=${encodeURIComponent(q)}&status=${encodeURIComponent(selectedStatus)}&priority=${encodeURIComponent(selectedPriority)}`}>{translate(locale,"exportCsv")} ↓</a></form>
      <p className="fineprint">{translate(locale,"pipelineTotalsNote")}</p>
      {countError && <p className="notice error">{translate(locale,"pipelineLoadError")}: {countError.message}</p>}
      <div className="metrics-grid">
        <article className="metric-card"><span>{translate(locale,"totalLeads")}</span><strong>{totalCountResult.count ?? leads.length}</strong></article>
        <article className="metric-card"><span>{translate(locale,"statusNew")}</span><strong>{count("new")}</strong></article>
        <article className="metric-card"><span>{translate(locale,"statusContacted")}</span><strong>{count("contacted")}</strong></article>
        <article className="metric-card"><span>{translate(locale,"statusQualified")}</span><strong>{count("qualified")}</strong></article>
        <article className="metric-card"><span>{translate(locale,"statusWon")}</span><strong>{count("won")}</strong></article>
        <article className="metric-card"><span>{translate(locale,"statusLost")}</span><strong>{count("lost")}</strong></article>
      </div>
      <section className="setup-card"><h2>{translate(locale,"addCustomerManually")}</h2><p className="muted">{translate(locale,"leadFormHint")}</p>
        <form action={createLead} className="form"><input type="hidden" name="tenant_id" value={tenantId}/><label>{translate(locale,"websiteSource")}<select name="store_id" required>{stores.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.domain ?? translate(locale,"noDomain")}</option>)}</select></label><label>{translate(locale,"fullName")}<input name="full_name" maxLength={160} placeholder={translate(locale,"customerName")}/></label><label>{translate(locale,"emailLabel")}<input name="email" type="email" maxLength={254} placeholder="name@example.com"/></label><label>{translate(locale,"phone")}<input name="phone" maxLength={50} placeholder="+49 ..."/></label><label>{translate(locale,"enquiryNotes")}<textarea name="message" maxLength={3000} rows={3} placeholder={translate(locale,"leadInterestPlaceholder")}/></label><button className="primary" disabled={stores.length===0 || !adminServiceConfigured}>{translate(locale,"saveLead")}</button>{stores.length===0 && <p className="fineprint">{translate(locale,"addWebsiteBeforeLead")}</p>}</form>
      </section>
      <section className="source-section"><div className="section-heading"><h2>{translate(locale,"customerPipeline")}</h2><span className="count-pill">{leads.length} {translate(locale,"matchingRecords")} · {translate(locale,"maxRecords")}</span></div>
        {leadError && <p className="notice error">{translate(locale,"leadLoadError")}: {leadError.message}</p>}
        {!leads.length ? <div className="empty-state"><h3>{translate(locale,"noLeadsYet")}</h3><p className="muted">{translate(locale,"noLeadsHint")}</p></div> :
          <div className="lead-list">{leads.filter((lead) => !["high","medium","low"].includes(params.priority ?? "") || getLeadPriority(lead).priority === params.priority).sort((a,b) => getLeadPriority(b).score - getLeadPriority(a).score).map((lead) => <article className="setup-card lead-card" key={lead.id}>
            <div className="section-heading"><div><h3>{lead.full_name || lead.email || lead.phone || translate(locale,"unnamedLead")}</h3><p className="muted">{[lead.email,lead.phone].filter(Boolean).join(" · ") || translate(locale,"noContactDetails")} · {storeName(lead.store_id)}</p></div><span className="status-pill">{translate(locale, lead.status === "new" ? "statusNew" : lead.status === "contacted" ? "statusContacted" : lead.status === "qualified" ? "statusQualified" : lead.status === "won" ? "statusWon" : "statusLost")}</span><span className="status-pill">{translate(locale,"followupPriority")}: {translate(locale,getLeadPriority(lead).priority === "high" ? "priorityHigh" : getLeadPriority(lead).priority === "medium" ? "priorityMedium" : "priorityLow")} · {getLeadPriority(lead).score}/100</span></div>
            {lead.message && <p>{lead.message}</p>}<p className="fineprint">{translate(locale,"sourceLabel")}: {lead.source || translate(locale,"unknownSource")} · {translate(locale,"createdLabel")}:  {new Date(lead.created_at).toLocaleString(dateLocale)}</p>
            <form action={updateLeadStatus} className="tracking-toggle"><input type="hidden" name="lead_id" value={lead.id}/><label>{translate(locale,"status")}<select name="status" defaultValue={lead.status}><option value="new">{translate(locale,"statusNew")}</option><option value="contacted">{translate(locale,"statusContacted")}</option><option value="qualified">{translate(locale,"statusQualified")}</option><option value="won">{translate(locale,"statusWon")}</option><option value="lost">{translate(locale,"statusLost")}</option></select></label><label>{translate(locale,"dealValue")}<input name="estimated_value" type="number" min="0" max="1000000000" step="0.01" placeholder={translate(locale,"optionalLabel")}/></label><label>{translate(locale,"currency")}<select name="currency" defaultValue="EUR"><option value="EUR">EUR</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="CNY">CNY</option><option value="CHF">CHF</option></select></label><button className="ghost-button">{translate(locale,"updateStatus")}</button></form>
            <form action={eraseLeadPersonalData} className="tracking-toggle"><input type="hidden" name="lead_id" value={lead.id}/><label className="fineprint"><input type="checkbox" name="confirm" value="erase" required/> {translate(locale,"confirmEraseLead")}</label><button className="ghost-button" type="submit">{translate(locale,"erasePersonalData")}</button></form>
            <details><summary>{translate(locale,"followupHistory")} ({notes.filter((n) => n.lead_id===lead.id).length})</summary><div className="lead-notes">{notes.filter((n) => n.lead_id===lead.id).map((n) => <p key={n.id}><span>{new Date(n.created_at).toLocaleString(dateLocale)}</span><br/>{n.body}</p>)}<form action={addLeadNote} className="form"><input type="hidden" name="lead_id" value={lead.id}/><label>{translate(locale,"addFollowupNote")}<textarea name="body" required minLength={1} maxLength={5000} rows={2} placeholder={translate(locale,"recordFollowupPlaceholder")}/></label><button className="ghost-button">{translate(locale,"saveNote")}</button></form></div></details>
          </article>)}</div>}
      </section>
    </section>
  </main>;
}
