import { greeting, longDay } from "@corex/product/format";
import { must } from "@corex/product/errors";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { BedDouble, Tags } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { homeFor } from "@/lib/home";
import { getSettings } from "@/lib/org";
import { OFFICE, OWNER } from "@/lib/roles";
import { getSession, memberHas } from "@/lib/session";

export default async function HomePage() {
  const { supabase, member } = await getSession();
  if (!memberHas(member, OFFICE)) redirect(homeFor(member.roles));
  const [{ timezone }, { count }, today] = await Promise.all([
    getSettings(),
    supabase.from("rooms").select("id", { count: "exact", head: true }).eq("active", true),
    supabase.rpc("today").then(must),
  ]);
  const owner = member.roles.some((r) => (OWNER as readonly string[]).includes(r));
  return (
    <>
      <PageHeader
        title={`${greeting(new Date(), timezone)}, ${member.displayName.split(" ")[0] ?? ""}`}
        description={longDay(today)}
      />
      {count ? (
        <Stat label="Rooms" value={count} icon={<BedDouble />} className="max-w-xs" />
      ) : (
        <EmptyState
          icon={<BedDouble />}
          title="No rooms yet"
          description={
            owner
              ? "Start with your room types and their prices, for example Standard and Deluxe. Then add the room numbers, a whole floor at once."
              : "The Owner adds the rooms and their prices first."
          }
          action={
            owner ? (
              <Link href="/prices" className={buttonVariants({ variant: "accent" })}>
                <Tags aria-hidden="true" />
                Add a room type
              </Link>
            ) : undefined
          }
        />
      )}
    </>
  );
}
