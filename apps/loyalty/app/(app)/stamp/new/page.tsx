import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { AddGuestForm } from "@/components/add-guest-form";
import { STAFF } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Add a guest" };

export default async function NewGuestPage() {
  await requireRoles(STAFF);
  return (
    <>
      <PageHeader
        title="Add a guest"
        description="For someone without a smartphone, or who did not scan the code."
      />
      <AddGuestForm />
    </>
  );
}
