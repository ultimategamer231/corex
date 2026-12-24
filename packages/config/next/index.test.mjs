import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders, withCorex } from "./index.mjs";

describe("securityHeaders", () => {
  const names = securityHeaders().map((h) => h.key);

  it.each([
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "Referrer-Policy",
    "Permissions-Policy",
  ])("includes %s", (name) => {
    expect(names).toContain(name);
  });

  it("forbids framing through CSP frame-ancestors", () => {
    expect(contentSecurityPolicy()).toContain("frame-ancestors 'none'");
  });

  it("opens the camera and same-app frames only where an app asks for them", () => {
    /** @param {import("./index.mjs").CspOptions} options @param {string} key */
    const value = (options, key) => securityHeaders(options).find((h) => h.key === key)?.value;
    expect(value({}, "Permissions-Policy")).toContain("camera=()");
    expect(value({ camera: true }, "Permissions-Policy")).toContain("camera=(self)");
    expect(value({}, "X-Frame-Options")).toBe("DENY");
    expect(value({ ownFrames: true }, "X-Frame-Options")).toBe("SAMEORIGIN");
    expect(contentSecurityPolicy({ ownFrames: true })).toContain("frame-ancestors 'self'");
  });

  it("only allows eval in development", () => {
    expect(contentSecurityPolicy({ dev: false })).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ dev: true })).toContain("unsafe-eval");
  });

  it("adds extra script origins such as an analytics beacon", () => {
    expect(
      contentSecurityPolicy({ scriptSrc: ["https://static.cloudflareinsights.com"] }),
    ).toContain("script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com");
  });

  it("adds extra connect origins such as the Supabase URL", () => {
    expect(contentSecurityPolicy({ connectSrc: ["https://xyz.supabase.co"] })).toContain(
      "connect-src 'self' https://xyz.supabase.co",
    );
  });
});

describe("supabaseUrl", () => {
  const csp = contentSecurityPolicy({ supabaseUrl: "https://xyz.supabase.co/" });

  it("allows API and realtime connections to the project", () => {
    expect(csp).toContain("connect-src 'self' https://xyz.supabase.co wss://xyz.supabase.co");
  });

  it("allows Storage images such as the organization logo", () => {
    expect(csp).toContain("img-src 'self' data: blob: https://xyz.supabase.co");
  });
});

describe("withCorex", () => {
  it("applies security headers to every route and keeps app headers", async () => {
    const config = withCorex({
      headers: async () => [{ source: "/x", headers: [{ key: "X-Test", value: "1" }] }],
    });
    const headers = (await config.headers?.()) ?? [];
    expect(headers[0]?.source).toBe("/:path*");
    expect(headers[1]?.source).toBe("/x");
    expect(config.poweredByHeader).toBe(false);
    expect(config.transpilePackages).toContain("@corex/ui");
  });
});
