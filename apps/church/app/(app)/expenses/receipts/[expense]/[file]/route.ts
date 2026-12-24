import { isUuid } from "@corex/product/ids";
import { notFound } from "next/navigation";
import { moneyAccess } from "@/lib/giving-access";
import { openReceipt } from "@/lib/receipts";

/** The photo of a receipt, for the people who may see the expense. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ expense: string; file: string }> },
) {
  const { supabase } = await moneyAccess();
  const { expense, file } = await params;
  if (!isUuid(expense) || !isUuid(file)) notFound();
  const photo = await openReceipt(supabase, expense, file);
  if (!photo) notFound();
  return new Response(photo, {
    headers: {
      "Content-Type": "image/jpeg",
      // The disposition also tells the service worker to keep nothing (offline/worker).
      "Content-Disposition": 'inline; filename="receipt.jpg"',
      "Cache-Control": "private, no-store",
    },
  });
}
