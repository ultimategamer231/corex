import { ConfirmAction } from "@corex/product/components/confirm-action";
import { Section } from "@corex/product/components/section";
import { money } from "@corex/product/format";
import { Badge, type BadgeProps } from "@corex/ui/components/badge";
import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Check, CircleDashed, Undo2, Wallet } from "lucide-react";
import type * as React from "react";
import { orderService, setServiceDone, takeOffService } from "@/app/(app)/encounters/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";

type Service = {
  id: string;
  description: string;
  quantity: number;
  amount_minor: number;
  currency: string;
  source: string;
  state: string;
};

const STATE: Record<
  string,
  { label: string; variant: BadgeProps["variant"]; icon: React.ReactElement }
> = {
  to_pay: {
    label: "To pay",
    variant: "warning",
    icon: <Wallet aria-hidden="true" className="size-3.5" />,
  },
  paid: {
    label: "Paid, not done",
    variant: "info",
    icon: <CircleDashed aria-hidden="true" className="size-3.5" />,
  },
  done: {
    label: "Done",
    variant: "brand",
    icon: <Check aria-hidden="true" className="size-3.5" />,
  },
  refunded: {
    label: "Refunded",
    variant: "neutral",
    icon: <Undo2 aria-hidden="true" className="size-3.5" />,
  },
};

/** What is done in this visit: ordered here, paid at the cashier, marked done here (CLN-20). */
export function VisitServices({
  encounterId,
  open,
  services,
  choices,
}: {
  encounterId: string;
  open: boolean;
  services: Service[];
  choices: { id: string; name: string; price_minor: number; currency: string }[];
}) {
  return (
    <Section title="Services" id="services">
      <div className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        {services.length === 0 ? (
          <p className="text-muted">Nothing ordered in this visit.</p>
        ) : (
          <ul className="-my-3 flex flex-col divide-y divide-border">
            {services.map((s) => {
              const state = STATE[s.state] ?? STATE.to_pay;
              const mine = s.source !== "consultation";
              return (
                <li key={s.id} className="flex flex-col gap-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {s.quantity > 1 ? `${s.quantity} times ` : ""}
                        {s.description}
                      </p>
                      <p className="text-sm text-muted">{money(s.amount_minor, s.currency)}</p>
                    </div>
                    <Badge variant={state?.variant}>
                      {state?.icon}
                      {state?.label}
                    </Badge>
                  </div>
                  {mine && s.state !== "refunded" ? (
                    <div className="flex flex-wrap gap-2">
                      <ActionForm action={setServiceDone}>
                        <input type="hidden" name="id" value={s.id} />
                        <input
                          type="hidden"
                          name="done"
                          value={s.state === "done" ? "false" : "true"}
                        />
                        <SubmitButton
                          size="sm"
                          variant={s.state === "paid" ? "primary" : "secondary"}
                        >
                          {s.state === "done" ? "Not done after all" : "Mark as done"}
                          <span className="sr-only">: {s.description}</span>
                        </SubmitButton>
                      </ActionForm>
                      {s.state === "to_pay" ? (
                        <ConfirmAction
                          action={takeOffService}
                          fields={{ id: s.id }}
                          triggerLabel={
                            <>
                              Take off<span className="sr-only">: {s.description}</span>
                            </>
                          }
                          title="Take this off?"
                          description={`${s.description}. Possible until it is on a bill.`}
                          confirmLabel="Take off"
                          reasonLabel="Reason"
                        />
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {open && choices.length ? (
          <ActionForm
            action={orderService}
            aria-label="Order a service"
            className="border-t border-border pt-4"
          >
            <input type="hidden" name="encounter_id" value={encounterId} />
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
              <FormField name="service_id" label="Order a service" required>
                <Select defaultValue="">
                  <option value="">Choose from the price list</option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}: {money(c.price_minor, c.currency)}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField name="quantity" label="Quantity" required>
                <Input type="number" inputMode="numeric" min={1} max={99} defaultValue="1" />
              </FormField>
            </div>
            <div>
              <SubmitButton variant="secondary">Add</SubmitButton>
            </div>
          </ActionForm>
        ) : null}
      </div>
    </Section>
  );
}
