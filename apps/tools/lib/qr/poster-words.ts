import { qrKinds } from "@/content/qr";
import { type PosterBox, type PosterLook, posterWords } from "@/content/posters";
import { showPhone, readPhone } from "../phone";
import { codeContent, codeWords, readEmail } from "./content";
import type { QrDraft } from "./draft";

export type PosterTexts = Record<PosterBox, string>;

/** A long address fills the poster; its first part is enough for people. */
const short = (address: string) => (address.length > 44 ? (address.split("/")[0] ?? "") : address);

function line(draft: QrDraft): string {
  const { shown } = codeContent(draft);
  if (!shown) return "";
  switch (draft.kind) {
    case "website":
      return short(shown);
    case "whatsapp":
      return `WhatsApp ${shown}`;
    case "wifi":
      return `Wi-Fi: ${shown}`;
    case "contact":
      return (
        showPhone(readPhone(draft.number, draft.country)) || (readEmail(draft.contactEmail) ?? "")
      );
    case "text":
      return "";
    default:
      return shown;
  }
}

/** The texts before anybody changed them, made from what stands in the code. */
export function firstTexts(draft: QrDraft): PosterTexts {
  const { end, step3, big } = posterWords[draft.kind];
  return {
    business: draft.kind === "contact" ? draft.company.trim() || draft.name.trim() : "",
    words: codeWords({ ...draft, words: null }),
    help: `Open your camera, point it at the code and ${end}.`,
    line: line(draft),
    step1: "Open your camera",
    step2: "Point it at the code",
    step3,
    big,
  };
}

/**
 * What to do with changed texts when the content of the code changes: a poster must never
 * show an old number next to a new code. A text that was left out stays out.
 */
export function followContent(before: QrDraft, after: QrDraft): QrDraft {
  const texts = { ...after.texts };
  const drop = (box: PosterBox) => {
    if (texts[box]) delete texts[box];
  };
  if (after.kind !== before.kind) {
    (["help", "line", "step1", "step2", "step3", "big"] as const).forEach(drop);
    const ready: readonly string[] = qrKinds[before.kind].ready;
    const words = after.words !== null && ready.includes(after.words) ? null : after.words;
    return { ...after, words, texts };
  }
  if (after.texts !== before.texts || firstTexts(after).line === firstTexts(before).line)
    return after;
  drop("line");
  return { ...after, texts };
}

export const posterTexts = (draft: QrDraft): PosterTexts => ({
  ...firstTexts(draft),
  ...draft.texts,
  words: codeWords(draft),
});

/** The texts of a look, from top to bottom. A small table card has fewer. */
export function textsOf(look: PosterLook, card: boolean): PosterBox[] {
  const help: PosterBox[] = card ? [] : ["help"];
  switch (look) {
    case "framed":
    case "bold":
    case "half":
    case "stripe":
      return ["business", "words", ...help, "line"];
    case "photo":
      return ["words", ...help, "line", "business"];
    case "clean":
      return ["words", "business", "line"];
    case "steps":
      return ["business", "words", "step1", "step2", "step3"];
    case "big":
      return ["big", "business", "line"];
  }
}
