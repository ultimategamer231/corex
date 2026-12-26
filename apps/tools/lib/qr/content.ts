// What stands in the code: one text per kind, in the form that phones understand.
import { whatsappLink } from "@corex/core/phone";
import { qrKinds } from "@/content/qr";
import { readPhone, showPhone } from "../phone";
import type { QrDraft } from "./draft";
import { wholeSigns } from "../saved-text";

export type Field = keyof QrDraft;

export type Content = {
  /** The text inside the code, or null while something is missing or wrong. */
  text: string | null;
  /** The same for people, to check before printing. */
  shown: string;
  errors: Partial<Record<Field, string>>;
  /** Nothing is typed yet: no reason to complain. */
  empty: boolean;
};

/** A website address as browsers want it, or null. Only the web, never "javascript:". */
export function readWebsite(typed: string): string | null {
  const text = typed.trim();
  if (!text || /\s/.test(text)) return null;
  const web = /^https?:\/\//i.test(text);
  if (!web && (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(text) || text.startsWith("//"))) return null;
  try {
    const url = new URL(web ? text : `https://${text}`);
    const named = /^[^.]+(\.[^.]+)*\.[^.\d][^.]*$/.test(url.hostname);
    if (!named || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export const readEmail = (typed: string): string | null => {
  const text = typed.trim();
  return /^[^\s@,;:<>()"\\?&%#]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(text) ? text : null;
};

/** Signs with a meaning in a Wi-Fi code get a "\" in front. */
const wifi = (text: string) => text.replace(/[\\;,":]/g, "\\$&");
const card = (text: string) =>
  text
    .trim()
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\s+/g, " ");

const wrongNumber = "This does not look like a full phone number.";
const wrongUrl = "This does not look like a website address, such as mybusiness.com.";
const wrongEmail = "This does not look like an email address, such as name@example.com.";

export function codeContent(draft: QrDraft): Content {
  const errors: Content["errors"] = {};
  const done = (text: string, shown: string, empty = false): Content => ({
    text: Object.keys(errors).length || empty ? null : wholeSigns(text),
    shown,
    errors,
    empty,
  });

  switch (draft.kind) {
    case "website": {
      const url = readWebsite(draft.url);
      if (!url) errors.url = draft.url.trim() ? wrongUrl : "Type the website address.";
      return done(
        url ?? "",
        (url ?? "").replace(/^https?:\/\//, "").replace(/\/$/, ""),
        !draft.url.trim(),
      );
    }
    case "whatsapp":
    case "call": {
      const number = readPhone(draft.number, draft.country);
      if (!number) errors.number = draft.number.trim() ? wrongNumber : "Type the phone number.";
      const digits = (number ?? "").slice(1);
      const message = wholeSigns(draft.message).trim();
      const text =
        draft.kind === "call"
          ? `tel:+${digits}`
          : message
            ? whatsappLink(digits, message)
            : `https://wa.me/${digits}`;
      return done(text, showPhone(number), !draft.number.trim());
    }
    case "text": {
      const text = draft.text.trim();
      if (!text) errors.text = "Type the text.";
      return done(text, text, !text);
    }
    case "wifi": {
      const name = draft.wifiName.trim();
      if (!name) errors.wifiName = "Type the name of the Wi-Fi.";
      if (!draft.wifiOpen && draft.wifiPassword.length < 8)
        errors.wifiPassword = draft.wifiPassword
          ? "A Wi-Fi password has at least 8 signs."
          : "Type the password, or choose “No password”.";
      const secret = draft.wifiOpen ? "T:nopass" : "T:WPA";
      const password = draft.wifiOpen ? "" : `P:${wifi(draft.wifiPassword)};`;
      return done(
        `WIFI:${secret};S:${wifi(name)};${password};`,
        name,
        !name && !draft.wifiPassword,
      );
    }
    case "contact": {
      const name = draft.name.trim().replace(/\s+/g, " ");
      const number = readPhone(draft.number, draft.country);
      const [mail, site] = [readEmail(draft.contactEmail), readWebsite(draft.contactUrl)];
      if (!name) errors.name = "Type the name.";
      if (draft.number.trim() && !number) errors.number = wrongNumber;
      if (draft.contactEmail.trim() && !mail) errors.contactEmail = wrongEmail;
      if (draft.contactUrl.trim() && !site) errors.contactUrl = wrongUrl;
      if (!draft.number.trim() && !draft.contactEmail.trim())
        errors.number = "Type a phone number or an email address.";
      const last = name.lastIndexOf(" ");
      const lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:${card(name.slice(last + 1))};${card(last > 0 ? name.slice(0, last) : "")};;;`,
        `FN:${card(name)}`,
        draft.company.trim() && `ORG:${card(draft.company)}`,
        draft.job.trim() && `TITLE:${card(draft.job)}`,
        number && `TEL;TYPE=CELL:${number}`,
        mail && `EMAIL:${mail}`,
        site && `URL:${site}`,
        "END:VCARD",
      ];
      const nothing = ![draft.name, draft.number, draft.contactEmail].some((v) => v.trim());
      return done(lines.filter(Boolean).join("\r\n"), name, nothing);
    }
    case "email": {
      const to = readEmail(draft.email);
      if (!to) errors.email = draft.email.trim() ? wrongEmail : "Type the email address.";
      const extra = [
        ["subject", wholeSigns(draft.subject).trim()],
        ["body", wholeSigns(draft.body).trim()],
      ].flatMap(([key, value]) => (value ? [`${key}=${encodeURIComponent(value)}`] : []));
      return done(
        `mailto:${to ?? ""}${extra.length ? `?${extra.join("&")}` : ""}`,
        to ?? "",
        !draft.email.trim(),
      );
    }
  }
}

/** The words under the code: own ones, or the first ready ones. Empty means none. */
export const codeWords = (draft: QrDraft): string => draft.words ?? qrKinds[draft.kind].ready[0];
