import { renderTableCodesPdf } from "@corex/pdf";
import { pdfResponse } from "@corex/product/pdf";
import { rows } from "@corex/product/queries";
import { notFound } from "next/navigation";
import { appAddress } from "@corex/product/address";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { byLabel, inviteLine } from "@/lib/places";
import { currentProgram } from "@/lib/program";
import { qrPath } from "@corex/product/qr";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

/** The QR codes in use as a PDF, four to a page, to print and cut. */
export async function GET() {
  const { supabase } = await requireRoles(MANAGER);
  const [places, program, settings, address] = await Promise.all([
    supabase.from("tables").select("label, code").eq("active", true).then(rows),
    currentProgram(supabase),
    getSettings(),
    appAddress(),
  ]);
  if (places.length === 0) notFound();
  const { words } = readOptions(settings.config);
  const pdf = await renderTableCodesPdf({
    orgName: settings.orgName,
    headline: inviteLine(program.steps, settings.orgName, settings.baseCurrency, words),
    codes: places
      .sort(byLabel)
      .map((p) => ({ label: p.label, qr: qrPath(`${address}/t/${p.code}`) })),
  });
  return pdfResponse(pdf, "qr-codes.pdf");
}
