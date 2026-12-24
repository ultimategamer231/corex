import { formatDateTime } from "@corex/core/dates";
import { Badge } from "@corex/ui/components/badge";
import { cn } from "@corex/ui/lib/utils";
import { AlarmClock, Ban, Check, CircleAlert, Clock, Wallet } from "lucide-react";
import { FLAG_TEXT, type LabResult, labState, normalText } from "@/lib/lab";

const ICONS = {
  clock: Clock,
  wallet: Wallet,
  urgent: AlarmClock,
  check: Check,
  alert: CircleAlert,
  off: Ban,
};

export function LabBadge({ test }: { test: Parameters<typeof labState>[0] }) {
  const { label, variant, icon } = labState(test);
  const Icon = ICONS[icon];
  return (
    <Badge variant={variant}>
      <Icon aria-hidden="true" className="size-3.5" />
      {label}
    </Badge>
  );
}

/** One version of a result: each value, what is normal, and what the lab wrote. */
export function Findings({ result }: { result: LabResult }) {
  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-col divide-y divide-border">
        {result.findings.map((f) => {
          const out = f.flag && f.flag !== "normal" ? FLAG_TEXT[f.flag] : null;
          const normal = normalText(f);
          return (
            <div key={f.name} className="flex items-start justify-between gap-4 py-2.5">
              <dt className="min-w-0">
                <span className="font-semibold">{f.name}</span>
                {normal ? <span className="block text-sm text-muted">{normal}</span> : null}
              </dt>
              <dd className="flex min-w-0 flex-wrap items-center justify-end gap-2 text-right">
                <span className={cn("break-words whitespace-pre-line", out && "font-bold")}>
                  {f.value}
                  {f.unit ? ` ${f.unit}` : ""}
                </span>
                {out ? <Badge variant="danger">{out}</Badge> : null}
              </dd>
            </div>
          );
        })}
      </dl>
      {result.note ? (
        <p className="rounded-lg bg-surface-muted px-4 py-3 whitespace-pre-line">
          <span className="font-semibold">Note from the lab:</span> {result.note}
        </p>
      ) : null}
    </div>
  );
}

/** The result that counts, then the ones it corrected (CLN-17). */
export function ResultHistory({ results, timezone }: { results: LabResult[]; timezone: string }) {
  const [last, ...older] = results;
  if (!last) return null;
  return (
    <div className="flex flex-col gap-3">
      {last.correction_reason ? (
        <p className="rounded-lg bg-warning-subtle px-4 py-3 text-[15px] font-semibold text-warning">
          Corrected: {last.correction_reason}
        </p>
      ) : null}
      <Findings result={last} />
      <p className="text-sm text-muted">
        {last.sent_by_name ?? "The lab"}, {formatDateTime(last.sent_at, timezone)}.{" "}
        {last.read_at
          ? `Read by ${last.read_by_name ?? "the doctor"}, ${formatDateTime(last.read_at, timezone)}.`
          : "Not read yet."}
      </p>
      {older.length ? (
        <details>
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
            What was sent before
          </summary>
          <ol className="flex flex-col gap-3">
            {older.map((r) => (
              <li key={r.id} className="rounded-xl border border-border bg-surface p-4">
                <p className="text-sm font-semibold">
                  Version {r.version}, {r.sent_by_name ?? "the lab"},{" "}
                  {formatDateTime(r.sent_at, timezone)}
                </p>
                {r.correction_reason ? (
                  <p className="text-sm text-muted">Corrected: {r.correction_reason}</p>
                ) : null}
                <Findings result={r} />
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}
