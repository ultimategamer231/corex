import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { partState } from "./parts";
import { MANAGER, READERS } from "./roles";
import { memberHas, requireRoles, type Session } from "./session";

export type PayrollAccess = Session & {
  /** May change something here: the office, while payroll is in the package. */
  change: boolean;
  /** Payroll is not in the package any more; what is there can be read. */
  only: boolean;
  /** May see what single people earn. */
  pay: boolean;
};

/** For every page about payroll (FIN-07, FIN-44, FIN-46). `single`: about what one person earns. */
export async function requirePayroll({ single = false } = {}): Promise<PayrollAccess> {
  const session = await requireRoles(READERS);
  const [state, pay] = await Promise.all([
    partState("payroll"),
    session.supabase.rpc("may_read_pay").then(rows),
  ]);
  if (state === "off" || (single && !pay)) notFound();
  return {
    ...session,
    change: state === "on" && memberHas(session.member, MANAGER),
    only: state === "read",
    pay,
  };
}
