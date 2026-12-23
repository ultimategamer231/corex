// What a member's QR code says. The code is random and opens nothing by itself (CHU-15):
// for staff it leads to checking in, for everybody else to a page that explains.
const CODE = /^[A-HJ-NP-Z2-9]{12}$/;

export const cardLink = (address: string, code: string): string => `${address}/c/${code}`;

/** The code in what a camera or a person read; null when it is not one of ours. */
export function codeFrom(text: string): string | null {
  const last = text.trim().split(/[/?#]/).filter(Boolean).at(-1) ?? "";
  const code = last.toUpperCase();
  return CODE.test(code) ? code : null;
}
