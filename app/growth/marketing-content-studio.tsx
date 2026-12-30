"use client";

import { useState } from "react";

type Labels = {
  title: string; intro: string; product: string; seo: string; social: string; email: string; ads: string;
  productName: string; audience: string; features: string; offer: string; tone: string;
  generate: string; generating: string; copy: string; copied: string; placeholder: string;
  config: string;
};

export default function MarketingContentStudio({ workspaceId, language, labels }: {
  workspaceId: string; language: "en" | "de" | "zh"; labels: Labels;
}) {
  const [type, setType] = useState<"product" | "seo" | "social" | "email" | "ads">("product");
  const [productName, setProductName] = useState("");
  const [audience, setAudience] = useState("");
  const [features, setFeatures] = useState("");
  const [offer, setOffer] = useState("");
  const [tone, setTone] = useState("Clear, helpful and persuasive");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  async function generate() {
    setLoading(true); setError(""); setResult("");
    try {
      const response = await fetch("/api/ai/marketing-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, language, type, productName, audience, features, offer, tone })
      });
      const data = await response.json() as { content?: string; error?: string };
      if (!response.ok) throw new Error(data.error || "Generation failed.");
      setResult(data.content || "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Generation failed.");
    } finally {
      setLoading(false);
    }
  }

  async function copyResult() {
    if (!result) return;
    try { await navigator.clipboard.writeText(result); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setError("Clipboard access is unavailable in this browser."); }
  }

  function downloadResult() {
    if (!result) return;
    const safeName = productName.trim().replace(/[^\\p{L}\\p{N}-]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "marketing-content";
    const blob = new Blob([result], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${safeName}-${type}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="analytics-panel growth-content-studio">
      <div className="section-heading"><div><h2>{labels.title}</h2><p className="muted">{labels.intro}</p></div></div>
      <div className="growth-studio-types" role="group" aria-label="Content type">
        {(["product", "seo", "social", "email", "ads"] as const).map((item) => (
          <button type="button" key={item} className={type === item ? "primary" : "ghost-button"} onClick={() => setType(item)}>
            {labels[item]}
          </button>
        ))}
      </div>
      <div className="growth-studio-form">
        <label>{labels.productName}<input value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={120} required /></label>
        <label>{labels.audience}<input value={audience} onChange={(event) => setAudience(event.target.value)} maxLength={240} /></label>
        <label>{labels.features}<textarea value={features} onChange={(event) => setFeatures(event.target.value)} maxLength={1200} rows={4} placeholder={labels.placeholder} /></label>
        <label>{labels.offer}<input value={offer} onChange={(event) => setOffer(event.target.value)} maxLength={300} /></label>
        <label>{labels.tone}<input value={tone} onChange={(event) => setTone(event.target.value)} maxLength={80} /></label>
      </div>
      <button type="button" className="primary" disabled={loading || productName.trim().length < 2} onClick={generate}>
        {loading ? labels.generating : labels.generate}
      </button>
      {error && <p className="notice error" role="alert">{error}</p>}
      {result ? <div className="growth-generated-output"><div className="section-heading"><strong>AI draft · Review before publishing</strong><div className="growth-studio-types"><button type="button" className="ghost-button" onClick={copyResult}>{copied ? labels.copied : labels.copy}</button><button type="button" className="ghost-button" onClick={downloadResult}>{language === "zh" ? "下载 .md" : language === "de" ? ".md herunterladen" : "Download .md"}</button></div></div><pre>{result}</pre></div> : null}
      <p className="fineprint">{labels.config}</p>
    </section>
  );
}
