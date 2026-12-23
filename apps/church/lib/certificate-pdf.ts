import { renderCertificatePdf } from "@corex/pdf";
import { appAddress } from "@corex/product/address";
import { pdfResponse } from "@corex/product/pdf";
import { qrPath } from "@corex/product/qr";
import { type Certificate, checkLink, paper } from "./certificates";

/** A signed certificate to print, for the office and for whoever holds its code. */
export async function certificatePdf(
  c: Parameters<typeof paper>[0] & Pick<Certificate, "number" | "code" | "church">,
): Promise<Response> {
  const pdf = await renderCertificatePdf({
    church: c.church ?? "",
    ...paper(c),
    number: c.number,
    qr: qrPath(checkLink(await appAddress(), c.code)),
  });
  return pdfResponse(pdf, `${c.number}.pdf`);
}
