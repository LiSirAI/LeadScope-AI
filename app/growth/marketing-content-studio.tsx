"use client";

import { useEffect, useState } from "react";

type SavedDraft = { id: string; type: "product" | "landing" | "seo" | "traffic" | "social" | "email" | "ads"; productName: string; content: string; createdAt: string; audience?: string; features?: string; offer?: string; tone?: string; platforms?: string[] };

type Labels = {
  title: string; intro: string; product: string; seo: string; traffic: string; social: string; email: string; ads: string;
  productName: string; audience: string; features: string; offer: string; tone: string;
  generate: string; generating: string; copy: string; copied: string; placeholder: string;
  config: string;
  platforms: string;
};

export default function MarketingContentStudio({ workspaceId, language, labels }: {
  workspaceId: string; language: "en" | "de" | "zh"; labels: Labels;
}) {
  const [type, setType] = useState<"product" | "landing" | "seo" | "traffic" | "social" | "email" | "ads">("product");
  const [productName, setProductName] = useState("");
  const [audience, setAudience] = useState("");
  const [features, setFeatures] = useState("");
  const [offer, setOffer] = useState("");
  const [tone, setTone] = useState("Clear, helpful and persuasive");
  const [platforms, setPlatforms] = useState<string[]>(["Instagram", "TikTok", "Facebook", "Pinterest", "LinkedIn"]);
  const [generatedAt, setGeneratedAt] = useState("");
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<SavedDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [draftMessage, setDraftMessage] = useState("");

  const draftsKey = `leadscope:marketing-drafts:${workspaceId}`;
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(draftsKey);
      const parsed = raw ? JSON.parse(raw) as unknown : [];
      if (Array.isArray(parsed)) setSavedDrafts(parsed.filter((item): item is SavedDraft =>
        item && typeof item.id === "string" && typeof item.content === "string" &&
        typeof item.productName === "string" && typeof item.createdAt === "string" &&
        ["product", "landing", "seo", "traffic", "social", "email", "ads"].includes(item.type)
      ).slice(0, 10));
    } catch {
      setDraftMessage(language === "zh" ? "无法读取本机保存的草稿。" : language === "de" ? "Gespeicherte lokale Entwürfe konnten nicht gelesen werden." : "Saved local drafts could not be loaded.");
    }
  }, [draftsKey, language]);

  function persistDrafts(next: SavedDraft[]): boolean {
    try {
      window.localStorage.setItem(draftsKey, JSON.stringify(next));
      setSavedDrafts(next);
      setDraftMessage(language === "zh" ? "草稿已保存在当前设备。" : language === "de" ? "Entwurf auf diesem Gerät gespeichert." : "Draft saved on this device.");
      return true;
    } catch {
      setDraftMessage(language === "zh" ? "保存失败：本机草稿未更改。请检查浏览器存储空间或隐私设置。" : language === "de" ? "Speichern fehlgeschlagen: Der lokale Entwurf blieb unverändert. Browser-Speicher oder Datenschutzeinstellungen prüfen." : "Save failed: your local drafts were left unchanged. Check browser storage or privacy settings.");
      return false;
    }
  }

  function saveDraft() {
    if (!result.trim()) return;
    if (activeDraftId) {
      const updated = savedDrafts.map((draft) => draft.id === activeDraftId
        ? { ...draft, type, productName: productName.trim() || "Untitled", content: result, audience, features, offer, tone, platforms }
        : draft);
      if (persistDrafts(updated)) setActiveDraftId(activeDraftId);
      return;
    }
    const draft: SavedDraft = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, type, productName: productName.trim() || "Untitled", content: result, createdAt: generatedAt || new Date().toISOString(), audience, features, offer, tone, platforms };
    if (persistDrafts([draft, ...savedDrafts].slice(0, 10))) setActiveDraftId(draft.id);
  }

  function openDraft(draft: SavedDraft) {
    setActiveDraftId(draft.id); setType(draft.type); setProductName(draft.productName); setAudience(draft.audience || ""); setFeatures(draft.features || ""); setOffer(draft.offer || ""); setTone(draft.tone || "Clear, helpful and persuasive"); setPlatforms(Array.isArray(draft.platforms) ? draft.platforms.filter((item) => ["Instagram", "TikTok", "Facebook", "Pinterest", "LinkedIn"].includes(item)) : ["Instagram", "TikTok", "Facebook", "Pinterest", "LinkedIn"]); setResult(draft.content); setGeneratedAt(draft.createdAt); setError("");
    setDraftMessage(language === "zh" ? "已载入草稿。" : language === "de" ? "Entwurf geladen." : "Draft loaded.");
  }

  function removeDraft(id: string) {
    if (persistDrafts(savedDrafts.filter((draft) => draft.id !== id)) && activeDraftId === id) setActiveDraftId(null);
  }

  async function generate() {
    setLoading(true); setError(""); setResult(""); setActiveDraftId(null);
    try {
      if ((type === "social" || type === "traffic") && platforms.length === 0) throw new Error("Select at least one platform.");
      const response = await fetch("/api/ai/marketing-content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, language, type, productName, audience, features, offer, tone, platforms })
      });
      const data = await response.json() as { content?: string; error?: string; generatedAt?: string };
      if (!response.ok) throw new Error(data.error || "Generation failed.");
      setResult(data.content || "");
      setGeneratedAt(data.generatedAt || new Date().toISOString());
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
    const safeName = productName.trim().replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "marketing-content";
    const blob = new Blob([result], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${safeName}-${type}.md`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Safari on iOS may cancel a download if its object URL is revoked immediately.\n    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section className="analytics-panel growth-content-studio" aria-busy={loading}>
      <div className="section-heading"><div><h2>{labels.title}</h2><p className="muted">{labels.intro}</p></div></div>
      <div className="growth-studio-types" role="group" aria-label={language === "zh" ? "内容类型" : language === "de" ? "Inhaltstyp" : "Content type"}>
        {(["product", "landing", "seo", "traffic", "social", "email", "ads"] as const).map((item) => (
          <button type="button" key={item} disabled={loading} className={type === item ? "primary" : "ghost-button"} onClick={() => setType(item)}>
            {item === "landing" ? (language === "zh" ? "落地页转化" : language === "de" ? "Landingpage" : "Landing page") : labels[item]}
          </button>
        ))}
      </div>
      <div className="growth-studio-form">
        <label>{labels.productName}<input disabled={loading} value={productName} onChange={(event) => setProductName(event.target.value)} maxLength={120} required /></label>
        <label>{labels.audience}<input disabled={loading} value={audience} onChange={(event) => setAudience(event.target.value)} maxLength={240} /></label>
        <label>{labels.features}<textarea disabled={loading} value={features} onChange={(event) => setFeatures(event.target.value)} maxLength={1200} rows={4} placeholder={labels.placeholder} /></label>
        <label>{labels.offer}<input disabled={loading} value={offer} onChange={(event) => setOffer(event.target.value)} maxLength={300} /></label>
        <label>{labels.tone}<input disabled={loading} value={tone} onChange={(event) => setTone(event.target.value)} maxLength={80} /></label>
        {(type === "social" || type === "traffic") && <fieldset className="growth-platform-picker" disabled={loading}><legend>{labels.platforms}</legend>{["Instagram", "TikTok", "Facebook", "Pinterest", "LinkedIn"].map((platform) => <label key={platform}><input type="checkbox" checked={platforms.includes(platform)} onChange={(event) => setPlatforms((current) => event.target.checked ? [...current, platform] : current.filter((item) => item !== platform))} /> {platform}</label>)}</fieldset>}
      </div>
      <button type="button" className="primary" aria-live="polite" disabled={loading || productName.trim().length < 2} onClick={generate}>
        {loading ? labels.generating : labels.generate}
      </button>
      {error && <p className="notice error" role="alert">{error}</p>}
      {result ? <div className="growth-generated-output"><div className="section-heading"><div><strong>AI draft · Review before publishing</strong>{generatedAt && <p className="fineprint">Generated {new Date(generatedAt).toLocaleString(language === "de" ? "de-DE" : language === "zh" ? "zh-CN" : "en-US")}</p>}</div><div className="growth-studio-types"><button type="button" className="ghost-button" onClick={copyResult}>{copied ? labels.copied : labels.copy}</button><button type="button" className="ghost-button" onClick={saveDraft}>{activeDraftId ? (language === "zh" ? "保存修改" : language === "de" ? "Änderungen speichern" : "Save changes") : (language === "zh" ? "保存草稿" : language === "de" ? "Entwurf speichern" : "Save draft")}</button><button type="button" className="ghost-button" onClick={downloadResult}>{language === "zh" ? "下载 .md" : language === "de" ? ".md herunterladen" : "Download .md"}</button></div></div><textarea className="growth-draft-editor" aria-label={language === "zh" ? "编辑营销草稿" : language === "de" ? "Marketingentwurf bearbeiten" : "Edit marketing draft"} rows={18} value={result} onChange={(event) => setResult(event.target.value)} spellCheck /></div> : null}
      {draftMessage && <p className="fineprint" role="status">{draftMessage}</p>}
      <section className="growth-saved-drafts" aria-label={language === "zh" ? "已保存草稿" : language === "de" ? "Gespeicherte Entwürfe" : "Saved drafts"}>
        <div className="section-heading"><strong>{language === "zh" ? "已保存草稿" : language === "de" ? "Gespeicherte Entwürfe" : "Saved drafts"}</strong><span className="fineprint">{savedDrafts.length}/10 · {language === "zh" ? "仅保存在当前浏览器" : language === "de" ? "Nur in diesem Browser gespeichert" : "Stored in this browser only"}</span></div>
        {savedDrafts.length === 0 ? <p className="fineprint">{language === "zh" ? "生成内容后点击“保存草稿”，下次可继续编辑或下载。" : language === "de" ? "Nach der Erstellung auf „Entwurf speichern“ klicken, um später fortzufahren oder herunterzuladen." : "Select Save draft after generating content to continue or download it later."}</p> : <div className="growth-saved-draft-list">{savedDrafts.map((draft) => <div className="growth-saved-draft" key={draft.id}><div><strong>{draft.productName}</strong><span className="fineprint">{draft.type.toUpperCase()} · {new Date(draft.createdAt).toLocaleDateString(language === "de" ? "de-DE" : language === "zh" ? "zh-CN" : "en-US")}</span></div><div className="growth-studio-types"><button type="button" className="ghost-button" onClick={() => openDraft(draft)}>{language === "zh" ? "载入" : language === "de" ? "Laden" : "Load"}</button><button type="button" className="ghost-button" onClick={() => removeDraft(draft.id)}>{language === "zh" ? "删除" : language === "de" ? "Löschen" : "Delete"}</button></div></div>)}</div>}
      </section>
      <p className="fineprint">{labels.config}</p>
    </section>
  );
}
