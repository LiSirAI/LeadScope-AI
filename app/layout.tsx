import type { Metadata } from "next";
import "./globals.css";
import LanguageSwitcher from "@/components/language-switcher";
import { getLocale } from "@/lib/i18n";

export const metadata: Metadata = {
  title: "LeadScope AI",
  description: "Traffic and conversion intelligence for growing businesses."
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  return <html lang={locale}><body><LanguageSwitcher initialLocale={locale}/>{children}<footer className="legal-footer"><span>© {new Date().getFullYear()} LeadScope AI</span><nav aria-label="Legal"><a href="/legal/privacy">Privacy notice</a><a href="/legal/terms">Terms of service</a><a href="/privacy">Privacy controls</a></nav></footer></body></html>;
}
