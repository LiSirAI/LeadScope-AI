import Link from "next/link";
import { updatePassword } from "@/app/actions";
import { createClient } from "@/lib/supabase/server";
import { getLocale, translate } from "@/lib/i18n";
import { redirect } from "next/navigation";

export default async function UpdatePassword({searchParams}:{searchParams:Promise<{error?:string}>}) {
 const {error}=await searchParams;
 const locale=await getLocale();
 const supabase=await createClient();
 const {data:{user}}=await supabase.auth.getUser();
 if (!user) {
   return <main className="auth-shell"><section className="auth-card">
    <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
    <p className="eyebrow">{translate(locale,"accountRecovery")}</p><h1>Reset link required</h1>
    <p className="muted">This password-change link is missing, invalid, or has expired. Request a new reset email and open its newest link.</p>
    <div className="auth-links"><Link href="/forgot-password">Request a new reset link</Link><Link href="/login">{translate(locale,"backToSignIn")}</Link></div>
   </section></main>;
 }
 return <main className="auth-shell"><section className="auth-card">
 <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
 <p className="eyebrow">{translate(locale,"accountRecovery")}</p><h1>{translate(locale,"chooseNewPassword")}</h1>
 <p className="muted">Choose a new password for {user.email ?? "your account"}.</p>
 {error&&<p className="notice error">{error}</p>}
 <form action={updatePassword} className="form"><label>{translate(locale,"newPassword")}<input name="password" type="password" minLength={8} autoComplete="new-password" required placeholder="At least 8 characters"/></label><button className="primary">{translate(locale,"chooseNewPassword")} ↗</button></form>
 <div className="auth-links"><Link href="/login">{translate(locale,"backToSignIn")}</Link></div>
 </section></main>;
}
