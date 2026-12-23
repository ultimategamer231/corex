import { Badge, type BadgeProps } from "@corex/ui/components/badge";
import { Check, Clock, X } from "lucide-react";
import type * as React from "react";

type Look = { variant: BadgeProps["variant"]; icon?: React.ReactNode };

const DONE: Look = { variant: "brand", icon: <Check /> };
const WAITING: Look = { variant: "warning", icon: <Clock /> };
const REFUSED: Look = { variant: "danger", icon: <X /> };
const PLAIN: Look = { variant: "neutral" };

/** One meaning per color everywhere: done, waiting, refused, or nothing to do yet. */
const LOOKS: Record<string, Look> = {
  active: DONE,
  open: DONE,
  paid: DONE,
  confirmed: DONE,
  locked: DONE,
  present: DONE,
  submitted: WAITING,
  approved: WAITING,
  waiting: WAITING,
  partially_paid: WAITING,
  late: WAITING,
  sent_back: WAITING,
  issued: { variant: "info" },
  excused: { variant: "info" },
  rejected: REFUSED,
  suspended: REFUSED,
  disabled: REFUSED,
  absent: REFUSED,
  void: REFUSED,
};

/** A status as the database stores it, with an icon so color is not the only sign. */
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const { variant, icon } = LOOKS[status] ?? PLAIN;
  const words = label ?? status.replaceAll("_", " ");
  return (
    <Badge variant={variant} className="[&_svg]:size-3 [&_svg]:stroke-[3]">
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      {words.charAt(0).toUpperCase() + words.slice(1)}
    </Badge>
  );
}
