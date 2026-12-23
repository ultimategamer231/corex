import {
  BookOpen,
  CalendarCheck,
  ClipboardList,
  GraduationCap,
  HeartPulse,
  ShieldCheck,
  Stethoscope,
  User,
  Users,
  Wallet,
} from "lucide-react";
import type * as React from "react";

const ICONS: Record<string, React.ReactElement> = {
  admin: <ShieldCheck />,
  owner: <ShieldCheck />,
  principal: <GraduationCap />,
  registrar: <ClipboardList />,
  instructor: <BookOpen />,
  teacher: <BookOpen />,
  bursar: <Wallet />,
  cashier: <Wallet />,
  accountant: <Wallet />,
  parent: <Users />,
  doctor: <Stethoscope />,
  nurse: <HeartPulse />,
  reception: <CalendarCheck />,
};

/** The icon of a demo role, by its slug. */
export function RoleIcon({ slug }: { slug: string }) {
  return ICONS[slug] ?? <User />;
}
