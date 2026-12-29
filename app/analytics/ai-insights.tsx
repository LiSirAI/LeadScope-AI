"use client";

import { useState } from "react";

type Result = {
  error?: string;
  code?: string;
  metrics?: { sessions: number; events: number; leads: number; conversions: number; period: string };
  insight?: string;
  model?: string;
  generatedAt?: string;
};

export default function AiInsights({ workspaceId }: { workspaceId: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);

  async function generate() {
    setLoading(true);
    setResult(null);
    try {
      const response = await fetch("/api/ai/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
        cache: "no-store"
      });
      const data = await response.json() as Result;
      setResult(data);
    } catch {
      setResult({ error: "Could not reach the analysis service. Please try again." });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="analytics-panel">
      <div className="section-heading">
        <h2>AI business insights</h2>
        <span className="count-pill">Based on real workspace metrics</span>
      </div>
      <p className="muted">Generate a concise analysis of aggregate sessions, events, leads and conversions from the last 14 days. Customer names, emails, phone numbers and message contents are not sent to the AI provider.</p>
      <button className="primary" type="button" onClick={generate} disabled={loading}>
        {loading ? "Analyzing…" : "Generate AI insights"}
      </button>
      {result?.metrics && <p className="fineprint">Data window: {result.metrics.period} · {result.metrics.sessions} sessions · {result.metrics.events} events · {result.metrics.leads} leads · {result.metrics.conversions} conversions</p>}
      {result?.error && <p className={result.code === "AI_NOT_CONFIGURED" ? "notice" : "notice error"}>{result.error}</p>}
      {result?.insight && <article className="signal-card"><p className="fineprint">Model: {result.model} · Generated: {result.generatedAt ? new Date(result.generatedAt).toLocaleString() : "just now"}</p><div className="ai-insight-text">{result.insight}</div></article>}
    </section>
  );
}
