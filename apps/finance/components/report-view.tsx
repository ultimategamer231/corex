import { DEMO_EXPORT_ROWS } from "@corex/product/demo";
import { buttonVariants } from "@corex/ui/components/button";
import { Download } from "lucide-react";
import type * as React from "react";
import { getShow } from "@/lib/business";
import { demoInstance } from "@/lib/demo";
import { words } from "@/words";
import { ReportTable } from "./report-table";

const W = words.reports;

/** The PDF and the Excel file of a report, from the same choices as the screen. */
export function ReportFiles({ href, rows }: { href: string; rows: number }) {
  if (demoInstance() && rows > DEMO_EXPORT_ROWS)
    return <p className="text-sm text-muted">{W.demoLimit(DEMO_EXPORT_ROWS)}</p>;
  return (
    <div className="flex flex-wrap gap-2 max-sm:order-last max-sm:mt-1 print:hidden">
      {(["pdf", "xlsx"] as const).map((format) => (
        <a
          key={format}
          className={buttonVariants({ variant: "secondary", size: "sm" })}
          href={`${href}${href.includes("?") ? "&" : "?"}format=${format}`}
        >
          <Download className="size-4" aria-hidden="true" />
          <span className="sr-only">{W.downloadAs} </span>
          {W.download[format]}
        </a>
      ))}
    </div>
  );
}

/** A report from the server, with its files. `files`: their address; the format is added. */
export async function ReportSheet({
  files,
  ...props
}: Omit<React.ComponentProps<typeof ReportTable>, "show" | "files"> & { files: string }) {
  return (
    <ReportTable
      {...props}
      show={await getShow()}
      files={<ReportFiles href={files} rows={props.sheet.rows.length} />}
    />
  );
}
