import { formatDateTime } from "@corex/core/dates";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { money } from "@corex/product/format";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Check, CircleAlert, Clock } from "lucide-react";
import { takeOffService } from "@/app/(app)/encounters/actions";
import { askTest, markRead, setSample } from "@/app/(app)/lab/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { ResultHistory } from "@/components/lab-result";
import { type LabResult, type LabRow, resultWord } from "@/lib/lab";

/** The tests of a visit: asked for here, answered by the lab, read by the doctor (CLN-18). */
export function VisitLab({
  encounterId,
  tests,
  results,
  choices,
  open,
  doctor,
  mine,
  timezone,
}: {
  encounterId: string;
  tests: LabRow[];
  results: Map<string, LabResult[]>;
  choices: { id: string; name: string; price_minor: number; currency: string }[];
  open: boolean;
  /** A nurse sees that a result is there, not what it says. */
  doctor: boolean;
  /** This doctor's own visit. */
  mine: boolean;
  timezone: string;
}) {
  const shown = tests.filter((t) => t.state !== "stopped");
  return (
    <Section title="Lab tests" id="lab">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        {shown.length === 0 ? (
          <p className="text-muted">No test asked for in this visit.</p>
        ) : (
          <ul className="-my-3 flex flex-col divide-y divide-border">
            {shown.map((t) => (
              <Test
                key={t.id}
                test={t}
                results={results.get(t.id) ?? []}
                doctor={doctor}
                mine={mine}
                timezone={timezone}
              />
            ))}
          </ul>
        )}
        {open && choices.length ? (
          <ActionForm
            action={askTest}
            aria-label="Ask for a test"
            className="border-t border-border pt-4"
          >
            <input type="hidden" name="encounter_id" value={encounterId} />
            <FormField name="service_id" label="Ask for a test" required>
              <Select defaultValue="">
                <option value="">Choose a test</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}: {money(c.price_minor, c.currency)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField name="note" label="For the lab" hint="Only what the lab needs to know.">
              <Input autoComplete="off" />
            </FormField>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 self-start">
              <input type="checkbox" name="urgent" className="size-5 accent-primary" />
              <span className="font-semibold">Urgent, without paying first</span>
            </label>
            <div>
              <SubmitButton variant="secondary" pendingLabel="Sending...">
                Send to the lab
              </SubmitButton>
            </div>
          </ActionForm>
        ) : null}
      </div>
    </Section>
  );
}

function Test({
  test,
  results,
  doctor,
  mine,
  timezone,
}: {
  test: LabRow;
  results: LabResult[];
  doctor: boolean;
  mine: boolean;
  timezone: string;
}) {
  const last = results[0];
  const waits = test.state === "waiting";
  const detail =
    test.state === "sent"
      ? `Result ${formatDateTime(test.result_at, timezone)}`
      : [
          test.paid ? "Paid" : test.urgent ? "Urgent" : "To pay at the cashier",
          waits ? "sample not taken yet" : "sample taken",
        ].join(", ");
  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{test.test_name}</p>
          <p className="text-sm text-muted">{detail}</p>
        </div>
        {last ? (
          <Badge variant={last.abnormal ? "danger" : "brand"}>
            {last.abnormal ? (
              <CircleAlert aria-hidden="true" className="size-3.5" />
            ) : (
              <Check aria-hidden="true" className="size-3.5" />
            )}
            {resultWord(last)}
          </Badge>
        ) : test.state === "sent" ? (
          <Badge variant="brand">
            <Check aria-hidden="true" className="size-3.5" />
            Result ready
          </Badge>
        ) : (
          <Badge variant="warning">
            <Clock aria-hidden="true" className="size-3.5" />
            {waits ? "Asked for" : "In the lab"}
          </Badge>
        )}
      </div>
      {last ? (
        <details open={!last.read_at}>
          <summary className="min-h-11 cursor-pointer content-center font-semibold text-primary">
            See the result<span className="sr-only">: {test.test_name}</span>
          </summary>
          <ResultHistory results={results} timezone={timezone} />
        </details>
      ) : null}
      {last && doctor ? (
        <div className="flex flex-wrap gap-2">
          {mine && !last.read_at ? (
            <ActionForm action={markRead}>
              <input type="hidden" name="id" value={last.id} />
              <SubmitButton size="sm">
                Mark as read<span className="sr-only">: {test.test_name}</span>
              </SubmitButton>
            </ActionForm>
          ) : null}
          <a
            className={buttonVariants({ variant: "secondary", size: "sm" })}
            href={`/lab/${test.id}/print`}
            target="_blank"
            rel="noreferrer"
          >
            Print<span className="sr-only">: {test.test_name} (opens a new tab)</span>
          </a>
        </div>
      ) : null}
      {test.state === "sent" ? null : (
        <div className="flex flex-wrap gap-2">
          <ActionForm action={setSample}>
            <input type="hidden" name="id" value={test.id} />
            <input type="hidden" name="taken" value={waits ? "true" : "false"} />
            <SubmitButton size="sm" variant="secondary">
              {waits ? "Sample taken" : "Not taken after all"}
              <span className="sr-only">: {test.test_name}</span>
            </SubmitButton>
          </ActionForm>
          {test.paid ? null : (
            <ConfirmAction
              action={takeOffService}
              fields={{ id: test.charge_id }}
              triggerLabel={
                <>
                  Take off<span className="sr-only">: {test.test_name}</span>
                </>
              }
              title="Take this test off?"
              description={`${test.test_name}. Possible until it is on a bill.`}
              confirmLabel="Take off"
              reasonLabel="Reason"
            />
          )}
        </div>
      )}
    </li>
  );
}
