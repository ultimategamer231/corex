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
    { path: "/qr", title: "QR code: WhatsApp", text: "0770 000 123" },
  ]);
  expect(JSON.stringify(of({ kind: "wifi", wifiName: "Palava", wifiPassword: "secret" }))).toBe(
    '[{"path":"/qr","title":"QR code: Wi-Fi","text":"Palava"}]',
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
