import { getAccess } from "@corex/product/subscription";
import { notFound } from "next/navigation";
import { documentFile } from "@/lib/documents";
import { linkedDocument } from "@/lib/guest-link";

type Props = { params: Promise<{ token: string }> };

export async function GET(_request: Request, { params }: Props) {
  const { token } = await params;
  const doc = (await getAccess()).mode === "closed" ? null : await linkedDocument(token);
  if (!doc) notFound();
  const file = await documentFile(doc);
  file.headers.set("X-Robots-Tag", "noindex");
  return file;
}
