import { describe, expect, it } from "vitest";
import { guestCode, lookupText, readScan } from "./codes";
import { qrPath } from "@corex/product/qr";
import jsQR from "jsqr";
import { isGuestPath } from "./guest-paths";
import { DEFAULT_WORDING, readOptions } from "./options";
import { amountInput, offlineVisitSchema, visitSchema } from "./schemas";

describe("codes", () => {
  it("reads a code however it is typed", () => {
    for (const text of ["MK-7K24", "mk-7k24", " mk7k24 ", "MK 7K24"])
      expect(guestCode(text)).toBe("MK-7K24");
    for (const text of ["", "MK", "0770001234", "MK-7K24-99", "<b>"])
      expect(guestCode(text)).toBeNull();
    expect(lookupText("0770 001 234")).toBe("+231770001234");
    expect(lookupText("nonsense!")).toBeNull();
  });

  it("knows a guest's code from a table's and from anything else", () => {
    expect(readScan("https://loyalty.example.com/stamp?code=MK-7K24")).toEqual({
      type: "guest",
      code: "MK-7K24",
    });
    expect(readScan("https://loyalty.example.com/t/table01").type).toBe("place");
    expect(readScan("https://loyalty.example.com/stamp?code=%3Cscript%3E").type).toBe("other");
    for (const text of ["hello there", "https://example.com/", "WIFI:S:x;;", "javascript:alert(1)"])
      expect(readScan(text).type).toBe("other");
  });

  it("draws a QR code that the scanner reads", () => {
    const text = "https://loyalty.example.com/stamp?code=MK-7K24";
    const { size, path } = qrPath(text);
    // Paint the path at four pixels per square.
    const px = size * 4;
    const data = new Uint8ClampedArray(px * px * 4).fill(255);
    for (const [, x = "0", y = "0", w = "0"] of path.matchAll(/M(\d+) (\d+)h(\d+)/g))
      for (let row = Number(y) * 4; row < (Number(y) + 1) * 4; row++)
        for (let col = Number(x) * 4; col < (Number(x) + Number(w)) * 4; col++)
          data.fill(0, (row * px + col) * 4, (row * px + col) * 4 + 3);
    expect(jsQR(data, px, px)?.data).toBe(text);
  });
});

describe("guest pages", () => {
  it("covers only the guest's addresses", () => {
    for (const path of ["/me", "/me/menu", "/t/table01", "/link/abc"])
      expect(isGuestPath(path)).toBe(true);
    for (const path of ["/", "/menu", "/messages", "/today", "/stamp", "/reports", "/tables"])
      expect(isGuestPath(path)).toBe(false);
  });
});

describe("options", () => {
  it("falls back to safe values", () => {
    const options = readOptions({
      business: "casino",
      google_review_url: "javascript:alert(1)",
      ratings: false,
      wording_reward: "",
    });
    expect(options).toMatchObject({
      business: "restaurant",
      google_review_url: null,
      ratings: false,
    });
    expect(options.wording_reward).toBe(DEFAULT_WORDING.reward);
    expect(readOptions(null).assistant).toBe(true);
  });
});

describe("amounts", () => {
  const id = "7b0a5c1e-1111-4111-8111-111111111111";
  const bill = (text: string) => visitSchema.safeParse({ id, guest_id: id, bill: text }).data?.bill;

  it("reads what people type and refuses the rest", () => {
    expect([bill("18"), bill("18.5"), bill("1,250.00"), bill("0")]).toEqual([
      1800, 1850, 125_000, 0,
    ]);
    for (const text of ["", "-5", "abc", "1.234", "99999999"]) expect(bill(text)).toBeUndefined();
    expect([amountInput(1850), amountInput(null)]).toEqual(["18.50", ""]);
  });

  it("needs a real code offline", () => {
    const save = (code: string) =>
      offlineVisitSchema.safeParse({ id, code, bill: "5", date: "2026-12-23" });
    expect(save("mk7k24").data?.code).toBe("MK-7K24");
    expect(save("0770001234").success).toBe(false);
  });
});
