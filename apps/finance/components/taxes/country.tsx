import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import { startCountryTax } from "@/app/(app)/settings/tax-actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { COUNTRY_STARTS, type Source } from "@/content/countries";
import { countries } from "@/lib/countries";
import type { Show } from "@/lib/show";
import { words } from "@/words";

const W = words.taxes.setup;
const nameOf = (country: string) => countries().find((c) => c.code === country)?.name ?? country;

export function Sources({ sources }: { sources: readonly Source[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 text-sm">
      {sources.map((s) => (
        <li key={s.url}>
          <a
            href={s.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center text-primary underline underline-offset-[3px]"
          >
            {s.name}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The taxes Corex found for this country. Nothing counts before somebody said yes (FIN-25). */
export function CountryStartForm({ country, show }: { country: string; show: Show }) {
  const start = COUNTRY_STARTS[country];
  if (!start) return null;
  const title = W.startTitle(nameOf(country));
  return (
    <ActionForm
      action={startCountryTax}
      resetOnSuccess={false}
      aria-label={title}
      className={`${CARD} max-w-3xl p-4 sm:p-6`}
    >
      <div>
        <h2 className="font-display text-[19px] font-bold">{title}</h2>
        <p className="mt-1 text-muted">{W.startAbout(show.day(start.checked))}</p>
      </div>
      <input type="hidden" name="id" value={crypto.randomUUID()} />
      <ul className="divide-y divide-border border-y border-border">
        {start.tax.map((t, i) => (
          <li key={t.name} className="py-3">
            <label className="flex min-h-11 items-center gap-3 font-semibold">
              <input
                type="checkbox"
                name={`use_${i}`}
                defaultChecked
                className="size-5 accent-primary"
              />
              {W.startTake(t.name)}
            </label>
            <div className="mt-1 grid gap-x-4 gap-y-3 sm:grid-cols-3">
              <FormField name={`name_${i}`} label={words.setup.taxes.name}>
                <Input maxLength={40} autoComplete="off" defaultValue={t.name} />
              </FormField>
              <FormField name={`percent_${i}`} label={W.startPercent}>
                <Input
                  inputMode="decimal"
                  maxLength={10}
                  autoComplete="off"
                  defaultValue={show.figure(t.percent)}
                />
              </FormField>
              <FormField name={`from_${i}`} label={W.startFrom}>
                <Input type="date" defaultValue={t.from} />
              </FormField>
            </div>
            <Sources sources={t.sources} />
          </li>
        ))}
      </ul>
      <ul className="list-disc space-y-1.5 pl-5 text-[15px]">
        {start.watch.map((text) => (
          <li key={text}>{text}</li>
        ))}
      </ul>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" name="sure" value="yes" className="size-5 accent-primary" />
        {W.startSure}
      </label>
      <div>
        <SubmitButton variant="accent">{W.startSave}</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** FIN-92: what is known about the rules of this country, or that nobody checked them. */
export function CountryRules({ country, show }: { country: string; show: Show }) {
  const start = COUNTRY_STARTS[country];
  if (!start) return <Alert tone="info">{W.notChecked}</Alert>;
  return (
    <section aria-labelledby="rules" className={`${CARD} max-w-3xl p-4 sm:p-6`}>
      <h2 id="rules" className="font-display text-[19px] font-bold">
        {W.knowTitle(nameOf(country))}
      </h2>
      <p className="mt-1 text-muted">{W.knowAbout(show.day(start.checked))}</p>
      <dl className="mt-4 grid gap-4">
        {(Object.keys(W.questions) as (keyof typeof W.questions)[]).map((key) => (
          <div key={key}>
            <dt className="font-semibold">{W.questions[key]}</dt>
            <dd>
              {start.answers[key].answer}
              <Sources sources={[start.answers[key].source]} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
