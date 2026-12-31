import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import { saveItem } from "@/app/(app)/invoices/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { type Choice, options } from "@/components/money/options";
import { StockFields } from "@/components/stock/item-fields";
import type { Item } from "@/lib/selling";
import type { Tax } from "@/lib/tax-rates";
import { words } from "@/words";

const W = words.selling.items;

const asOpened = (i: Item) =>
  JSON.stringify({
    name: i.name,
    code: i.code,
    note: i.note,
    price: { currency: i.currency, minor: Number(i.price_minor) },
    tax: i.tax_id,
    account: i.account_id,
    active: i.active,
  });

/** Something the business sells, with its usual price. */
export function ItemForm({
  id,
  item,
  price,
  taxes,
  categories,
  currencies,
  stock = false,
  low = "",
}: {
  id: string;
  item?: Item;
  price: string;
  taxes: Tax[];
  categories: Choice[];
  currencies: string[];
  /** Whether this business counts its goods. */
  stock?: boolean;
  low?: string;
}) {
  return (
    <ActionForm
      action={saveItem}
      resetOnSuccess={false}
      aria-label={item ? W.edit : W.add}
      className={`${CARD} max-w-2xl p-4 sm:p-6`}
    >
      <input type="hidden" name="id" value={id} />
      {item ? <input type="hidden" name="was" value={asOpened(item)} /> : null}
      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FormField name="name" label={W.name} required className="sm:col-span-2">
          <Input maxLength={200} autoComplete="off" defaultValue={item?.name} />
        </FormField>
        <FormField name="price" label={W.price} required>
          <Input inputMode="decimal" autoComplete="off" maxLength={30} defaultValue={price} />
        </FormField>
        <FormField name="currency" label={W.currency} required>
          <Select defaultValue={item?.currency ?? currencies[0]}>
            {currencies.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </Select>
        </FormField>
        {taxes.length > 0 ? (
          <FormField name="tax" label={W.tax}>
            <Select
              defaultValue={item ? (item.tax_id ?? "") : (taxes.find((t) => t.active)?.id ?? "")}
            >
              <option value="">{words.selling.noTax}</option>
              {options(taxes.filter((t) => t.active || t.id === item?.tax_id))}
            </Select>
          </FormField>
        ) : null}
        <FormField name="account_id" label={W.category} required>
          <Select defaultValue={item?.account_id ?? categories[0]?.id}>
            {options(categories)}
          </Select>
        </FormField>
        <FormField name="code" label={W.code} hint={W.codeHint}>
          <Input maxLength={40} autoComplete="off" defaultValue={item?.code ?? ""} />
        </FormField>
        <FormField name="note" label={W.note} className="sm:col-span-2">
          <Textarea rows={2} maxLength={1000} defaultValue={item?.note ?? ""} />
        </FormField>
      </div>
      {stock ? (
        <StockFields tracked={item?.tracked ?? false} unit={item?.unit ?? ""} low={low} />
      ) : null}
      <label className="mt-4 flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          name="active"
          defaultChecked={item?.active ?? true}
          className="size-5 accent-primary"
        />
        {W.active}
      </label>
      <div className="mt-3">
        <SubmitButton>{W.save}</SubmitButton>
      </div>
    </ActionForm>
  );
}
