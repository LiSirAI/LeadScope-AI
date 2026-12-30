import { createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from "node:crypto";
import { getRuntimeSecret } from "@/lib/cloudflare-env";

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function validShopDomain(shop: string) {
  return /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/i.test(shop);
}

export function createOAuthState() {
  return randomBytes(32).toString("hex");
}

export function verifyShopifyQuery(params: URLSearchParams, secret: string) {
  const supplied = params.get("hmac");
  if (!supplied || !secret) return false;
  const entries = [...params.entries()]
    .filter(([key]) => key !== "hmac" && key !== "signature")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`);
  const digest = createHmac("sha256", secret).update(entries.join("&")).digest("hex");
  return safeEqual(digest, supplied);
}

export function encryptShopifyToken(token: string) {
  const raw = getRuntimeSecret("SHOPIFY_TOKEN_ENCRYPTION_KEY");
  if (!raw) throw new Error("SHOPIFY_TOKEN_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("SHOPIFY_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv.toString("base64"), tag.toString("base64"), ciphertext.toString("base64")].join(".");
}

export function decryptShopifyToken(value: string) {
  const raw = getRuntimeSecret("SHOPIFY_TOKEN_ENCRYPTION_KEY");
  if (!raw) throw new Error("SHOPIFY_TOKEN_ENCRYPTION_KEY is not configured.");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("SHOPIFY_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  const [ivText, tagText, ciphertextText] = value.split(".");
  if (!ivText || !tagText || !ciphertextText) throw new Error("Stored Shopify token has an invalid format.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64"));
  decipher.setAuthTag(Buffer.from(tagText, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64")), decipher.final()]).toString("utf8");
}

export function verifyShopifyWebhook(rawBody: string, supplied: string | null, secret: string) {
  if (!supplied || !secret) return false;
  const digest = createHmac("sha256", secret).update(rawBody, "utf8").digest("base64");
  return safeEqual(digest, supplied);
}
