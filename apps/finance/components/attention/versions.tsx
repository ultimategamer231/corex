import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { Writes } from "@/components/reads";
import Link from "next/link";
import { dropVersion } from "@/app/(app)/attention/actions";
import { OnePress, SideCard } from "@/components/selling/side";
import type { loadVersions } from "@/lib/versions";
import { words } from "@/words";

const W = words.attention.versions;
type Found = Awaited<ReturnType<typeof loadVersions>>;

/** Beside a draft: what somebody else saved at the same time (FIN-41). */
export function Versions({ list, edit }: { list: Found; edit: string }) {
  return (
    <Writes>
      {list.map((v) => (
        <SideCard key={v.id} title={W.title}>
          <p className="mb-3">{W.about(v.name, v.at)}</p>
          <div className="flex flex-col gap-2.5">
            <Link
              href={`${edit}?version=${v.id}`}
              className={buttonVariants({ variant: "primary" })}
            >
              {W.look}
            </Link>
            <OnePress action={dropVersion} fields={{ id: v.id }} variant="secondary">
              {W.drop}
            </OnePress>
          </div>
        </SideCard>
      ))}
    </Writes>
  );
}

export function VersionNote({ name }: { name: string }) {
  return (
    <Alert tone="warning" className="mb-5">
      {W.using(name)}
    </Alert>
  );
}
