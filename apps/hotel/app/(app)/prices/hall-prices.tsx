import type * as React from "react";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { money } from "@corex/product/format";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Plus } from "lucide-react";
import { FormField } from "@/components/action-form";
import { Lines } from "@/components/bits";
import { FormDialog } from "@/components/form-dialog";
import { hallPrice } from "@/components/halls-view";
import { type EventPackage, getHallList, type Hall } from "@/lib/event-data";
import { removeHall, removePackage, saveHall, savePackage } from "./actions";

const major = (minor: number | null | undefined) => (minor == null ? "" : String(minor / 100));

/** The halls and what can come with an event. */
export async function HallPrices({ owner, currency }: { owner: boolean; currency: string }) {
  const { halls, packages } = await getHallList();
  return (
    <div className="grid items-start gap-6 xl:grid-cols-2">
      <Panel id="halls" title="Halls" caption="By the hour, by the day, or both">
        {halls.length === 0 ? (
          <p className="text-ink-soft">No halls yet.</p>
        ) : (
          <Lines>
            {halls.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere">{h.name}</p>
                  <p className="text-sm text-ink-soft">
                    Up to {h.people} people. {hallPrice(h, currency)}
                    {h.setup_minor > 0
                      ? `. ${money(h.setup_minor, currency)} for each day only for setting up or clearing`
                      : ""}
                  </p>
                </div>
                {owner ? (
                  <Change
                    name={h.name}
                    description="Events that are booked keep the price they have."
                    save={saveHall}
                    remove={removeHall}
                    removeWords="Its old events stay. It cannot be booked any more."
                    id={h.id}
                  >
                    <HallFields hall={h} />
                  </Change>
                ) : null}
              </li>
            ))}
          </Lines>
        )}
        {owner ? (
          <FormDialog
            trigger={
              <>
                <Plus aria-hidden="true" />
                Add a hall
              </>
            }
            className="mt-4 self-start"
            title="Add a hall"
            description="Leave a price empty when you do not rent it that way."
            action={saveHall}
          >
            <HallFields />
          </FormDialog>
        ) : null}
      </Panel>
      <Panel id="packages" title="Packages for events" caption="A buffet, a sound system, flowers">
        {packages.length === 0 ? (
          <p className="text-ink-soft">Nothing yet.</p>
        ) : (
          <Lines>
            {packages.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold wrap-anywhere">{p.name}</p>
                  <p className="text-sm text-ink-soft">
                    {money(p.price_minor, currency)}{" "}
                    {p.per_guest ? "for each guest" : "for the event"}
                  </p>
                </div>
                {owner ? (
                  <Change
                    name={p.name}
                    description="Events that already have it keep the old price."
                    save={savePackage}
                    remove={removePackage}
                    removeWords="Events that already have it keep it."
                    id={p.id}
                  >
                    <PackageFields item={p} />
                  </Change>
                ) : null}
              </li>
            ))}
          </Lines>
        )}
        {owner ? (
          <FormDialog
            trigger={
              <>
                <Plus aria-hidden="true" />
                Add a package
              </>
            }
            className="mt-4 self-start"
            title="Add a package"
            description="With its price, for one guest or for the whole event."
            action={savePackage}
            keepOpen
          >
            <PackageFields />
          </FormDialog>
        ) : null}
      </Panel>
    </div>
  );
}

function Change({
  id,
  name,
  description,
  save,
  remove,
  removeWords,
  children,
}: {
  id: string;
  name: string;
  description: string;
  save: typeof saveHall;
  remove: typeof removeHall;
  removeWords: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FormDialog
        size="sm"
        trigger={
          <>
            Change<span className="sr-only"> {name}</span>
          </>
        }
        title={`Change ${name}`}
        description={description}
        action={save}
      >
        <input type="hidden" name="id" value={id} />
        {children}
      </FormDialog>
      <ConfirmAction
        action={remove}
        fields={{ id }}
        triggerLabel={
          <>
            Remove<span className="sr-only"> {name}</span>
          </>
        }
        title={`Remove ${name}?`}
        description={removeWords}
        confirmLabel="Remove"
      />
    </div>
  );
}

function HallFields({ hall }: { hall?: Hall }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <FormField name="name" label="Name" required>
          <Input defaultValue={hall?.name} maxLength={60} autoComplete="off" />
        </FormField>
        <FormField name="people" label="Up to people" required>
          <Input type="number" inputMode="numeric" min={1} max={5000} defaultValue={hall?.people} />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="day" label="For a day">
          <Input inputMode="decimal" defaultValue={major(hall?.day_minor)} autoComplete="off" />
        </FormField>
        <FormField name="hour" label="For an hour">
          <Input inputMode="decimal" defaultValue={major(hall?.hour_minor)} autoComplete="off" />
        </FormField>
      </div>
      <FormField
        name="setup"
        label="For a day only for setting up or clearing"
        hint="For example the evening before a wedding. Empty: free"
      >
        <Input
          inputMode="decimal"
          defaultValue={hall?.setup_minor ? major(hall.setup_minor) : ""}
          autoComplete="off"
        />
      </FormField>
    </>
  );
}

function PackageFields({ item }: { item?: EventPackage }) {
  return (
    <>
      <FormField name="name" label="Name" required>
        <Input defaultValue={item?.name} maxLength={80} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="price" label="Price" required>
          <Input inputMode="decimal" defaultValue={major(item?.price_minor)} autoComplete="off" />
        </FormField>
        <FormField name="per" label="For">
          <Select defaultValue={item && !item.per_guest ? "event" : "guest"}>
            <option value="guest">Each guest</option>
            <option value="event">The event</option>
          </Select>
        </FormField>
      </div>
    </>
  );
}
