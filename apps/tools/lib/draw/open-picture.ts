// Pictures from the person's phone. They are untrusted (TOOL-09): the browser opens them as
// pictures, where scripts never run, and Corex Tools keeps only what it drew again itself.
// Drawing again also turns photos the right way up and drops their place and camera.
import * as z from "zod/mini";
import { ToolError } from "../errors";
import type { Picture } from "./page";

/** A picture as it is saved with the work. */
export const savedPicture = z.object({
  name: z.string().check(z.maxLength(200)),
  data: z
    .string()
    .check(z.maxLength(6_000_000), z.regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+=*$/)),
  width: z.int().check(z.minimum(1), z.maximum(4000)),
  height: z.int().check(z.minimum(1), z.maximum(4000)),
});
export type SavedPicture = z.infer<typeof savedPicture>;

const LARGEST_FILE = 25_000_000;
const LARGEST_SVG = 1_000_000;
/** Phones take photos of 12 to 50 million points. Each one needs 4 bytes while it is open. */
const MOST_POINTS = 64_000_000;

/** What the file is by its first bytes; its name and its own claim do not count. */
export function pictureType(head: Uint8Array): string | null {
  const starts = (...bytes: number[]) => bytes.every((b, i) => head[i] === b);
  const word = (from: number, to: number) => String.fromCharCode(...head.slice(from, to));
  if (starts(0x89, 0x50, 0x4e, 0x47)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (word(0, 4) === "GIF8") return "image/gif";
  if (word(0, 4) === "RIFF" && word(8, 12) === "WEBP") return "image/webp";
  // Photos of newer iPhones. Only some browsers can open them.
  if (word(4, 8) === "ftyp" && /^(hei|hev|mif1|msf1)/.test(word(8, 12))) return "image/heic";
  if (word(4, 8) === "ftyp" && /^avi[fs]/.test(word(8, 12))) return "image/avif";
  const text = new TextDecoder()
    .decode(head)
    .replace(/^\ufeff/, "")
    .trimStart();
  return text.startsWith("<") && /<svg[\s>]/i.test(text) ? "image/svg+xml" : null;
}

/**
 * Opens a file, makes it at most `longest` points long and draws it again. A photo is always
 * kept as JPEG: as PNG it would be ten times as large. A logo keeps its see-through parts.
 */
export async function openPicture(
  file: Blob & { name?: string },
  longest: number,
  {
    photo = false,
    quality = 0.88,
    turn = 0,
  }: {
    photo?: boolean;
    /** How exact a JPEG is, up to 1. */
    quality?: number;
    /** Turned by the person, clockwise: 0, 90, 180 or 270. */
    turn?: number;
  } = {},
): Promise<SavedPicture> {
  if (file.size > LARGEST_FILE) throw new ToolError("picture-too-big");
  const type = pictureType(new Uint8Array(await file.slice(0, 4096).arrayBuffer()));
  if (!type) throw new ToolError("not-a-picture");
  if (type === "image/svg+xml" && file.size > LARGEST_SVG) throw new ToolError("picture-too-big");
  const address =
    type === "image/svg+xml"
      ? // Drawings from design programs often hold a part for other programs. From this kind
        // of address the browser still draws them; scripts and outside files stay dead.
        `data:${type},${encodeURIComponent(await file.text())}`
      : URL.createObjectURL(new Blob([file], { type }));
  const image = new Image();
  try {
    // First only the size, which stands at the start of the file. A small file can claim to
    // be a giant picture, and opening that would take all memory of the phone.
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new ToolError(type === "image/heic" ? "picture-heic" : "picture-broken"));
      image.src = address;
    });
    const [w, h] = [image.naturalWidth || 300, image.naturalHeight || 300];
    if (w * h > MOST_POINTS) throw new ToolError("picture-too-big");
    await image.decode().catch(() => {
      throw new ToolError("picture-broken");
    });
    // A drawing (SVG) has no size of its own, so it is made as sharp as allowed.
    const scale = Math.min(type === "image/svg+xml" ? Infinity : 1, longest / Math.max(w, h));
    const [width, height] = [
      Math.max(1, Math.round(w * scale)),
      Math.max(1, Math.round(h * scale)),
    ];
    const upright = turn % 180 === 0;
    const canvas = document.createElement("canvas");
    canvas.width = upright ? width : height;
    canvas.height = upright ? height : width;
    const pen = canvas.getContext("2d");
    if (!pen) throw new ToolError("no-memory");
    pen.imageSmoothingQuality = "high";
    const flat = photo || type === "image/jpeg";
    if (flat) {
      pen.fillStyle = "#ffffff";
      pen.fillRect(0, 0, canvas.width, canvas.height);
    }
    pen.translate(canvas.width / 2, canvas.height / 2);
    pen.rotate((turn * Math.PI) / 180);
    pen.drawImage(image, -width / 2, -height / 2, width, height);
    let data = "";
    try {
      data = canvas.toDataURL(flat ? "image/jpeg" : "image/png", quality);
    } catch {
      // The browser does not hand out drawings that hold parts of a web page.
      throw new ToolError("picture-broken");
    }
    canvas.width = canvas.height = 0;
    const saved = savedPicture.safeParse({
      name: (file.name ?? "picture").slice(0, 200),
      data,
      width: upright ? width : height,
      height: upright ? height : width,
    });
    if (!saved.success) throw new ToolError("no-memory");
    return saved.data;
  } finally {
    URL.revokeObjectURL(address);
  }
}

const ready = new Map<string, Promise<Picture>>();

/** A saved picture, ready to be drawn. The last few are kept, so typing stays quick. */
export function toPicture(saved: SavedPicture): Promise<Picture> {
  const known = ready.get(saved.data);
  if (known) return known;
  const opening = decode(saved);
  ready.set(saved.data, opening);
  opening.catch(() => ready.delete(saved.data));
  for (const old of ready.keys()) {
    if (ready.size <= 4) break;
    ready.delete(old);
  }
  return opening;
}

async function decode({ data, width, height }: SavedPicture): Promise<Picture> {
  const image = new Image();
  image.src = data;
  await image.decode().catch(() => {
    throw new ToolError("picture-broken");
  });
  if (data.startsWith("data:image/jpeg")) {
    const jpeg = Uint8Array.from(atob(data.slice(data.indexOf(",") + 1)), (c) => c.charCodeAt(0));
    return { width, height, source: image, jpeg };
  }
  return {
    width,
    height,
    source: image,
    pixels() {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const pen = canvas.getContext("2d", { willReadFrequently: true });
      if (!pen) throw new ToolError("no-memory");
      pen.drawImage(image, 0, 0, width, height);
      return pen.getImageData(0, 0, width, height).data;
    },
  };
}
