import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { getBranches } from "@/lib/branches";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { ImportForm } from "./import-form";

export const metadata: Metadata = { title: "Import from Excel" };

export default async function ImportPage() {
  await requireRoles(OFFICE);
  const branches = await getBranches();
  return (
    <>
      <PageHeader
        title="Import from Excel"
        description="Bring in the list you already keep. You see what will happen before anything is saved."
      />
      <ImportForm branches={branches.several && !branches.current ? branches.all : []} />
    </>
  );
}
