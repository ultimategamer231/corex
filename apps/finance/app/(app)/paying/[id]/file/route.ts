import { isUuid } from "@corex/product/ids";
import { must } from "@/lib/action";
import { noteExport } from "@/lib/exports";
import { payFile } from "@/lib/pay/file";
import { loadPayFormat, requirePaying } from "@/lib/paying";
import { words } from "@/words";

const W = words.paying;

/**
 * The file for the bank. The database gives it only for an approved run, with the payment details that are
 * confirmed now, and writes down who took it (FIN-49).
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase, office } = await requirePaying();
  const { id } = await params;
  if (!office || !isUuid(id)) return new Response(null, { status: 404 });
  const { data: run } = await supabase
    .from("payment_runs")
    .select("number, account_id, pay_on")
    .eq("id", id)
    .maybeSingle();
  if (!run) return new Response(null, { status: 404 });
  const format = await loadPayFormat(supabase, run.account_id);
  const { data, error } = await supabase.rpc("payment_file", { p_id: id });
  if (error)
    return new Response(`${error.code === "23514" ? error.message : W.errors.changed}\n`, {
      status: 409,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  const name = W.name(String(run.number));
  const { body, type, extension } = payFile(must({ data, error }), format, {
    name,
    day: run.pay_on,
  });
  await noteExport(supabase, name, format.kind, [run.pay_on]);
  return new Response(typeof body === "string" ? body : new Uint8Array(body), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `attachment; filename="payment-run-${run.number}.${extension}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
