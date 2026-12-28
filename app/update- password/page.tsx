import Link from "next/link";
import { updatePassword } from "@/app/actions";

export default async function UpdatePassword({searchParams}:{searchParams:Promise<{error?:string}>}) {
 const {error}=await searchParams;
 return <main className="auth-shell"><section className="auth-card">
 <div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
 <p className="eyebrow">ACCOUNT RECOVERY</p><h1>Choose a new password</h1>
 {error&&<p className="notice error">{error}</p>}
 <form action={updatePassword} className="form"><label>New password<input name="password" type="password" minLength={8} required placeholder="At least 8 characters"/></label><button className="primary">Update password ↗</button></form>
 <div className="auth-links"><Link href="/login">Back to sign in</Link></div>
 </section></main>;
}
