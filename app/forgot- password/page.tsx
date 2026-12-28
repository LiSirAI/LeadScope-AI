import Link from "next/link";
import { requestPasswordReset } from "@/app/actions";

export default async function ForgotPassword({searchParams}:{searchParams:Promise<{error?:string}>}) {
 const {error}=await searchParams;
 return <main className="auth-shell"><section className="auth-card">
 <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
 <p className="eyebrow">ACCOUNT RECOVERY</p><h1>Reset your password</h1>
 <p className="muted">We will email you a secure password reset link.</p>
 {error&&<p className="notice error">{error}</p>}
 <form action={requestPasswordReset} className="form"><label>Email address<input name="email" type="email" required placeholder="you@company.com"/></label><button className="primary">Send reset link ↗</button></form>
 <div className="auth-links"><Link href="/login">Back to sign in</Link></div>
 </section></main>;
}
