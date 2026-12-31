import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import type { ProjectValues } from "@/components/projects/project-form";
import { forInput } from "./amounts";
import { getBusiness } from "./business";
import { loadCounterparties } from "./finance";
import { loadLabels } from "./labels";
import type { Basis } from "./report-request";
import { loadCurrencies } from "./sale-form";
import type { FinanceDb } from "./supabase";

/** Every day there is: a project is looked at as a whole. */
export const ALWAYS = { from: "1900-01-01", to: "2999-12-31" };

export type ProjectFigures = {
  income: number;
  cost: number;
  minutes: number;
  /** Approved hours for the customer that are on no invoice. */
  open: number;
  waiting: number;
};
export const NO_FIGURES: ProjectFigures = { income: 0, cost: 0, minutes: 0, open: 0, waiting: 0 };

/** What came in, what it cost and how many hours, for the projects of one page (FIN-53). */
export async function projectFigures(db: FinanceDb, ids: string[], basis: Basis) {
  if (ids.length === 0) return new Map<string, ProjectFigures>();
  const list = rows(await db.rpc("project_figures", { p_ids: ids, p_basis: basis }));
  return new Map(
    list.map((f) => [
      f.project_id,
      {
        income: Number(f.income),
        cost: Number(f.cost),
        minutes: Number(f.minutes),
        open: Number(f.open_minutes),
        waiting: Number(f.waiting_minutes),
      },
    ]),
  );
}

export async function loadProject(db: FinanceDb, id: string) {
  if (!isUuid(id)) notFound();
  const project = await db
    .from("projects")
    .select(
      "*, counterparties(name), branches(name), grants(id, name), project_plans(income_minor, cost_minor, hour_currency, hour_price_minor)",
    )
    .eq("id", id)
    .maybeSingle()
    .then(rows);
  if (!project) notFound();
  const { project_plans: plan, ...rest } = project;
  return { ...rest, plan };
}
export type Project = Awaited<ReturnType<typeof loadProject>>;

/** The lists and what stands in the form, for a new project or one that exists. */
export async function projectForm(db: FinanceDb, project?: Project, customer = "") {
  const [business, contacts, labels, currencies] = await Promise.all([
    getBusiness(),
    loadCounterparties(db),
    loadLabels(db, [project?.branch_id ?? null]),
    loadCurrencies(),
  ]);
  const { country, main_currency: main } = business;
  const plan = project?.plan;
  const money = (minor: number | null | undefined, currency: string) =>
    minor == null ? "" : forInput(minor, currency, country);
  const priceCurrency = plan?.hour_currency ?? main;
  const start: ProjectValues = {
    name: project?.name ?? "",
    code: project?.code ?? "",
    contact: project?.contact_id ?? customer,
    branch: project?.branch_id ?? "",
    starts: project?.starts_on ?? "",
    ends: project?.ends_on ?? "",
    income: money(plan?.income_minor, main),
    cost: money(plan?.cost_minor, main),
    price: money(plan?.hour_price_minor, priceCurrency),
    priceCurrency,
    note: project?.note ?? "",
  };
  return {
    start,
    customers: contacts
      .filter((c) => c.type !== "vendor" && (c.active || c.id === project?.contact_id))
      .map(({ id, name }) => ({ id, name })),
    branches: labels.branches,
    currencies: [...new Set([...currencies, priceCurrency])],
    main,
  };
}
