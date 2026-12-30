"use client";

import { useCallback, useEffect, useState } from "react";

type StatusResult = {
  plan?: string;
  status?: string;
  planHandle?: string | null;
  currentPeriodEnd?: string | null;
  trialEndsAt?: string | null;
  cancelAtEndOfCycle?: boolean;
  error?: string;
};

export default function ShopifyBilling({ workspaceId, shopDomain, currentPlan, status, pricingConfigured, partnerConfigured }: { workspaceId: string; shopDomain: string; currentPlan: string; status: string; pricingConfigured: boolean; partnerConfigured: boolean }) {
  const [plan, setPlan] = useState(currentPlan);
  const [billingStatus, setBillingStatus] = useState(status);
  const [periodEnd, setPeriodEnd] = useState<string | null>(null);
  const [cancelAtEnd, setCancelAtEnd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const refreshStatus = useCallback(async () => {
    try {
      const query = new URLSearchParams({ workspace: workspaceId, shop: shopDomain });
      const response = await fetch("/api/shopify/billing/status?" + query.toString(), { cache: "no-store" });
      const result = await response.json() as StatusResult;
      if (!response.ok) throw new Error(result.error || "Could not verify Shopify subscription.");
      setPlan(result.plan || "free");
      setBillingStatus(result.status || "not subscribed");
      setPeriodEnd(result.currentPeriodEnd || null);
      setCancelAtEnd(Boolean(result.cancelAtEndOfCycle));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not verify Shopify subscription.");
    }
  }, [workspaceId, shopDomain]);

  useEffect(() => { if (partnerConfigured) void refreshStatus(); }, [refreshStatus, partnerConfigured]);

  async function openPricing() {
    setBusy(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/shopify/billing/subscribe", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, shopDomain })
      });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not open Shopify App Pricing.");
      const destination = new URL(result.url);
      if (destination.protocol !== "https:" || destination.hostname !== "admin.shopify.com") throw new Error("Shopify returned an untrusted plan selection URL.");
      window.location.assign(destination.toString());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open Shopify App Pricing.");
      setBusy(false);
    }
  }

  async function cancel() {
    if (!window.confirm("Schedule cancellation of this Shopify app subscription at the end of the current billing cycle?")) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      const response = await fetch("/api/shopify/billing/cancel", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId, shopDomain })
      });
      const result = await response.json() as { status?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not schedule cancellation.");
      setSuccess("Cancellation scheduled for the end of the current billing cycle.");
      await refreshStatus();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not schedule cancellation.");
    } finally { setBusy(false); }
  }

  return <div className="shopify-billing-control">
    {!pricingConfigured && <p className="notice">Shopify App Pricing is not configured. Set the public app handle before enabling plan selection.</p>}
    {!partnerConfigured && <p className="notice">Partner API credentials are not configured; subscription status and cancellation cannot be verified yet.</p>}
    <p className="fineprint">Shopify App Pricing: <strong>{plan}</strong> · {billingStatus}{cancelAtEnd ? " · cancellation scheduled" : ""}</p>
    {periodEnd && <p className="fineprint">Current paid period ends {new Date(periodEnd).toLocaleDateString()}.</p>}
    <div className="team-actions">
      <button className="primary" type="button" disabled={busy || !pricingConfigured || !partnerConfigured} onClick={openPricing}>Choose or change plan in Shopify ↗</button>
      {billingStatus === "active" && !cancelAtEnd && <button className="ghost-button" type="button" disabled={busy || !partnerConfigured} onClick={cancel}>Cancel at period end</button>}
    </div>
    {busy && <p className="fineprint">Connecting to Shopify…</p>}
    {error && <p className="notice error">{error}</p>}
    {success && <p className="notice success">{success}</p>}
  </div>;
}
