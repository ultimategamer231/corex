import { isUuid } from "@corex/product/ids";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { type DayName, loadNames, loadShop } from "@/lib/days";
import { loadAccounts, loadCategories } from "@/lib/finance";
import { loadLabels } from "@/lib/labels";
import { MANAGER } from "@/lib/roles";
import { loadTaxes } from "@/lib/selling";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { placeNames } from "../../actions";
import { setShopBranch } from "../../../settings/branches/actions";

const W = words.days;
const B = words.branches;
export const metadata: Metadata = { title: W.choose };

type Props = { params: Promise<{ id: string }> };
const KINDS: [DayName["kind"], string][] = [
  ["group", W.groups],
  ["way", W.waysTitle],
  ["tax", W.taxes],
];

/** Where the names of another system belong in these books, chosen once (FIN-90). */
export default async function PlacePage({ params }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  const shop = isUuid(id) ? await loadShop(supabase, id) : null;
  if (!shop) notFound();
  const [names, accounts, categories, taxes, { branches }] = await Promise.all([
    loadNames(supabase, id),
    loadAccounts(supabase),
    loadCategories(supabase),
    loadTaxes(supabase),
    loadLabels(supabase, [shop.branch_id]),
  ]);
  const income = categories.filter((c) => c.type === "income" && c.active);
  const own = accounts.filter((a) => a.active && a.currency === shop.currency);
  const choices = { group: income, way: own, tax: taxes };
  const ordered = KINDS.flatMap(([kind]) => names.filter((n) => n.kind === kind));
  // What most people would choose: sales for goods, the only account for money.
  const usual = {
    group: income.find((c) => c.key === "sales")?.id ?? "",
    way: own.length === 1 ? (own[0]?.id ?? "") : "",
    tax: taxes.length === 1 ? (taxes[0]?.id ?? "") : "",
  };
  return (
    <>
      <PageHeader
        title={W.placeTitle(`${shop.name}, ${shop.currency}`)}
        back={{ href: "/day-totals", label: W.title }}
        description={W.placeAbout}
      />
      <Card className="max-w-3xl p-4 sm:p-6">
        <ActionForm action={placeNames} resetOnSuccess={false} aria-label={W.choose}>
          <input type="hidden" name="shop" value={shop.id} />
          <input
            type="hidden"
            name="names"
            value={JSON.stringify(ordered.map(({ kind, code }) => ({ kind, code })))}
          />
          {KINDS.map(([kind, title]) => {
            const mine = ordered.flatMap((n, i) => (n.kind === kind ? [{ ...n, i }] : []));
            if (mine.length === 0) return null;
            return (
              <fieldset key={kind} className="mb-3">
                <legend className="mb-3 font-display text-[17px] font-bold">{title}</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  {mine.map((n) => {
                    const [way = "", ...rest] = n.code.split(":");
                    const hint =
                      kind === "way" && way in W.wayHint
                        ? W.wayHint[way as keyof typeof W.wayHint]
                        : undefined;
                    return (
                      <FormField
                        key={n.code}
                        name={`place_${n.i}`}
                        label={kind === "way" ? rest.join(":") : n.code}
                        hint={hint}
                        required
                      >
                        <Select defaultValue={n.chosen ?? usual[kind]}>
                          <option value="">{W.pick}</option>
                          {options(choices[kind])}
                        </Select>
                      </FormField>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}
          <div className="flex min-h-11 items-start gap-3">
            <input
              type="checkbox"
              id="book_goods"
              name="book_goods"
              defaultChecked={shop.book_goods}
              aria-describedby="book_goods_about"
              className="mt-1 size-5 shrink-0 accent-primary"
            />
            <div>
              <label htmlFor="book_goods" className="font-medium">
                {W.bookGoods}
              </label>
              <p id="book_goods_about" className="text-sm text-muted">
                {W.bookGoodsAbout}
              </p>
            </div>
          </div>
          <div>
            <SubmitButton>{W.save}</SubmitButton>
          </div>
        </ActionForm>
      </Card>
      {branches.length > 0 ? (
        <Card className="mt-5 max-w-3xl p-4 sm:p-6">
          <ActionForm action={setShopBranch} resetOnSuccess={false} aria-label={B.shop}>
            <input type="hidden" name="shop" value={shop.id} />
            <FormField name="branch" label={B.shop} hint={B.shopAbout}>
              <Select defaultValue={shop.branch_id ?? ""}>
                <option value="">{words.labels.noBranch}</option>
                {options(branches)}
              </Select>
            </FormField>
            <div>
              <SubmitButton variant="secondary">{words.setup.save}</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
