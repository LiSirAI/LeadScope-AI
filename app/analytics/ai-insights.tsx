"use client";

import { useState } from "react";

type Language = "en" | "de" | "zh";
type Result = {
  error?: string;
  code?: string;
  metrics?: { sessions: number; events: number; leads: number; conversions: number; shopifyOrders?: number; period: string };
  insight?: string;
  model?: string;
  generatedAt?: string;
};

const copy = {
  en: {
    title: "AI business insights",
    basis: "Based on real workspace metrics",
    description: "Analyze aggregate sessions, events, leads and conversions from the last 14 days. Customer names, emails, phone numbers and message contents are never sent to the AI provider.",
    language: "Report language",
    generate: "Generate AI insights",
    loading: "Analyzing…",
    window: "Data window",
    notConfigured: "AI analysis is not configured. Add OPENAI_API_KEY to the server environment.",
    failed: "Could not reach the analysis service. Please try again."
  },
  de: {
    title: "KI-Geschäftseinblicke",
    basis: "Basierend auf echten Arbeitsbereichsdaten",
    description: "Analysiert aggregierte Sitzungen, Ereignisse, Leads und Conversions der letzten 14 Tage. Kundennamen, E-Mail-Adressen, Telefonnummern und Nachrichteninhalte werden niemals an den KI-Anbieter gesendet.",
    language: "Berichtssprache",
    generate: "KI-Analyse erstellen",
    loading: "Analyse läuft…",
    window: "Datenzeitraum",
    notConfigured: "Die KI-Analyse ist noch nicht konfiguriert. OPENAI_API_KEY muss in der Serverumgebung hinterlegt werden.",
    failed: "Der Analysedienst ist nicht erreichbar. Bitte versuchen Sie es erneut."
  },
  zh: {
    title: "AI 业务洞察",
    basis: "基于工作空间真实数据",
    description: "分析过去 14 天的汇总访问、事件、线索和转化数据。客户姓名、邮箱、电话和沟通内容不会发送给 AI 服务商。",
    language: "报告语言",
    generate: "生成 AI 洞察",
    loading: "正在分析…",
    window: "数据范围",
    notConfigured: "AI 分析尚未配置，请在服务器环境变量中添加 OPENAI_API_KEY。",
    failed: "暂时无法连接分析服务，请稍后重试。"
  }
} satisfies Record<Language, Record<string, string>>;

export default function AiInsights({ workspaceId, initialLocale = "en", configured }: { workspaceId: string; initialLocale?: Language; configured: boolean }) {
  const [language, setLanguage] = useState<Language>(initialLocale);
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const labels = copy[language];

  async function generate() {
    setLoading(true);
    setResult(null);
    try {
      const response = await fetch("/api/ai/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, language }),
        cache: "no-store"
      });
      const data = await response.json() as Result;
      setResult(data);
    } catch {
      setResult({ error: labels.failed });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="analytics-panel">
      <div className="section-heading">
        <h2>{labels.title}</h2>
        <span className="count-pill">{labels.basis}</span>
      </div>
      <p className="muted">{labels.description}</p>
      <div className="ai-insights-controls">
        <label htmlFor="ai-insights-language">{labels.language}</label>
        <select id="ai-insights-language" value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
          <option value="en">English</option>
          <option value="de">Deutsch</option>
          <option value="zh">简体中文</option>
        </select>
        <button className="primary" type="button" onClick={generate} disabled={loading || !configured}>
          {loading ? labels.loading : labels.generate}
        </button>
      </div>
      {!configured && <p className="notice">{labels.notConfigured}</p>}
      {result?.metrics && <p className="fineprint">{labels.window}: {result.metrics.period} · {result.metrics.sessions} sessions · {result.metrics.events} events · {result.metrics.leads} leads · {result.metrics.conversions} conversions · {result.metrics.shopifyOrders ?? 0} Shopify orders</p>}
      {result?.error && <p className={result.code === "AI_NOT_CONFIGURED" ? "notice" : "notice error"}>{result.code === "AI_NOT_CONFIGURED" ? labels.notConfigured : result.error}</p>}
      {result?.insight && <article className="signal-card"><p className="fineprint">Model: {result.model} · Generated: {result.generatedAt ? new Date(result.generatedAt).toLocaleString() : "just now"}</p><div className="ai-insight-text">{result.insight}</div></article>}
    </section>
  );
}
