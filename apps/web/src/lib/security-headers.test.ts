import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, buildSecurityHeaders, normalizeApiOrigin } from "./security-headers";

describe("security headers", () => {
  it("normalizes only absolute HTTP(S) API URLs", () => {
    expect(normalizeApiOrigin("http://localhost:4000/api/v1")).toBe("http://localhost:4000");
    expect(normalizeApiOrigin("https://api.example.com/v1")).toBe("https://api.example.com");
    expect(normalizeApiOrigin("/api/v1")).toBeNull();
    expect(normalizeApiOrigin("not a url")).toBeNull();
  });

  it("builds a strict production CSP with nonce and API origin", () => {
    const csp = buildContentSecurityPolicy({ nonce: "abc123", isDev: false, apiOrigin: "https://api.example.com" });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("connect-src 'self' https://api.example.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("allows dev eval/HMR without upgrade-insecure-requests", () => {
    const csp = buildContentSecurityPolicy({ nonce: "devnonce", isDev: true, apiOrigin: null });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });

  it("emits HSTS only for production over HTTPS", () => {
    expect(buildSecurityHeaders({ isDev: false, isHttps: true })["Strict-Transport-Security"]).toContain("max-age=31536000");
    expect(buildSecurityHeaders({ isDev: false, isHttps: false })["Strict-Transport-Security"]).toBeUndefined();
    expect(buildSecurityHeaders({ isDev: true, isHttps: true })["Strict-Transport-Security"]).toBeUndefined();
    expect(buildSecurityHeaders({ isDev: false, isHttps: true })["X-Content-Type-Options"]).toBe("nosniff");
  });
});
