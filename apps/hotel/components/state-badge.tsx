import { Badge } from "@corex/ui/components/badge";
import { bookingState, STATE_BADGE, STATE_LABEL } from "@/lib/bookings";

export function StateBadge({
  status,
  holdUntil = null,
}: {
  status: string | null;
  holdUntil?: string | null;
}) {
  const state = bookingState(status, holdUntil);
  return <Badge variant={STATE_BADGE[state]}>{STATE_LABEL[state]}</Badge>;
}
