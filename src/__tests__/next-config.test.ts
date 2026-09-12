import { describe, it, expect } from "vitest";
import nextConfig from "../../next.config";

async function siteWideHeaders(): Promise<Record<string, string>> {
  const rules = await nextConfig.headers!();
  const out: Record<string, string> = {};
  for (const rule of rules) {
    // Only the catch-all rule is asserted here; specific-path rules would need
    // real matching.
    if (rule.source === "/(.*)" || rule.source === "/:path*") {
      for (const h of rule.headers) out[h.key.toLowerCase()] = h.value;
    }
  }
  return out;
}

describe("security headers", () => {
  it("stops the site being framed by other origins", async () => {
    const h = await siteWideHeaders();
    expect(h["x-frame-options"]).toBe("DENY");
  });

  it("disables MIME sniffing", async () => {
    const h = await siteWideHeaders();
    expect(h["x-content-type-options"]).toBe("nosniff");
  });

  it("keeps full URLs off third-party referrers", async () => {
    const h = await siteWideHeaders();
    expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("opts out of powerful browser features the site never uses", async () => {
    const h = await siteWideHeaders();
    expect(h["permissions-policy"]).toContain("camera=()");
    expect(h["permissions-policy"]).toContain("microphone=()");
    expect(h["permissions-policy"]).toContain("geolocation=()");
  });
});
