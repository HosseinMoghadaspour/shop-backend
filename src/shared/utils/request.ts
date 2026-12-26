import type { Context } from "hono";

/**
 * Detects HTTPS requests, including deployments behind a reverse proxy that
 * terminates TLS and forwards the original protocol in X-Forwarded-Proto.
 */
export function isSecureRequest(c: Context): boolean {
  const forwardedProto = c.req
    .header("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();

  if (forwardedProto) {
    return forwardedProto === "https";
  }

  return new URL(c.req.url).protocol === "https:";
}
