// Makes the new PDF: chosen pages in their new order, turned, and with the Corex line below
// the page where there is no account (TOOL-17, TOOL-22). The opened files never change.
import {
  PDFArray,
  PDFBool,
  PDFContext,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  type PDFObject,
  PDFRawStream,
  PDFRef,
  PDFStreamWriter,
  PDFString,
} from "@cantoo/pdf-lib";
import { contentsOf, Copier, resourcesFor, unpack } from "./copy";
import type { OrderPage } from "./order";
import { type Box, name, readPdfFile, type Source, type SourcePage } from "./read";

/** Which page of which opened file, both counted from 0, and how far it is turned. */
export type WantedPage = Pick<OrderPage, "file" | "page" | "turn">;

const n = (value: number) => {
  const text = value.toFixed(4).replace(/\.?0+$/, "");
  return text === "-0" ? "0" : text;
};
const numbers = (to: PDFContext, values: number[]) => {
  const list = PDFArray.withContext(to);
  for (const value of values) list.push(PDFNumber.of(Number(n(value))));
  return list;
};

/** The line as a small drawing that every page can use, with its size in points. */
type Line = { ref: PDFRef; w: number; h: number };

async function takeLine(to: PDFContext, bytes: Uint8Array): Promise<Line> {
  const source = await readPdfFile(bytes);
  const [page] = source.pages;
  if (!page) throw new Error("no-line");
  const copier = new Copier(source, to);
  const drawing = drawingOf(copier, page, to);
  if (!drawing) throw new Error("no-line");
  copier.finish();
  return { ref: drawing, w: page.media[2], h: page.media[3] };
}

/**
 * The page as one closed drawing. What it does to colors, places and edges stays inside, so
 * nothing on it can hide the line, and the line cannot fall onto it.
 */
function drawingOf(copier: Copier, page: SourcePage, to: PDFContext): PDFRef | null {
  const contents = contentsOf(copier.source, page);
  const [first] = contents;
  const dict = PDFDict.withContext(to);
  dict.set(name("Type"), name("XObject"));
  dict.set(name("Subtype"), name("Form"));
  dict.set(name("BBox"), numbers(to, page.shown));
  const resources = resourcesFor(copier, page);
  if (resources) dict.set(name("Resources"), resources);
  if (first && contents.length === 1) {
    for (const key of ["Filter", "DecodeParms"]) {
      const value = first.dict.get(name(key));
      if (value) dict.set(name(key), copier.take(value));
    }
    return to.register(PDFRawStream.of(dict, first.getContents()));
  }
  const parts = contents.map(unpack);
  if (parts.some((part) => part === null)) return null;
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + (part?.length ?? 0) + 1, 0));
  let at = 0;
  for (const part of parts) {
    if (part) whole.set(part, at);
    at += (part?.length ?? 0) + 1;
    whole[at - 1] = 10;
  }
  const packed = to.flateStream(whole);
  for (const [key, value] of dict.entries()) packed.dict.set(key, value);
  return to.register(packed);
}

/** Room for the line below the page as it is seen, whatever way the page is turned. */
export function withLine(
  shown: Box,
  turn: number,
  line: { w: number; h: number },
  /** How many points one step on this page is; more than 1 only on very large drawings. */
  points = 1,
) {
  const [left, bottom, right, top] = shown;
  const [w, h] = turn % 180 === 0 ? [right - left, top - bottom] : [top - bottom, right - left];
  // As large as on an A4 page, larger on a poster and smaller on a till receipt.
  const size =
    Math.min(
      Math.max(0.35, Math.min(6, (Math.min(w, h * 1.2) * points) / 595)),
      (w * points * 0.94) / line.w,
    ) / points;
  const room = line.h * size;
  const middle = turn % 180 === 0 ? (left + right) / 2 : (bottom + top) / 2;
  const half = (line.w * size) / 2;
  // Where the drawing's right and up point to on the page, then the place of its corner.
  const place =
    turn === 0
      ? {
          box: [left, bottom - room, right, top],
          at: [size, 0, 0, size, middle - half, bottom - room],
        }
      : turn === 90
        ? {
            box: [left, bottom, right + room, top],
            at: [0, size, -size, 0, right + room, middle - half],
          }
        : turn === 180
          ? {
              box: [left, bottom, right, top + room],
              at: [-size, 0, 0, -size, middle + half, top + room],
            }
          : {
              box: [left - room, bottom, right, top],
              at: [0, -size, size, 0, left - room, middle + half],
            };
  return { box: place.box as Box, at: place.at };
}

/** Boxes of a form become drawings: without the form around them they would be empty. */
type Stamp = { ref: PDFRef; at: number[] };

function stampOf(copier: Copier, box: PDFDict): Stamp | null {
  const { context } = copier.source;
  const looks = context.lookup(box.get(name("AP")));
  if (!(looks instanceof PDFDict)) return null;
  let normal = context.lookup(looks.get(name("N")));
  let ref = looks.get(name("N"));
  if (normal instanceof PDFDict && !(normal instanceof PDFRawStream)) {
    // A box to tick has one drawing for each of its states.
    const state = box.get(name("AS"));
    if (!(state instanceof PDFName)) return null;
    ref = normal.get(state);
    normal = context.lookup(ref);
  }
  if (!(normal instanceof PDFRawStream) || !(ref instanceof PDFRef)) return null;
  const read = (value: PDFObject | undefined, count: number) => {
    const list = context.lookup(value);
    if (!(list instanceof PDFArray) || list.size() !== count) return null;
    const values = list.asArray().map((item) => {
      const found = context.lookup(item);
      return found instanceof PDFNumber ? found.asNumber() : NaN;
    });
    return values.every(Number.isFinite) ? values : null;
  };
  const rect = read(box.get(name("Rect")), 4);
  const own = read(normal.dict.get(name("BBox")), 4);
  if (!rect || !own) return null;
  const [a, b, c, d, e, f] = (read(normal.dict.get(name("Matrix")), 6) ?? [1, 0, 0, 1, 0, 0]) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const [x0, y0, x1, y1] = own as [number, number, number, number];
  const corners = [
    [x0, y0],
    [x1, y0],
    [x0, y1],
    [x1, y1],
  ] as [number, number][];
  const xs = corners.map(([x, y]) => a * x + c * y + e);
  const ys = corners.map(([x, y]) => b * x + d * y + f);
  const [left, low] = [Math.min(...xs), Math.min(...ys)];
  const [wide, high] = [Math.max(...xs) - left, Math.max(...ys) - low];
  const [r0, r1, r2, r3] = rect as [number, number, number, number];
  if (wide <= 0 || high <= 0) return null;
  const [sx, sy] = [Math.abs(r2 - r0) / wide, Math.abs(r3 - r1) / high];
  const taken = copier.take(ref);
  if (!(taken instanceof PDFRef)) return null;
  return {
    ref: taken,
    at: [sx, 0, 0, sy, Math.min(r0, r2) - left * sx, Math.min(r1, r3) - low * sy],
  };
}

const HIDDEN = 2;
const NO_VIEW = 32;
/** What a link may do in the new file. Scripts, programs and sending a form are left out. */
const LINKS = [name("URI")];

type Extras = { notes: PDFObject[]; stamps: Stamp[]; lost: number };

function extrasOf(copier: Copier, page: SourcePage): Extras {
  const { context } = copier.source;
  const extras: Extras = { notes: [], stamps: [], lost: 0 };
  const list = context.lookup(page.dict.get(name("Annots")));
  if (!(list instanceof PDFArray)) return extras;
  for (const item of list.asArray()) {
    const note = context.lookup(item);
    if (!(note instanceof PDFDict)) continue;
    const kind = note.get(name("Subtype"));
    const marks = context.lookup(note.get(name("F")));
    const flags = marks instanceof PDFNumber ? marks.asNumber() : 0;
    if (kind === name("Widget")) {
      if (flags & (HIDDEN | NO_VIEW)) continue;
      const stamp = stampOf(copier, note);
      if (stamp) extras.stamps.push(stamp);
      else if (isFilled(context, note)) extras.lost += 1;
      continue;
    }
    if (kind === name("Popup")) continue;
    const action = context.lookup(note.get(name("A")));
    const allowed =
      action instanceof PDFDict && LINKS.some((type) => action.get(name("S")) === type);
    if (kind === name("Link") && !allowed) continue;
    const gone = ["P", "Parent", "Popup", "IRT", "AA", "Dest", ...(allowed ? [] : ["A"])].map(name);
    const copy = copier.dict(note, (key) => !gone.includes(key));
    const act = copy.lookup(name("A"));
    // One action can call the next one.
    if (act instanceof PDFDict) act.delete(name("Next"));
    extras.notes.push(copy);
  }
  return extras;
}

/** A box of a form with a value but without a drawing of it, which this tool cannot show. */
function isFilled(context: PDFContext, box: PDFDict): boolean {
  let field: PDFObject | undefined = box;
  for (let up = 0; up < 20 && field instanceof PDFDict; up++) {
    const value = context.lookup(field.get(name("V")));
    if (value instanceof PDFString || value instanceof PDFHexString)
      return value.decodeText().trim() !== "";
    field = context.lookup(field.get(name("Parent")));
  }
  return false;
}

/** Layers that were switched off stay off: they could be notes nobody should see. */
function layersOf(copiers: Copier[], to: PDFContext): PDFDict | null {
  const groups = PDFArray.withContext(to);
  const off = PDFArray.withContext(to);
  for (const copier of copiers) {
    const { context, catalog } = copier.source;
    const all = context.lookup(catalog.get(name("OCProperties")));
    if (!(all instanceof PDFDict)) continue;
    const start = context.lookup(all.get(name("D")));
    const listed = (dict: PDFObject | undefined, key: string) => {
      const list = dict instanceof PDFDict ? context.lookup(dict.get(name(key))) : undefined;
      return list instanceof PDFArray ? list.asArray() : [];
    };
    const none = start instanceof PDFDict && start.get(name("BaseState")) === name("OFF");
    const [on, hidden] = [new Set(listed(start, "ON")), new Set(listed(start, "OFF"))];
    for (const ref of listed(all, "OCGs")) {
      const taken = ref instanceof PDFRef ? copier.has(ref) : undefined;
      if (!taken) continue;
      groups.push(taken);
      if (none ? !on.has(ref) : hidden.has(ref)) off.push(taken);
    }
  }
  if (groups.size() === 0) return null;
  const start = PDFDict.withContext(to);
  start.set(name("OFF"), off);
  start.set(name("Order"), PDFArray.withContext(to));
  const layers = PDFDict.withContext(to);
  layers.set(name("OCGs"), groups);
  layers.set(name("D"), start);
  return layers;
}

export type Built = {
  bytes: Uint8Array<ArrayBuffer>;
  /** Filled boxes of a form that could not be taken over. */
  lost: number;
};

/** The parts of a page that go along as they are. */
const PAGE_PARTS = ["Group", "UserUnit"].map(name);
const BOXES = ["MediaBox", "CropBox", "BleedBox", "TrimBox", "ArtBox"];

export async function buildPdf(
  sources: Source[],
  wanted: WantedPage[],
  {
    line: lineFile,
    title,
    made,
    progress = () => undefined,
  }: {
    /** The Corex line as a PDF of one small page; null for people with an account. */
    line: Uint8Array | null;
    title: string;
    made: Date;
    progress?: (done: number) => Promise<void> | void;
  },
): Promise<Built> {
  const to = PDFContext.create();
  const copiers = sources.map((source) => new Copier(source, to));
  const line = lineFile ? await takeLine(to, lineFile) : null;
  const tree = PDFDict.withContext(to);
  const treeRef = to.register(tree);
  const kids = PDFArray.withContext(to);
  let lost = 0;
  let done = 0;
  for (const { file, page: number, turn } of wanted) {
    const copier = copiers[file];
    const page = copier?.source.pages[number];
    if (!copier || !page) throw new Error("no-page");
    const { context } = copier.source;
    const unit = context.lookup(page.dict.get(name("UserUnit")));
    const points = unit instanceof PDFNumber && unit.asNumber() > 0 ? unit.asNumber() : 1;
    const turned = (page.turn + turn) % 360;
    const extras = extrasOf(copier, page);
    lost += extras.lost;

    const sheet = PDFDict.withContext(to);
    sheet.set(name("Type"), name("Page"));
    sheet.set(name("Parent"), treeRef);
    for (const key of PAGE_PARTS) {
      const value = page.dict.get(key);
      const taken = value ? copier.take(value) : undefined;
      if (taken && taken !== PDFNull) sheet.set(key, taken);
    }
    if (turned) sheet.set(name("Rotate"), PDFNumber.of(turned));
    if (extras.notes.length > 0) {
      const notes = PDFArray.withContext(to);
      for (const note of extras.notes) notes.push(to.register(note));
      sheet.set(name("Annots"), notes);
    }

    const drawing = line || extras.stamps.length > 0 ? drawingOf(copier, page, to) : null;
    const drawings = PDFDict.withContext(to);
    let steps = "";
    const draw = (called: string, ref: PDFRef, at: number[]) => {
      drawings.set(name(called), ref);
      steps += `q ${at.map(n).join(" ")} cm /${called} Do Q\n`;
    };
    if (drawing) draw("CorexPage", drawing, [1, 0, 0, 1, 0, 0]);
    extras.stamps.forEach(({ ref, at }, i) => draw(`CorexBox${i}`, ref, at));
    if (line) {
      const place = withLine(page.shown, turned, line, points);
      draw("CorexLine", line.ref, place.at);
      sheet.set(name("MediaBox"), numbers(to, place.box));
    } else {
      for (const key of BOXES) {
        const box = page.dict.get(name(key));
        if (box) sheet.set(name(key), copier.take(box));
      }
      sheet.set(name("MediaBox"), numbers(to, page.media));
      sheet.set(name("CropBox"), numbers(to, page.shown));
    }

    if (drawing) {
      const resources = PDFDict.withContext(to);
      resources.set(name("XObject"), drawings);
      sheet.set(name("Resources"), resources);
      sheet.set(name("Contents"), to.register(to.flateStream(steps)));
    } else {
      // Nothing to add, or packed in a way we do not know: the drawing steps stay as they are.
      const resources = resourcesFor(copier, page) ?? PDFDict.withContext(to);
      const contents = PDFArray.withContext(to);
      const own = page.dict.get(name("Contents"));
      if (steps) contents.push(to.register(to.flateStream("q\n")));
      const streams = context.lookup(own);
      for (const item of streams instanceof PDFArray ? streams.asArray() : own ? [own] : [])
        contents.push(copier.take(item));
      if (steps) {
        contents.push(to.register(to.flateStream(`\nQ\n${steps}`)));
        const before = resources.lookup(name("XObject"));
        const all = PDFDict.withContext(to);
        for (const [key, value] of before instanceof PDFDict ? before.entries() : [])
          all.set(key, value);
        for (const [key, value] of drawings.entries()) all.set(key, value);
        resources.set(name("XObject"), all);
      }
      sheet.set(name("Resources"), resources);
      sheet.set(name("Contents"), contents);
    }
    copier.finish();
    kids.push(to.register(sheet));
    done += 1;
    await progress(done);
  }

  tree.set(name("Type"), name("Pages"));
  tree.set(name("Kids"), kids);
  tree.set(name("Count"), PDFNumber.of(kids.size()));
  const catalog = PDFDict.withContext(to);
  catalog.set(name("Type"), name("Catalog"));
  catalog.set(name("Pages"), treeRef);
  const layers = layersOf(copiers, to);
  if (layers) catalog.set(name("OCProperties"), layers);
  const show = PDFDict.withContext(to);
  show.set(name("DisplayDocTitle"), PDFBool.True);
  catalog.set(name("ViewerPreferences"), show);
  for (const copier of copiers) copier.finish();
  to.trailerInfo.Root = to.register(catalog);
  const about = PDFDict.withContext(to);
  about.set(name("Title"), PDFHexString.fromText(title));
  about.set(name("Producer"), PDFHexString.fromText("Corex Tools"));
  about.set(name("CreationDate"), PDFString.fromDate(made));
  to.trailerInfo.Info = to.register(about);
  const bytes = await PDFStreamWriter.forContext(to, 200).serializeToBuffer();
  return { bytes, lost };
}
