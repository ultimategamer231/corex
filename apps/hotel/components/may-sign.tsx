import { ConfirmAction } from "@corex/product/components/confirm-action";
import { setMaySign } from "@/app/(app)/bookings/guest-actions";

/** May the guest put food and drinks on the room? The front desk decides it for a booking. */
export function MaySign({ booking, may }: { booking: string; may: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface-muted py-2 pr-2 pl-3">
      <p className="text-[15px]">
        Restaurant: <strong>{may ? "may put it on the room" : "pays at the table"}</strong>
      </p>
      <ConfirmAction
        action={setMaySign}
        fields={{ booking, may: String(!may) }}
        triggerLabel={
          <>
            Change<span className="sr-only"> how the guest pays in the restaurant</span>
          </>
        }
        title={may ? "The guest pays at the table?" : "May put food on the room?"}
        description={
          may
            ? "The restaurant cannot put anything on this room from now on. What is on the bill stays."
            : "The restaurant can put food and drinks on the bill of this booking."
        }
        confirmLabel={may ? "Pays at the table" : "Allow it"}
        variant="primary"
      />
    </div>
  );
}
