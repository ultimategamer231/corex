// Finished files: names, saving and the phone's own menu for sending.

/** Letters of Liberian languages that a file name writes in the usual ones. */
const plain: Record<string, string> = {
  Ɛ: "E",
  ɛ: "e",
  Ɔ: "O",
  ɔ: "o",
  Ŋ: "Ng",
  ŋ: "ng",
  Ɓ: "B",
  ɓ: "b",
};

/** "Palava Corner & Sons" becomes "palava-corner-sons": safe on every phone and computer. */
export function fileName(...parts: (string | null | undefined)[]): string {
  const name = parts
    .filter(Boolean)
    .join("-")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[ƐɛƆɔŊŋƁɓ]/g, (letter) => plain[letter] ?? "")
    .replace(/['’]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return name || "corex-tools";
}

/**
 * The same with an end that always stays: "report" and "page 07". A long title is cut
 * instead, or all pages of a file would get one name.
 */
export function endName(title: string, end: string): string {
  const last = fileName(end).slice(0, 40).replace(/-+$/, "");
  const first = fileName(title)
    .slice(0, 59 - last.length)
    .replace(/-+$/, "");
  return `${first}-${last}`;
}

export function fileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** Hands the file to the browser's downloads. */
export function saveFile(blob: Blob, name: string) {
  const address = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some phones read the file only after a question to the person.
  setTimeout(() => URL.revokeObjectURL(address), 120_000);
}

/** What a page says after "saved". */
export const CANNOT_SEND =
  "This browser cannot send files itself. We saved the file. Open WhatsApp or your email and attach it there.";

export type Sent = "sent" | "cancelled" | "saved";

/**
 * Opens the phone's menu with the file itself (TOOL-06). A browser without this menu
 * saves the file, and the page explains how to attach it.
 */
export async function sendFile(blob: Blob, name: string): Promise<Sent> {
  const file = new File([blob], name, { type: blob.type });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] }))
    try {
      await navigator.share({ files: [file] });
      return "sent";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  saveFile(blob, name);
  return "saved";
}
