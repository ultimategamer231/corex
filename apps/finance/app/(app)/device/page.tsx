import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DeviceStart } from "@/components/books/start";
import { PageHeader } from "@/components/page-head";
import { booksOnDevice, deviceSecret } from "@/lib/books/server";
import { hasAnyRole, MANAGER, OWNER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.device;
export const metadata: Metadata = { title: W.title };

export default async function DevicePage() {
  if (!booksOnDevice()) notFound();
  const { member } = await requireRoles(MANAGER);
  return (
    <>
      <PageHeader title={W.title} description={W.about} />
      <DeviceStart
        known={(await deviceSecret()) !== null}
        mayAllow={hasAnyRole(member.roles, OWNER)}
        userId={member.userId}
      />
    </>
  );
}
