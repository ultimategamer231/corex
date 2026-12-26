import { whatsappLink } from "@corex/core/phone";

/** Corex's own WhatsApp, for clients with a question about their subscription. */
export const COREX_WHATSAPP = "231770021026";
export const COREX_EMAIL = "hello@corexlr.com";

export type Say = "pay" | "paid" | "stay";

const TEXT: Record<Say, string> = {
  pay: "I have a question about our invoice.",
  paid: "we want to pay so that our system opens again.",
  stay: "we have a question about our last day.",
};

/** A WhatsApp message to Corex, ready to send. */
export function writeToCorex(what: Say, orgName: string): string {
  return whatsappLink(COREX_WHATSAPP, `Hello Corex, this is ${orgName}: ${TEXT[what]}`);
}
