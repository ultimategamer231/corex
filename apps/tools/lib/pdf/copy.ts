// Takes parts of an opened PDF over into a new one. Only what a taken page really shows comes
// along: a page that was deleted must not stay hidden in the new file (TOOL-17).
import {
  decodePDFRawStream,
  PDFArray,
  type PDFContext,
  PDFDict,
  type PDFName,
  PDFNull,
  type PDFObject,
  PDFRawStream,
  PDFRef,
} from "@cantoo/pdf-lib";
import { name, type Source, type SourcePage } from "./read";

/** Notes of the program that made the file: who, when, and older versions of the page. */
const PRIVATE = new Set(
  ["Metadata", "PieceInfo", "StructParent", "StructParents", "LastModified"].map(name),
);

/** One source file on its way into the new file. Shared parts are taken over once. */
export class Copier {
  private readonly known = new Map<PDFRef, PDFRef>();
  private readonly waiting: PDFRef[] = [];
  /** Pages, and the lists above them: whatever points there leads to nothing now. */
  private readonly closed: Set<PDFRef>;

  constructor(
    readonly source: Source,
    private readonly to: PDFContext,
  ) {
    this.closed = new Set(
      source.context
        .enumerateIndirectObjects()
        .filter(([, object]) => {
          const type = object instanceof PDFDict ? object.get(name("Type")) : undefined;
          return type === name("Page") || type === name("Pages") || type === name("Catalog");
        })
        .map(([ref]) => ref),
    );
    for (const { ref } of source.pages) if (ref) this.closed.add(ref);
  }

  /** The same thing for the new file. What it points at follows with `finish`. */
  take(value: PDFObject): PDFObject {
    if (value instanceof PDFRef) {
      const known = this.known.get(value);
      if (known) return known;
      const target = this.source.context.lookup(value);
      if (this.closed.has(value) || target === undefined) return PDFNull;
      const ref = this.to.nextRef();
      this.known.set(value, ref);
      this.waiting.push(value);
      return ref;
    }
    if (value instanceof PDFArray) {
      const list = PDFArray.withContext(this.to);
      for (const item of value.asArray()) list.push(this.take(item));
      return list;
    }
    if (value instanceof PDFDict) return this.dict(value);
    if (value instanceof PDFRawStream)
      return PDFRawStream.of(this.dict(value.dict), value.getContents());
    return value;
  }

  dict(value: PDFDict, only?: (key: PDFName, item: PDFObject) => boolean): PDFDict {
    const copy = PDFDict.withContext(this.to);
    for (const [key, item] of value.entries()) {
      if (PRIVATE.has(key) || (only && !only(key, item))) continue;
      const taken = this.take(item);
      if (taken !== PDFNull) copy.set(key, taken);
    }
    return copy;
  }

  /** Whether something of the source came along. */
  has(ref: PDFRef): PDFRef | undefined {
    return this.known.get(ref);
  }

  /** Brings everything over that was pointed at, one after the other and not nested. */
  finish() {
    for (let ref = this.waiting.pop(); ref; ref = this.waiting.pop()) {
      const target = this.known.get(ref);
      const object = this.source.context.lookup(ref);
      if (target && object) this.to.assign(target, this.take(object));
    }
  }
}

/** What stands in a stream; null when this kind of packing is not known here. */
export function unpack(stream: PDFObject | undefined): Uint8Array | null {
  if (!(stream instanceof PDFRawStream)) return null;
  const extras = stream.dict.lookup(name("DecodeParms"));
  // The one extra that changes the order of the bytes; drawing steps almost never have it.
  const lists = extras instanceof PDFArray ? extras.asArray() : [extras];
  const tricky = lists.some(
    (extra) =>
      extra instanceof PDFRef || (extra instanceof PDFDict && extra.get(name("Predictor"))),
  );
  if (tricky) return null;
  try {
    return decodePDFRawStream(stream).decode();
  } catch {
    return null;
  }
}

/** The drawing steps of a page: one stream, or several that belong together. */
export function contentsOf({ context }: Source, page: SourcePage): PDFRawStream[] {
  const value = context.lookup(page.dict.get(name("Contents")));
  const list = value instanceof PDFArray ? value.asArray().map((v) => context.lookup(v)) : [value];
  return list.filter((stream) => stream instanceof PDFRawStream);
}

/** The groups of a page's resources whose entries are called by name in the drawing steps. */
const NAMED = ["XObject", "Font", "Pattern", "Shading", "ExtGState", "Properties"].map(name);

/** Every name in the drawing steps: "/Im3 Do" calls Im3. Too many names do no harm. */
function namesIn(bytes: Uint8Array, into: Set<PDFName>) {
  // One letter for each byte, as pdf-lib reads names. TextDecoder changes some of them.
  let text = "";
  for (let at = 0; at < bytes.length; at += 8192)
    text += String.fromCharCode(...bytes.subarray(at, at + 8192));
  for (const [, word = ""] of text.matchAll(/\/([^\s/<>[\](){}%]+)/g))
    into.add(
      name(
        word.replace(/#([\da-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))),
      ),
    );
}

/** The drawing steps inside of something that has no list of resources of its own. */
function drawnWith(context: PDFContext, item: PDFObject | undefined): PDFRawStream[] {
  const dict = item instanceof PDFRawStream ? item.dict : item;
  if (!(dict instanceof PDFDict) || dict.get(name("Resources"))) return [];
  if (item instanceof PDFRawStream) {
    const picture = dict.get(name("Subtype")) === name("Image");
    return picture ? [] : [item];
  }
  const letters = context.lookup(dict.get(name("CharProcs")));
  if (dict.get(name("Subtype")) !== name("Type3") || !(letters instanceof PDFDict)) return [];
  return letters
    .values()
    .map((letter) => context.lookup(letter))
    .filter((letter) => letter instanceof PDFRawStream);
}

/**
 * The resources of a page without what only other pages use. Many programs give all pages
 * one common list; with it, every picture of the whole file would come along.
 */
export function resourcesFor(copier: Copier, page: SourcePage): PDFDict | null {
  const all = page.resources;
  if (!all) return null;
  const { context } = copier.source;
  const used = new Set<PDFName>();
  const look = (stream: PDFRawStream) => {
    const bytes = unpack(stream);
    if (bytes) namesIn(bytes, used);
    return bytes !== null;
  };
  let sure = contentsOf(copier.source, page).every(look);
  // A drawing, a pattern or a letter that is drawn inside the page may use the page's own
  // list. Then its names count as well.
  const inside = ["XObject", "Pattern", "Font"].flatMap((group) => {
    const list = context.lookup(all.get(name(group)));
    return list instanceof PDFDict ? list.entries() : [];
  });
  const looked = new Set<PDFObject>();
  for (let more = sure; more;) {
    more = false;
    for (const [key, item] of inside) {
      if (!used.has(key) || looked.has(item)) continue;
      looked.add(item);
      for (const steps of drawnWith(context, context.lookup(item))) {
        sure = look(steps) && sure;
        more = true;
      }
    }
  }
  if (!sure) return copier.dict(all);
  const kept = copier.dict(all, () => false);
  for (const [key, item] of all.entries()) {
    const group = context.lookup(item);
    const taken =
      NAMED.includes(key) && group instanceof PDFDict
        ? copier.dict(group, (entry) => used.has(entry))
        : copier.take(item);
    if (taken !== PDFNull) kept.set(key, taken);
  }
  return kept;
}
