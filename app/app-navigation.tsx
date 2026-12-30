import Link from "next/link";
import { signOut } from "@/app/actions";
import { getLocale, translate } from "@/lib/i18n";

export default async function AppNavigation({
  email,
  activePath
}: {
  email: string;
  activePath: string;
}) {
  const locale = await getLocale();
  const moreLabel = locale === "zh" ? "更多" : locale === "de" ? "Mehr" : "More";
  const navItems = [
    { href: "/sources", label: translate(locale, "sources") },
    { href: "/growth", label: translate(locale, "growth") },
    { href: "/privacy", label: translate(locale, "privacy") },
    { href: "/team", label: translate(locale, "team") },
    { href: "/billing", label: translate(locale, "billing") }
  ];

  return (
    <header className="topbar app-topbar">
      <Link href="/" className="brand app-brand" aria-label="LeadScope AI dashboard">
        <span className="brand-mark">⌘</span>
        <strong>LeadScope <i>AI</i></strong>
      </Link>
      <div className="app-nav-right">
        <nav className="app-primary-nav" aria-label="Main navigation">
          <Link href="/" aria-current={activePath === "/" ? "page" : undefined}>{translate(locale, "dashboard")}</Link>
          <Link href="/leads" aria-current={activePath === "/leads" ? "page" : undefined}>{translate(locale, "leads")}</Link>
          <Link href="/analytics" aria-current={activePath === "/analytics" ? "page" : undefined}>{translate(locale, "analytics")}</Link>
          <details className="app-nav-more">
            <summary>{moreLabel}</summary>
            <div className="app-nav-menu">
              {navItems.map((item) => (
                <Link key={item.href} href={item.href} aria-current={activePath === item.href ? "page" : undefined}>
                  {item.label}
                </Link>
              ))}
            </div>
          </details>
        </nav>
        <div className="app-account">
          <span className="app-account-email" title={email}>{email}</span>
          <form action={signOut}>
            <button className="ghost-button app-signout">{translate(locale, "signOut")}</button>
          </form>
        </div>
      </div>
    </header>
  );
}
