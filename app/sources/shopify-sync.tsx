"use client";

import { useState } from "react";

export default function ShopifySync({ workspaceId, shopDomain }: { workspaceId: string; shopDomain: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function sync() {
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/shopify/sync", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, shopDomain })
      });
      const result = await response.json() as { synced?: number; quotaReached?: boolean; error?: string };
      if (!response.ok) throw new Error(result.error || "Order sync failed.");
      setMessage(`${result.synced ?? 0} orders synchronized.${result.quotaReached ? " Monthly plan limit reached; upgrade to sync more." : ""}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Order sync failed.");
    } finally { setBusy(false); }
  }
  return <div className="shopify-sync-control"><button className="ghost-button" type="button" disabled={busy} onClick={sync}>{busy ? "Syncing orders…" : "Sync recent orders"}</button>{message && <p className="fineprint" role="status">{message}</p>}</div>;
}
