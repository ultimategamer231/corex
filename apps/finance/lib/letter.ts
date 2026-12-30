// The words of an email: what somebody wrote, with the figures of the document filled in.
import { darkEnough, inkOn } from "@corex/pdf/paper-colors";
import { words } from "@/words";
import type { SalesDocument } from "./document";
import type { Show } from "./show";

const W = words.selling;

/** What stands in curly brackets in the words of a reminder. */
export type Figures = {
  name: string;
  number: string;
  amount: string;
  day: string;
  business: string;
};
export const PLACES = ["name", "number", "amount", "day", "business"] as const;

/** Fills in the places. A name that somebody wrote with brackets in it is never filled again. */
export const fill = (text: string, figures: Figures) =>
  text.replace(
    /\{(name|number|amount|day|business)\}/g,
    (_, place: keyof Figures) => figures[place],
  );

export function figuresOf(doc: SalesDocument, show: Show): Figures {
  const { buyer, seller } = doc.paper;
  const invoice = doc.kind === "invoice" ? doc : null;
  return {
    name: buyer.name,
    number: doc.kind === "statement" ? "" : (doc.number ?? ""),
    amount: invoice ? show.money(invoice.open, invoice.currency) : "",
    day: invoice?.due ? show.day(invoice.due) : "",
    business: seller.name,
  };
}

/** "Hello Ruth, here is invoice 12 from Palm Store." and what is still to be paid. */
export function firstWords(doc: SalesDocument, show: Show): string {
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
  return [first, due].filter(Boolean).join("\n");
}

/** "Invoice 12 from Palm Store" */
export const subjectOf = (doc: SalesDocument) =>
  W.subject(
    [words.papers[doc.kind], doc.kind === "statement" ? null : doc.number]
      .filter(Boolean)
      .join(" "),
    doc.paper.seller.name,
  );

const safe = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

/** The email, as text and as a page: plain enough for every email program, in the client's color. */
export function letter(doc: SalesDocument, text: string, link: string, show: Show) {
  const { seller, look } = doc.paper;
  const color = darkEnough(look.color);
  const open = W.openIn[doc.kind];
  const facts: [string, string][] =
    doc.kind === "invoice" && doc.open > 0
      ? [
          [W.stillOpen, show.money(doc.open, doc.currency)],
          ...(doc.due ? ([[W.due, show.day(doc.due)]] as [string, string][]) : []),
        ]
      : [];
  const contact = [seller.name, seller.phone, seller.email].filter((v): v is string => Boolean(v));
  const paragraphs = text
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px">${safe(p).replaceAll("\n", "<br>")}</p>`)
    .join("");
  const rows = facts
    .map(
      ([label, value]) =>
        `<tr><td style="padding:4px 24px 4px 0;color:#53565c">${safe(label)}</td><td style="padding:4px 0;font-weight:700">${safe(value)}</td></tr>`,
    )
    .join("");
  return {
    text: [
      text.trim(),
      ...(facts.length > 0 ? [facts.map(([l, v]) => `${l}: ${v}`).join("\n")] : []),
      `${open}: ${link}`,
      W.attached,
      contact.join("\n"),
    ].join("\n\n"),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head><body style="margin:0;padding:24px 16px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#1c1f24"><div style="max-width:560px;margin:0 auto"><p style="margin:0 0 20px;padding:0 0 12px;border-bottom:2px solid ${color};font-size:20px;font-weight:700;color:${color}">${safe(seller.name)}</p>${paragraphs}${rows ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;font-size:16px">${rows}</table>` : ""}<p style="margin:0 0 20px"><a href="${safe(link)}" style="display:inline-block;padding:12px 22px;border-radius:6px;background:${color};color:${inkOn(color)};font-weight:700;text-decoration:none">${safe(open)}</a></p><p style="margin:0;font-size:14px;color:#53565c">${safe(W.attached)}<br>${contact.map(safe).join("<br>")}</p></div></body></html>`,
  };
}
