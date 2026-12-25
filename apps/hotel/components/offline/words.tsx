import {
  Banknote,
  CalendarPlus,
  ClipboardCheck,
  Clock,
  Footprints,
  LogIn,
  LogOut,
  ReceiptText,
  SprayCan,
  Wrench,
} from "lucide-react";
import type * as React from "react";
import type { WorkKind } from "@/lib/offline/types";

export const WORK_ICON: Record<WorkKind, React.ReactElement> = {
  check_in: <LogIn />,
  walk_in: <Footprints />,
  payment: <Banknote />,
  extra: <ReceiptText />,
  late: <Clock />,
  check_out: <LogOut />,
  clean: <SprayCan />,
  problem: <Wrench />,
  count: <ClipboardCheck />,
  booking: <CalendarPlus />,
};
