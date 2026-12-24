// Phone numbers as people in Liberia write them, and WhatsApp's own "click to chat" link.

/** A phone number the way WhatsApp wants it: country code and digits. Null when unusable. */
export function whatsappNumber(phone: string | null | undefined, country = "231"): string | null {
  const international = /^\s*(\+|00)/.test(phone ?? "");
  let digits = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  if (!international) {
    if (digits.startsWith("0")) digits = country + digits.slice(1);
    // Written without the first 0 or the country code.
    else if (!digits.startsWith(country)) digits = country + digits;
  }
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

export function whatsappLink(number: string, text: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`;
}

/**
 * The number as it is stored: +231770001234. Null when it cannot be a phone number.
 * A number without a country code is taken as a number of `country`.
 */
export function phoneE164(phone: string | null | undefined, country = "231"): string | null {
  const digits = whatsappNumber(phone, country);
  return digits && !digits.startsWith("0") ? `+${digits}` : null;
}

/** "+231 77 000 1234": easier to read out and to check. */
export function formatPhone(phone: string | null | undefined): string {
  const match = /^\+231(\d{2})(\d{3})(\d{4})$/.exec(phone ?? "");
  return match ? `+231 ${match[1]} ${match[2]} ${match[3]}` : (phone ?? "");
}
