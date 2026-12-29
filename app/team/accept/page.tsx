import { redirect } from "next/navigation";
import Link from "next/link";
import { createHash } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { acceptWorkspaceInvitation } from "@/app/actions";

export default async function AcceptInvitationPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  if (!/^[a-f0-9]{64}$/i.test(token)) return <main className="auth-shell"><section className="auth-card"><h1>Invalid invitation</h1><p className="muted">This invitation link is invalid.</p><Link href="/login">Sign in</Link></section></main>;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=" + encodeURIComponent(`/team/accept?token=${token}`));
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return <main className="auth-shell"><section className="auth-card"><h1>Invitation service unavailable</h1><p className="muted">The server invitation service is not configured. Please contact the workspace administrator.</p></section></main>;
  }
  const admin = createAdminClient();
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const { data: invitation } = await admin.from("workspace_invitations").select("email,role,status,expires_at")
    .eq("token_hash", tokenHash).maybeSingle();
  if (!invitation || invitation.email.toLowerCase() !== (user.email || "").toLowerCase()) {
    return <main className="auth-shell"><section className="auth-card"><h1>Invitation unavailable</h1><p className="muted">The invitation does not match your signed-in email address.</p><Link href="/team">Go to team management</Link></section></main>;
  }
  if (invitation.status !== "pending" && invitation.status !== "accepted") {
    return <main className="auth-shell"><section className="auth-card"><h1>Invitation expired</h1><p className="muted">Ask the workspace administrator to send a new invitation.</p></section></main>;
  }
  return <main className="auth-shell"><section className="auth-card"><div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div><p className="eyebrow">WORKSPACE INVITATION</p><h1>Join a workspace</h1><p className="muted">You are accepting an invitation as <strong>{invitation.role}</strong> using {user.email}.</p><form action={acceptWorkspaceInvitation} className="form"><input type="hidden" name="token" value={token}/><button className="primary">Accept invitation ↗</button></form></section></main>;
}
