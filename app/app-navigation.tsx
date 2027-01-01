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
  const navItems = [
    { href: "/", key: "dashboard" },
    { href: "/leads", key: "leads" },
    { href: "/growth", key: "growth" },
    { href: "/analytics", key: "analytics" },
    { href: "/billing", key: "billing" },
    { href: "/sources", key: "sources" }
  ];

  return (
    <header className="topbar app-topbar">
      <Link href="/" className="brand app-brand" aria-label="LeadScope AI dashboard">
        <span className="brand-mark">⌘</span>
        <strong>LeadScope <i>AI</i></strong>
      </Link>
      <div className="app-nav-right">
        <nav className="app-primary-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <Link key={item.href} href={item.href} aria-current={activePath === item.href ? "page" : undefined}>
              {translate(locale, item.key)}
            </Link>
          ))}
          <details className="app-nav-more">
            <summary>{translate(locale, "settings")}</summary>
            <div className="app-nav-menu">
              <Link href="/team" aria-current={activePath === "/team" ? "page" : undefined}>{translate(locale, "team")}</Link>
              <Link href="/privacy" aria-current={activePath === "/privacy" ? "page" : undefined}>{translate(locale, "privacy")}</Link>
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
