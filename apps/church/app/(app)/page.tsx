import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { Network, Users } from "lucide-react";
import type { Metadata } from "next";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const { supabase, member } = await getSession();
  const settings = await getSettings();
  const office = memberHas(member, OFFICE);
  const [departments, members] = await Promise.all([
    supabase.from("departments").select("id").eq("active", true).then(rows),
    office
      ? supabase.from("members").select("id", { count: "exact", head: true }).eq("status", "active")
      : null,
  ]);
  return (
    <>
      <PageHeader title={`Welcome, ${member.displayName}`} description={settings.orgName} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {members ? (
          <Stat label="Members" value={members.count ?? 0} icon={<Users />} href="/members" />
        ) : null}
        <Stat label="Departments" value={departments.length} icon={<Network />} />
      </div>
    </>
  );
}
