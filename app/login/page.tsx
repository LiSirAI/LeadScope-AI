import Link from "next/link";
import { signIn } from "@/app/actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{error?: string; next?: string}> }) {
  const { error, next } = await searchParams;
  return <main className="auth-shell"><section className="auth-card">
    <Brand />
    <p className="eyebrow">WELCOME BACK</p><h1>Sign in to LeadScope AI</h1>
    <p className="muted">Access your workspace and growth analytics.</p>
    {error && <p className="notice error">{error}</p>}
    <form action={signIn} className="form"><input type="hidden" name="next" value={next || ""}/>
      <label>Email address<input name="email" type="email" autoComplete="email" required placeholder="you@company.com"/></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required placeholder="Your password"/></label>
      <button className="primary" type="submit">Sign in <span>↗</span></button>
    </form>
    <div className="auth-links"><Link href="/forgot-password">Forgot password?</Link><span>New here? <Link href="/signup">Create an account</Link></span></div>
  </section></main>;
}
function Brand(){return <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>}
