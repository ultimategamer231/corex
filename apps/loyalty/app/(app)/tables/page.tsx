import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Printer, QrCode as QrIcon } from "lucide-react";
import type { Metadata } from "next";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { QrCode } from "@corex/product/components/qr-code";
import { appAddress } from "@corex/product/address";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { byLabel } from "@/lib/places";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { addPlaces, renamePlace, setPlaceActive } from "./actions";

export const metadata: Metadata = { title: "QR codes" };

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export default async function PlacesPage() {
  const { supabase } = await requireRoles(MANAGER);
  const [places, address, settings] = await Promise.all([
    supabase.from("tables").select("id, label, code, active").then(rows),
    appAddress(),
    getSettings(),
  ]);
  const { words } = readOptions(settings.config);
  places.sort((a, b) => Number(b.active) - Number(a.active) || byLabel(a, b));
  const active = places.filter((p) => p.active);
  return (
    <>
      <PageHeader
        title="QR codes"
        description={`Guests scan one to get their stamp card. Put one on each ${words.place}.`}
        actions={
          active.length > 0 ? (
            <a
              href="/tables/print"
              target="_blank"
              rel="noreferrer"
              className={buttonVariants({ variant: "accent" })}
            >
              <Printer aria-hidden="true" />
              Print them all
            </a>
          ) : undefined
        }
      />
      <div className="flex flex-col gap-10">
        {places.length === 0 ? (
          <EmptyState
            icon={<QrIcon />}
            title="No QR codes yet"
            description={`Add one for each ${words.place} below, then print them.`}
          />
        ) : (
          <ul aria-label="QR codes" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {places.map((p) => (
              <li
                key={p.id}
                className="flex min-w-0 gap-4 rounded-xl border border-border bg-background p-4"
              >
                <QrCode
                  text={`${address}/t/${p.code}`}
                  label={`QR code for ${p.label}`}
                  className={p.active ? "size-28" : "size-28 opacity-30"}
                />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                  <p className="font-bold">
                    {p.label} {p.active ? null : <Badge>Not used</Badge>}
                  </p>
                  <details className="w-full">
                    <summary className="min-h-11 cursor-pointer content-center text-[15px] font-semibold text-primary">
                      Rename<span className="sr-only"> {p.label}</span>
                    </summary>
                    <ActionForm
                      action={renamePlace}
                      resetOnSuccess={false}
                      aria-label={`Rename ${p.label}`}
                    >
                      <input type="hidden" name="id" value={p.id} />
                      <FormField name="label" id={`label-${p.id}`} label="New name" required>
                        <Input defaultValue={p.label} maxLength={40} />
                      </FormField>
                      <SubmitButton size="sm" className="self-start">
                        Save
                      </SubmitButton>
                    </ActionForm>
                  </details>
                  <ConfirmAction
                    action={setPlaceActive}
                    fields={{ id: p.id, active: String(!p.active) }}
                    triggerLabel={
                      <>
                        {p.active ? "Remove" : "Use again"}
                        <span className="sr-only"> {p.label}</span>
                      </>
                    }
                    title={p.active ? `Remove ${p.label}?` : `Use ${p.label} again?`}
                    description={
                      p.active
                        ? "It leaves the print. Guests who scan an old print can still join."
                        : "It comes back with the same code."
                    }
                    confirmLabel={p.active ? "Remove" : "Use again"}
                    variant={p.active ? "danger" : "primary"}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
        <Section title="Add QR codes" id="add">
          <ActionForm
            action={addPlaces}
            aria-label="Add QR codes"
            className="max-w-xl rounded-xl border border-border bg-background p-5"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                name="label"
                label="Name"
                hint={`For example ${capital(words.place)} or Bar.`}
                required
              >
                <Input defaultValue={capital(words.place)} maxLength={32} />
              </FormField>
              <FormField name="count" label="How many" hint="More than one are numbered." required>
                <Input type="number" min={1} max={50} defaultValue={places.length === 0 ? 10 : 1} />
              </FormField>
            </div>
            <SubmitButton className="self-start">Add</SubmitButton>
          </ActionForm>
        </Section>
      </div>
    </>
  );
}
