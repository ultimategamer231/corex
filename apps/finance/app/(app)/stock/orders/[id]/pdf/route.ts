import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { getBusiness } from "@/lib/business";
import { documentFile } from "@/lib/documents";
import { loadOrder, orderDoc } from "@/lib/orders";
import { requireStockPage } from "@/lib/stock-access";

/** The order as a file for the supplier. Whoever may not read bills finds nothing. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireStockPage();
  const { id } = await params;
  const order = isUuid(id) ? await loadOrder(supabase, id) : null;
  if (!order) notFound();
  const { country } = await getBusiness();
  return documentFile(await orderDoc(supabase, order, country));
}
