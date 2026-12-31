import { rows } from "@corex/product/queries";
import { Alert } from "@corex/ui/components/alert";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CARD } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { OnePress } from "@/components/selling/side";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { demoInstance } from "@/lib/demo";
import { OWNER } from "@/lib/roles";
import { hiddenParts } from "@/lib/parts";
import { loadSellingSettings } from "@/lib/selling";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";
import { saveRules, setStaffRight } from "../selling-actions";

const W = words.setup;
const S = W.selling;
const RIGHTS = ["sell", "buy", "stock"] as const;
export const metadata: Metadata = { title: S.title };

export default async function RulesPage() {
  const { supabase, member } = await requireRoles(OWNER);
  const owner = memberHas(member, ["owner"]);
  const [rules, staff, rights] = await Promise.all([
    loadSellingSettings(supabase),
    owner
      ? supabase
          .from("memberships")
          .select("user_id, display_name")
          .eq("role", "staff")
          .eq("status", "active")
          .order("display_name")
          .limit(500)
          .then(rows)
      : [],
    owner ? supabase.from("staff_rights").select("user_id, sell, buy, stock").then(rows) : [],
  ]);
  const hidden = await hiddenParts();
  const shown = RIGHTS.filter((right) => right !== "stock" || !hidden.includes("stock"));
  return (
    <>
      <PageHeader title={S.title} back={{ href: "/settings", label: W.back }} />
      {demoInstance() ? (
        <Alert tone="info" className="mb-5">
          {W.demo}
        </Alert>
      ) : null}
      <ActionForm
        action={saveRules}
        resetOnSuccess={false}
        aria-label={S.title}
        className={`${CARD} max-w-3xl p-4 sm:p-6`}
      >
        <p className="text-muted">{S.about}</p>
        <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
          <FormField name="pay_days" label={S.payDays} required>
            <Input inputMode="numeric" maxLength={3} defaultValue={rules.pay_days} />
          </FormField>
          <FormField name="link_days" label={S.linkDays} required>
            <Input inputMode="numeric" maxLength={3} defaultValue={rules.link_days} />
          </FormField>
          <FormField name="prices" label={S.prices}>
            <Select defaultValue={rules.prices_with_tax ? "with" : "without"}>
              <option value="without">{words.selling.pricesWithout}</option>
              <option value="with">{words.selling.pricesWith}</option>
            </Select>
          </FormField>
          <FormField name="rounding" label={S.rounding} hint={S.roundingHint}>
            <Select defaultValue={rules.tax_rounding}>
              {Object.entries(S.roundings).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <div>
          <SubmitButton>{W.save}</SubmitButton>
        </div>
      </ActionForm>
      {owner ? (
        <section aria-labelledby="who" className="mt-8 max-w-3xl">
          <h2 id="who" className="font-display text-[19px] font-bold">
            {S.who}
          </h2>
          <p className="mt-1 mb-4 text-muted">{staff.length > 0 ? S.whoAbout : S.noStaff}</p>
          {staff.length > 0 ? (
            <TableScroll label={S.who}>
              <Table>
                <thead>
                  <tr>
                    <Th>{S.name}</Th>
                    {shown.map((right) => (
                      <Th key={right}>{S.rights[right]}</Th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {staff.map((m) => {
                    const name = m.display_name ?? "";
                    const mine = rights.find((r) => r.user_id === m.user_id);
                    return (
                      <tr key={m.user_id}>
                        <Td className="font-semibold">{name}</Td>
                        {shown.map((right) => {
                          const on = mine?.[right] ?? false;
                          return (
                            <Td key={right}>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                                <State look={on ? "done" : "quiet"}>{on ? S.may : S.mayNot}</State>
                                <OnePress
                                  action={setStaffRight}
                                  fields={{ id: m.user_id, right, on: on ? "no" : "yes" }}
                                  variant="secondary"
                                >
                                  <span aria-hidden="true">{on ? S.take : S.give}</span>
                                  <span className="sr-only">
                                    {(on ? S.takeFrom : S.giveTo)(name, S.rights[right])}
                                  </span>
                                </OnePress>
                              </div>
                            </Td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TableScroll>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
