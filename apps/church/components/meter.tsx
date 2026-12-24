/** How far something is, as a bar. The number is always written beside it. */
export function Meter({ percent }: { percent: number }) {
  return (
    <div aria-hidden="true" className="h-2 w-full rounded-full bg-surface-muted">
      <div
        className="h-full rounded-full bg-primary"
        style={{ width: `${Math.min(100, Math.max(0, percent))}%` }}
      />
    </div>
  );
}
