"use client";
import { useState } from "react";
type Locale = "en" | "de" | "zh";
const copy = {
  en: {
    failed: "Order sync failed.",
    synced: "orders synchronized.",
    limit: "Monthly plan limit reached; upgrade to sync more.",
    busy: "Syncing orders…",
    button: "Sync recent orders",
    alreadyRunning: "An order sync is already running for this store. Wait a moment, then try again.",
  },
  de: {
    failed: "Bestellsynchronisierung fehlgeschlagen.",
    synced: "Bestellungen synchronisiert.",
    limit: "Monatliches Tariflimit erreicht. Führen Sie ein Upgrade durch, um weitere Bestellungen zu synchronisieren.",
    busy: "Bestellungen werden synchronisiert…",
    button: "Aktuelle Bestellungen synchronisieren",
    alreadyRunning: "Für diesen Shop läuft bereits eine Bestellsynchronisierung. Warten Sie kurz und versuchen Sie es erneut.",
  },
  zh: {
    failed: "订单同步失败。",
    synced: "个订单已同步。",
    limit: "已达到套餐月度额度；升级套餐后可同步更多订单。",
    busy: "正在同步订单…",
    button: "同步近期订单",
    alreadyRunning: "该商店已有订单同步任务正在运行，请稍等片刻后重试。",
  }
} as const;
export default function ShopifySync({ workspaceId, shopDomain, locale }: { workspaceId: string; shopDomain: string; locale: Locale }) {
  const t = copy[locale];
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function sync() {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/shopify/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, shopDomain })
      });
      const result = await response.json() as { synced?: number; quotaReached?: boolean; error?: string };
      if (response.status === 409) throw new Error(t.alreadyRunning);
      if (!response.ok) throw new Error(result.error || t.failed);
      setMessage(`${result.synced ?? 0} ${t.synced}${result.quotaReached ? ` ${t.limit}` : ""}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="shopify-sync-control" aria-busy={busy}>
      <button className="ghost-button" type="button" disabled={busy} onClick={sync}>
        {busy ? t.busy : t.button}
      </button>
      {message && <p className="fineprint" role="status" aria-live="polite">{message}</p>}
    </div>
  );
}
