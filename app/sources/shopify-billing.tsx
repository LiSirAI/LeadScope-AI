"use client";

import { useState } from "react";

export default function ShopifyBilling({ workspaceId, shopDomain, currentPlan, status }: { workspaceId: string; shopDomain: string; currentPlan: string; status: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function subscribe(plan: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/shopify/billing/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, shopDomain, plan })
      });
      const result = await response.json() as { confirmationUrl?: string; error?: string };
      if (!response.ok || !result.confirmationUrl) throw new Error(result.error || "Could not start Shopify subscription.");
      window.location.assign(result.confirmationUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start Shopify subscription.");
      setBusy(false);
    }
  }
  async function cancel() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/shopify/billing/cancel", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, shopDomain })
      });
      const result = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not cancel Shopify subscription.");
      setError("Shopify subscription status: " + (result.status || "updated") + ". Refresh this page to verify.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not cancel Shopify subscription.");
    } finally { setBusy(false); }
  }
  return <div className="shopify-billing-control">
    <p className="fineprint">Shopify App plan: {currentPlan} · {status}</p>
    <div className="team-actions">
      <button className="ghost-button" disabled={busy} onClick={() => subscribe("starter")}>Starter</button>
      <button className="ghost-button" disabled={busy} onClick={() => subscribe("growth")}>Growth</button>
      <button className="ghost-button" disabled={busy} onClick={() => subscribe("scale")}>Scale</button>
    </div>
    {status === "active" && <button className="ghost-button" type="button" disabled={busy} onClick={cancel}>Cancel Shopify plan</button>}
    {busy && <p className="fineprint">Waiting for Shopify approval…</p>}
    {error && <p className="notice error">{error}</p>}
  </div>;
}
