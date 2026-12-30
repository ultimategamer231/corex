/** The highest line of a chart and the steps under it: 1, 2, 2.5 or 5 times a power of ten. */
export function scaleFor(max: number, lines = 4): { top: number; steps: number[] } {
  if (max <= 0) return { top: 1, steps: [0] };
  const rough = max / lines;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10) * power;
  const count = Math.ceil(max / step - 1e-9);
  return { top: step * count, steps: Array.from({ length: count + 1 }, (_, i) => i * step) };
}
