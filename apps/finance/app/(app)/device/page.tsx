import type { Metadata } from "next";
import { DevicePanel } from "@/components/books/panel";
import { PageHeader } from "@/components/page-head";
import { RECORDERS } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.device;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ saved?: string }> };

/** The same page as without internet (components/books/root.tsx). */
export default async function DevicePage({ searchParams }: Props) {
  const [{ member }, { saved }] = await Promise.all([requireRoles(RECORDERS), searchParams]);
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <DevicePanel owner={member.roles.includes("owner")} saved={saved} />
    </>
  );
}
