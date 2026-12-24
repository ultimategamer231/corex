import { Panel } from "@corex/ui/components/dashboard";
import { PageHeader } from "@corex/ui/components/page-header";
import { Stat } from "@corex/ui/components/stat";
import { longDay, personName } from "@corex/product/format";
import { AlarmClock, FlaskConical, Send } from "lucide-react";
import Link from "next/link";
import { LabBadge } from "@/components/lab-result";
import { dayBounds, timeOf } from "@/lib/clinic";
import { labList } from "@/lib/lab";
import type { Session } from "@/lib/session";

/** The lab's morning: what waits, what is urgent and what was sent. */
export async function LabDay({
  session: { supabase },
  title,
  today,
  timezone,
}: {
  session: Session;
  title: string;
  today: string;
  timezone: string;
}) {
  const [todo, sent] = await Promise.all([
    labList(supabase, { p_list: "todo", p_limit: 200 }),
    labList(supabase, {
      p_list: "sent",
      p_since: dayBounds(today, timezone).start,
      p_limit: 1,
    }),
  ]);
  return (
    <>
      <PageHeader title={title} description={longDay(today)} />
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-3">
          <Stat
            icon={<FlaskConical />}
            label="Tests to do"
            value={Number(todo[0]?.total ?? 0)}
            href="/lab"
          />
          <Stat
            icon={<AlarmClock />}
            label="Urgent"
            value={todo.filter((t) => t.urgent).length}
            detail="These come first"
          />
          <Stat
            icon={<Send />}
            label="Results sent today"
            value={Number(sent[0]?.total ?? 0)}
            href="/lab?tab=sent"
          />
        </div>
        <Panel title="Next in the lab" id="next" link={{ href: "/lab", label: "See all" }}>
          {todo.length === 0 ? (
            <p className="text-muted">Nothing waits. New tests appear here.</p>
          ) : (
            <ul className="-my-2 flex flex-col divide-y divide-border">
              {todo.slice(0, 6).map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link
                      className="inline-flex min-h-11 items-center font-semibold text-primary underline"
                      href={`/lab?tab=todo&open=${t.id}`}
                    >
                      {personName(t)}
                    </Link>
                    <span className="ml-3">{t.test_name}</span>
                    <span className="ml-3 text-sm text-muted">{timeOf(t.asked_at, timezone)}</span>
                  </span>
                  <LabBadge test={t} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
