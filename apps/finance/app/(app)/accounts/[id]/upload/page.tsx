import type { Metadata } from "next";
import { UploadForm } from "@/components/bank/upload-form";
import { PageHeader } from "@/components/page-head";
import { requireAccount } from "@/lib/bank/data";
import { getBusiness } from "@/lib/business";
import { words } from "@/words";

const W = words.bank;
export const metadata: Metadata = { title: W.upload };

export default async function UploadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ account }, { country }] = await Promise.all([requireAccount(id, "bank"), getBusiness()]);
  return (
    <>
      <PageHeader
        title={W.upload}
        description={W.uploadAbout}
        back={{ href: `/accounts/${id}/match`, label: account.name }}
      />
      <UploadForm
        id={crypto.randomUUID()}
        account={id}
        currency={account.currency}
        country={country}
      />
    </>
  );
}
