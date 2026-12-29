"use client";

import { Alert } from "@corex/ui/components/alert";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FileUp } from "lucide-react";
import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { IMPORT_FIELDS } from "@/lib/import-fields";
import { importMembers, type ImportResult, type ImportState } from "./actions";

const BOX = "flex flex-col gap-4 rounded-xl border border-border bg-background p-5 md:p-6";
const people = (n: number) => (n === 1 ? "1 person" : `${n.toLocaleString("en-US")} people`);

/**
 * The file stays in the browser's own file field, and goes to the server for the check and
 * once more for saving.
 */
export function ImportForm({ branches }: { branches: { id: string; name: string }[] }) {
  const form = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<ImportState>({});
  const [pending, startTransition] = useTransition();
  /** Something was changed after the last check: what is shown is no longer what happens. */
  const [stale, setStale] = useState(false);
  const [step, setStep] = useState<"check" | "save">("check");

  function send(next: "check" | "save", fresh = false) {
    if (!form.current) return;
    const data = new FormData(form.current);
    data.set("step", next);
    // Another file has other columns and dates.
    if (fresh)
      for (const key of [...data.keys()])
        if (key.startsWith("column-") || key === "dates") data.delete(key);
    setStep(next);
    startTransition(async () => {
      try {
        const answer = await importMembers({}, data);
        if (!answer.error) setStale(false);
        setState((before) => (answer.error && !fresh ? { ...before, ...answer } : answer));
      } catch {
        setState((before) => ({
          ...before,
          error: "The file could not be sent. Check the connection and try again.",
        }));
      }
    });
  }

  const { error, result } = state;
  if (result?.saved) return <Done result={result} />;
  const ready = result && !stale && !result.askDates && result.added + result.filled > 0;
  return (
    <form
      method="post"
      ref={form}
      className="flex max-w-4xl flex-col gap-5"
      aria-label="Import from Excel"
      onChange={() => setStale(true)}
      onSubmit={(e) => {
        e.preventDefault();
        send("check", !result);
      }}
    >
      <div className={BOX}>
        {branches.length > 0 ? (
          <Field name="branch" label="Branch" required>
            <Select defaultValue="">
              <option value="">Choose</option>
              {branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        <Field
          name="file"
          label="Your list"
          hint="An Excel (.xlsx) or CSV file with column names in the first row. At most 2,000 people."
        >
          <Input
            type="file"
            accept=".xlsx,.csv"
            className="h-auto py-2.5"
            onChange={(e) => {
              setState({});
              if (e.target.files?.length) send("check", true);
            }}
          />
        </Field>
        {!result ? (
          <Button type="submit" disabled={pending} className="self-start">
            <FileUp aria-hidden="true" />
            {pending ? "Reading..." : "Read the file"}
          </Button>
        ) : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {result ? (
        <>
          <section className={BOX} aria-labelledby="columns-title">
            <div>
              <h2 id="columns-title" className="text-lg font-bold">
                What is in each column?
              </h2>
              <p className="text-[15px] text-ink-soft">
                Corex guessed. Change what is wrong, then check again.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {result.columns.map((c, i) => (
                <Field
                  key={i}
                  name={`column-${i}`}
                  label={c.name}
                  hint={c.example ? `For example ${c.example}` : "This column is empty"}
                >
                  <Select defaultValue={c.field ?? ""}>
                    <option value="">Leave out</option>
                    {Object.entries(IMPORT_FIELDS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </Select>
                </Field>
              ))}
            </div>
            {result.unclearDates ? (
              <Field
                name="dates"
                label="Is 03/04/2019 in April or in March?"
                hint="The file does not show which way its dates are written."
                required
              >
                <Select defaultValue="day">
                  <option value="day">3 April: the day comes first</option>
                  <option value="month">March 4: the month comes first</option>
                </Select>
              </Field>
            ) : null}
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
              <input
                type="checkbox"
                name="update"
                defaultChecked
                className="size-[22px] shrink-0 accent-primary"
              />
              For people who are already members, fill in what is still empty
            </label>
            <Button type="submit" variant="secondary" disabled={pending} className="self-start">
              {pending && step === "check" ? "Checking..." : "Check again"}
            </Button>
          </section>
          {stale ? (
            <Alert tone="info">Press Check again to see what will happen now.</Alert>
          ) : (
            <Summary result={result} />
          )}
          {ready ? (
            <Button
              variant="accent"
              size="lg"
              disabled={pending}
              className="self-start"
              onClick={() => send("save")}
            >
              {pending && step === "save"
                ? "Saving..."
                : result.added > 0
                  ? `Bring in ${people(result.added)}`
                  : `Complete ${people(result.filled)}`}
            </Button>
          ) : null}
        </>
      ) : null}
    </form>
  );
}

function Summary({ result }: { result: ImportResult }) {
  const named = result.columns.some((c) => c.field === "full_name" || c.field === "last_name");
  if (!named)
    return (
      <Alert tone="warning">
        Choose which column holds the names, then press Check again. Nothing can be brought in
        without names.
      </Alert>
    );
  const out = result.notes.filter((n) => n.left_out);
  const small = result.notes.filter((n) => !n.left_out);
  return (
    <section className={BOX} aria-labelledby="summary-title" aria-live="polite">
      <h2 id="summary-title" className="text-lg font-bold">
        What will happen
      </h2>
      <dl className="grid gap-3 sm:grid-cols-4">
        {(
          [
            ["New members", result.added],
            ["Completed", result.filled],
            ["Already there", result.known],
            ["Left out", out.length],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="rounded-lg bg-surface px-4 py-3">
            <dt className="text-sm text-ink-soft">{label}</dt>
            <dd className="font-display text-2xl font-bold">{value.toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>
      {result.newDepartments.length > 0 ? (
        <p className="text-[15px]">
          <span className="font-semibold">New departments: </span>
          {result.newDepartments.join(", ")}
        </p>
      ) : null}
      <Notes
        title="Rows left out"
        items={out.map((n) => `Row ${n.line}: ${n.message}`)}
        open={out.length > 0}
      />
      <Notes
        title="Same name as a member, with another phone number"
        items={result.sameName.map(
          (s) => `Row ${s.line}: same name as ${s.number}. Will be added as somebody else.`,
        )}
        open
      />
      <Notes title="Details left empty" items={small.map((n) => `Row ${n.line}: ${n.message}`)} />
    </section>
  );
}

function Notes({ title, items, open }: { title: string; items: string[]; open?: boolean }) {
  if (items.length === 0) return null;
  return (
    <details open={open} className="rounded-lg border border-border px-4">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
        {title} ({items.length})
      </summary>
      <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto pb-3 text-[15px] text-ink-soft">
        {items.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
    </details>
  );
}

function Done({ result }: { result: ImportResult }) {
  return (
    <div className={`max-w-4xl ${BOX}`}>
      <Alert tone="success">
        {people(result.added)} added
        {result.filled > 0 ? `, ${people(result.filled)} completed` : ""}. Everybody has a number
        and a QR code.
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Link href="/members" className={buttonVariants({ variant: "primary" })}>
          See the members
        </Link>
        <a href="/members/cards" className={buttonVariants({ variant: "secondary" })}>
          Print the cards
        </a>
      </div>
    </div>
  );
}
