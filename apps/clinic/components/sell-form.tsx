"use client";

import { money } from "@corex/product/format";
import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import { sellProducts } from "@/app/(app)/products/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";

export type Product = { id: string; name: string; price: number; currency: string };

const MAX_LINES = 20;

/** Products for one patient; the bill comes next, where the cashier takes the money. */
export function SellForm({ patientId, products }: { patientId: string; products: Product[] }) {
  const [lines, setLines] = useState([{ key: 0, product: "", quantity: "1" }]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const chosen = lines.flatMap((l) => {
    const product = byId.get(l.product);
    const quantity = Number(l.quantity);
    return product && Number.isInteger(quantity) && quantity > 0 ? [{ product, quantity }] : [];
  });
  // Dollars and Liberian dollars need separate bills, so the first choice sets the currency.
  const currency = chosen[0]?.product.currency;
  const total = chosen.reduce((sum, c) => sum + c.product.price * c.quantity, 0);
  const change = (key: number, to: Partial<(typeof lines)[number]>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...to } : l)));
  return (
    <ActionForm action={sellProducts} resetOnSuccess={false} aria-label="Sell products">
      <input type="hidden" name="patient_id" value={patientId} />
      {lines.map((l, i) => (
        <fieldset key={l.key} className="flex flex-wrap items-end gap-3">
          <legend className="sr-only">Product {i + 1}</legend>
          <FormField
            name={`product_${i}`}
            label="Product"
            required
            className="min-w-0 flex-1 basis-56"
          >
            <Select value={l.product} onChange={(e) => change(l.key, { product: e.target.value })}>
              <option value="">Choose a product</option>
              {products
                .filter((p) => i === 0 || !currency || p.currency === currency)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}: {money(p.price, p.currency)}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField name={`quantity_${i}`} label="Quantity" required className="w-24">
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={999}
              value={l.quantity}
              onChange={(e) => change(l.key, { quantity: e.target.value })}
            />
          </FormField>
          {i > 0 ? (
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={`Remove product ${i + 1}`}
              onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </fieldset>
      ))}
      {lines.length < MAX_LINES ? (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() =>
            setLines((all) => [
              ...all,
              { key: Math.max(...all.map((l) => l.key)) + 1, product: "", quantity: "1" },
            ])
          }
        >
          <Plus aria-hidden="true" />
          Add another product
        </Button>
      ) : null}
      <p
        aria-live="polite"
        className="flex justify-between border-t border-border-strong pt-3 font-bold"
      >
        <span>Total</span>
        <span className="tabular-nums">{currency ? money(total, currency) : "-"}</span>
      </p>
      <SubmitButton variant="accent" pendingLabel="Making the bill..." className="w-full">
        Make the bill
      </SubmitButton>
    </ActionForm>
  );
}
