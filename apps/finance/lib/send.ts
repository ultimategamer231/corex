// What the window "Send" needs for one document.
import { whatsappNumber } from "@corex/core/phone";
import { getBusiness, getShow } from "./business";
import { dialCode } from "./countries";
import { demoInstance } from "./demo";
import type { SalesDocument } from "./document";
import { loadSellingSettings } from "./selling";
import type { FinanceDb } from "./supabase";
import { words } from "@/words";

const W = words.selling;

export async function sendingFor(db: FinanceDb, doc: SalesDocument) {
  const [business, show, settings] = await Promise.all([
    getBusiness(),
    getShow(),
    loadSellingSettings(db),
  ]);
  const { buyer, seller } = doc.paper;
  const first = W.greeting(
    buyer.name,
    W.here[doc.kind](doc.kind === "statement" ? "" : (doc.number ?? "")),
    seller.name,
  );
  const due =
    doc.kind === "invoice" && doc.open > 0 && doc.due
      ? W.payBefore(show.money(doc.open, doc.currency), show.day(doc.due))
      : null;
  return {
    id: doc.id,
    kind: doc.kind,
    title: words.papers[doc.kind],
    text: [first, due].filter(Boolean).join("\n"),
    phone: whatsappNumber(buyer.phone, dialCode(business.country)),
    linkDays: settings.link_days,
    demo: demoInstance() !== null,
  };
}
