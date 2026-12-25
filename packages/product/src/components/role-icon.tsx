import {
  BedDouble,
  BookOpen,
  Church,
  CalendarCheck,
  ClipboardList,
  ConciergeBell,
  GraduationCap,
  IdCard,
  FlaskConical,
  HeartPulse,
  Network,
  Pill,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Stethoscope,
  User,
  Users,
  UtensilsCrossed,
  Wallet,
} from "lucide-react";
import type * as React from "react";

const ICONS: Record<string, React.ReactElement> = {
  guest: <Smartphone />,
  patient: <Smartphone />,
  waiter: <ConciergeBell />,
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
  lab: <FlaskConical />,
  pharmacist: <Pill />,
  reception: <CalendarCheck />,
  pastor: <Church />,
  secretary: <ClipboardList />,
  treasurer: <Wallet />,
  usher: <ScanLine />,
  head: <Network />,
  member: <IdCard />,
  manager: <ClipboardList />,
  desk: <ConciergeBell />,
  housekeeper: <BedDouble />,
  restaurant: <UtensilsCrossed />,
};

/** The icon of a demo role, by its slug. */
export function RoleIcon({ slug }: { slug: string }) {
  return ICONS[slug] ?? <User />;
}
