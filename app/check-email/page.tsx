import Link from "next/link";
export default function CheckEmail(){return <main className="auth-shell"><section className="auth-card">
<div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
<p className="eyebrow">CHECK YOUR INBOX</p><h1>Check your email</h1>
<p className="muted">If email confirmation is enabled in Supabase, open the message we sent and follow its secure link to activate your account. Also check your spam folder.</p>
<div className="auth-links"><Link href="/login">Return to sign in</Link></div>
</section></main>}
