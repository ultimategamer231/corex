import { formatPhone, phoneE164 } from "@corex/core/phone";

/**
 * Countries for the list before a phone number: Liberia, its neighbours, then by name.
 * `digits` is the length of a full number there, without the first 0, where all have one.
 */
export const countries: { code: string; name: string; digits?: number }[] = [
  { code: "231", name: "Liberia" },
  { code: "232", name: "Sierra Leone", digits: 8 },
  { code: "224", name: "Guinea", digits: 9 },
  { code: "225", name: "Ivory Coast", digits: 10 },
  { code: "233", name: "Ghana", digits: 9 },
  { code: "234", name: "Nigeria", digits: 10 },
  { code: "61", name: "Australia", digits: 9 },
  { code: "32", name: "Belgium" },
  { code: "229", name: "Benin", digits: 10 },
  { code: "226", name: "Burkina Faso", digits: 8 },
  { code: "237", name: "Cameroon", digits: 9 },
  { code: "238", name: "Cape Verde", digits: 7 },
  { code: "86", name: "China", digits: 11 },
  { code: "20", name: "Egypt", digits: 10 },
  { code: "33", name: "France", digits: 9 },
  { code: "220", name: "Gambia", digits: 7 },
  { code: "49", name: "Germany" },
  { code: "245", name: "Guinea-Bissau", digits: 9 },
  { code: "91", name: "India", digits: 10 },
  { code: "39", name: "Italy" },
  { code: "254", name: "Kenya", digits: 9 },
  { code: "961", name: "Lebanon" },
  { code: "223", name: "Mali", digits: 8 },
  { code: "212", name: "Morocco", digits: 9 },
  { code: "31", name: "Netherlands", digits: 9 },
  { code: "227", name: "Niger", digits: 8 },
  { code: "47", name: "Norway", digits: 8 },
  { code: "250", name: "Rwanda", digits: 9 },
  { code: "966", name: "Saudi Arabia", digits: 9 },
  { code: "221", name: "Senegal", digits: 9 },
  { code: "27", name: "South Africa", digits: 9 },
  { code: "34", name: "Spain", digits: 9 },
  { code: "46", name: "Sweden" },
  { code: "228", name: "Togo", digits: 8 },
  { code: "90", name: "Turkey", digits: 10 },
  { code: "256", name: "Uganda", digits: 9 },
  { code: "971", name: "United Arab Emirates", digits: 9 },
  { code: "44", name: "United Kingdom", digits: 10 },
  { code: "1", name: "United States, Canada", digits: 10 },
];

/**
 * Where the first 0 belongs to the number, also from abroad: Ivory Coast, Italy, Benin (01
 * since the end of 2024) and Burkina Faso (mobile numbers such as 07).
 */
const KEEPS_ZERO = new Set(["225", "39", "229", "226"]);

/** Countries whose numbers are checked closer: 7 to 9 digits in Liberia, 01 first in Benin. */
const SHAPES = [
  { code: "+231", shape: /^\+231\d{7,9}$/ },
  { code: "+229", shape: /^\+22901\d{8}$/ },
];

/** "+231770000123" from what people type, or null when it cannot be a phone number. */
export function readPhone(typed: string, country: string): string | null {
  const number = fullNumber(typed, country);
  const known = SHAPES.find(({ code }) => number?.startsWith(code));
  return number && known && !known.shape.test(number) ? null : number;
}

function fullNumber(typed: string, country: string): string | null {
  if (/[^\d\s()+./-]/.test(typed)) return null;
  const local = !/^\s*(\+|00)/.test(typed);
  const digits = typed.replace(/\D/g, "");
  // In India and Norway a number can start with the same digits as the country's own code.
  if (local && digits.length === countries.find(({ code }) => code === country)?.digits)
    if (!digits.startsWith("0")) return phoneE164(`+${country}${digits}`);
  if (local && KEEPS_ZERO.has(country))
    return phoneE164(
      `+${digits.startsWith(country) && digits.length > 10 ? "" : country}${digits}`,
    );
  // "+44 (0)7700 900123": from abroad this 0 is left out, except where it belongs to the number.
  const abroad = /^\s*(?:\+|00)\s*(?:225|226|229|39)/.test(typed)
    ? typed
    : typed.replace(/\(0\)/, "");
  return phoneE164(local ? typed : abroad, country);
}

export const showPhone = (number: string | null) => formatPhone(number);
