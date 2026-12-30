// Where a report takes its figures from: the database (source-server.ts) or the copy on a device
// (lib/books/figures.ts). One report is written once and shows the same in both places (FIN-39).
import type { Figures } from "../books/figures";

export type Source = Pick<
  Figures,
  | "chart"
  | "profitAndLoss"
  | "basisDifference"
  | "yearEndAmounts"
  | "balancesOn"
  | "cashFlow"
  | "profitMonths"
  | "openOn"
  | "salesBy"
  | "taxSummary"
  | "ledgerAccounts"
  | "ledgerLines"
  | "accountStatement"
>;
