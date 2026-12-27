export interface ContentSecurityPolicyOptions {
  nonce: string;
  isDev: boolean;
  apiOrigin?: string | null;
}

export function normalizeApiOrigin(apiUrl: string | null | undefined): string | null {
  if (!apiUrl) return null;
  try {
    const parsed = new URL(apiUrl);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return parsed.origin;
  } catch {
    return null;
  }
  return null;
}

export function buildContentSecurityPolicy({
  nonce,
  isDev,
  apiOrigin,
}: ContentSecurityPolicyOptions): string {
  const scriptSrc = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])];
  const connectSrc = ["'self'", ...(apiOrigin ? [apiOrigin] : []), ...(isDev ? ["ws:", "wss:"] : [])];
  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${[...new Set(connectSrc)].join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.join("; ");
}

export function buildSecurityHeaders(options: { isDev: boolean; isHttps: boolean }): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  };
  if (!options.isDev && options.isHttps) {
    headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }
  return headers;
}
