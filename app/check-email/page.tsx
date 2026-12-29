import Link from "next/link";
import { getLocale, translate } from "@/lib/i18n";
export default async function CheckEmail(){const locale=await getLocale();return <main className="auth-shell"><section className="auth-card">
<div className="brand"><span className="brand-mark">⌘</span><strong>LeadScope <i>AI</i></strong></div>
<p className="eyebrow">{translate(locale,"checkInbox")}</p><h1>{translate(locale,"checkEmail")}</h1>
<p className="muted">{translate(locale,"emailConfirmationInfo")}</p>
<div className="auth-links"><Link href="/login">{translate(locale,"returnSignIn")}</Link></div>
</section></main>}
