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
    { href: "/analytics", key: "analytics" },
    { href: "/sources", key: "sources" },
    { href: "/growth", key: "growth" },
    { href: "/privacy", key: "privacy" },
    { href: "/team", key: "team" },
    { href: "/billing", key: "billing" }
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
