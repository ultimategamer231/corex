import { notFound } from "next/navigation";
import { certificateByCode } from "@/lib/certificate-check";
import { certificatePdf } from "@/lib/certificate-pdf";

/** The paper itself, for the person it was sent to. */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const c = await certificateByCode((await params).code);
  if (c?.status !== "signed") notFound();
  return certificatePdf(c);
}
