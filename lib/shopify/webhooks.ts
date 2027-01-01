export const SHOPIFY_REQUIRED_WEBHOOK_TOPICS = [
  "ORDERS_CREATE",
  "ORDERS_UPDATED",
  "APP_UNINSTALLED",
  "APP_SUBSCRIPTIONS_UPDATE",
  // Shopify mandatory privacy webhooks: customer requests/redactions and shop redaction.
  "CUSTOMERS_DATA_REQUEST",
  "CUSTOMERS_REDACT",
  "SHOP_REDACT"
] as const;

type ShopifyWebhookTopic = typeof SHOPIFY_REQUIRED_WEBHOOK_TOPICS[number];

type ShopifyWebhookSubscription = { id: string; topic: string; uri: string };
type ShopifyGraphqlResponse<T> = {
  data?: T;
  errors?: Array<{ message?: string }>;
};

const LIST_SUBSCRIPTIONS_QUERY = `
  query LeadScopeWebhookSubscriptions {
    webhookSubscriptions(first: 100) {
      nodes { id topic uri }
    }
  }
`;

const CREATE_SUBSCRIPTION_MUTATION = `
  mutation LeadScopeCreateWebhook($topic: WebhookSubscriptionTopic!, $webhookSubscription: WebhookSubscriptionInput!) {
    webhookSubscriptionCreate(topic: $topic, webhookSubscription: $webhookSubscription) {
      webhookSubscription { id topic uri }
      userErrors { field message }
    }
  }
`;

function assertGraphqlSuccess<T>(response: ShopifyGraphqlResponse<T>) {
  if (response.errors?.length) {
    const messages = response.errors.map((item) => item.message).filter((message): message is string => Boolean(message)).join("; ");
    throw new Error(messages.slice(0, 400) || "Shopify webhook API returned a GraphQL error.");
  }
}

/**
 * Ensure the shop-specific subscriptions required by LeadScope exist.
 * Safe to call repeatedly: it checks existing subscriptions before creating
 * missing ones, and never deletes or changes merchant-managed subscriptions.
 */
export async function ensureShopifyWebhookSubscriptions(args: {
  shopDomain: string;
  accessToken: string;
  apiVersion: string;
  appUrl: string;
}): Promise<{ registered: number; alreadyPresent: number; topics: ShopifyWebhookTopic[]; failedTopics: Array<{ topic: ShopifyWebhookTopic; error: string }> }> {
  const endpoint = `${args.appUrl.replace(/\/+$/, "")}/api/shopify/webhooks`;
  const apiUrl = `https://${args.shopDomain}/admin/api/${args.apiVersion}/graphql.json`;
  const headers = {
    "Content-Type": "application/json",
    "Accept": "application/json",
    "X-Shopify-Access-Token": args.accessToken
  };

  const listResponse = await fetch(apiUrl, {
    method: "POST",
    headers,
    body: JSON.stringify({ query: LIST_SUBSCRIPTIONS_QUERY }),
    cache: "no-store",
    signal: AbortSignal.timeout(12000)
  });
  const listPayload = await listResponse.json().catch(() => null) as ShopifyGraphqlResponse<{
    webhookSubscriptions?: { nodes?: ShopifyWebhookSubscription[] };
  }> | null;
  if (!listResponse.ok || !listPayload) throw new Error("Shopify webhook subscriptions could not be checked.");
  assertGraphqlSuccess(listPayload);
  const existing = listPayload.data?.webhookSubscriptions?.nodes;
  if (!Array.isArray(existing)) throw new Error("Shopify webhook subscription list was incomplete.");

  let registered = 0;
  let alreadyPresent = 0;
  const failedTopics: Array<{ topic: ShopifyWebhookTopic; error: string }> = [];
  for (const topic of SHOPIFY_REQUIRED_WEBHOOK_TOPICS) {
    if (existing.some((item) => item.topic === topic && item.uri === endpoint)) {
      alreadyPresent++;
      continue;
    }

    try {
      const createResponse = await fetch(apiUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          query: CREATE_SUBSCRIPTION_MUTATION,
          variables: {
            topic,
            webhookSubscription: {
              uri: endpoint,
              // Order resource fields are valid for order topics only. Other
              // lifecycle topics use their default Shopify payload shape.
              ...(topic === "ORDERS_CREATE" || topic === "ORDERS_UPDATED"
                ? { includeFields: ["id", "name", "created_at", "updated_at", "financial_status", "total_price", "currency"] }
                : {})
            }
          }
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(12000)
      });
      const createPayload = await createResponse.json().catch(() => null) as ShopifyGraphqlResponse<{
        webhookSubscriptionCreate?: {
          webhookSubscription?: ShopifyWebhookSubscription | null;
          userErrors?: Array<{ field?: string[]; message?: string }>;
        };
      }> | null;
      if (!createResponse.ok || !createPayload) throw new Error(`Shopify webhook ${topic} could not be created.`);
      assertGraphqlSuccess(createPayload);
      const result = createPayload.data?.webhookSubscriptionCreate;
      if (result?.userErrors?.length || !result?.webhookSubscription?.id) {
        const messages = result?.userErrors?.map((item) => item.message).filter((message): message is string => Boolean(message)).join("; ");
        throw new Error(`Shopify rejected ${topic}: ${(messages || "webhook subscription was not created").slice(0, 400)}`);
      }
      registered++;
    } catch (error) {
      failedTopics.push({
        topic,
        error: (error instanceof Error ? error.message : "Unknown Shopify webhook error.").slice(0, 400)
      });
    }
  }

  return { registered, alreadyPresent, topics: [...SHOPIFY_REQUIRED_WEBHOOK_TOPICS], failedTopics };
}
