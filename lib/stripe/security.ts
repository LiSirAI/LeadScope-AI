import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verify Stripe's signed webhook envelope against the exact raw request body.
 * The optional clock arguments make timestamp-tolerance behavior testable.
 */
export function verifyStripeSignature(
  rawBody: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300
) {
  if (!header || !secret || !Number.isFinite(nowSeconds) ||
      !Number.isFinite(toleranceSeconds) || toleranceSeconds < 0) return false;

  const fields = header.split(",").map((part) => {
    const separator = part.indexOf("=");
    return separator > 0
      ? [part.slice(0, separator).trim(), part.slice(separator + 1).trim()] as const
      : ["", ""] as const;
  });
  const timestamps = fields.filter(([key]) => key === "t").map(([, value]) => value);
  if (timestamps.length !== 1 || !/^\d{1,12}$/.test(timestamps[0])) return false;

  const timestamp = Number(timestamps[0]);
  if (!Number.isSafeInteger(timestamp) || Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;

  const signatures = fields.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!signatures.length) return false;

  const expected = createHmac("sha256", secret).update(`${timestamps[0]}.${rawBody}`, "utf8").digest();
  return signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const supplied = Buffer.from(signature, "hex");
    return supplied.length === expected.length && timingSafeEqual(expected, supplied);
  });
}
