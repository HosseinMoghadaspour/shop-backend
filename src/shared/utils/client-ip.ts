import type { Context } from "hono";

type NodeRequestBindings = {
  incoming?: {
    socket?: {
      remoteAddress?: string | null;
    };
  };
};

function normalizeIp(value: string | null | undefined): string | null {
  if (!value) return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  return trimmed.startsWith("::ffff:") ? trimmed.slice(7) : trimmed;
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (ip === "127.0.0.1" || ip === "::1") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.")) return true;

  const private172 = /^172\.(\d{1,3})\./.exec(ip);
  if (private172) {
    const secondOctet = Number(private172[1]);
    return secondOctet >= 16 && secondOctet <= 31;
  }

  return /^f[cd]/i.test(ip) || /^fe[89ab]/i.test(ip);
}

/**
 * Resolves the client IP for rate limiting.
 *
 * Proxy headers (X-Forwarded-For / X-Real-IP) are only trusted when the direct
 * peer is a loopback or private network address (e.g. a local reverse proxy
 * such as IIS/ARR). Direct public clients cannot spoof their IP to bypass
 * login and OTP rate limits.
 */
export function getClientIp(c: Context): string {
  const bindings = (c as unknown as { env?: NodeRequestBindings }).env;
  const peerIp = normalizeIp(bindings?.incoming?.socket?.remoteAddress);

  if (peerIp && isPrivateOrLoopbackIp(peerIp)) {
    // The closest proxy appends the address it actually saw as the last entry.
    const forwardedParts = c.req.header("x-forwarded-for")?.split(",") ?? [];
    const forwarded = normalizeIp(forwardedParts[forwardedParts.length - 1]);
    const realIp = normalizeIp(c.req.header("x-real-ip"));
    const proxyClientIp = forwarded ?? realIp;

    if (proxyClientIp) {
      return proxyClientIp;
    }
  }

  return peerIp ?? "unknown";
}
