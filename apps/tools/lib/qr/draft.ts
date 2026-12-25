import { z } from "zod";
import { type PosterBox, posterBoxes, type PosterLook, posterLookList } from "@/content/posters";
import { type QrKind, qrKindList } from "@/content/qr";
import { savedPicture } from "../draw/open-picture";

/** A text that is cut rather than refused, so that old or odd work always opens. */
const words = (longest: number) =>
  z
    .string()
    .catch("")
    .transform((value) => value.slice(0, longest));
const color = (fallback: string) =>
  z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .catch(fallback);

export const limits = {
  url: 500,
  number: 30,
  message: 300,
  text: 500,
  wifiName: 64,
  wifiPassword: 63,
  short: 80,
  email: 120,
  subject: 120,
  words: 60,
} as const;

const draft = z.object({
  kind: z.enum(qrKindList as [QrKind, ...QrKind[]]).catch("website"),
  url: words(limits.url),
  country: z
    .string()
    .regex(/^\d{1,3}$/)
    .catch("231"),
  number: words(limits.number),
  message: words(limits.message),
  text: words(limits.text),
  wifiName: words(limits.wifiName),
  wifiPassword: words(limits.wifiPassword),
  wifiOpen: z.boolean().catch(false),
  /** A Wi-Fi password is saved only when the person asks for it. */
  wifiKeep: z.boolean().catch(false),
  name: words(limits.short),
  company: words(limits.short),
  job: words(limits.short),
  contactEmail: words(limits.email),
  contactUrl: words(limits.url),
  email: words(limits.email),
  subject: words(limits.subject),
  body: words(limits.message),
  /** Words under the code; null means the first ready ones for this kind. */
  words: z
    .string()
    .transform((value) => value.slice(0, limits.words))
    .nullable()
    .catch(null),
  color: color("#0f1f1e"),
  ground: color("#ffffff"),
  logo: savedPicture.nullable().catch(null),
  logoSize: z.enum(["small", "medium", "large"]).catch("medium"),
  /** What the person wants to download. */
  form: z.enum(["picture", "poster", "cards", "svg"]).catch("poster"),
  poster: z.enum(posterLookList as [PosterLook, ...PosterLook[]]).catch("framed"),
  photo: savedPicture.nullable().catch(null),
  /** Texts of the poster that were changed; the others follow what stands in the code. */
  texts: z
    .partialRecord(
      z.enum(Object.keys(posterBoxes) as [PosterBox, ...PosterBox[]]),
      words(posterBoxes.help.longest),
    )
    .catch({}),
});

export type QrDraft = z.infer<typeof draft>;

/** Saved work, also from an older version, made fit for the form. */
export function qrDraft(saved: unknown): QrDraft {
  const found = draft.safeParse(saved);
  return found.success ? found.data : draft.parse({});
}

export const qrToSave = (draft: QrDraft): QrDraft =>
  draft.wifiKeep ? draft : { ...draft, wifiPassword: "" };
