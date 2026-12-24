// What waits for this person, for the dashboard. The numbers are the ones in the menu.
import { CURRENCIES } from "@corex/core/money";
import { money } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import type { AttentionItem } from "@corex/ui/components/dashboard";
import {
  BedDouble,
  CalendarCheck,
  ClipboardList,
  FlaskConical,
  Pill,
  Receipt,
  Tag,
  Undo2,
  UserCheck,
  Wallet,
} from "lucide-react";
import { bookingsWaiting, depositsToCheck } from "./bookings";
import { getFeatures } from "./feature-state";
import { groupCharges, loadOpenCharges, splitDue } from "./charges";
import { OLD_BILL_DAYS } from "./home";
import { isLow, loadStock } from "./pharmacy";
import { ADMIN, BILL_VIEW, BILLING, CLINICAL, LAB, PHARMACY_VIEW } from "./roles";
import { memberHas, type Session } from "./session";
import { unpaidBills } from "./unpaid";
import { labWaiting, patientsWaiting, plansWaiting, refundsWaiting } from "./waiting";
import { loadDue } from "./ward-care";
import { openStays, wardsWaiting } from "./wards";

const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

/** "US$23.00 and L$4,000.00": currencies are never added together. */
export function inAll(list: { currency: string; minor: number }[]): string {
  return CURRENCIES.flatMap((c) => {
    const sum = list.filter((x) => x.currency === c).reduce((t, x) => t + x.minor, 0);
    return sum ? [money(sum, c)] : [];
  }).join(" and ");
}

export async function needsYou(
  { supabase, member }: Session,
  today: string,
): Promise<AttentionItem[]> {
  const { on } = await getFeatures();
  const admin = memberHas(member, ADMIN);
  const cashier = memberHas(member, BILLING);
  const stock = on.has("pharmacy") && memberHas(member, PHARMACY_VIEW);
  const [patients, results, bookings, plans, beds, dues, refunds, sums, deposits] =
    await Promise.all([
      patientsWaiting(),
      memberHas(member, LAB) ? 0 : labWaiting(),
      bookingsWaiting(),
      plansWaiting(),
      wardsWaiting(),
      on.has("wards") && memberHas(member, CLINICAL) ? loadDue(supabase) : [],
      admin ? refundsWaiting() : 0,
      admin
        ? supabase
            .from("refunds")
            .select("amount_minor, currency")
            .eq("status", "waiting")
            .limit(200)
            .then(rows)
        : [],
      depositsToCheck(),
    ]);
  const [open, stays, unpaid, medicines] = await Promise.all([
    cashier ? loadOpenCharges(supabase) : [],
    cashier ? openStays(supabase) : [],
    memberHas(member, BILL_VIEW) ? unpaidBills(supabase) : [],
    stock ? loadStock(supabase) : [],
  ]);
  const doses = dues.reduce((n, d) => n + d.doses_due, 0);
  const inWard = new Set(stays.map((s) => s.patient_id));
  // The same patients as in the list on the page Billing.
  const toBill = groupCharges(
    splitDue(open, today).now,
    on.has("consultation_fee_first"),
    today,
  ).filter((g) => !inWard.has(g.patientId)).length;
  // Somebody in a bed pays when they leave.
  const old = unpaid.filter((b) => b.days > OLD_BILL_DAYS && !b.in_ward);
  const low = medicines.filter((m) => m.active && isLow(m));
  const noPrice = medicines.filter((m) => m.active && m.price_minor === null);

  const items: (AttentionItem | false)[] = [
    patients > 0 && {
      icon: <UserCheck />,
      title: `${many(patients, "patient")} sent to you`,
      detail: "Say if you can see them",
      href: "/my-patients",
      action: "Answer",
    },
    results > 0 && {
      icon: <FlaskConical />,
      title: many(results, "new lab result"),
      href: "/lab",
      action: "Read",
    },
    doses > 0 && {
      icon: <Pill />,
      title: `${many(doses, "medicine")} due in the wards`,
      href: "/wards",
      action: "Open",
    },
    bookings > 0 && {
      icon: <CalendarCheck />,
      title: `${many(bookings, "online booking")} to check`,
      detail: "Find or register the patient",
      href: "/appointments?tab=online",
      action: "Check",
    },
    beds > 0 && {
      icon: <BedDouble />,
      title: `${many(beds, "patient")} waiting for a bed`,
      href: "/wards",
      action: "Give",
    },
    plans > 0 && {
      icon: <ClipboardList />,
      title: `${many(plans, "treatment plan")} without an answer`,
      detail: "Ask the patient",
      href: "/plans",
      action: "Open",
    },
    refunds > 0 && {
      icon: <Undo2 />,
      title: `${many(refunds, "refund")} to approve`,
      detail: `${inAll(sums.map((r) => ({ currency: r.currency, minor: Number(r.amount_minor) })))} in all`,
      href: "/refunds",
      action: "Review",
    },
    toBill > 0 && {
      icon: <Receipt />,
      title: `${many(toBill, "patient")} to bill`,
      href: "/billing",
      action: "Bill",
    },
    deposits > 0 && {
      icon: <Wallet />,
      title: `${many(deposits, "deposit")} to check`,
      detail: "Look for the reference",
      href: "/deposits",
      action: "Check",
    },
    old.length > 0 && {
      icon: <Receipt />,
      title: `${many(old.length, "bill")} older than ${OLD_BILL_DAYS} days`,
      detail: `${inAll(old.map((b) => ({ currency: b.currency, minor: Number(b.total_minor) - Number(b.paid_minor) })))} owed`,
      href: "/reports?report=unpaid",
      action: "See",
    },
    low.length > 0 && {
      icon: <Pill />,
      title: `${many(low.length, "medicine")} to order`,
      detail: low
        .slice(0, 2)
        .map((m) => m.name)
        .join(", "),
      href: "/pharmacy/stock?list=order",
      action: "See",
    },
    admin &&
      noPrice.length > 0 && {
        icon: <Tag />,
        title: `${many(noPrice.length, "medicine")} without a price`,
        detail: "They cannot be sold yet",
        href: "/pharmacy/stock?list=price",
        action: "Set",
      },
  ];
  return items.filter((x) => x !== false);
}
