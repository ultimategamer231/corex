import type { Currency } from "@corex/core/money";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { addItem, saveItem } from "@/app/(app)/menu/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import type { Words } from "@/lib/business";
import { ALLERGEN_LABEL, ALLERGENS, type MenuItem, TAG_LABEL, TAGS } from "@/lib/menu";
import { amountInput, CURRENCY_NAME } from "@/lib/schemas";

function Ticks({
  name,
  title,
  hint,
  options,
  chosen,
}: {
  name: string;
  title: string;
  hint?: string;
  options: [value: string, label: string][];
  chosen: string[];
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-[15px] font-semibold">{title}</legend>
      {hint ? <p className="-mt-2 text-sm text-muted">{hint}</p> : null}
      <div className="flex flex-wrap gap-2">
        {options.map(([value, label]) => (
          <label
            key={value}
            htmlFor={`${name}-${value}`}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3.5 text-[15px] hover:border-border-strong has-checked:border-primary has-checked:bg-tint"
          >
            <input
              type="checkbox"
              id={`${name}-${value}`}
              name={name}
              value={value}
              defaultChecked={chosen.includes(value)}
              className="size-5 shrink-0 accent-primary"
            />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Adds an item, or changes `item`. */
export function MenuItemForm({
  item,
  section,
  sections,
  currency,
  words,
  food,
}: {
  item?: MenuItem;
  /** Filled in for a new item. */
  section?: string;
  sections: string[];
  currency: Currency;
  words: Words;
  /** Ask about diets and allergens. */
  food: boolean;
}) {
  return (
    <ActionForm
      action={item ? saveItem : addItem}
      resetOnSuccess={!item}
      aria-label={item ? `Change ${item.name}` : `Add a ${words.item}`}
      className="max-w-2xl gap-6 rounded-xl border border-border bg-background p-5"
    >
      {item ? <input type="hidden" name="id" value={item.id} /> : null}
      <FormField name="name" label="Name" required>
        <Input defaultValue={item?.name} maxLength={80} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          name="section"
          label="Part of the list"
          hint={food ? "For example Starters or Drinks." : "For example Hair or Nails."}
          required
        >
          <Input
            list="sections"
            defaultValue={item?.section ?? section}
            maxLength={40}
            autoComplete="off"
          />
        </FormField>
        <datalist id="sections">
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
        <FormField name="price" label={`Price (${CURRENCY_NAME[currency]})`} required>
          <Input
            inputMode="decimal"
            defaultValue={amountInput(item?.price_minor)}
            placeholder="5.50"
          />
        </FormField>
      </div>
      <FormField
        name="description"
        label="What it is"
        hint="One line with the main things in it. The assistant answers from this."
      >
        <Textarea defaultValue={item?.description ?? ""} rows={2} maxLength={300} />
      </FormField>
      <Ticks
        name="tags"
        title="Good to know"
        options={(food ? TAGS : (["popular"] as const)).map((t) => [t, TAG_LABEL[t]])}
        chosen={item?.tags ?? []}
      />
      {food ? (
        <Ticks
          name="allergens"
          title="Contains"
          hint="Guests with an allergy read this. Tick everything in the recipe."
          options={ALLERGENS.map((a) => [a, ALLERGEN_LABEL[a]])}
          chosen={item?.allergens ?? []}
        />
      ) : null}
      <SubmitButton className="self-start">{item ? "Save" : `Add the ${words.item}`}</SubmitButton>
    </ActionForm>
  );
}
