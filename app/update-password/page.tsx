import Link from "next/link";
import { updatePassword } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

export default async function UpdatePassword({searchParams}:{searchParams:Promise<{error?:string}>}) {
 const {error}=await searchParams;
 const locale=await getLocale();
 return <main className="auth-shell"><section className="auth-card">
 <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
 <p className="eyebrow">{translate(locale,"accountRecovery")}</p><h1>{translate(locale,"chooseNewPassword")}</h1>
 {error&&<p className="notice error">{error}</p>}
 <form action={updatePassword} className="form"><label>{translate(locale,"newPassword")}<input name="password" type="password" minLength={8} required placeholder="At least 8 characters"/></label><button className="primary">{translate(locale,"chooseNewPassword")} ↗</button></form>
 <div className="auth-links"><Link href="/login">{translate(locale,"backToSignIn")}</Link></div>
 </section></main>;
}
