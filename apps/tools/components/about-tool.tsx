import { cn } from "@corex/ui/lib/utils";
import { Plus } from "lucide-react";
import { about, aboutJobs } from "@/content/about";
import type { PdfJobId } from "@/content/pdf";
import type { ToolId } from "@/content/tools";
import { toolSchema } from "@/lib/seo";
import { FirstStep } from "./first-step";
import { JsonLd } from "./json-ld";

const heading =
  "text-[clamp(28px,3vw,36px)] leading-[1.08] font-extrabold tracking-[-0.03em] text-balance";

/** Under a tool: how it works, and questions with answers. */
export function AboutTool({ tool, job }: { tool: ToolId; job?: PdfJobId }) {
  const { steps } = job ? aboutJobs[job] : about[tool];
  const questions = job ? [] : about[tool].questions;
  return (
    <>
      <JsonLd data={toolSchema(tool, job)} />
      <FirstStep>
        <div className="border-t border-border bg-surface">
          <div className="mx-auto grid w-full max-w-[1200px] gap-12 px-[clamp(16px,4vw,40px)] py-[clamp(44px,6vw,80px)] lg:grid-cols-2 lg:gap-16">
            <section aria-labelledby="how" className={cn(job && "lg:col-span-2")}>
              <h2 id="how" className={heading}>
                How it works
              </h2>
              <ol className={cn("mt-5 grid gap-5 lg:mt-7", job && "lg:grid-cols-3 lg:gap-10")}>
                {steps.map((step, i) => (
                  <li key={step} className="flex gap-4">
                    <span
                      aria-hidden="true"
                      className="w-6 shrink-0 font-display text-[26px] leading-7 font-extrabold text-primary"
                    >
                      {i + 1}
                    </span>
                    <p className="text-[17px] leading-relaxed text-ink-soft">{step}</p>
                  </li>
                ))}
              </ol>
            </section>
            {questions.length > 0 ? (
              <section aria-labelledby="questions">
                <h2 id="questions" className={heading}>
                  Questions
                </h2>
                <div className="mt-3 border-b border-border-strong lg:mt-5">
                  {questions.map(({ q, a }) => (
                    <details key={q} className="group border-t border-border-strong">
                      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                        {q}
                        <Plus
                          className="size-5 shrink-0 text-primary transition-transform duration-200 ease-out group-open:rotate-45 motion-reduce:transition-none"
                          aria-hidden="true"
                        />
                      </summary>
                      <p className="max-w-[60ch] pb-5 leading-relaxed text-ink-soft">{a}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        </div>
      </FirstStep>
    </>
  );
}
