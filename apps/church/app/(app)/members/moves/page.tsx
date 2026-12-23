import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { ArrowLeftRight } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MoveDialog, MoveRow } from "@/components/moves";
import { Panel } from "@/components/panel";
import { churchBranches } from "@/lib/branches";
import { type Move, moves } from "@/lib/moves";
import { OFFICE } from "@/lib/roles";
import { requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "Moving to another branch" };

/** Members on their way to another branch, and who moved lately (CHU-20). */
export default async function MovesPage() {
  await requireRoles(OFFICE);
  const branches = await churchBranches();
  // A church with one branch has nowhere to move to.
  if (branches.length < 2) notFound();
  const { waiting, answered } = await moves();
  const forYou = waiting.filter((m) => m.can_answer);
  const forOthers = waiting.filter((m) => !m.can_answer);
  return (
    <>
      <PageHeader
        title="Moving to another branch"
        description="The branch somebody goes to accepts them. Their history goes along."
        actions={<MoveDialog to={branches} trigger="Move a member" />}
      />
      {waiting.length + answered.length === 0 ? (
        <EmptyState
          icon={<ArrowLeftRight />}
          title="Nobody is moving"
          description="When a member goes to another branch, ask that branch to receive them."
        />
      ) : (
        <div className="flex max-w-4xl flex-col gap-5">
          <List title="Waiting for your answer" moves={forYou} />
          <List title="Waiting for the other branch" moves={forOthers} />
          <List title="Answered in the last 90 days" moves={answered} />
        </div>
      )}
    </>
  );
}

function List({ title, moves: list }: { title: string; moves: Move[] }) {
  if (list.length === 0) return null;
  return (
    <Panel title={title}>
      <ul className="-my-1 flex flex-col divide-y divide-border-subtle">
        {list.map((m) => (
          <MoveRow key={m.id} move={m} />
        ))}
      </ul>
    </Panel>
  );
}
