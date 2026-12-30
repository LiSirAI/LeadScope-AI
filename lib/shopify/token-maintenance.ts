export const SHOPIFY_ACCESS_TOKEN_REFRESH_WINDOW_MS = 20 * 60 * 1000;
export const SHOPIFY_REFRESH_TOKEN_REFRESH_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export function getShopifyTokenMaintenanceCutoffs(now = Date.now()) {
  return {
    now: new Date(now).toISOString(),
    accessTokenBefore: new Date(now + SHOPIFY_ACCESS_TOKEN_REFRESH_WINDOW_MS).toISOString(),
    refreshTokenBefore: new Date(now + SHOPIFY_REFRESH_TOKEN_REFRESH_WINDOW_MS).toISOString()
  };
}
