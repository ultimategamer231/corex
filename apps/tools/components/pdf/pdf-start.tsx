"use client";

import { ArrowRight, FileImage, FilePlus2, Images, ListOrdered, Scissors } from "lucide-react";
import type { ReactNode } from "react";
import { Panel, ToolPage } from "@/components/tool-page";
import { ToolLink } from "@/components/tool-link";
import { pdfJobs, type PdfJobId, pdfList } from "@/content/pdf";
import { useDeviceWord } from "@/lib/device";

const icons: Record<PdfJobId, ReactNode> = {
  photos: <FileImage aria-hidden="true" />,
  order: <ListOrdered aria-hidden="true" />,
  join: <FilePlus2 aria-hidden="true" />,
  split: <Scissors aria-hidden="true" />,
  pictures: <Images aria-hidden="true" />,
};

/** The first page of the PDF tools: which of the five jobs. */
export function PdfStart() {
  const device = useDeviceWord();
  return (
    <ToolPage title="What do you want to do with your PDF?" trail={[{ name: "PDF" }]} asks={false}>
      <Panel className="mx-auto max-w-[760px] overflow-hidden lg:mx-0">
        <ul className="px-4 sm:px-8">
          {pdfList.map((id) => (
            <li key={id} className="border-b border-border last:border-b-0">
              <ToolLink
                href={pdfJobs[id].path}
                className="group flex min-h-[88px] items-center gap-4 py-3.5"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-tint text-primary-dark [&_svg]:size-6">
                  {icons[id]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[17px] font-semibold group-hover:underline group-hover:underline-offset-4">
                    {pdfJobs[id].name}
                  </span>
                  <span className="block leading-snug text-ink-soft">{pdfJobs[id].text}</span>
                </span>
                <ArrowRight className="size-5 shrink-0 text-primary" aria-hidden="true" />
              </ToolLink>
            </li>
          ))}
        </ul>
        <p className="border-t border-border bg-surface px-4 py-4 leading-relaxed text-ink-soft sm:px-8">
          Your file is not sent to Corex. Your {device} does the work, also without internet.
        </p>
      </Panel>
    </ToolPage>
  );
}
