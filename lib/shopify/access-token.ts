import { createAdminClient } from "@/lib/supabase/admin";
import { decryptShopifyToken, encryptShopifyToken } from "@/lib/shopify/security";

type TokenRow = {
  id: string;
  shop_domain: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  access_token_expires_at: string | null;
  refresh_token_expires_at: string | null;
  refresh_lock_until: string | null;
};

const REFRESH_EARLY_MS = 5 * 60 * 1000;
const REFRESH_TOKEN_EARLY_MS = 14 * 24 * 60 * 60 * 1000;
const REFRESH_LOCK_MS = 45 * 1000;

async function readInstallation(admin: ReturnType<typeof createAdminClient>, id: string) {
  const { data, error } = await admin.from("shopify_installations")
    .select("id,shop_domain,encrypted_access_token,encrypted_refresh_token,access_token_expires_at,refresh_token_expires_at,refresh_lock_until")
    .eq("id", id).eq("status", "active").maybeSingle();
  if (error || !data) throw new Error("Shopify installation is unavailable. Reconnect the store if the connection was revoked.");
  return data as TokenRow;
}

function isFresh(row: TokenRow) {
  return Boolean(row.access_token_expires_at &&
    new Date(row.access_token_expires_at).getTime() > Date.now() + REFRESH_EARLY_MS);
}

function refreshTokenHasHealthyLifetime(row: TokenRow) {
  return Boolean(row.refresh_token_expires_at &&
    new Date(row.refresh_token_expires_at).getTime() > Date.now() + REFRESH_TOKEN_EARLY_MS);
}

/**
 * Returns a usable offline access token and rotates Shopify's refresh token
 * before expiry. A short database lease prevents simultaneous webhook/sync
 * requests from racing Shopify's one-time refresh-token rotation.
 */
export async function getShopifyAccessToken(
  installationId: string,
  options: { forceRefresh?: boolean } = {}
): Promise<string> {
  const admin = createAdminClient();
  const forceRefresh = options.forceRefresh === true;
  let row = await readInstallation(admin, installationId);

  if (isFresh(row) && (!forceRefresh || refreshTokenHasHealthyLifetime(row))) return decryptShopifyToken(row.encrypted_access_token);

  if (!row.encrypted_refresh_token || !row.refresh_token_expires_at) {
    throw new Error("Shopify connection uses an outdated token format. Reconnect the store to renew authorization.");
  }
  if (new Date(row.refresh_token_expires_at).getTime() <= Date.now()) {
    throw new Error("Shopify refresh token expired. Reconnect the store to continue syncing.");
  }

  const lockUntil = new Date(Date.now() + REFRESH_LOCK_MS).toISOString();
  let claimed = await admin.from("shopify_installations")
    .update({ refresh_lock_until: lockUntil })
    .eq("id", installationId).eq("status", "active").is("refresh_lock_until", null)
    .select("id").maybeSingle();

  if (!claimed.data) {
    claimed = await admin.from("shopify_installations")
      .update({ refresh_lock_until: lockUntil })
      .eq("id", installationId).eq("status", "active").lt("refresh_lock_until", new Date().toISOString())
      .select("id").maybeSingle();
  }

  if (!claimed.data) {
    // Another request is rotating the token. Wait briefly for its atomic DB
    // update; never attempt a parallel refresh with the same refresh token.
    for (let attempt = 0; attempt < 6; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      row = await readInstallation(admin, installationId);
      if (isFresh(row) && (!forceRefresh || refreshTokenHasHealthyLifetime(row))) return decryptShopifyToken(row.encrypted_access_token);
    }
    throw new Error("Shopify token refresh is already in progress. Retry the request shortly.");
  }

  try {
    row = await readInstallation(admin, installationId);
    if (isFresh(row) && (!forceRefresh || refreshTokenHasHealthyLifetime(row))) return decryptShopifyToken(row.encrypted_access_token);
    if (!row.encrypted_refresh_token || !row.refresh_token_expires_at ||
        new Date(row.refresh_token_expires_at).getTime() <= Date.now()) {
      throw new Error("Shopify refresh token is missing or expired. Reconnect the store.");
    }

    const clientId = process.env.SHOPIFY_API_KEY;
    const clientSecret = process.env.SHOPIFY_API_SECRET;
    if (!clientId || !clientSecret) throw new Error("Shopify API credentials are not configured.");

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: decryptShopifyToken(row.encrypted_refresh_token)
    });
    const response = await fetch(`https://${row.shop_domain}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "Accept": "application/json" },
      body,
      cache: "no-store",
      signal: AbortSignal.timeout(12000)
    });
    const payload = await response.json().catch(() => null) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      refresh_token_expires_in?: number;
      error?: string;
    } | null;

    if (!response.ok || typeof payload?.access_token !== "string" || !payload.access_token ||
        typeof payload.refresh_token !== "string" || !payload.refresh_token ||
        typeof payload.expires_in !== "number" || !Number.isFinite(payload.expires_in) || payload.expires_in <= 0 ||
        typeof payload.refresh_token_expires_in !== "number" || !Number.isFinite(payload.refresh_token_expires_in) || payload.refresh_token_expires_in <= 0) {
      if (payload?.error === "invalid_grant") {
        throw new Error("Shopify refresh token was rejected or expired. Reconnect the store to continue.");
      }
      throw new Error("Shopify token refresh failed. Retry shortly; if it persists, reconnect the store.");
    }

    const now = Date.now();
    const { error } = await admin.from("shopify_installations").update({
      encrypted_access_token: encryptShopifyToken(payload.access_token),
      encrypted_refresh_token: encryptShopifyToken(payload.refresh_token),
      access_token_expires_at: new Date(now + payload.expires_in * 1000).toISOString(),
      refresh_token_expires_at: new Date(now + payload.refresh_token_expires_in * 1000).toISOString(),
      refresh_lock_until: null,
      updated_at: new Date().toISOString()
    }).eq("id", installationId).eq("refresh_lock_until", lockUntil);
    if (error) throw new Error("Shopify refreshed credentials could not be saved securely.");
    return payload.access_token;
  } finally {
    await admin.from("shopify_installations").update({ refresh_lock_until: null })
      .eq("id", installationId).eq("refresh_lock_until", lockUntil);
  }
}
