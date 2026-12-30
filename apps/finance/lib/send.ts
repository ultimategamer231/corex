// What the window "Send" needs for one document.
import { whatsappNumber } from "@corex/core/phone";
import { getBusiness, getShow } from "./business";
import { dialCode } from "./countries";
import { demoInstance } from "./demo";
import type { SalesDocument } from "./document";
import { figuresOf, fill, firstWords, subjectOf } from "./letter";
import { canEmail } from "./mail";
import { loadSellingSettings } from "./selling";
import type { FinanceDb } from "./supabase";
import { words } from "@/words";

/** `reminder`: the words of a rule for reminding, and the rule when it did not go out yet. */
export async function sendingFor(
  db: FinanceDb,
  doc: SalesDocument,
  reminder?: { subject: string; words: string; step?: string },
) {
  const [business, show, settings] = await Promise.all([
    getBusiness(),
    getShow(),
    loadSellingSettings(db),
  ]);
  const demo = demoInstance() !== null;
  const { buyer } = doc.paper;
  const figures = figuresOf(doc, show);
  return {
    id: doc.id,
    kind: doc.kind,
    title: words.papers[doc.kind],
    text: reminder ? fill(reminder.words, figures) : firstWords(doc, show),
    subject: reminder ? fill(reminder.subject, figures) : subjectOf(doc),
    ...(reminder ? { reminder: reminder.step ? { step: reminder.step } : {} } : {}),
    // The demo shows it, and says that nothing is sent.
    email: canEmail() || demo ? (buyer.email ?? "") : null,
    phone: whatsappNumber(buyer.phone, dialCode(business.country)),
    linkDays: settings.link_days,
    demo,
  };
}
