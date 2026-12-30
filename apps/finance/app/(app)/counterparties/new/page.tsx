import type { Metadata } from "next";
import { ContactForm } from "@/components/contact-form";
import { PageHeader } from "@/components/page-head";
import { RECORDERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.contacts;
export const metadata: Metadata = { title: W.add };

export default async function NewContactPage() {
  await requireRoles(RECORDERS);
  return (
    <>
      <PageHeader title={W.add} back={{ href: "/counterparties", label: W.title }} />
      <ContactForm id={crypto.randomUUID()} />
    </>
  );
}
