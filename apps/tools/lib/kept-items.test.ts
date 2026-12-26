import { expect, it } from "vitest";
import { keptItems, openWork } from "./kept-items";

it("names what will be cleared in plain words", () => {
  expect(
    keptItems({
      drafts: { cv: { name: " Mary Doe " }, qr: {}, "invoice-look": "bold", business: {} },
      documents: [{}, {}],
    }),
  ).toEqual([
    { label: "Invoices and receipts", count: 2 },
    { label: "Your business details and logo", count: 1 },
    { label: "CV of Mary Doe", count: 1 },
    { label: "The QR code you are making", count: 1 },
    { label: "Your choices, such as colors", count: 1 },
  ]);
  expect(keptItems({ drafts: { cv: null }, documents: [] })).toEqual([
    { label: "The CV you are writing", count: 1 },
  ]);
  expect(keptItems({ drafts: {}, documents: [] })).toEqual([]);
});

it("offers begun work again, without a password", () => {
  const of = (qr: unknown) => openWork({ drafts: { qr }, documents: [] });
  expect(of({ kind: "whatsapp", number: "0770 000 123" })).toEqual([
    { tool: "qr", path: "/qr", title: "QR code: WhatsApp", text: "0770 000 123" },
  ]);
  expect(JSON.stringify(of({ kind: "wifi", wifiName: "Palava", wifiPassword: "secret" }))).toBe(
    '[{"tool":"qr","path":"/qr","title":"QR code: Wi-Fi","text":"Palava"}]',
  );
  for (const nothing of [
    undefined,
    null,
    [],
    {},
    { kind: "website", url: " " },
    { kind: "toString" },
  ])
    expect(of(nothing)).toEqual([]);
});

it("offers an unfinished invoice and receipt, and the saved ones", () => {
  const of = (drafts: Record<string, unknown>, documents: unknown[] = []) =>
    openWork({ drafts, documents }).map(({ path, title, text }) => [path, title, text]);
  const invoice = { id: "", content: { number: "0025", customer: " Mary Doe ", items: [] } };
  expect(of({ invoice }, [{}, {}])).toEqual([
    ["/invoices#invoice", "Invoice 0025", "Mary Doe"],
    ["/invoices#list", "Your invoices and receipts", "2 saved"],
  ]);
  // No customer yet: the first item says what it is about.
  expect(of({ invoice: { id: "", content: { items: [{ name: "Rice" }] } } })).toEqual([
    ["/invoices#invoice", "Invoice", "Rice"],
  ]);
  expect(of({ receipt: { id: "", content: { number: "7", from: "Joseph" } } })).toEqual([
    ["/invoices#receipt", "Receipt 7", "Joseph"],
  ]);
  // In the list already, or nothing typed.
  expect(of({ invoice: { ...invoice, id: "a1b2c3d4" } })).toEqual([]);
  for (const nothing of [null, {}, { id: "", content: null }, { id: "", content: { items: 3 } }])
    expect(of({ invoice: nothing, receipt: nothing })).toEqual([]);
});

it("goes on with the CV at its step", () => {
  const of = (cv: unknown) => openWork({ drafts: { cv }, documents: [] });
  expect(of({ name: " Mary Doe ", at: "work" })).toEqual([
    { tool: "cv", path: "/cv", title: "CV of Mary Doe", text: "Step 3 of 10: Work" },
  ]);
  // The number is the one that the form shows, also after a move or with a look that sorts.
  const step = (cv: object) => of({ name: "Mary", ...cv })[0]?.text;
  expect(step({ at: "work", order: ["work", "summary"] })).toBe("Step 2 of 10: Work");
  expect(step({ at: "work", style: { look: "student" } })).toBe("Step 4 of 10: Work");
  expect(of({ name: "", role: "Driver", at: "ready" })).toEqual([
    { tool: "cv", path: "/cv", title: "Your CV", text: "Ready to download" },
  ]);
  expect(of({ name: "", work: [{ job: "Cook" }], at: "work" })).toHaveLength(1);
  const empty = { name: " ", at: "work", work: [{ job: "" }], hidden: ["own"], photo: null };
  for (const nothing of [null, {}, empty, [], "x"]) expect(of(nothing)).toEqual([]);
});
