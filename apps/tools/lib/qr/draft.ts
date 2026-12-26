import * as z from "zod/mini";
import { type PosterBox, posterBoxes, posterLookList } from "@/content/posters";
import { qrKindList } from "@/content/qr";
import { savedPicture } from "../draw/open-picture";
import { cutText, savedChoice, savedColor, savedText as words, savedYes } from "../saved-text";

const picture = z.catch(z.nullable(savedPicture), null);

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
  kind: savedChoice(qrKindList, "website"),
  url: words(limits.url),
  country: z.catch(z.string().check(z.regex(/^\d{1,3}$/)), "231"),
  number: words(limits.number),
  message: words(limits.message),
  text: words(limits.text),
  wifiName: words(limits.wifiName),
  wifiPassword: words(limits.wifiPassword),
  wifiOpen: savedYes,
  /** A Wi-Fi password is saved only when the person asks for it. */
  wifiKeep: savedYes,
  name: words(limits.short),
  company: words(limits.short),
  job: words(limits.short),
  contactEmail: words(limits.email),
  contactUrl: words(limits.url),
  email: words(limits.email),
  subject: words(limits.subject),
  body: words(limits.message),
  /** Words under the code; null means the first ready ones for this kind. */
  words: z.catch(
    z.nullable(
      z.pipe(
        z.string(),
        z.transform((value) => cutText(value, limits.words)),
      ),
    ),
    null,
  ),
  color: z.catch(savedColor, "#0f1f1e"),
  ground: z.catch(savedColor, "#ffffff"),
  logo: picture,
  logoSize: savedChoice(["small", "medium", "large"], "medium"),
  /** What the person wants to download. */
  form: savedChoice(["picture", "poster", "cards", "svg"], "poster"),
  poster: savedChoice(posterLookList, "framed"),
  photo: picture,
  /** Texts of the poster that were changed; the others follow what stands in the code. */
  texts: z.catch(
    z.partialRecord(
      z.enum(Object.keys(posterBoxes) as [PosterBox, ...PosterBox[]]),
      words(posterBoxes.help.longest),
    ),
    {},
  ),
});

export type QrDraft = z.infer<typeof draft>;

/** Saved work, also from an older version, made fit for the form. */
export function qrDraft(saved: unknown): QrDraft {
  const found = draft.safeParse(saved);
  return found.success ? found.data : draft.parse({});
}

export const qrToSave = (draft: QrDraft): QrDraft =>
  draft.wifiKeep ? draft : { ...draft, wifiPassword: "" };
