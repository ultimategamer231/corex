import { isUuid } from "@corex/product/ids";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ConfirmAction } from "@/components/action-form";
import { ContactForm } from "@/components/contact-form";
import { PageHeader } from "@/components/page-head";
import { loadContact } from "@/lib/contacts";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { setCounterpartyActive } from "../../actions";

const W = words.contacts;
export const metadata: Metadata = { title: W.edit };

export default async function EditContactPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(MANAGER);
  const { id } = await params;
  const contact = isUuid(id) ? await loadContact(supabase, id) : null;
  if (!contact) notFound();
  return (
    <>
      <PageHeader
        title={W.editTitle(contact.name)}
        back={{ href: `/counterparties/${id}`, label: contact.name }}
        actions={
          contact.active ? (
            <ConfirmAction
              action={setCounterpartyActive}
              fields={{ id, active: "false" }}
              triggerLabel={W.hide}
              title={W.hideAsk(contact.name)}
              description={W.hideAbout}
              confirmLabel={W.hide}
            />
          ) : (
            <ConfirmAction
              action={setCounterpartyActive}
              fields={{ id, active: "true" }}
              triggerLabel={W.show}
              title={W.showAsk(contact.name)}
              description={W.showAbout}
              confirmLabel={W.show}
              variant="primary"
            />
          )
        }
      />
      <ContactForm id={id} contact={contact} />
    </>
  );
}
