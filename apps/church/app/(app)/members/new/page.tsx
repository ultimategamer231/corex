import { todayIso } from "@corex/product/format";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { BranchField } from "@/components/branch-field";
import { MemberForm } from "@/components/member-form";
import { getBranches } from "@/lib/branches";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { saveMember } from "../actions";

export const metadata: Metadata = { title: "Add a member" };

export default async function NewMemberPage() {
  await requireRoles(OFFICE);
  const [{ timezone }, branches] = await Promise.all([getSettings(), getBranches()]);
  return (
    <>
      <PageHeader
        title="Add a member"
        description="Only the name is needed. The member gets a number and a QR code."
      />
      <MemberForm
        action={saveMember}
        isNew
        today={todayIso(timezone)}
        values={{
          id: randomUUID(),
          first_name: "",
          last_name: "",
          gender: null,
          birth_date: null,
          phone: null,
          address: null,
          joined_on: null,
          no_messages: false,
        }}
      >
        <BranchField branches={branches} />
      </MemberForm>
    </>
  );
}
