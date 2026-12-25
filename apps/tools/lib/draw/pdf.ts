// Writes a PDF with real text and only the letters it uses. Made for our own pages; files
// from other people are handled by the PDF tools, not here.
import { type FontFile, fontOf } from "./fonts";
import type { TextItem } from "./letters";
import type { Page, Picture } from "./page";
import { CLOSE, CUBIC, eachStep, LINE, MOVE, type Path, QUAD } from "./path";

const latin = (text: string) => {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
};

/** At most four places behind the point, never in the form 1e-7. */
function num(value: number): string {
  const text = value.toFixed(4).replace(/\.?0+$/, "");
  return text === "-0" || text === "" ? "0" : text;
}

const hex4 = (value: number) => value.toString(16).padStart(4, "0");

/** A text of the file's own details, in UTF-16 so that every language works. */
const textString = (text: string) => {
  let out = "<feff";
  for (let i = 0; i < text.length; i++) out += hex4(text.charCodeAt(i));
  return `${out}>`;
};

const color = (hex: string) =>
  [1, 3, 5].map((i) => num(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

/** Smaller where the browser can do it; a PDF is also right without. */
async function squeeze(
  data: Uint8Array<ArrayBuffer>,
): Promise<{ data: Uint8Array; filter: string }> {
  if (typeof CompressionStream === "undefined") return { data, filter: "" };
  const stream = new Response(data).body?.pipeThrough(new CompressionStream("deflate"));
  if (!stream) return { data, filter: "" };
  const small = new Uint8Array(await new Response(stream).arrayBuffer());
  return { data: small, filter: "/Filter/FlateDecode" };
}

function drawPath(path: Path): string {
  let out = "";
  const n = (at: number) => num(path[at] ?? 0);
  let [px, py] = [0, 0];
  eachStep(path, (op, i) => {
    if (op === MOVE) out += `${n(i)} ${n(i + 1)} m\n`;
    else if (op === LINE) out += `${n(i)} ${n(i + 1)} l\n`;
    else if (op === CUBIC) out += `${[0, 1, 2, 3, 4, 5].map((k) => n(i + k)).join(" ")} c\n`;
    else if (op === QUAD) {
      // PDF knows only the other kind of curve.
      const [cx, cy, x, y] = [0, 1, 2, 3].map((k) => path[i + k] ?? 0) as [
        number,
        number,
        number,
        number,
      ];
      out += `${[px + ((cx - px) * 2) / 3, py + ((cy - py) * 2) / 3, x + ((cx - x) * 2) / 3, y + ((cy - y) * 2) / 3, x, y].map(num).join(" ")} c\n`;
    } else if (op === CLOSE) out += "h\n";
    if (op === QUAD) [px, py] = [path[i + 2] ?? 0, path[i + 3] ?? 0];
    else if (op === CUBIC) [px, py] = [path[i + 4] ?? 0, path[i + 5] ?? 0];
    else if (op !== CLOSE) [px, py] = [path[i] ?? 0, path[i + 1] ?? 0];
  });
  return out;
}

type Used = { name: string; glyphs: Map<number, string> };

function drawText(item: TextItem, used: Map<FontFile, Used>): string {
  let out = "";
  const { size } = item.style;
  for (const run of item.shaped.runs) {
    const font = fontOf(run.file);
    if (!font || run.glyphs.length === 0) continue;
    const entry = used.get(run.file) ?? { name: `F${used.size + 1}`, glyphs: new Map() };
    used.set(run.file, entry);
    const start = run.xs[0] ?? 0;
    let parts = "";
    let open = false;
    // Where a reader's program stands after the widths alone, in units of the size.
    let expected = start / size;
    run.glyphs.forEach((glyph, i) => {
      if (!entry.glyphs.has(glyph)) entry.glyphs.set(glyph, run.chars[i] ?? "");
      const x = (run.xs[i] ?? 0) / size;
      const move = Math.round((expected - x) * 1000);
      if (move !== 0) {
        parts += `${open ? ">" : ""}${move}`;
        open = false;
        expected -= move / 1000;
      }
      parts += `${open ? "" : "<"}${hex4(glyph)}`;
      open = true;
      expected += font.width(glyph) / font.em;
    });
    const [x, y] = item.turned ? [item.x, item.y - start] : [item.x + start, item.y];
    const s = num(size);
    // The page is turned over so that y points down; letters are turned back here.
    const matrix = item.turned ? `0 -${s} -${s} 0` : `${s} 0 0 -${s}`;
    out += `BT\n/${entry.name} 1 Tf\n${matrix} ${num(x)} ${num(y)} Tm\n[${parts}${open ? ">" : ""}]TJ\nET\n`;
  }
  return out ? `${color(item.style.color)} rg\n${out}` : "";
}

export type PdfDetails = { title: string; author?: string; made: Date; producer?: string };

/** Points of a PDF for one measure of the screen. */
const POINT = 0.75;

export async function pagesToPdf(
  pages: Page[],
  details: PdfDetails,
): Promise<Uint8Array<ArrayBuffer>> {
  const objects: Uint8Array[][] = [];
  const add = (...parts: (string | Uint8Array)[]) =>
    objects.push(parts.map((p) => (typeof p === "string" ? latin(p) : p)));
  const reserve = () => objects.push([]);
  const fill = (id: number, ...parts: (string | Uint8Array)[]) => {
    objects[id - 1] = parts.map((p) => (typeof p === "string" ? latin(p) : p));
  };
  const stream = async (dictionary: string, data: Uint8Array<ArrayBuffer>, ready = false) => {
    const small = ready ? { data, filter: "" } : await squeeze(data);
    return add(
      `<<${dictionary}${small.filter}/Length ${small.data.length}>>\nstream\n`,
      small.data,
      "\nendstream",
    );
  };

  const [catalog, tree, info] = [reserve(), reserve(), reserve()];
  const resources = reserve();
  const used = new Map<FontFile, Used>();
  const pictures = new Map<Picture, { name: string; id: number }>();

  async function addPicture(picture: Picture) {
    const size = `/Type/XObject/Subtype/Image/Width ${picture.width}/Height ${picture.height}/BitsPerComponent 8`;
    if (picture.jpeg)
      return stream(
        `${size}/ColorSpace/DeviceRGB/Filter/DCTDecode`,
        new Uint8Array(picture.jpeg),
        true,
      );
    const pixels = picture.pixels?.();
    if (!pixels) throw new Error("A picture without data");
    const points = picture.width * picture.height;
    const [rgb, alpha] = [new Uint8Array(points * 3), new Uint8Array(points)];
    let clear = false;
    for (let i = 0; i < points; i++) {
      for (let c = 0; c < 3; c++) rgb[i * 3 + c] = pixels[i * 4 + c] ?? 0;
      const a = pixels[i * 4 + 3] ?? 255;
      alpha[i] = a;
      clear ||= a < 255;
    }
    const mask = clear ? await stream(`${size}/ColorSpace/DeviceGray`, alpha) : 0;
    return stream(`${size}/ColorSpace/DeviceRGB${mask ? `/SMask ${mask} 0 R` : ""}`, rgb);
  }

  const pageIds: number[] = [];
  for (const page of pages) {
    let content = `q\n${POINT} 0 0 -${POINT} 0 ${num(page.h * POINT)} cm\n`;
    for (const item of page.items) {
      if (item.kind === "fill") content += `${color(item.color)} rg\n${drawPath(item.path)}f\n`;
      else if (item.kind === "stroke")
        content += `q\n${color(item.color)} RG\n${num(item.width)} w\n${item.round ? "1 J 1 j\n" : ""}${item.dash ? `[${item.dash.map(num).join(" ")}] 0 d\n` : ""}${drawPath(item.path)}S\nQ\n`;
      else if (item.kind === "text") content += drawText(item, used);
      else {
        let known = pictures.get(item.picture);
        if (!known) {
          known = { name: `I${pictures.size + 1}`, id: await addPicture(item.picture) };
          pictures.set(item.picture, known);
        }
        const clip = item.clip ? `${drawPath(item.clip)}W n\n` : "";
        content += `q\n${clip}${num(item.w)} 0 0 -${num(item.h)} ${num(item.x)} ${num(item.y + item.h)} cm\n/${known.name} Do\nQ\n`;
      }
    }
    const body = await stream("", latin(`${content}Q\n`));
    pageIds.push(
      add(
        `<</Type/Page/Parent ${tree} 0 R/MediaBox[0 0 ${num(page.w * POINT)} ${num(page.h * POINT)}]/Resources ${resources} 0 R/Contents ${body} 0 R>>`,
      ),
    );
  }

  const fonts: string[] = [];
  for (const [file, { name, glyphs }] of used) {
    const font = fontOf(file);
    if (!font) continue;
    const kept = [...glyphs].sort(([a], [b]) => a - b);
    const per = 1000 / font.em;
    // Six letters in front tell a program that this is only a part of the font.
    const tag = [...file].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 26 ** 6, kept.length);
    const prefix = Array.from({ length: 6 }, (_, i) =>
      String.fromCharCode(65 + (Math.floor(tag / 26 ** i) % 26)),
    ).join("");
    const base = `/${prefix}+${font.name}`;
    const data = await stream("", font.only(new Set(glyphs.keys())));
    const descriptor = add(
      `<</Type/FontDescriptor/FontName${base}/Flags 4/FontBBox[-1000 -400 2000 1200]/ItalicAngle 0/Ascent ${num(font.ascent * per)}/Descent ${num(-font.descent * per)}/CapHeight ${num(font.capHeight * per)}/StemV 80/FontFile2 ${data} 0 R>>`,
    );
    const widths = kept.map(([g]) => `${g}[${num(font.width(g) * per)}]`).join("");
    const cid = add(
      `<</Type/Font/Subtype/CIDFontType2/BaseFont${base}/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/FontDescriptor ${descriptor} 0 R/DW 1000/W[${widths}]/CIDToGIDMap/Identity>>`,
    );
    // Which letter each shape stands for: copying and searching work with it.
    const rows = kept.map(
      ([g, char]) =>
        `<${hex4(g)}><${Array.from({ length: char.length }, (_, i) => hex4(char.charCodeAt(i))).join("")}>`,
    );
    const groups: string[] = [];
    for (let i = 0; i < rows.length; i += 100) {
      const part = rows.slice(i, i + 100);
      groups.push(`${part.length} beginbfchar\n${part.join("\n")}\nendbfchar`);
    }
    const unicode = await stream(
      "",
      latin(
        `/CIDInit/ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo<</Registry(Adobe)/Ordering(UCS)/Supplement 0>>def\n/CMapName/Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000><ffff>\nendcodespacerange\n${groups.join("\n")}\nendcmap\nCMapName currentdict/CMap defineresource pop\nend\nend`,
      ),
    );
    const id = add(
      `<</Type/Font/Subtype/Type0/BaseFont${base}/Encoding/Identity-H/DescendantFonts[${cid} 0 R]/ToUnicode ${unicode} 0 R>>`,
    );
    fonts.push(`/${name} ${id} 0 R`);
  }

  fill(
    resources,
    `<</Font<<${fonts.join("")}>>/XObject<<${[...pictures.values()].map((p) => `/${p.name} ${p.id} 0 R`).join("")}>>>>`,
  );
  fill(
    catalog,
    `<</Type/Catalog/Pages ${tree} 0 R/Lang(en)/ViewerPreferences<</DisplayDocTitle true>>>>`,
  );
  fill(
    tree,
    `<</Type/Pages/Kids[${pageIds.map((id) => `${id} 0 R`).join(" ")}]/Count ${pageIds.length}>>`,
  );
  const stamp = details.made.toISOString().replace(/[-:T]/g, "").slice(0, 14);
  fill(
    info,
    `<</Title${textString(details.title)}${details.author ? `/Author${textString(details.author)}` : ""}${details.producer ? `/Producer${textString(details.producer)}` : ""}/CreationDate(D:${stamp}Z)>>`,
  );

  // The file itself: a head, the objects, and a list of where each one begins.
  const chunks: Uint8Array[] = [latin("%PDF-1.7\n%\u00e2\u00e3\u00cf\u00d3\n")];
  let at = chunks[0]?.length ?? 0;
  const push = (chunk: Uint8Array) => {
    chunks.push(chunk);
    at += chunk.length;
  };
  const starts = objects.map((parts, i) => {
    const start = at;
    push(latin(`${i + 1} 0 obj\n`));
    parts.forEach(push);
    push(latin("\nendobj\n"));
    return start;
  });
  const table = at;
  push(
    latin(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((s) => `${String(s).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<</Size ${objects.length + 1}/Root ${catalog} 0 R/Info ${info} 0 R>>\nstartxref\n${table}\n%%EOF\n`,
    ),
  );
  const file = new Uint8Array(at);
  let to = 0;
  for (const chunk of chunks) {
    file.set(chunk, to);
    to += chunk.length;
  }
  return file;
}
