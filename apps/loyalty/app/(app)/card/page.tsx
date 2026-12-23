import { Alert } from "@corex/ui/components/alert";
import { PageHeader } from "@corex/ui/components/page-header";
import type { Metadata } from "next";
import { CardEditor } from "@/components/card-editor";
import { readOptions } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { currentProgram } from "@/lib/program";
import { MANAGER, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Stamp card" };

export default async function CardPage() {
  const { supabase, member } = await requireRoles(MANAGER);
  const [program, settings] = await Promise.all([currentProgram(supabase), getSettings()]);
  const { words, business } = readOptions(settings.config);
  const owner = memberHas(member, OWNER);
  return (
    <>
      <PageHeader
        title="Stamp card"
        description="What guests earn, and the rules that protect you."
      />
      {owner ? null : (
        <Alert tone="info" className="mb-6">
          Only the owner can change the card. You can try ideas here to see what they cost.
        </Alert>
      )}
      <CardEditor
        program={program}
        currency={settings.baseCurrency}
        words={words}
        business={business}
        canSave={owner}
      />
    </>
  );
}
