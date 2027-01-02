import "server-only";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export type ActiveShopifyAppSubscription = {
  billingPeriod: string;
  cancelAtEndOfCycle: boolean;
  trialEndsAt: string | null;
  currentBillingCycle: { startTime: string; endTime: string } | null;
  items: Array<{ handle: string; description: string; price?: { __typename: string; currency?: string; amount?: string } }>;
  pendingUpdate?: { billingPeriod?: string; items?: Array<{ handle: string }> } | null;
};

function getPlanHandles() {
  return {
    starter: getRuntimeSecret("SHOPIFY_PLAN_HANDLE_STARTER") || "",
    growth: getRuntimeSecret("SHOPIFY_PLAN_HANDLE_GROWTH") || "",
    scale: getRuntimeSecret("SHOPIFY_PLAN_HANDLE_SCALE") || ""
  };
}

export function mapShopifyPlan(items: ActiveShopifyAppSubscription["items"]): "free" | "starter" | "growth" | "scale" {
  const planHandles = getPlanHandles();
  for (const [plan, handle] of Object.entries(planHandles) as Array<[keyof typeof planHandles, string]>) {
    if (handle && items.some((item) => item.handle === handle)) return plan;
  }
  return "free";
}

export function shopifyPlanHandle(items: ActiveShopifyAppSubscription["items"]): string | null {
  const handles = Object.values(getPlanHandles()).filter(Boolean);
  return items.find((item) => handles.includes(item.handle))?.handle || items[0]?.handle || null;
}

export async function fetchShopifyAppPricingSubscription(shopId: string): Promise<ActiveShopifyAppSubscription | null> {
  const partnerId = getRuntimeSecret("SHOPIFY_PARTNER_ID") || "";
  const token = getRuntimeSecret("SHOPIFY_PARTNER_API_TOKEN") || "";
  const appId = getRuntimeSecret("SHOPIFY_APP_GID") || "";
  const version = getRuntimeSecret("SHOPIFY_PARTNER_API_VERSION") || "";
  if (!/^\d+$/.test(partnerId) || !token || !/^gid:\/\/shopify\/App\//.test(appId) || !/^gid:\/\/shopify\/Shop\//.test(shopId) || !/^\d{4}-\d{2}$/.test(version)) {
    throw new Error("Shopify Partner API credentials are not configured.");
  }

  const response = await fetch(`https://partners.shopify.com/${partnerId}/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({
      query: "query LeadScopeActiveSubscription($appId: ID!, $shopId: ID!) { activeSubscription(appId: $appId, shopId: $shopId) { billingPeriod cancelAtEndOfCycle trialEndsAt currentBillingCycle { startTime endTime } items { handle description price { __typename active currency ... on FlatRatePrice { amount } } } pendingUpdate { billingPeriod items { handle } } } }",
      variables: { appId, shopId }
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error("Shopify Partner API request failed.");
  const result = await response.json() as { data?: { activeSubscription?: ActiveShopifyAppSubscription | null }; errors?: Array<{ message?: string }> };
  if (result.errors?.length) throw new Error("Shopify Partner API returned a subscription query error.");
  return result.data?.activeSubscription ?? null;
}
