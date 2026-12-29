import { createHmac, timingSafeEqual } from "node:crypto";

export type ShopifyIdTokenClaims = {
  iss: string;
  dest: string;
  aud: string;
  sub: string;
  sid: string;
  jti: string;
  exp: number;
  nbf: number;
  iat?: number;
};

function decodeBase64UrlJson(value: string): Record<string, unknown> | null {
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null;
  } catch {
    return null;
  }
}

function constantTimeBase64UrlEqual(expected: string, supplied: string) {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(supplied, "utf8");
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b);
}

/**
 * Verify a current Shopify App Bridge ID token.
 * The token proves the Shopify admin user and shop context; it is not an
 * Admin API access token and must never be sent to Shopify's Admin API.
 */
export function verifyShopifyIdToken(
  token: string | null | undefined,
  secret: string | undefined,
  clientId: string | undefined,
  nowSeconds = Math.floor(Date.now() / 1000)
): ShopifyIdTokenClaims | null {
  if (!token || !secret || !clientId || !Number.isFinite(nowSeconds)) return null;

  // Shopify requires strict compact JWS: exactly three unpadded base64url segments.
  const parts = token.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return null;
  const [encodedHeader, encodedPayload, suppliedSignature] = parts;

  const header = decodeBase64UrlJson(encodedHeader);
  const payload = decodeBase64UrlJson(encodedPayload);
  if (!header || !payload || header.alg !== "HS256") return null;

  const expectedSignature = createHmac("sha256", secret)
    .update(encodedHeader + "." + encodedPayload, "utf8")
    .digest("base64url");
  if (!constantTimeBase64UrlEqual(expectedSignature, suppliedSignature)) return null;

  const { iss, dest, aud, sub, sid, jti, exp, nbf, iat } = payload;
  if (typeof dest !== "string" || typeof iss !== "string" || typeof aud !== "string" ||
      typeof sub !== "string" || !sub || typeof sid !== "string" || !sid ||
      typeof jti !== "string" || !jti || typeof exp !== "number" || !Number.isFinite(exp) ||
      typeof nbf !== "number" || !Number.isFinite(nbf)) return null;

  if (aud !== clientId || exp <= nowSeconds || nbf > nowSeconds) return null;
  if (iat !== undefined && (typeof iat !== "number" || !Number.isFinite(iat) || iat > nowSeconds + 60)) return null;

  let destination: URL;
  try {
    destination = new URL(dest);
  } catch {
    return null;
  }
  if (destination.protocol !== "https:" || destination.port !== "" || destination.username !== "" || destination.password !== "" || destination.origin !== dest ||
      !/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(destination.hostname) || iss !== dest + "/admin") return null;

  return {
    iss,
    dest,
    aud,
    sub,
    sid,
    jti,
    exp,
    nbf,
    ...(typeof iat === "number" ? { iat } : {})
  };
}
