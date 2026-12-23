import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { MemberForm } from "@/components/member-form";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { saveMember } from "../../actions";

export const metadata: Metadata = { title: "Edit a member" };

export default async function EditMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase } = await requireRoles(OFFICE);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [{ timezone }, member] = await Promise.all([
    getSettings(),
    supabase
      .from("members")
      .select(
        "id, first_name, last_name, gender, birth_date, phone, address, joined_on, no_messages",
      )
      .eq("id", id)
      .is("erased_at", null)
      .maybeSingle()
      .then(rows),
  ]);
  if (!member) notFound();
  return (
    <>
      <PageHeader title={`Edit ${member.first_name} ${member.last_name}`} />
      <MemberForm action={saveMember} isNew={false} values={member} today={todayIso(timezone)} />
    </>
  );
}
