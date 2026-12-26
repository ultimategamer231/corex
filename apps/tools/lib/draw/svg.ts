// A page as an SVG file. Letters become shapes, so it looks the same without the fonts.
import { eachLetter } from "./letters";
import type { Page } from "./page";
import { CLOSE, CUBIC, eachStep, LINE, MOVE, type Path, place, pointsOf, QUAD } from "./path";

const names: Record<number, string> = {
  [MOVE]: "M",
  [LINE]: "L",
  [QUAD]: "Q",
  [CUBIC]: "C",
  [CLOSE]: "Z",
};

const short = (value: number) => String(Math.round(value * 100) / 100);

export function toSvgPath(path: Path): string {
  let d = "";
  eachStep(path, (op, at) => {
    const count = pointsOf[op as 0] ?? 0;
    d +=
      (names[op] ?? "") +
      path
        .slice(at, at + count)
        .map(short)
        .join(" ");
  });
  return d;
}

const escape = (text: string) =>
  text.replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? "",
  );

/**
 * `images` gives the address of each picture's data, in the order of the page. `shared` writes
 * the shape of a letter once and points to it, which makes a page of text ten times smaller.
 * Programs for print shops do not all understand that, so only our own pages use it.
 */
export function pageToSvg(
  page: Page,
  title: string,
  images: string[] = [],
  shared = false,
): string {
  const out: string[] = [];
  const shapes = new Map<string, string>();
  let image = 0;
  let clips = 0;
  for (const item of page.items) {
    if (item.kind === "fill")
      out.push(`<path fill="${escape(item.color)}" d="${toSvgPath(item.path)}"/>`);
    else if (item.kind === "stroke") {
      const dash = item.dash ? ` stroke-dasharray="${item.dash.map(short).join(" ")}"` : "";
      const round = item.round ? ' stroke-linecap="round" stroke-linejoin="round"' : "";
      out.push(
        `<path fill="none" stroke="${escape(item.color)}" stroke-width="${short(item.width)}"${dash}${round} d="${toSvgPath(item.path)}"/>`,
      );
    } else if (item.kind === "image") {
      const href = images[image++] ?? "";
      const place = `x="${short(item.x)}" y="${short(item.y)}" width="${short(item.w)}" height="${short(item.h)}"`;
      const clip = item.clip ? ` clip-path="url(#c${clips})"` : "";
      if (item.clip)
        out.push(`<clipPath id="c${clips++}"><path d="${toSvgPath(item.clip)}"/></clipPath>`);
      out.push(
        `<g${clip}><image ${place} preserveAspectRatio="none" xlink:href="${escape(href)}"/></g>`,
      );
    } else if (shared) {
      let uses = "";
      let size = 0;
      eachLetter(item, ({ x, scale, outline }) => {
        const d = toSvgPath(outline.map(Math.round));
        if (!d) return;
        const name = shapes.get(d) ?? `l${shapes.size}`;
        shapes.set(d, name);
        size ||= scale;
        // Letters of another file can have another size.
        const own = scale === size ? "" : ` transform="scale(${scale / size})"`;
        const at = Math.round(own ? x / scale : x / size);
        uses += `<use xlink:href="#${name}" x="${at}"${own}/>`;
      });
      if (uses)
        out.push(
          `<g fill="${escape(item.style.color)}" transform="translate(${short(item.x)} ${short(item.y)}) scale(${size.toFixed(5)} ${(-size).toFixed(5)})">${uses}</g>`,
        );
    } else {
      let d = "";
      eachLetter(item, ({ x, scale, outline }) => {
        d += toSvgPath(place(outline, x, 0, scale, -scale));
      });
      const turn = item.turned ? " rotate(-90)" : "";
      if (d)
        out.push(
          `<path fill="${escape(item.style.color)}" transform="translate(${short(item.x)} ${short(item.y)})${turn}" d="${d}"/>`,
        );
    }
  }
  const letters = [...shapes].map(([d, name]) => `<path id="${name}" d="${d}"/>`).join("");
  if (letters) out.unshift(`<defs>${letters}</defs>`);
  const size = `${short(page.w)} ${short(page.h)}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${size}" width="${short(page.w)}" height="${short(page.h)}" role="img"><title>${escape(title)}</title><rect width="100%" height="100%" fill="#ffffff"/>${out.join("")}</svg>`;
}
