import { Alert } from "@corex/ui/components/alert";
import { buttonVariants } from "@corex/ui/components/button";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { Files } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AddTool } from "@/components/hub/add-tool";
import { HubHeader, HubStat } from "@/components/hub/hub-header";
import { HubStatusBadge } from "@/components/hub/status-badge";
import { DeleteTool, PublishOrHide } from "@/components/hub/tool-actions";
import { HUB_TYPE_LABELS, hubAmount, hubPrice } from "@/lib/hub";
import { type HubListItem, hubTools, sumTotals } from "@/lib/hub-data";
import { getAdminSession } from "@/lib/session";

export const metadata: Metadata = { title: "Business Hub" };

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** Edit always; then Publish or Hide; Delete only when it can be deleted. */
function Actions({ tool }: { tool: HubListItem }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Link
        href={`/hub/${tool.id}`}
        aria-label={`Edit ${tool.title}`}
        className={buttonVariants({ variant: "secondary", size: "sm" })}
      >
        Edit
      </Link>
      <PublishOrHide tool={tool} />
      {tool.status !== "published" && tool.totals.orders === 0 ? <DeleteTool tool={tool} /> : null}
    </div>
  );
}

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function HubPage({ searchParams }: Props) {
  const { deleted } = await searchParams;
  const { supabase } = await getAdminSession();
  const tools = await hubTools(supabase);
  const sum = sumTotals(tools);
  return (
    <div className="flex flex-col gap-6">
      <HubHeader
        description="Templates and handbooks on the website. A change shows there within 5 minutes."
        action={<AddTool />}
      />
      {deleted === "yes" ? (
        <Alert tone="success">The tool and its files are deleted.</Alert>
      ) : deleted === "files-left" ? (
        <Alert tone="warning">
          The tool is deleted. Its files could not be removed yet. They are private, so nobody can
          open them.
        </Alert>
      ) : null}
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <HubStat
          label="Published"
          value={String(tools.filter((t) => t.status === "published").length)}
        />
        <HubStat label="Downloads, last 30 days" value={sum.downloads30.toLocaleString("en-US")} />
        <HubStat label="Orders, last 30 days" value={sum.orders30.toLocaleString("en-US")} />
        <HubStat label="Received, last 30 days" value={hubAmount(sum.received30Cents)} />
      </dl>
      {tools.length === 0 ? (
        <EmptyState
          icon={<Files />}
          title="No tools yet"
          description="Add the first one, upload its file and a picture, then publish it."
        />
      ) : (
        <>
          <ul aria-label="Tools" className="flex flex-col gap-3 lg:hidden">
            {tools.map((tool) => (
              <li
                key={tool.id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="font-semibold text-ink">{tool.title}</span>
                  <HubStatusBadge status={tool.status} />
                </div>
                <p className="text-sm text-ink-soft">
                  {HUB_TYPE_LABELS[tool.type]}, {hubPrice(tool.priceCents)}.{" "}
                  {count(tool.totals.downloads, "download")}, {count(tool.totals.orders, "order")}.
                </p>
                <Actions tool={tool} />
              </li>
            ))}
          </ul>
          <div className="hidden lg:block">
            <TableScroll label="Tools">
              <Table>
                <thead>
                  <tr>
                    <Th>Tool</Th>
                    <Th>Type</Th>
                    <Th className="text-right">Price</Th>
                    <Th>Status</Th>
                    <Th className="text-right">Downloads</Th>
                    <Th className="text-right">Orders</Th>
                    <Th>
                      <span className="sr-only">Actions</span>
                    </Th>
                  </tr>
                </thead>
                <tbody>
                  {tools.map((tool) => (
                    <tr key={tool.id}>
                      <Td>
                        <span className="block font-semibold text-ink">{tool.title}</span>
                        <span className="text-sm text-muted">
                          {tool.version ? `/hub/${tool.slug}` : "No file yet"}
                        </span>
                      </Td>
                      <Td>{HUB_TYPE_LABELS[tool.type]}</Td>
                      <Td className="text-right whitespace-nowrap">{hubPrice(tool.priceCents)}</Td>
                      <Td>
                        <HubStatusBadge status={tool.status} />
                      </Td>
                      <Td className="text-right tabular-nums">
                        {tool.totals.downloads.toLocaleString("en-US")}
                      </Td>
                      <Td className="text-right tabular-nums">
                        {tool.totals.orders.toLocaleString("en-US")}
                      </Td>
                      <Td>
                        <Actions tool={tool} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </TableScroll>
          </div>
        </>
      )}
      <p className="text-sm text-muted">
        Guides and calculators are part of the website itself, so they are not in this list.
      </p>
    </div>
  );
}
