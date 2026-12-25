import type { WorkKind } from "./types";

/** What can be done without internet, in the words of the lists. */
export const WORK_LABEL: Record<WorkKind, string> = {
  check_in: "Check-in",
  walk_in: "Walk-in guest",
  payment: "Payment",
  extra: "Extra",
  late: "Late check-out",
  check_out: "Check-out",
  clean: "Room",
  problem: "Problem",
  found: "Found",
  order: "Restaurant",
  count: "Cash count",
  booking: "New booking",
};
export const WORK_KINDS = Object.keys(WORK_LABEL) as [WorkKind, ...WorkKind[]];
export const isWorkKind = (kind: string): kind is WorkKind => kind in WORK_LABEL;
