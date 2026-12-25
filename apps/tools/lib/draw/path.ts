// Shapes as one flat list of numbers, understood by the screen, the picture and the PDF.

export const MOVE = 0;
export const LINE = 1;
export const QUAD = 2;
export const CUBIC = 3;
export const CLOSE = 4;

/** An operation followed by its points: [MOVE, x, y, LINE, x, y, CLOSE, ...]. */
export type Path = number[];

export const pointsOf = [2, 2, 4, 6, 0] as const;

/** Calls `step` for every operation with the place of its first number. */
export function eachStep(path: Path, step: (op: number, at: number) => void) {
  for (let i = 0; i < path.length;) {
    const op = path[i] ?? CLOSE;
    step(op, i + 1);
    i += 1 + (pointsOf[op as 0] ?? 0);
  }
}

export function rect(x: number, y: number, w: number, h: number): Path {
  return [MOVE, x, y, LINE, x + w, y, LINE, x + w, y + h, LINE, x, y + h, CLOSE];
}

/** How far a control point stands from the corner of a quarter circle. */
const ROUND = 0.44771525;

/** A rectangle with round corners: one radius, or four from the top left clockwise. */
export function roundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number | [number, number, number, number],
): Path {
  const most = Math.max(0, Math.min(w, h) / 2);
  const [a, b, c, d] = (typeof radius === "number" ? [radius, radius, radius, radius] : radius).map(
    (r) => Math.min(r, most),
  ) as [number, number, number, number];
  if (a + b + c + d === 0) return rect(x, y, w, h);
  const [r, t] = [x + w, y + h];
  return [
    ...[MOVE, x + a, y, LINE, r - b, y],
    ...[CUBIC, r - b * ROUND, y, r, y + b * ROUND, r, y + b, LINE, r, t - c],
    ...[CUBIC, r, t - c * ROUND, r - c * ROUND, t, r - c, t, LINE, x + d, t],
    ...[CUBIC, x + d * ROUND, t, x, t - d * ROUND, x, t - d, LINE, x, y + a],
    ...[CUBIC, x, y + a * ROUND, x + a * ROUND, y, x + a, y, CLOSE],
  ];
}

export function circle(cx: number, cy: number, r: number): Path {
  return roundRect(cx - r, cy - r, 2 * r, 2 * r, r);
}

export function polygon(points: [number, number][]): Path {
  return [...points.flatMap(([x, y], i) => [i ? LINE : MOVE, x, y]), CLOSE];
}

/** The same shape, larger and moved. A negative `sy` turns it over, as letters need. */
export function place(path: Path, x: number, y: number, sx: number, sy = sx): Path {
  const out: Path = [];
  eachStep(path, (op, at) => {
    out.push(op);
    const count = pointsOf[op as 0] ?? 0;
    for (let i = 0; i < count; i += 2)
      out.push(x + (path[at + i] ?? 0) * sx, y + (path[at + i + 1] ?? 0) * sy);
  });
  return out;
}

export function bounds(path: Path): { x: number; y: number; w: number; h: number } {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  eachStep(path, (op, at) => {
    const count = pointsOf[op as 0] ?? 0;
    for (let i = 0; i < count; i += 2) {
      const [px, py] = [path[at + i] ?? 0, path[at + i + 1] ?? 0];
      left = Math.min(left, px);
      right = Math.max(right, px);
      top = Math.min(top, py);
      bottom = Math.max(bottom, py);
    }
  });
  return left > right
    ? { x: 0, y: 0, w: 0, h: 0 }
    : { x: left, y: top, w: right - left, h: bottom - top };
}
