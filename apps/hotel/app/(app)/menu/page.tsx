import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { selectAll } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Plus, UtensilsCrossed } from "lucide-react";
import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { MenuFields } from "@/components/menu-fields";
import { requireFeature } from "@/lib/feature-state";
import { menuParts } from "@/lib/orders";
import { getSettings } from "@/lib/org";
import { BAR, OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { removeMenuItem, saveMenuItem, setSoldOut } from "../orders/actions";

export const metadata: Metadata = { title: "Menu" };

export default async function MenuPage() {
  const { supabase, member } = await requireRoles([...OFFICE, ...BAR]);
  await requireFeature("restaurant");
  const office = memberHas(member, OFFICE);
  const [{ baseCurrency }, menu] = await Promise.all([
    getSettings(),
    selectAll((from, to) =>
      supabase
        .from("menu_items")
        .select("id, part, name, price_minor, sold_out")
        .eq("active", true)
        .order("position")
        .order("id")
        .range(from, to),
    ),
  ]);
  const parts = menuParts(menu);
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Menu"
        description={
          office
            ? "Food, drinks and prices of the restaurant and the bar"
            : "Say when something is sold out. The Manager changes prices."
        }
        actions={
          office ? (
            <FormDialog
              variant="accent"
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  Add to the menu
                </>
              }
              title="Add to the menu"
              description="The window stays open, so you can add many in a row."
              action={saveMenuItem}
              submit="Add"
              keepOpen
            >
              <MenuFields parts={parts} />
            </FormDialog>
          ) : undefined
        }
      />
      {menu.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed />}
          title="The menu is empty"
          description={
            office
              ? "Start with the parts of your menu, for example Mains, and what is in them."
              : "The Manager or the Owner adds food, drinks and prices."
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          {parts.map((part) => (
            <Panel key={part} id={`part-${parts.indexOf(part)}`} title={part}>
              <Lines>
                {menu
                  .filter((m) => m.part === part)
                  .map((m) => (
                    <li
                      key={m.id}
                      className="flex flex-col justify-between gap-x-4 gap-y-2 py-3 md:flex-row md:items-center"
                    >
                      <div className="flex min-w-0 flex-1 items-center justify-between gap-4">
                        <p className="flex min-w-0 flex-wrap items-center gap-2 font-semibold wrap-anywhere">
                          {m.name}
                          {m.sold_out ? <Badge variant="warning">Sold out</Badge> : null}
                        </p>
                        <p className="font-semibold tabular-nums">
                          {money(m.price_minor, baseCurrency)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <ActionForm action={setSoldOut} className="gap-2">
                          <input type="hidden" name="id" value={m.id} />
                          <input type="hidden" name="sold_out" value={String(!m.sold_out)} />
                          <SubmitButton size="sm" variant="secondary">
                            {m.sold_out ? "There is more" : "Sold out"}
                            <span className="sr-only"> {m.name}</span>
                          </SubmitButton>
                        </ActionForm>
                        {office ? (
                          <>
                            <FormDialog
                              size="sm"
                              trigger={
                                <>
                                  Change<span className="sr-only"> {m.name}</span>
                                </>
                              }
                              title={m.name}
                              description="Bills that are open keep the old price."
                              action={saveMenuItem}
                            >
                              <MenuFields parts={parts} item={m} />
                            </FormDialog>
                            <ConfirmAction
                              action={removeMenuItem}
                              fields={{ id: m.id }}
                              triggerVariant="ghost"
                              triggerLabel={
                                <>
                                  Remove<span className="sr-only"> {m.name}</span>
                                </>
                              }
                              title={`Take ${m.name} off the menu?`}
                              description="Old bills keep it."
                              confirmLabel="Take it off"
                            />
                          </>
                        ) : null}
                      </div>
                    </li>
                  ))}
              </Lines>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}
