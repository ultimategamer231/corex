/** The highest line of a chart and the steps under it: 1, 2, 2.5 or 5 times a power of ten. */
export function scaleFor(max: number, lines = 4): { top: number; steps: number[] } {
  if (max <= 0) return { top: 1, steps: [0] };
  const rough = max / lines;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
  const count = Math.ceil(max / step - 1e-9);
  return { top: step * count, steps: Array.from({ length: count + 1 }, (_, i) => i * step) };
}

/** The same for figures that can go below zero: from the lowest line to the highest. */
export function linesFor(low: number, high: number, lines = 4): number[] {
  const [from, to] = [Math.min(low, 0), Math.max(high, 0)];
  const step = scaleFor(to - from, lines).steps[1] ?? 1;
  const first = Math.floor(from / step + 1e-9);
  const last = Math.max(Math.ceil(to / step - 1e-9), first + 1);
  return Array.from({ length: last - first + 1 }, (_, i) => (first + i) * step);
}
