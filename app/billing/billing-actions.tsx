"use client";

import { useState } from "react";

export default function BillingActions({ workspaceId, hasCustomer, configured }: { workspaceId: string; hasCustomer: boolean; configured: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function start(plan: string) {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId, plan }) });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "Could not start checkout.");
      window.location.assign(data.url);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not start checkout."); setBusy(false); }
  }
  async function portal() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ workspaceId }) });
      const data = await response.json() as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "Could not open billing portal.");
      window.location.assign(data.url);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not open billing portal."); setBusy(false); }
  }
  return <div className="billing-actions">
    {!configured && <p className="notice">Stripe SaaS billing is not configured yet. Add the Stripe secret key and all three recurring Price IDs to the server environment before enabling checkout.</p>}
    {hasCustomer && <button className="ghost-button" disabled={busy || !configured} onClick={portal}>Manage subscription</button>}
    <div className="plan-grid">
      <article className="plan-card"><h3>Starter</h3><p className="muted">For small teams validating their funnel.</p><button className="primary" disabled={busy || !configured} onClick={() => start("starter")}>Choose Starter</button></article>
      <article className="plan-card"><h3>Growth</h3><p className="muted">For growing teams and active campaigns.</p><button className="primary" disabled={busy || !configured} onClick={() => start("growth")}>Choose Growth</button></article>
      <article className="plan-card"><h3>Scale</h3><p className="muted">For larger workspaces and higher usage.</p><button className="primary" disabled={busy || !configured} onClick={() => start("scale")}>Choose Scale</button></article>
    </div>
    {busy && <p className="fineprint">Connecting securely to Stripe…</p>}
    {error && <p className="notice error">{error}</p>}
  </div>;
}
