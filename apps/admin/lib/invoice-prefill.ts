import { contractProductLabel, milestoneAmounts } from "./clients";
import { type EditorLine, type EditorValues } from "@/components/invoices/invoice-editor";
import { majorText } from "./invoices";
import type { AdminDb } from "./supabase";

/**
 * A new draft's values: a payment milestone from the client's contract (SPEC-ADMIN.md 9.1),
 * or an empty custom invoice. Renewals and months are made by the database
 * (create_renewal_draft), so they are the same by hand and from the daily job.
 */
export async function prefill(
  db: AdminDb,
  params: { clientId: string; kind: string; milestone?: number },
  termsDays: number,
): Promise<{ values: EditorValues; error?: string }> {
  const base: EditorValues = {
    clientId: params.clientId,
    kind: "custom",
    currency: "USD",
    termsDays,
    discountType: "none",
    discountValue: "",
    discountReason: "",
    notes: "",
    lines: [],
  };
  if (!params.clientId || params.kind !== "milestone") {
    return { values: base };
  }
  const { data: contract } = await db
    .from("contracts")
    .select("id, number, product, plan, total_minor, currency, milestone_scheme")
    .eq("client_id", params.clientId)
    .order("signed_on", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!contract) return { values: base, error: "This client has no contract." };
  const product = contractProductLabel(contract.product);

  const n = params.milestone ?? 1;
  const scheme = contract.milestone_scheme;
  const amounts = milestoneAmounts(BigInt(contract.total_minor), scheme);
  const amount = amounts[n - 1];
  if (amount === undefined) return { values: base, error: "This milestone does not exist." };
  const { data: sub } = await db
    .from("subscriptions")
    .select("period, purpose")
    .eq("contract_id", contract.id)
    .maybeSingle();
  const line: EditorLine = {
    description:
      sub?.period === "month" && sub.purpose === "managed"
        ? "Setup"
        : `Milestone ${n} of ${scheme.length} (${scheme[n - 1]}%)`,
    details: `${product}, contract ${contract.number}`,
    quantity: "1",
    price: majorText(amount),
  };
  return {
    values: {
      ...base,
      kind: "milestone",
      contractId: contract.id,
      milestoneNo: n,
      currency: contract.currency,
      lines: [line],
    },
  };
}
