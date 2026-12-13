import { describe, it, expect } from "vitest";
import { isSafeHttpUrl } from "../limits";

// Evidence links are rendered as "View source" anchors on public pages, so a
// stored URL must be something a reader can safely follow.
describe("isSafeHttpUrl", () => {
  it.each(["https://example.com/label.pdf", "http://example.com", "https://fda.gov/x?y=1#z"])(
    "accepts an absolute http(s) link: %s",
    (url) => {
      expect(isSafeHttpUrl(url)).toBe(true);
    }
  );

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    "  javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "ftp://example.com/file",
    "/compare/some-page",
    "example.com",
    "not a url",
    "",
  ])("rejects %j", (url) => {
    expect(isSafeHttpUrl(url)).toBe(false);
  });

  it("rejects a link longer than 2,048 characters", () => {
    expect(isSafeHttpUrl(`https://example.com/${"a".repeat(2048)}`)).toBe(false);
  });

  it("accepts a link of exactly 2,048 characters", () => {
    const prefix = "https://example.com/";
    expect(isSafeHttpUrl(prefix + "a".repeat(2048 - prefix.length))).toBe(true);
  });
});
