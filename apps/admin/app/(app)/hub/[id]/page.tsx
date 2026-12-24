import { HUB_FILE_TYPES, HUB_PICTURE_TYPES, MAX_HUB_PICTURES } from "@corex/core/hub";
import { Alert } from "@corex/ui/components/alert";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type * as React from "react";
import { z } from "zod";
import { removePicture } from "@/app/(app)/hub/actions";
import { ConfirmAction } from "@/components/confirm-action";
import { NewLink } from "@/components/hub/order-dialogs";
import { HubStatusBadge } from "@/components/hub/status-badge";
import { DeleteTool, PublishOrHide } from "@/components/hub/tool-actions";
import { ToolForm } from "@/components/hub/tool-form";
import { FileUpload, PictureUpload } from "@/components/hub/upload";
import { formatDay } from "@/lib/format";
import {
  centsInput,
  HUB_TYPE_LABELS,
  hubPrice,
  type HubStatus,
  type HubToolType,
  missingForPublishing,
  websiteUrl,
} from "@/lib/hub";
import { buyersBehind, hubTool } from "@/lib/hub-data";
import { getAdminSession } from "@/lib/session";

type Props = { params: Promise<{ id: string }> };

async function load(id: string) {
  if (!z.uuid().safeParse(id).success) notFound();
  const { supabase } = await getAdminSession();
  const found = await hubTool(supabase, id);
  if (!found) notFound();
  return { supabase, ...found };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { tool } = await load((await params).id);
  return { title: `${tool.title} | Business Hub` };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section
      aria-label={title}
      className="flex flex-col gap-4 rounded-xl border border-border bg-background p-4 sm:p-6"
    >
      <h2 className="font-display text-lg font-bold text-ink">{title}</h2>
      {children}
    </section>
  );
}

const megabytes = (bytes: number) =>
  bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000))} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;

export default async function HubToolPage({ params }: Props) {
  const { supabase, tool, files, pictures, current, orders, totals } = await load(
    (await params).id,
  );
  const behind = orders > 0 ? await buyersBehind(supabase, tool.id) : { buyers: [], count: 0 };
  const status = tool.status as HubStatus;
  const missing = missingForPublishing({
    line: tool.line,
    description: tool.description,
    hasFile: current !== null,
    hasPicture: pictures.length > 0,
  });
  const site = websiteUrl();
  const actions = { id: tool.id, title: tool.title, status };

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Breadcrumb" className="text-[15px] text-muted">
        <Link
          href="/hub"
          className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary hover:underline"
        >
          Business Hub
        </Link>{" "}
        / {tool.title}
      </nav>

      <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl font-bold text-ink sm:text-3xl">{tool.title}</h1>
            <HubStatusBadge status={status} />
          </div>
          <p className="text-[15px] text-ink-soft">
            {HUB_TYPE_LABELS[tool.type as HubToolType]}, {hubPrice(tool.price_cents)}.{" "}
            {totals.downloads.toLocaleString("en-US")} downloads,{" "}
            {totals.orders.toLocaleString("en-US")} {totals.orders === 1 ? "order" : "orders"}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {/* Plain links: each opens the website in a new tab. */}
          <a
            href={status === "published" ? `${site}/hub/${tool.slug}` : `/hub/${tool.id}/preview`}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: "secondary" })}
          >
            See the page
          </a>
          <PublishOrHide tool={actions} main />
        </div>
      </header>

      {missing.length > 0 ? (
        <Alert tone="info">
          Before you can publish it, this tool still needs {missing.join(", ")}.
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] xl:items-start">
        <div className="flex min-w-0 flex-col gap-6">
          {behind.count > 0 ? (
            <Section title="Buyers with an older version">
              <p className="text-[15px] text-ink-soft">
                {behind.count === 1 ? "1 buyer has" : `${behind.count} buyers have`} an older
                version. Send each of them a new link for version {current?.version}.
                {behind.count > behind.buyers.length
                  ? ` The first ${behind.buyers.length} are here; the others follow.`
                  : ""}
              </p>
              <ul className="flex flex-col divide-y divide-border">
                {behind.buyers.map((order) => (
                  <li
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold break-words text-ink">{order.buyer_name}</span>
                      <span className="text-sm text-muted">
                        {order.number}, has version {order.hub_links?.hub_files.version}
                      </span>
                    </span>
                    <NewLink
                      orderId={order.id}
                      orderNumber={order.number}
                      corrected
                      label={`Send version ${current?.version}`}
                    />
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Texts and price">
            <ToolForm
              tool={{
                id: tool.id,
                title: tool.title,
                type: tool.type,
                slug: tool.slug,
                line: tool.line,
                description: tool.description,
                inside: tool.inside.join("\n"),
                words: tool.words,
                job: tool.job ?? "",
                demo: tool.demo ?? "",
                price: centsInput(tool.price_cents),
                position: tool.position,
                addressFixed: tool.published_at !== null,
                addressStart: `${site.replace("https://", "")}/hub/`,
              }}
            />
          </Section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <Section title="File">
            <FileUpload toolId={tool.id} accept={HUB_FILE_TYPES} first={files.length === 0} />
            {files.length > 0 ? (
              <ul aria-label="Versions" className="flex flex-col divide-y divide-border">
                {files.map((file) => (
                  <li
                    key={file.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex items-center gap-2 font-semibold text-ink">
                        Version {file.version}
                        {file.is_current ? <Badge variant="brand">Current</Badge> : null}
                      </span>
                      <span className="text-sm break-words text-muted">
                        {formatDay(file.uploaded_at)}, {megabytes(file.size_bytes)}
                        {file.note ? `. ${file.note}` : ""}
                      </span>
                    </span>
                    {/* A plain link, so the browser never fetches the file early. */}
                    <a
                      href={`/hub/${tool.id}/files/${file.id}`}
                      aria-label={`Download version ${file.version}`}
                      className={buttonVariants({ variant: "secondary", size: "sm" })}
                    >
                      Download
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-sm text-muted">
              Keep your own copy of each file. The nightly backup covers the records, not the files.
            </p>
          </Section>

          <Section title="Pictures">
            {pictures.length > 0 ? (
              <ul className="grid gap-4 sm:grid-cols-2">
                {pictures.map((picture) => (
                  <li
                    key={picture.id}
                    className="flex flex-col gap-2 rounded-lg border border-border p-2"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- private file behind the sign-in */}
                    <img
                      src={`/hub/${tool.id}/pictures/${picture.id}`}
                      alt={picture.alt}
                      width={picture.width ?? undefined}
                      height={picture.height ?? undefined}
                      loading="lazy"
                      className="aspect-[3/2] w-full rounded-md bg-surface-muted object-cover object-left-top"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 text-sm font-semibold break-words text-ink">
                        {picture.name}
                      </span>
                      <ConfirmAction
                        action={removePicture}
                        fields={{ toolId: tool.id, pictureId: picture.id }}
                        triggerLabel="Remove"
                        triggerName={`Remove the picture ${picture.name}`}
                        title={`Remove the picture ${picture.name}?`}
                        description="It leaves the page on the website within 5 minutes."
                        confirmLabel="Remove it"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
            {pictures.length < MAX_HUB_PICTURES ? (
              <PictureUpload toolId={tool.id} accept={HUB_PICTURE_TYPES} />
            ) : (
              <p className="text-sm text-muted">
                A tool has at most {MAX_HUB_PICTURES} pictures. Remove one to add another.
              </p>
            )}
          </Section>

          <Section title="Delete">
            {orders > 0 ? (
              <p className="text-[15px] text-ink-soft">
                This tool was sold, so it can only be hidden. Buyers may need a corrected version.
              </p>
            ) : status === "published" ? (
              <p className="text-[15px] text-ink-soft">
                Hide this tool first. Then you can delete it.
              </p>
            ) : (
              <>
                <p className="text-[15px] text-ink-soft">
                  Deletes the tool with its pictures and every version of its file.
                </p>
                <div>
                  <DeleteTool tool={actions} />
                </div>
              </>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
