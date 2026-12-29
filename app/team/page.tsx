import { redirect } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { inviteWorkspaceMember, removeWorkspaceMember, signOut, updateWorkspaceMemberRole } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

type Member = { tenant_id: string; user_id: string; role: string; created_at: string };
type Tenant = { id: string; name: string };
type Invitation = { id: string; email: string; role: string; expires_at: string; status: string };

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ workspace?: string; error?: string; invite?: string; invite_status?: string; accepted?: string; updated?: string; removed?: string }> }) {
  const params = await searchParams;
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: membershipRows } = await supabase.from("tenant_members").select("tenant_id,role").eq("user_id", user.id);
  const memberships = membershipRows ?? [];
  const tenantIds = memberships.map((row) => row.tenant_id);
  if (!tenantIds.length) return <main className="dashboard"><section className="content"><h1>{translate(locale,"teamTitle")}</h1><p className="muted">Create a workspace before inviting team members.</p><Link href="/">Back to dashboard</Link></section></main>;
  const { data: tenantRows } = await supabase.from("tenants").select("id,name").in("id", tenantIds).order("created_at");
  const tenants = (tenantRows ?? []) as Tenant[];
  const tenantId = tenantIds.includes(params.workspace || "") ? params.workspace! : tenantIds[0];
  const myRole = memberships.find((row) => row.tenant_id === tenantId)?.role || "member";
  const canManage = ["owner","admin"].includes(myRole);
  const [{ data: memberRows }, { data: invitationRows }] = await Promise.all([
    supabase.from("tenant_members").select("tenant_id,user_id,role,created_at").eq("tenant_id", tenantId).order("created_at"),
    supabase.from("workspace_invitations").select("id,email,role,expires_at,status").eq("tenant_id", tenantId).eq("status", "pending").order("created_at", { ascending: false })
  ]);
  const members = (memberRows ?? []) as Member[];
  const invitations = (invitationRows ?? []) as Invitation[];
  let admin: ReturnType<typeof createAdminClient> | null = null;
  if (canManage && process.env.SUPABASE_SERVICE_ROLE_KEY) {
    try { admin = createAdminClient(); } catch { admin = null; }
  }
  const inviteUrl = params.invite && params.invite.startsWith((process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/$/, "") + "/team/accept?token=") ? params.invite : null;
  let emailById: Record<string,string> = {};
  if (admin) {
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    emailById = Object.fromEntries((data?.users ?? []).filter((entry) => members.some((m) => m.user_id === entry.id)).map((entry) => [entry.id, entry.email || ""]));
  }
  return <main className="dashboard">
    <header className="topbar"><div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div><div className="user-area"><Link href="/">{translate(locale,"dashboard")}</Link><Link href="/analytics">{translate(locale,"analytics")}</Link><Link href="/leads">{translate(locale,"leads")}</Link><Link href="/sources">{translate(locale,"sources")}</Link><Link href="/privacy">{translate(locale,"privacy")}</Link><Link href="/billing">{translate(locale,"billing")}</Link><span>{user.email}</span><form action={signOut}><button className="ghost-button">{translate(locale,"signOut")}</button></form></div></header>
    <section className="content">
      <p className="eyebrow">WORKSPACE ACCESS</p><h1>{translate(locale,"teamTitle")}</h1>
      <p className="muted">Invite colleagues and assign the least-privilege role they need. Workspace owners cannot be removed or demoted from this screen.</p>
      <div className="workspace-picker"><strong>Workspace:</strong> {tenants.map((tenant) => <Link key={tenant.id} href={`/team?workspace=${tenant.id}`} className={tenant.id === tenantId ? "action-link" : "muted"}>{tenant.name}</Link>)}</div>
      {params.error && <p className="notice error">{params.error}</p>}
      {params.accepted && <p className="notice success">Invitation accepted. You now have workspace access.</p>}
      {params.updated && <p className="notice success">Member role updated.</p>}
      {params.removed && <p className="notice success">Member removed.</p>}
      {inviteUrl && <div className="notice success"><strong>Invitation link created.</strong><p>Share this secure, one-time link with the invited person. It expires in seven days.</p><a href={inviteUrl}>{inviteUrl}</a><p className="fineprint">{params.invite_status === "email_sent" ? "Supabase also sent an account invitation email." : "If this email already has an account, share the link directly with that person."}</p></div>}
      <section className="setup-card"><div className="section-heading"><h2>{translate(locale,"teamMembers")}</h2><span className="count-pill">{members.length} members</span></div>
        <div className="lead-list">{members.map((member) => <article className="lead-card" key={member.user_id}><div className="section-heading"><div><strong>{emailById[member.user_id] || member.user_id.slice(0,8)+"…"}</strong><p className="fineprint">{member.user_id}</p></div><span className="status-pill">{member.role}</span></div>
          {canManage && member.role !== "owner" && <div className="team-actions"><form action={updateWorkspaceMemberRole}><input type="hidden" name="tenant_id" value={tenantId}/><input type="hidden" name="user_id" value={member.user_id}/><select name="role" defaultValue={member.role}><option value="admin">Admin</option><option value="analyst">Analyst</option><option value="sales">Sales</option></select><button className="ghost-button">{translate(locale,"saveRole")}</button></form><form action={removeWorkspaceMember}><input type="hidden" name="tenant_id" value={tenantId}/><input type="hidden" name="user_id" value={member.user_id}/><button className="ghost-button" type="submit">{translate(locale,"removeMember")}</button></form></div>}
        </article>)}</div>
      </section>
      {canManage && !process.env.SUPABASE_SERVICE_ROLE_KEY && <p className="notice">Team invitations are unavailable until the server-side Supabase service key is configured.</p>}
        {canManage && Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) && <section className="setup-card"><h2>{translate(locale,"inviteMember")}</h2><form action={inviteWorkspaceMember} className="form"><input type="hidden" name="tenant_id" value={tenantId}/><label>{translate(locale,"email")}<input name="email" type="email" required maxLength={254} placeholder="colleague@company.com"/></label><label>{translate(locale,"role")}<select name="role" defaultValue="analyst"><option value="admin">Admin — manage team and settings</option><option value="analyst">Analyst — view analytics</option><option value="sales">Sales — manage leads and notes</option></select></label><button className="primary">{translate(locale,"createInvitation")} ↗</button></form>
        {!!invitations.length && <div className="source-section"><h3>{translate(locale,"pendingInvitations")}</h3>{invitations.map((invite) => <p className="fineprint" key={invite.id}>{invite.email} · {invite.role} · expires {new Date(invite.expires_at).toLocaleDateString()}</p>)}</div>}
      </section>}
    </section>
  </main>;
}
