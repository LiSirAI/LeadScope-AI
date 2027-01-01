import Link from "next/link";
import { signIn } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{error?: string; next?: string}> }) {
  const { error, next } = await searchParams;
  const locale = await getLocale();
  return <main className="auth-shell"><section className="auth-card">
    <Brand />
    <p className="eyebrow">{translate(locale,"welcome")}</p><h1>{translate(locale,"signIn")}</h1>
    <p className="muted">{translate(locale,"loginIntro")}</p>
    {error && <p className="notice error">{error}</p>}
    <form action={signIn} className="form"><input type="hidden" name="next" value={next || ""}/>
      <label>{translate(locale,"email")}<input name="email" type="email" autoComplete="email" required placeholder="you@company.com"/></label>
      <label>{translate(locale,"password")}<input name="password" type="password" autoComplete="current-password" required placeholder="Your password"/></label>
      <button className="primary" type="submit">{translate(locale,"signIn")} <span>↗</span></button>
    </form>
    <div className="auth-links"><Link href="/forgot-password">{translate(locale,"forgotPasswordLabel")}</Link><span>{translate(locale,"newHereLabel")} <Link href="/signup">{translate(locale,"createAccount")}</Link></span></div>
  </section></main>;
}
function Brand(){return <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>}
