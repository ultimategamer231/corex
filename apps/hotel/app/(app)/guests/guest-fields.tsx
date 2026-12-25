import { Input } from "@corex/ui/components/input";
import { FormField } from "@/components/action-form";
import { Tick } from "@/components/tick";

export type GuestValues = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  note: string | null;
  messages_ok: boolean;
};

export function GuestFields({ guest }: { guest?: GuestValues }) {
  return (
    <>
      {guest ? <input type="hidden" name="id" value={guest.id} /> : null}
      <FormField name="name" label="Name" required>
        <Input defaultValue={guest?.name} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 md:grid-cols-2">
        <FormField name="phone" label="Phone or WhatsApp">
          <Input type="tel" defaultValue={guest?.phone ?? ""} autoComplete="off" />
        </FormField>
        <FormField name="email" label="Email">
          <Input type="email" defaultValue={guest?.email ?? ""} autoComplete="off" />
        </FormField>
      </div>
      <FormField name="note" label="What the front desk should know">
        <Input
          defaultValue={guest?.note ?? ""}
          maxLength={500}
          placeholder="For example: likes the ground floor"
        />
      </FormField>
      <Tick
        name="messages_ok"
        label="Agrees to receive messages"
        defaultChecked={guest?.messages_ok}
      />
    </>
  );
}
