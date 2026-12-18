import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Formats `X-Motivebox-Signature: sha256=<hex>` matching Rust `HmacSigner::sign_webhook_header`.
 */
export function signWebhookHeader(payload: Buffer | string, secret: string): string {
  const mac = createHmac("sha256", secret).update(payload).digest("hex");
  return `sha256=${mac}`;
}

/**
 * Constant-time verification of `X-Motivebox-Signature: sha256=<hex>`.
 */
export function verifyWebhookHeader(
  payload: Buffer,
  headerValue: string | undefined,
  secret: string
): boolean {
  if (!headerValue || !headerValue.startsWith("sha256=")) {
    return false;
  }
  const providedHex = headerValue.slice("sha256=".length);
  if (!/^[0-9a-f]{64}$/i.test(providedHex)) {
    return false;
  }
  const expected = createHmac("sha256", secret).update(payload).digest();
  const provided = Buffer.from(providedHex, "hex");
  if (expected.length !== provided.length) {
    return false;
  }
  return timingSafeEqual(expected, provided);
}
