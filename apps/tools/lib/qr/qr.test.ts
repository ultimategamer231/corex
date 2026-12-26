import jsQR from "jsqr";
import { beforeAll, describe, expect, it } from "vitest";
import { qrKindList, qrKinds } from "@/content/qr";
import { fontsFromDisk } from "../draw/testing";
import { letterReport } from "../draw/text";
import { endName, fileName, fileSize } from "../files";
import { readPhone, showPhone } from "../phone";
import { colorProblem } from "./check";
import { codeFits, type CodeLook, makeCode } from "./code";
import { codeContent, codeWords, readEmail, readWebsite } from "./content";
import { limits, type QrDraft, qrDraft, qrToSave } from "./draft";
import { codeOnly, qrPicture, sharpWidth } from "./picture";

const draft = (part: Partial<QrDraft>) => ({ ...qrDraft(undefined), ...part });
const inside = (part: Partial<QrDraft>) => codeContent(draft(part)).text;

/** The code as a camera sees it, read by another program. */
function read(text: string, spare = false): string | undefined {
  const { size, path } = makeCode(text, spare);
  const unit = 4;
  const wide = (size + 8) * unit;
  const image = new Uint8ClampedArray(wide * wide * 4).fill(255);
  // Every shape is a row of squares: from the left top point to the right bottom one.
  for (let i = 0; i < path.length; i += 13) {
    const [x1, y1, x2, y2] = [path[i + 1], path[i + 2], path[i + 7], path[i + 8]] as [
      number,
      number,
      number,
      number,
    ];
    for (let y = (y1 + 4) * unit; y < (y2 + 4) * unit; y++)
      for (let x = (x1 + 4) * unit; x < (x2 + 4) * unit; x++)
        image.fill(0, (y * wide + x) * 4, (y * wide + x) * 4 + 3);
  }
  return jsQR(image, wide, wide)?.data;
}

describe("phone numbers", () => {
  it("reads them the way people write them (0770 000 123)", () => {
    for (const typed of [
      "0770 000 123",
      "770000123",
      "+231 77 000 0123",
      "00231770000123",
      "231770000123",
      "(0770) 000-123",
    ])
      expect(readPhone(typed, "231"), typed).toBe("+231770000123");
    expect(showPhone("+231770000123")).toBe("+231 77 000 0123");
    expect(readPhone("024 000 1234", "233")).toBe("+233240001234");
    expect(readPhone("+1 202 555 0143", "231")).toBe("+12025550143");
  });
  it("keeps the first 0 where it belongs to the number", () => {
    expect(readPhone("07 01 02 03 04", "225")).toBe("+2250701020304");
    expect(readPhone("+225 07 01 02 03 04", "231")).toBe("+2250701020304");
    expect(readPhone("01 97 12 34 56", "229")).toBe("+2290197123456");
    expect(readPhone("+229 01 97 12 34 56", "231")).toBe("+2290197123456");
    expect(readPhone("229 01 97 12 34 56", "229")).toBe("+2290197123456");
    expect(readPhone("97 12 34 56", "229")).toBeNull();
    expect(readPhone("07 12 34 56", "226")).toBe("+22607123456");
    expect(readPhone("00226 07 12 34 56", "231")).toBe("+22607123456");
    expect(readPhone("70 12 34 56", "226")).toBe("+22670123456");
  });
  it("knows a number that starts like the country's own code", () => {
    expect(readPhone("9123456789", "91")).toBe("+919123456789");
    expect(readPhone("919123456789", "91")).toBe("+919123456789");
    expect(readPhone("47123456", "47")).toBe("+4747123456");
    expect(readPhone("4747123456", "47")).toBe("+4747123456");
  });
  it("leaves out a 0 in brackets after the country code", () => {
    expect(readPhone("+44 (0)7700 900123", "231")).toBe("+447700900123");
    expect(readPhone("0044 (0)7700 900123", "231")).toBe("+447700900123");
    expect(readPhone("+39 (0)6 1234 5678", "231")).toBe("+390612345678");
  });
  it("refuses what cannot be a number", () => {
    for (const typed of ["", "123", "0770", "0770 000 1234 567", "call me", "0770000123x"])
      expect(readPhone(typed, "231"), typed).toBeNull();
  });
});

describe("what stands in the code", () => {
  it("a website, only from the web", () => {
    expect(readWebsite("mybusiness.com")).toBe("https://mybusiness.com/");
    expect(readWebsite("http://shop.example/menu?a=1#x")).toBe("http://shop.example/menu?a=1#x");
    expect(readWebsite("shop.example:8080/a")).toBe("https://shop.example:8080/a");
    for (const typed of [
      "",
      "shop",
      "two words.com",
      "javascript:alert(1)",
      "data:text/html,x",
      "file:///etc",
      "//x.com",
      "https://me:secret@x.com",
      "192.168.1.1",
      "a..b",
    ])
      expect(readWebsite(typed), typed).toBeNull();
  });

  it("WhatsApp, a call and an email", () => {
    const number = { number: "0770 000 123" };
    expect(inside({ kind: "whatsapp", ...number })).toBe("https://wa.me/231770000123");
    expect(inside({ kind: "whatsapp", ...number, message: "Hello, 2 & 3?" })).toBe(
      "https://wa.me/231770000123?text=Hello%2C%202%20%26%203%3F",
    );
    expect(inside({ kind: "call", ...number })).toBe("tel:+231770000123");
    expect(
      inside({
        kind: "email",
        email: "shop@palava.example",
        subject: "Order & more",
        body: "a\nb",
      }),
    ).toBe("mailto:shop@palava.example?subject=Order%20%26%20more&body=a%0Ab");
    for (const typed of ["a@b", "a b@c.com", "a@b.com,c@d.com", "a@b.com?bcc=c@d.com"])
      expect(readEmail(typed), typed).toBeNull();
  });

  it("Wi-Fi, with signs that have a meaning", () => {
    expect(inside({ kind: "wifi", wifiName: "Palava; Corner", wifiPassword: 'pa"ss,w:1\\' })).toBe(
      'WIFI:T:WPA;S:Palava\\; Corner;P:pa\\"ss\\,w\\:1\\\\;;',
    );
    expect(inside({ kind: "wifi", wifiName: "Guests", wifiOpen: true })).toBe(
      "WIFI:T:nopass;S:Guests;;",
    );
    expect(
      codeContent(draft({ kind: "wifi", wifiName: "x", wifiPassword: "short" })).errors,
    ).toEqual({
      wifiPassword: "A Wi-Fi password has at least 8 signs.",
    });
  });

  it("a contact card, where nobody can add lines", () => {
    const text = inside({
      kind: "contact",
      name: "Comfort Gaye",
      number: "0770000123",
      company: "Gaye; Sons, Ltd\nEND:VCARD",
      job: "",
    });
    expect(text?.split("\r\n")).toEqual([
      "BEGIN:VCARD",
      "VERSION:3.0",
      "N:Gaye;Comfort;;;",
      "FN:Comfort Gaye",
      "ORG:Gaye\\; Sons\\, Ltd END:VCARD",
      "TEL;TYPE=CELL:+231770000123",
      "END:VCARD",
    ]);
    expect(inside({ kind: "contact", name: "Comfort" })).toBeNull();
  });

  it("says what is missing, and stays quiet while nothing is typed", () => {
    for (const kind of qrKindList) {
      const content = codeContent(draft({ kind }));
      expect(content.text, kind).toBeNull();
      expect(content.empty, kind).toBe(true);
      expect(Object.values(content.errors).length, kind).toBeGreaterThan(0);
    }
  });
});

describe("the code (TOOL-11)", () => {
  it("is read back by another program, for every kind", () => {
    const full: Partial<QrDraft> = {
      url: "palavacorner.example/menu",
      number: "0770000123",
      message: "Hello, I want to order",
      text: "Kpɛlɛ, école, 100 %\nsecond line 🎉",
      wifiName: "Palava Corner Guests",
      wifiPassword: "rice&fish;2026",
      name: "Comfort Gaye",
      email: "shop@palava.example",
    };
    for (const kind of qrKindList) {
      const text = inside({ ...full, kind });
      expect(text, kind).toBeTruthy();
      expect(read(text ?? ""), kind).toBe(text);
      expect(read(text ?? "", true), kind).toBe(text);
    }
    const longest = "a".repeat(limits.text);
    expect(read(longest, true)).toBe(longest);
  });

  it("knows when a text is too long for any code", () => {
    const text = inside({
      kind: "whatsapp",
      number: "0770000123",
      message: "ɛ".repeat(limits.message),
    });
    expect(codeFits(text ?? "", false)).toBe(true);
    expect(codeFits(text ?? "", true)).toBe(false);
  });

  it("refuses colors that cameras confuse", () => {
    expect(colorProblem("#0f1f1e", "#ffffff")).toBeNull();
    expect(colorProblem("#f2c94c", "#ffffff")).toBe("too-light");
    expect(colorProblem("#ffffff", "#0f1f1e")).toBe("turned-around");
    expect(colorProblem("#14532d", "#14532d")).toBe("too-light");
    expect(colorProblem("#14532d", "#1f3a5f")).not.toBeNull();
  });
});

describe("the picture", () => {
  beforeAll(fontsFromDisk);
  const look: CodeLook = {
    text: "https://a.example/",
    color: "#14532d",
    ground: "#ffffff",
    logo: null,
    logoSize: "medium",
  };
  it("has the Corex line in its own strip below everything else (TOOL-22)", () => {
    const [plain, marked] = [false, true].map((mark) =>
      qrPicture(look, "Scan to chat", mark, letterReport()),
    );
    expect(plain?.spots.map((s) => s.from)).toEqual(["fixed:code", "words"]);
    expect(marked?.spots.map((s) => s.from)).toEqual(["fixed:code", "words", "fixed:corex"]);
    const [, words, line] = marked?.spots ?? [];
    expect(line?.y).toBeGreaterThan((words?.y ?? 0) + (words?.h ?? 0) - 1);
    expect(words?.y).toBeGreaterThan(500);
  });
  it("holds long words on two lines, and works without words", () => {
    const long = qrPicture(look, "W".repeat(limits.words), true, letterReport());
    for (const spot of long.spots) expect(spot.x).toBeGreaterThanOrEqual(0);
    expect(qrPicture(look, "", true, letterReport()).spots).toHaveLength(2);
    expect(codeOnly(look, letterReport()).items.length).toBe(2);
    expect(sharpWidth(look, 1400) % (makeCode(look.text, false).size + 8)).toBe(0);
  });
});

describe("saved work", () => {
  it("leaves out the Wi-Fi password, unless the person wants to keep it", () => {
    const wifi = draft({ kind: "wifi", wifiName: "Guests", wifiPassword: "rice&fish" });
    expect(qrToSave(wifi)).toEqual({ ...wifi, wifiPassword: "" });
    expect(qrToSave({ ...wifi, wifiKeep: true }).wifiPassword).toBe("rice&fish");
  });
  it("opens whatever was saved before", () => {
    for (const saved of [
      undefined,
      null,
      5,
      "x",
      [],
      { kind: "nonsense", url: 7, color: "red", logo: { data: "javascript:1" } },
    ])
      expect(qrDraft(saved)).toMatchObject({
        kind: "website",
        url: "",
        color: "#0f1f1e",
        logo: null,
        words: null,
      });
    const kept = draft({ kind: "wifi", words: "", number: "077" });
    expect(qrDraft(JSON.parse(JSON.stringify(kept)))).toEqual(kept);
    expect(qrDraft({ words: "x".repeat(500) }).words).toHaveLength(limits.words);
  });
  it("opens a text that was cut in the middle of an emoji", () => {
    const saved = draft({ kind: "whatsapp", number: "0770000123", message: "Hello \ud83d" });
    expect(codeContent(saved).text).toBe("https://wa.me/231770000123?text=Hello");
    expect(inside({ kind: "text", text: "Good \udc4d day 👍" })).toBe("Good  day 👍");
    const mail = {
      kind: "email",
      email: "a@b.example",
      subject: "\ud83d",
      body: "x\ud83d",
    } as const;
    expect(inside(mail)).toBe("mailto:a@b.example?body=x");
    const long = { message: "x".repeat(limits.message - 1) + "👍" };
    expect(qrDraft(long).message).toBe("x".repeat(limits.message - 1));
  });
  it("has ready words for every kind, and none when somebody takes them away", () => {
    for (const kind of qrKindList) expect(codeWords(draft({ kind }))).toBe(qrKinds[kind].ready[0]);
    expect(codeWords(draft({ words: "" }))).toBe("");
  });
});

it("gives files names that work everywhere", () => {
  expect(fileName("Palava Corner & Sons", "poster")).toBe("Palava-Corner-Sons-poster");
  expect(fileName("Kpɛlɛ École", null)).toBe("Kpele-Ecole");
  expect(fileName("../../etc/🎉")).toBe("etc");
  expect(fileName("🎉", "")).toBe("corex-tools");
  expect(fileName("x".repeat(200))).toHaveLength(60);
  // The end of a name stays, or every page of a file would be called the same.
  expect(endName("x".repeat(200), "page 07")).toMatch(/^x+-page-07$/);
  expect(endName("x".repeat(200), "page 07")).toHaveLength(60);
  expect(endName("Report 1", `pages ${"1, 3, ".repeat(40)}`).length).toBeLessThanOrEqual(60);
  expect([fileSize(10), fileSize(38_000), fileSize(3_500_000)]).toEqual([
    "1 KB",
    "37 KB",
    "3.3 MB",
  ]);
});
