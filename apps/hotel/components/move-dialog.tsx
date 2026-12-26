import { Select } from "@corex/ui/components/select";
import { ArrowRightLeft } from "lucide-react";
import { moveRoom } from "@/app/(app)/bookings/actions";
import { FormField } from "@/components/action-form";
import { FormDialog } from "@/components/form-dialog";
import type { Offer } from "@/lib/bookings";

/** Another room for the coming nights; `offers` are free on all of them. */
export function MoveDialog({
  id,
  number,
  guest,
  offers,
  here,
}: {
  /** The room of the booking. */
  id: string;
  number: string;
  guest: string;
  offers: Offer[];
  /** The guest is in the room now, so the new one must be clean. */
  here: boolean;
}) {
  return (
    <FormDialog
      size="sm"
      trigger={
        <>
          <ArrowRightLeft aria-hidden="true" />
          Move
          <span className="sr-only">room {number}</span>
        </>
      }
      title={`Another room for ${guest}`}
      description={
        here
          ? "Only rooms that are clean and free on all the coming nights. The old room goes to the housekeeper."
          : "Only rooms that are free on all the coming nights."
      }
      action={moveRoom}
      submit="Move"
    >
      <input type="hidden" name="id" value={id} />
      <FormField name="room" label="New room" required>
        <Select defaultValue="">
          <option value="">Choose a room</option>
          {offers
            .map((o) => ({
              ...o,
              rooms: here ? o.rooms.filter((x) => x.state === "clean") : o.rooms,
            }))
            .filter((o) => o.rooms.length > 0)
            .map((o) => (
              <optgroup key={o.type_id} label={o.name}>
                {o.rooms.map((x) => (
                  <option key={x.id} value={x.id}>
                    Room {x.number}
                    {x.state === "clean" ? "" : ", not clean yet"}
                  </option>
                ))}
              </optgroup>
            ))}
        </Select>
      </FormField>
      <FormField
        name="price"
        label="Price"
        hint="A guest who asks for a better room pays its price. A guest you have to move does not."
      >
        <Select defaultValue="agreed">
          <option value="agreed">Keep the agreed price</option>
          <option value="new">Price of the new room</option>
        </Select>
      </FormField>
    </FormDialog>
  );
}
