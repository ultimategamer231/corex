// Opens a PDF from somebody else (TOOL-17). It only reads: the file itself never changes, and
// nothing that is written in it is run.
import {
  PDFArray,
  type PDFContext,
  PDFDict,
  PDFName,
  PDFNumber,
  type PDFObject,
  PDFParser,
  PDFRawStream,
  PDFRef,
} from "@cantoo/pdf-lib";
import { ToolError } from "../errors";
import { isPdf } from "./is-pdf";

export const name = (text: string) => PDFName.of(text);

/** A part of the page: left, bottom, right, top, in points. */
export type Box = [left: number, bottom: number, right: number, top: number];

export type SourcePage = {
  ref: PDFRef | null;
  dict: PDFDict;
  /** What stands on the page itself or on a node above it. */
  resources: PDFDict | null;
  media: Box;
  /** The part of the page that programs show. */
  shown: Box;
  /** Clockwise: 0, 90, 180 or 270. */
  turn: number;
};

export type Source = { context: PDFContext; catalog: PDFDict; pages: SourcePage[] };

export type PageFacts = { w: number; h: number };
export type FileFacts = {
  /** The size of every page as it is shown, in points. */
  pages: PageFacts[];
  signed: boolean;
};

const A4: Box = [0, 0, 595.28, 841.89];
/** Longer page lists are only counted, not kept. */
const MOST_PAGES = 20_000;

function boxOf(context: PDFContext, value: PDFObject | undefined): Box | null {
  const list = context.lookup(value);
  if (!(list instanceof PDFArray) || list.size() !== 4) return null;
  const [a, b, c, d] = [0, 1, 2, 3].map((i) => {
    const n = context.lookup(list.get(i));
    return n instanceof PDFNumber ? n.asNumber() : NaN;
  }) as Box;
  const box: Box = [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
  return box.every(Number.isFinite) && box[2] - box[0] >= 1 && box[3] - box[1] >= 1 ? box : null;
}

function overlap(one: Box, other: Box): Box | null {
  const box: Box = [
    Math.max(one[0], other[0]),
    Math.max(one[1], other[1]),
    Math.min(one[2], other[2]),
    Math.min(one[3], other[3]),
  ];
  return box[2] - box[0] >= 1 && box[3] - box[1] >= 1 ? box : null;
}

type Inherited = {
  Resources?: PDFObject;
  MediaBox?: PDFObject;
  CropBox?: PDFObject;
  Rotate?: PDFObject;
};
const inheritable = ["Resources", "MediaBox", "CropBox", "Rotate"] as const;

/** The pages in their order. A list that leads in circles or to nothing means a damaged file. */
function readPages(context: PDFContext, catalog: PDFDict): SourcePage[] {
  const pages: SourcePage[] = [];
  const seen = new Set<PDFDict>();
  const waiting: { value: PDFObject | undefined; above: Inherited }[] = [
    { value: catalog.get(name("Pages")), above: {} },
  ];
  while (waiting.length > 0) {
    const { value, above } = waiting.pop() ?? { value: undefined, above: {} };
    const dict = context.lookup(value);
    if (!(dict instanceof PDFDict) || seen.has(dict)) throw new ToolError("pdf-damaged");
    seen.add(dict);
    const here: Inherited = { ...above };
    for (const key of inheritable) here[key] = dict.get(name(key)) ?? above[key];
    const kids = context.lookup(dict.get(name("Kids")));
    if (kids instanceof PDFArray) {
      for (const kid of kids.asArray().toReversed()) waiting.push({ value: kid, above: here });
      if (seen.size + waiting.length > MOST_PAGES) throw new ToolError("pdf-too-many-pages");
      continue;
    }
    const media = boxOf(context, here.MediaBox) ?? A4;
    const crop = boxOf(context, here.CropBox);
    const resources = context.lookup(here.Resources);
    const turn = context.lookup(here.Rotate);
    const turned = turn instanceof PDFNumber ? Math.round(turn.asNumber() / 90) * 90 : 0;
    pages.push({
      ref: value instanceof PDFRef ? value : null,
      dict,
      resources: resources instanceof PDFDict ? resources : null,
      media,
      shown: (crop && overlap(crop, media)) ?? media,
      turn: ((turned % 360) + 360) % 360,
    });
  }
  return pages;
}

/** The file as text, to look for words in it. */
const asText = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes);

export async function readPdfFile(bytes: Uint8Array): Promise<Source> {
  if (!isPdf(bytes)) throw new ToolError("not-a-pdf");
  let context: PDFContext;
  try {
    context = await PDFParser.forBytesWithOptions(bytes, 500).parseDocument();
  } catch (error) {
    // A locked file can also look broken, because its lists are written in secret letters.
    if (/\/Encrypt\s*(<<|\d+\s+\d+\s+R)/.test(asText(bytes))) throw new ToolError("pdf-locked");
    if (error instanceof RangeError) throw new ToolError("no-memory");
    throw new ToolError("pdf-damaged");
  }
  if (context.trailerInfo.Encrypt) throw new ToolError("pdf-locked");
  const catalog = context.lookup(context.trailerInfo.Root);
  if (!(catalog instanceof PDFDict)) throw new ToolError("pdf-damaged");
  const pages = readPages(context, catalog);
  if (pages.length === 0) throw new ToolError("pdf-damaged");
  return { context, catalog, pages };
}

/** Somebody signed this file with a certificate; a drawn signature is only a picture. */
export function isSigned({ context, catalog }: Source): boolean {
  if (catalog.get(name("Perms"))) return true;
  return context.enumerateIndirectObjects().some(([, object]) => {
    if (!(object instanceof PDFDict)) return false;
    // The signature itself, or the box of the form that holds one.
    if (object.get(name("ByteRange")) && object.get(name("Contents"))) return true;
    if (object.get(name("FT")) !== name("Sig")) return false;
    const value = context.lookup(object.get(name("V")));
    return value instanceof PDFDict;
  });
}

export function factsOf(source: Source): FileFacts {
  return {
    pages: source.pages.map(({ shown: [left, bottom, right, top], turn }) => {
      const [w, h] = [right - left, top - bottom];
      return turn % 180 === 0 ? { w, h } : { w: h, h: w };
    }),
    signed: isSigned(source),
  };
}

export const isStream = (value: PDFObject | undefined): value is PDFRawStream =>
  value instanceof PDFRawStream;
