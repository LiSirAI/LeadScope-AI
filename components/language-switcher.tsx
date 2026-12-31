"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type Locale = "en" | "de" | "zh";

export default function LanguageSwitcher({ initialLocale }: { initialLocale: Locale }) {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const router = useRouter();
  function change(next: Locale) {
    setLocale(next);
    document.cookie = `leadscope_locale=${next}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;
    router.refresh();
  }
  return <div className="global-language-switcher"><label htmlFor="global-locale">{locale === "de" ? "Sprache" : locale === "zh" ? "语言" : "Language"}</label><select id="global-locale" aria-label={locale === "zh" ? "语言" : locale === "de" ? "Sprache" : "Language"} value={locale} onChange={(event) => change(event.target.value as Locale)}><option value="en">English</option><option value="de">Deutsch</option><option value="zh">简体中文</option></select></div>;
}
