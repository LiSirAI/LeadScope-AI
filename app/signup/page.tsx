import Link from "next/link";
import { signUp } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{error?: string}> }) {
  const { error } = await searchParams;
  const locale = await getLocale();
  return <main className="auth-shell"><section className="auth-card">
    <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
    <p className="eyebrow">START YOUR WORKSPACE</p><h1>{translate(locale,"createAccount")}</h1>
    <p className="muted">Use your work email. You can create your business workspace after signing up.</p>
    {error && <p className="notice error">{error}</p>}
    <form action={signUp} className="form">
      <label>{translate(locale,"email")}<input name="email" type="email" autoComplete="email" required placeholder="you@company.com"/></label>
      <label>{translate(locale,"password")}<input name="password" type="password" autoComplete="new-password" minLength={8} required placeholder="At least 8 characters"/></label>
      <button className="primary" type="submit">{translate(locale,"createAccount")} <span>↗</span></button>
    </form>
    <p className="fineprint">By creating an account, you agree to use LeadScope AI lawfully and only collect visitor data with appropriate notices and consent.</p>
    <div className="auth-links"><span>Already registered? <Link href="/login">Sign in</Link></span></div>
  </section></main>;
}
