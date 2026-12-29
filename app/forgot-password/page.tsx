import Link from "next/link";
import { requestPasswordReset } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

export default async function ForgotPassword({searchParams}:{searchParams:Promise<{error?:string}>}) {
 const {error}=await searchParams;
 const locale=await getLocale();
 return <main className="auth-shell"><section className="auth-card">
 <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
 <p className="eyebrow">{translate(locale,"accountRecovery")}</p><h1>{translate(locale,"resetPassword")}</h1>
 <p className="muted">We will email you a secure password reset link.</p>
 {error&&<p className="notice error">{error}</p>}
 <form action={requestPasswordReset} className="form"><label>{translate(locale,"email")}<input name="email" type="email" required placeholder="you@company.com"/></label><button className="primary">{translate(locale,"sendResetLink")} ↗</button></form>
 <div className="auth-links"><Link href="/login">{translate(locale,"backToSignIn")}</Link></div>
 </section></main>;
}
