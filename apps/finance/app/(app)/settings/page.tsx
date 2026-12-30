import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { DemoNote } from "@/components/settings/demo-note";
import { SettingsLinks } from "@/components/settings/links";
import { partState } from "@/lib/parts";
import { MANAGER, OWNER } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { words } from "@/words";

export const metadata: Metadata = { title: words.setup.title };

export default async function SettingsPage() {
  const { member } = await requireRoles(MANAGER);
  const paying = (await partState("paying")) !== "off";
  return (
    <>
      <PageHeader title={words.setup.title} />
      <DemoNote />
      <SettingsLinks manager={memberHas(member, OWNER)} paying={paying} />
    </>
  );
}
