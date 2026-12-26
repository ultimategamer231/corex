import { Button } from "@corex/ui/components/button";
import Image from "next/image";
import Link from "next/link";
import { Diagonals, Drawers, ToolArt } from "@/components/hub/art";
import { FreeTools } from "@/components/hub/free-tools";
import { JobTabs } from "@/components/hub/job-tabs";
import { LoanSentence } from "@/components/hub/loan-sentence";
import { Sheet } from "@/components/hub/sheet";
import { ToolList } from "@/components/hub/tool-list";
import { ToolRow, toolRow } from "@/components/hub/tool-link";
import { Container } from "@/components/layout";
import { hub, hubGroups, type JobPanel, jobPanels } from "@/content/hub/copy";
import { demoBySubdomain } from "@/lib/demo";
import { hubTools } from "@/lib/hub/catalog";
import { priceLabel } from "@/lib/hub/price";
import { searchText } from "@/lib/hub/search";
import type { HubTool } from "@/lib/hub/types";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata({ ...hub.meta, path: hub.path });

const typeOrder = hubGroups.map((group) => group.type);

function JobPanelView({ job, tools }: { job: JobPanel; tools: HubTool[] }) {
  const mine = tools
    .filter((tool) => tool.job === job.id)
    .sort((a, b) => rowOrder(a) - rowOrder(b));
  const template = mine.find((tool) => tool.slug === job.template.slug);
  const main = template ? job.template : job.guide;
  const demo = job.demo ? demoBySubdomain(job.demo.subdomain) : undefined;
  return (
    <div
      className={
        template
          ? "grid grid-cols-[minmax(0,1fr)] gap-9 lg:grid-cols-[minmax(0,4fr)_minmax(0,7fr)] lg:items-center lg:gap-16"
          : "max-w-[720px]"
      }
    >
      <div>
        <p className="text-[clamp(18px,1.6vw,21px)] leading-normal text-ink">{job.text}</p>
        <ul className="my-7 border-b border-primary/25">
          {mine.map((tool) => (
            <ToolRow key={tool.slug} {...toolRow(tool)} />
          ))}
          {job.demo && demo ? (
            <ToolRow type="Software" title={job.demo.label} price="Try it" href={demo.link.href} />
          ) : null}
        </ul>
        <Button asChild variant="primary" size="lg">
          <Link href={`${hub.path}/${main.slug}`}>{main.button}</Link>
        </Button>
      </div>
      {template ? (
        <div className="-mx-[60px] -mt-[30px] -mb-[90px] overflow-hidden px-[60px] pt-[30px] pb-[90px]">
          <Sheet kind={job.sheet} className="max-sm:[zoom:0.8]" />
        </div>
      ) : null}
    </div>
  );
}

/** Guides first (read), then the file, then the calculator. */
function rowOrder(tool: HubTool): number {
  return tool.type === "guide" ? -1 : typeOrder.indexOf(tool.type);
}

export default async function HubPage() {
  const tools = await hubTools();
  const hasTemplates = tools.some((tool) => tool.type === "template");
  const { lead } = hub.hero;
  const groups = hubGroups
    .map((group) => ({
      id: group.id,
      title: group.title,
      text: group.text,
      items: tools
        .filter((tool) => tool.type === group.type)
        .map((tool) => ({
          slug: tool.slug,
          title: tool.title,
          line: tool.line,
          price: priceLabel(tool.priceCents),
          search: searchText(tool.title, tool.line, tool.words, group.title),
          art: <ToolArt art={tool.art} />,
        })),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <>
      <section className="dark-surface relative overflow-hidden bg-primary-dark text-white">
        <Diagonals />
        <Container className="relative grid grid-cols-[minmax(0,1fr)] pt-[clamp(48px,6vw,84px)] lg:grid-cols-[minmax(0,6fr)_minmax(0,7fr)] lg:gap-14">
          <div className="flex flex-col items-start gap-6 pb-12 lg:pb-[84px]">
            <h1 className="text-[clamp(40px,5.6vw,72px)] leading-[1.02] font-extrabold tracking-[-0.035em]">
              {hub.hero.title}
            </h1>
            <p className="max-w-[480px] text-[clamp(18px,1.6vw,21px)] leading-normal text-on-dark">
              {hasTemplates ? lead.withTemplates : lead.withoutTemplates}{" "}
              {tools.some((tool) => tool.priceCents > 0) ? lead.mostFree : lead.allFree}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-3">
              <Button asChild variant="accent" size="lg">
                <a href="#tools">{hub.hero.browse}</a>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-on-dark bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <a href="#loan">{hub.hero.loan}</a>
              </Button>
            </div>
          </div>
          <div className="relative h-[clamp(340px,44vw,560px)] self-end">
            <div className="art-in absolute top-0 left-[clamp(24px,6vw,84px)] w-[clamp(660px,60vw,790px)] max-sm:[zoom:0.8]">
              <Sheet kind="fees" />
            </div>
            <Drawers className="absolute bottom-10 left-0" />
          </div>
        </Container>
      </section>

      <section aria-labelledby="jobs-title" className="overflow-hidden bg-tint">
        <Container className="py-[clamp(56px,8vw,112px)]">
          <h2
            id="jobs-title"
            className="max-w-[760px] text-[clamp(32px,4vw,52px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
          >
            {hub.jobsTitle}
          </h2>
          <JobTabs
            label={hub.jobsLabel}
            jobs={jobPanels.map((job) => ({
              id: job.id,
              name: job.name,
              panel: <JobPanelView job={job} tools={tools} />,
            }))}
          />
        </Container>
      </section>

      <section id="tools" aria-labelledby="tools-title" className="scroll-mt-16">
        <Container className="py-[clamp(56px,8vw,112px)]">
          <ToolList groups={groups} />
        </Container>
      </section>

      <section id="loan" aria-labelledby="loan-title" className="scroll-mt-16 bg-surface">
        <Container className="py-[clamp(56px,8vw,112px)]">
          <LoanSentence />
        </Container>
      </section>

      <FreeTools />

      <section aria-labelledby="software-title" className="overflow-hidden border-t border-border">
        <Container className="grid grid-cols-[minmax(0,1fr)] gap-9 py-[clamp(56px,8vw,112px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,8fr)] lg:items-center lg:gap-[72px]">
          <div className="flex flex-col items-start gap-5">
            <h2
              id="software-title"
              className="text-[clamp(30px,3.4vw,44px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
            >
              {hub.software.title}
            </h2>
            <p className="text-[17px] leading-relaxed text-ink-soft">{hub.software.text}</p>
            <SoftwareDemo />
          </div>
          <Image
            src={hub.software.image.src}
            alt={hub.software.image.alt}
            width={1600}
            height={1000}
            sizes="(min-width: 1024px) 960px, 760px"
            className="h-auto w-[clamp(560px,74vw,960px)] max-w-none rounded-2xl border border-border shadow-[0_40px_70px_-36px_rgb(5_47_45/0.5)]"
          />
        </Container>
      </section>
    </>
  );
}

function SoftwareDemo() {
  const demo = demoBySubdomain("demo-finance");
  if (!demo) return null;
  return (
    <Button asChild variant="outline" size="lg">
      <a href={demo.link.href}>{demo.link.label}</a>
    </Button>
  );
}
