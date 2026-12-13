import { describe, it, expect } from "vitest";
import { safeCallbackUrl } from "../safe-callback";

describe("safeCallbackUrl", () => {
  it("keeps a same-site path, including query and hash", () => {
    expect(safeCallbackUrl("/item/cheerios?x=1#vote-a1")).toBe("/item/cheerios?x=1#vote-a1");
  });

  it.each([
    [undefined],
    [null],
    [""],
    ["https://evil.example/"],
    ["//evil.example/"],
    ["/\\evil.example"],
    ["javascript:alert(1)"],
    ["item/cheerios"],
    ["/item\n/cheerios"],
  ])("falls back to / for %j", (input) => {
    expect(safeCallbackUrl(input as string | null | undefined)).toBe("/");
  });

  it("takes the first value of a repeated parameter", () => {
    expect(safeCallbackUrl(["/a", "/b"])).toBe("/a");
  });
});
