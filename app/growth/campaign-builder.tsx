"use client";

import { useMemo, useState } from "react";
import { createCampaign } from "@/app/actions";

type Store = { id: string; name: string };
type Labels = {
  title: string; intro: string; store: string; name: string; key: string;
  destination: string; source: string; medium: string; contentVariant: string; contentVariantPlaceholder: string; keywordSegment: string; keywordPlaceholder: string; copied: string; preview: string; copy: string;
  create: string; noStores: string; invalidUrl: string;
};

export default function CampaignBuilder({ tenantId, stores, labels }: { tenantId: string; stores: Store[]; labels: Labels }) {
  const [destination, setDestination] = useState("");
  const [source, setSource] = useState("newsletter");
  const [medium, setMedium] = useState("email");
  const [campaignKey, setCampaignKey] = useState("spring-campaign");
  const [contentVariant, setContentVariant] = useState("");
  const [keyword, setKeyword] = useState("");
  const [copied, setCopied] = useState(false);

  const generatedUrl = useMemo(() => {
    try {
      const url = new URL(destination);
      if (url.protocol !== "https:" && url.protocol !== "http:") return "";
      if (!source.trim() || !medium.trim() || !campaignKey.trim()) return "";
      url.searchParams.set("utm_source", source.trim());
      url.searchParams.set("utm_medium", medium.trim());
      url.searchParams.set("utm_campaign", campaignKey.trim().toLowerCase());
      if (contentVariant.trim()) url.searchParams.set("utm_content", contentVariant.trim());
      else url.searchParams.delete("utm_content");
      if (keyword.trim()) url.searchParams.set("utm_term", keyword.trim());
      else url.searchParams.delete("utm_term");
      return url.toString();
    } catch {
      return "";
    }
  }, [destination, source, medium, campaignKey, contentVariant, keyword]);

  async function copyLink() {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard APIs can be unavailable in mobile Safari or restricted browser contexts.
      // Retry with the legacy copy command, then expose the URL for manual copying.
      try {
        const area = document.createElement("textarea");
        area.value = generatedUrl;
        area.readOnly = true;
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.focus();
        area.select();
        const copiedWithFallback = document.execCommand("copy");
        area.remove();
        if (!copiedWithFallback) window.prompt("Copy campaign URL:", generatedUrl);
        setCopied(copiedWithFallback);
        if (copiedWithFallback) window.setTimeout(() => setCopied(false), 1800);
      } catch {
        window.prompt("Copy campaign URL:", generatedUrl);
        setCopied(false);
      }
    }
  }

  if (!stores.length) {
    return <section className="analytics-panel growth-campaign-builder"><h2>{labels.title}</h2><p className="muted">{labels.noStores}</p></section>;
  }

  return (
    <section className="analytics-panel growth-campaign-builder">
      <div className="section-heading"><div><h2>{labels.title}</h2><p className="muted">{labels.intro}</p></div></div>
      <form action={createCampaign} className="growth-campaign-form">
        <input type="hidden" name="tenant_id" value={tenantId} />
        <label>{labels.store}<select name="store_id" required defaultValue={stores[0].id}>{stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>
        <label>{labels.name}<input name="name" required minLength={2} maxLength={100} placeholder="Spring product launch" /></label>
        <label>{labels.key}<input name="campaign_key" required minLength={2} maxLength={64} pattern="[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}" value={campaignKey} onChange={(event) => setCampaignKey(event.target.value)} /></label>
        <label>{labels.destination}<input type="url" required placeholder="https://your-store.com/products/item" value={destination} onChange={(event) => setDestination(event.target.value)} /></label>
        <div className="growth-campaign-fields">
          <label>{labels.source}<input value={source} onChange={(event) => setSource(event.target.value)} maxLength={80} required /></label>
          <label>{labels.medium}<input value={medium} onChange={(event) => setMedium(event.target.value)} maxLength={80} required /></label>
        </div>
        <div className="growth-campaign-fields">
          <label>{labels.contentVariant}<input value={contentVariant} onChange={(event) => setContentVariant(event.target.value)} maxLength={100} placeholder={labels.contentVariantPlaceholder} /></label>
          <label>{labels.keywordSegment}<input value={keyword} onChange={(event) => setKeyword(event.target.value)} maxLength={100} placeholder={labels.keywordPlaceholder} /></label>
        </div>
        <div className="growth-link-preview">
          <span className="metric-label">{labels.preview}</span>
          <p>{generatedUrl || labels.invalidUrl}</p>
          <button type="button" className="ghost-button" disabled={!generatedUrl} onClick={copyLink}>{copied ? labels.copied : labels.copy}</button>
        </div>
        <button className="primary" type="submit">{labels.create} ↗</button>
      </form>
    </section>
  );
}
