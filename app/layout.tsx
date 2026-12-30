import type { Metadata } from "next";
import "./globals.css";
import LanguageSwitcher from "@/components/language-switcher";
import { getLocale } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "LeadScope AI",
  description: "Traffic and conversion intelligence for growing businesses."
};

const legalLabels = {
  en: { nav: "Legal", privacy: "Privacy notice", terms: "Terms of service", controls: "Privacy controls" },
  de: { nav: "Rechtliches", privacy: "Datenschutzhinweis", terms: "Nutzungsbedingungen", controls: "Datenschutzeinstellungen" },
  zh: { nav: "法律信息", privacy: "隐私声明", terms: "服务条款", controls: "隐私管理" }
} as const;

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const labels = legalLabels[locale];
  return <html lang={locale}>
    <body>
      <LanguageSwitcher initialLocale={locale}/>
      {children}
      <footer className="legal-footer">
        <span>© {new Date().getFullYear()} LeadScope AI</span>
        <nav aria-label={labels.nav}>
          <a href="/legal/privacy">{labels.privacy}</a>
          <a href="/legal/terms">{labels.terms}</a>
          <a href="/privacy">{labels.controls}</a>
        </nav>
      </footer>
    </body>
  </html>;
}
