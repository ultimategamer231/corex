import { timeOf } from "@/lib/clinic";

type Point = { at: string; value: number };

/**
 * The temperature since the patient came, as one line. The shape is an SVG that stretches; the
 * dots and words are HTML, so they keep their size on a phone. Every value is in the table below it.
 */
export function TemperatureChart({ points, timezone }: { points: Point[]; timezone: string }) {
  const [first] = points;
  const last = points.at(-1);
  if (!first || !last) return <p className="text-muted">No temperature written down yet.</p>;
  const values = points.map((p) => p.value);
  const low = Math.min(36, Math.floor(Math.min(...values)));
  const high = Math.max(39, Math.ceil(Math.max(...values)));
  const from = Date.parse(first.at);
  const span = Date.parse(last.at) - from;
  const x = (p: Point) => (span ? ((Date.parse(p.at) - from) / span) * 100 : 50);
  const y = (value: number) => ((high - value) / (high - low)) * 100;
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: timezone });
  const when = (p: Point) => `${day.format(new Date(p.at))} ${timeOf(p.at, timezone)}`;
  const top = Math.max(...values);
  const named = new Set([points[0], last, points.find((p) => p.value === top)]);
  const path = points.map((p) => `${x(p).toFixed(2)},${y(p.value).toFixed(2)}`).join(" ");
  return (
    <figure
      className="flex flex-col gap-2"
      aria-label={`Temperature from ${first.value} °C to ${last.value} °C, highest ${top} °C`}
    >
      <div className="relative mt-5 ml-10 h-44" aria-hidden="true">
        {Array.from({ length: high - low + 1 }, (_, i) => low + i).map((degree) => (
          <div
            key={degree}
            className="absolute inset-x-0 border-t border-border"
            style={{ top: `${y(degree)}%` }}
          >
            <span className="absolute -top-2.5 -left-10 text-sm text-muted">{degree}°</span>
          </div>
        ))}
        <div className="absolute inset-y-0 right-5 left-3">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            <polyline
              points={path}
              fill="none"
              className="stroke-primary"
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((p) => (
            <span
              key={p.at}
              title={`${when(p)}: ${p.value} °C`}
              className="absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center"
              style={{ left: `${x(p)}%`, top: `${y(p.value)}%` }}
            >
              <span className="size-2.5 rounded-full bg-primary ring-2 ring-background" />
              {named.has(p) ? (
                <span className="absolute bottom-full text-sm font-bold text-ink">{p.value}</span>
              ) : null}
            </span>
          ))}
        </div>
      </div>
      <figcaption
        aria-hidden="true"
        className="mt-1 ml-10 flex justify-between gap-2 text-sm text-muted"
      >
        <span>{when(first)}</span>
        {points.length > 1 ? <span>{when(last)}</span> : null}
      </figcaption>
    </figure>
  );
}
