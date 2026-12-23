// Certificates (docs/church-plan.md, CHU-18): the words on the paper, and the state of one.
// Used in the browser too.
import type { Database } from "./supabase";

type Row = Database["church"]["Functions"]["certificate_list"]["Returns"][number];
type Empty<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };
export type Certificate = Empty<
  Row,
  | "member_id"
  | "partner_id"
  | "partner"
  | "parents"
  | "place"
  | "church"
  | "signer"
  | "preparer"
  | "signed_at"
  | "reason"
  | "cancelled_by"
  | "cancelled_at"
>;

export const KINDS = {
  baptism: {
    label: "Baptism",
    title: "Certificate of Baptism",
    member: "Member",
    day: "Date of baptism",
    by: "Baptized by",
  },
  dedication: {
    label: "Child dedication",
    title: "Certificate of Dedication",
    member: "Mother or father",
    day: "Date of dedication",
    by: "Dedicated by",
  },
  marriage: {
    label: "Marriage",
    title: "Certificate of Marriage",
    member: "Husband",
    day: "Date of the wedding",
    by: "Married by",
  },
  membership: {
    label: "New member",
    title: "Certificate of Membership",
    member: "Member",
    day: "Received on",
    by: "Received by",
  },
} as const;
export type Kind = keyof typeof KINDS;
export const isKind = (value: unknown): value is Kind =>
  typeof value === "string" && Object.hasOwn(KINDS, value);

export const kindOf = (value: string): Kind => (isKind(value) ? value : "baptism");

/** "6 December 2026" */
export const paperDay = (day: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day));

export type Paper = {
  title: string;
  name: string;
  sentence: string;
  signatures: { name: string; detail: string }[];
};

/** Everything on the paper but the church, the number and the code. */
export function paper(
  c: Pick<
    Certificate,
    | "kind"
    | "name"
    | "partner"
    | "parents"
    | "held_on"
    | "place"
    | "done_by"
    | "signer"
    | "preparer"
  >,
): Paper {
  const kind = kindOf(c.kind);
  const when = `on ${c.held_on ? paperDay(c.held_on) : "the day"}${c.place ? ` at ${c.place}` : ""}`;
  const by = c.done_by ? `, by ${c.done_by}` : "";
  const sentence = {
    baptism: `was baptized in the name of the Father, and of the Son, and of the Holy Ghost, ${when}${by}.`,
    dedication: `${c.parents ? `child of ${c.parents}, ` : ""}was dedicated to the Lord ${when}${by}.`,
    marriage: `were joined together in holy matrimony ${when}${by}.`,
    membership: `was received as a member of this church ${when}${by}.`,
  }[kind];
  return {
    title: KINDS[kind].title,
    name: kind === "marriage" ? `${c.name} and ${c.partner ?? ""}`.trim() : c.name,
    sentence,
    signatures: [
      { name: c.signer ?? "", detail: "Pastor" },
      ...(c.preparer ? [{ name: c.preparer, detail: "Church office" }] : []),
    ],
  };
}

export const STATE = {
  waiting: { label: "Waiting for the pastor to sign", short: "To sign", tone: "warning" },
  signed: { label: "Signed", short: "Signed", tone: "brand" },
  cancelled: { label: "Cancelled", short: "Cancelled", tone: "danger" },
} as const;
export const stateOf = (status: string) => STATE[status as keyof typeof STATE];

/** Where the QR code on the paper leads. */
export const checkLink = (address: string, code: string) => `${address}/certificate/${code}`;
