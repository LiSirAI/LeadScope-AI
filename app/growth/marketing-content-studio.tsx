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
  const [savingDraft, setSavingDraft] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedDrafts, setSavedDrafts] = useState<SavedDraft[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [draftMessage, setDraftMessage] = useState("");

  const draftsKey = `leadscope:marketing-drafts:${workspaceId}`;
  const draftIdIsUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  const localMessage = language === "zh" ? "草稿已保存在当前设备；云端暂不可用。" : language === "de" ? "Entwurf lokal gespeichert; Cloud-Speicher derzeit nicht verfügbar." : "Draft saved on this device; cloud storage is currently unavailable.";

  useEffect(() => {
    let cancelled = false;
    async function loadDrafts() {
      let local: SavedDraft[] = [];
      try {
        const raw = window.localStorage.getItem(draftsKey);
        const parsed = raw ? JSON.parse(raw) as unknown : [];
        if (Array.isArray(parsed)) local = parsed.filter((item): item is SavedDraft =>
          item && typeof item.id === "string" && typeof item.content === "string" &&
          typeof item.productName === "string" && typeof item.createdAt === "string" &&
          ["product", "landing", "seo", "traffic", "social", "email", "ads"].includes(item.type)
        ).slice(0, 10);
      } catch {
        if (!cancelled) setDraftMessage(language === "zh" ? "无法读取本机保存的草稿。" : language === "de" ? "Lokale Entwürfe konnten nicht gelesen werden." : "Local drafts could not be read.");
      }
      try {
        const response = await fetch(`/api/marketing-drafts?workspaceId=${encodeURIComponent(workspaceId)}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Cloud drafts unavailable");
        const data = await response.json() as { drafts?: Array<{ id: string; draft_type: SavedDraft["type"]; product_name: string; content: string; brief?: Record<string, unknown>; created_at: string }> };
        const cloud = (data.drafts ?? []).map((item): SavedDraft => ({
          id: item.id, type: item.draft_type, productName: item.product_name, content: item.content,
          createdAt: item.created_at, audience: typeof item.brief?.audience === "string" ? item.brief.audience : "",
          features: typeof item.brief?.features === "string" ? item.brief.features : "",
          offer: typeof item.brief?.offer === "string" ? item.brief.offer : "",
          tone: typeof item.brief?.tone === "string" ? item.brief.tone : "",
          platforms: Array.isArray(item.brief?.platforms) ? item.brief.platforms.filter((v): v is string => typeof v === "string") : []
        }));
        if (!cancelled) {
          // Local fallback entries may be newer edits of an existing cloud draft
          // after a transient save failure. Prefer the local copy until a later
          // successful cloud save removes it from local storage.
          const localIds = new Set(local.map((draft) => draft.id));
          setSavedDrafts([...local, ...cloud.filter((draft) => !localIds.has(draft.id))].slice(0, 10));
        }
      } catch {
        if (!cancelled) setSavedDrafts(local);
      }
    }
    void loadDrafts();
    return () => { cancelled = true; };
  }, [draftsKey, language, workspaceId]);

  function persistLocalDrafts(next: SavedDraft[]) {
    try {
      const localOnly = next.filter((draft) => !draftIdIsUuid(draft.id));
      window.localStorage.setItem(draftsKey, JSON.stringify(localOnly));
      return true;
    } catch {
      return false;
    }
  }

  async function saveDraft() {
    if (!result.trim() || savingDraft) return;
    setSavingDraft(true);
    const existing = activeDraftId ? savedDrafts.find((draft) => draft.id === activeDraftId) : undefined;
    const responseBody = {
      ...(existing && draftIdIsUuid(existing.id) ? { id: existing.id } : {}),
      type, productName: productName.trim() || "Untitled", content: result,
      brief: { audience, features, offer, tone, platforms }
    };
    try {
      const response = await fetch(`/api/marketing-drafts?workspaceId=${encodeURIComponent(workspaceId)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(responseBody)
      });
      const data = await response.json() as { draft?: { id: string; draft_type: SavedDraft["type"]; product_name: string; content: string; created_at: string; brief?: Record<string, unknown> }; error?: string };
      if (!response.ok || !data.draft) throw new Error(data.error || "Cloud save failed");
      const item = data.draft;
      const saved: SavedDraft = {
        id: item.id, type: item.draft_type, productName: item.product_name, content: item.content, createdAt: item.created_at,
        audience: typeof item.brief?.audience === "string" ? item.brief.audience : audience,
        features: typeof item.brief?.features === "string" ? item.brief.features : features,
        offer: typeof item.brief?.offer === "string" ? item.brief.offer : offer,
        tone: typeof item.brief?.tone === "string" ? item.brief.tone : tone,
        platforms: Array.isArray(item.brief?.platforms) ? item.brief.platforms.filter((v): v is string => typeof v === "string") : platforms
      };
      const next = [saved, ...savedDrafts.filter((draft) => draft.id !== activeDraftId && draft.id !== saved.id)].slice(0, 10);
      persistLocalDrafts(next);
      setSavedDrafts(next); setActiveDraftId(saved.id);
      setDraftMessage(language === "zh" ? "草稿已安全保存到工作空间，可在其他设备继续编辑。" : language === "de" ? "Entwurf sicher im Arbeitsbereich gespeichert und auf anderen Geräten verfügbar." : "Draft saved securely to this workspace and available on other devices.");
    } catch {
      const draft: SavedDraft = {
        id: existing?.id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        type, productName: productName.trim() || "Untitled", content: result,
        createdAt: existing?.createdAt || generatedAt || new Date().toISOString(), audience, features, offer, tone, platforms
      };
      const next = [draft, ...savedDrafts.filter((item) => item.id !== activeDraftId)].slice(0, 10);
      try {
        window.localStorage.setItem(draftsKey, JSON.stringify(next));
        setSavedDrafts(next); setActiveDraftId(draft.id); setDraftMessage(localMessage);
      } catch {
        setDraftMessage(language === "zh" ? "保存失败：云端和本机存储均不可用。" : language === "de" ? "Speichern fehlgeschlagen: Cloud- und lokaler Speicher sind nicht verfügbar." : "Save failed: neither cloud nor local storage is available.");
      }
    } finally {
      setSavingDraft(false);
    }
  }

  function openDraft(draft: SavedDraft) {
    setActiveDraftId(draft.id); setType(draft.type); setProductName(draft.productName); setAudience(draft.audience || ""); setFeatures(draft.features || ""); setOffer(draft.offer || ""); setTone(draft.tone || "Clear, helpful and persuasive"); setPlatforms(Array.isArray(draft.platforms) ? draft.platforms.filter((item) => ["Instagram", "TikTok", "Facebook", "Pinterest", "LinkedIn"].includes(item)) : ["Instagram", "TikTok", "Facebook", "Pinterest", "LinkedIn"]); setResult(draft.content); setGeneratedAt(draft.createdAt); setError("");
    setDraftMessage(language === "zh" ? "已载入草稿。" : language === "de" ? "Entwurf geladen." : "Draft loaded.");
  }

  async function removeDraft(id: string) {
    if (draftIdIsUuid(id)) {
      try {
        const response = await fetch(`/api/marketing-drafts?workspaceId=${encodeURIComponent(workspaceId)}`, {
          method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id })
        });
        if (!response.ok) throw new Error("Delete failed");
      } catch {
        setDraftMessage(language === "zh" ? "云端删除失败，请稍后重试。" : language === "de" ? "Cloud-Löschen fehlgeschlagen. Bitte später erneut versuchen." : "Cloud delete failed. Please retry.");
        return;
      }
    }
    const next = savedDrafts.filter((draft) => draft.id !== id);
    persistLocalDrafts(next);
    if (!draftIdIsUuid(id)) {
      try { window.localStorage.setItem(draftsKey, JSON.stringify(next.filter((draft) => !draftIdIsUuid(draft.id)))); } catch { /* Keep in-memory state. */ }
    }
    setSavedDrafts(next);
    if (activeDraftId === id) setActiveDraftId(null);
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
      {result ? <div className="growth-generated-output"><div className="section-heading"><div><strong>AI draft · Review before publishing</strong>{generatedAt && <p className="fineprint">Generated {new Date(generatedAt).toLocaleString(language === "de" ? "de-DE" : language === "zh" ? "zh-CN" : "en-US")}</p>}</div><div className="growth-studio-types"><button type="button" className="ghost-button" onClick={copyResult}>{copied ? labels.copied : labels.copy}</button><button type="button" className="ghost-button" disabled={savingDraft} aria-busy={savingDraft} onClick={saveDraft}>{savingDraft ? (language === "zh" ? "正在保存…" : language === "de" ? "Wird gespeichert…" : "Saving…") : activeDraftId ? (language === "zh" ? "保存修改" : language === "de" ? "Änderungen speichern" : "Save changes") : (language === "zh" ? "保存草稿" : language === "de" ? "Entwurf speichern" : "Save draft")}</button><button type="button" className="ghost-button" onClick={downloadResult}>{language === "zh" ? "下载 .md" : language === "de" ? ".md herunterladen" : "Download .md"}</button></div></div><textarea className="growth-draft-editor" aria-label={language === "zh" ? "编辑营销草稿" : language === "de" ? "Marketingentwurf bearbeiten" : "Edit marketing draft"} rows={18} value={result} onChange={(event) => setResult(event.target.value)} spellCheck /></div> : null}
      {draftMessage && <p className="fineprint" role="status">{draftMessage}</p>}
      <section className="growth-saved-drafts" aria-label={language === "zh" ? "已保存草稿" : language === "de" ? "Gespeicherte Entwürfe" : "Saved drafts"}>
        <div className="section-heading"><strong>{language === "zh" ? "已保存草稿" : language === "de" ? "Gespeicherte Entwürfe" : "Saved drafts"}</strong><span className="fineprint">{savedDrafts.length}/10 · {language === "zh" ? "云端工作区保存 · 本机备用" : language === "de" ? "Cloud-Arbeitsbereich · lokale Sicherung" : "Cloud workspace · local fallback"}</span></div>
        {savedDrafts.length === 0 ? <p className="fineprint">{language === "zh" ? "生成内容后点击“保存草稿”，下次可继续编辑或下载。" : language === "de" ? "Nach der Erstellung auf „Entwurf speichern“ klicken, um später fortzufahren oder herunterzuladen." : "Select Save draft after generating content to continue or download it later."}</p> : <div className="growth-saved-draft-list">{savedDrafts.map((draft) => <div className="growth-saved-draft" key={draft.id}><div><strong>{draft.productName}</strong><span className="fineprint">{draft.type.toUpperCase()} · {new Date(draft.createdAt).toLocaleDateString(language === "de" ? "de-DE" : language === "zh" ? "zh-CN" : "en-US")}</span></div><div className="growth-studio-types"><button type="button" className="ghost-button" onClick={() => openDraft(draft)}>{language === "zh" ? "载入" : language === "de" ? "Laden" : "Load"}</button><button type="button" className="ghost-button" onClick={() => removeDraft(draft.id)}>{language === "zh" ? "删除" : language === "de" ? "Löschen" : "Delete"}</button></div></div>)}</div>}
      </section>
      <p className="fineprint">{labels.config}</p>
    </section>
  );
}
