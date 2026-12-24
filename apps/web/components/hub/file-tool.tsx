import { Button } from "@corex/ui/components/button";
import { Download, MessageCircle } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Container } from "@/components/layout";
import { fileCopy } from "@/content/hub/files";
import { whatsappLink } from "@/lib/contact";
import { demoBySubdomain } from "@/lib/demo";
import type { HubFileTool } from "@/lib/hub/types";
import { CheckList } from "../check-list";
import { PictureTabs } from "./picture-tabs";
import { ToolHero } from "./tool-hero";

const h2 =
  "text-[clamp(30px,3.4vw,44px)] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance";

/** The one main action: the file itself when it is free, a WhatsApp message when it is not. */
function GetIt({ tool, preview }: { tool: HubFileTool; preview: boolean }) {
  const free = tool.priceCents === 0;
  const { extension } = tool.file;
  const label = free ? fileCopy.download[extension] : fileCopy.order;
  const Icon = free ? Download : MessageCircle;
  const note = free ? fileCopy.freeNote[extension] : fileCopy.orderNote(tool.priceCents);
  const href = free
    ? `/hub/download/${tool.slug}`
    : whatsappLink(fileCopy.orderMessage(tool.title, tool.priceCents));
  return (
    <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3.5">
      {preview ? (
        <Button variant="accent" size="lg" disabled>
          <Icon aria-hidden="true" />
          {label}
        </Button>
      ) : (
        <Button asChild variant="accent" size="lg">
          {/* A plain link: the browser must not fetch the file before it is pressed. */}
          <a href={href} rel="nofollow">
            <Icon aria-hidden="true" />
            {label}
          </a>
        </Button>
      )}
      <p className="text-base text-on-dark">{note}</p>
    </div>
  );
}

/** The page of a template or handbook published in Corex Admin. */
export function FileToolPage({ tool, preview = false }: { tool: HubFileTool; preview?: boolean }) {
  const { extension } = tool.file;
  const demo = tool.demo ? demoBySubdomain(tool.demo) : undefined;
  return (
    <>
      {preview ? (
        <p role="note" className="bg-notice-subtle px-6 py-3 text-center text-[15px] text-ink">
          <strong>{fileCopy.preview.title}.</strong> {fileCopy.preview.text}
        </p>
      ) : null}
      <ToolHero type={tool.type} title={tool.title} heading={tool.title}>
        <p className="mt-5 max-w-[520px] text-[clamp(18px,1.6vw,21px)] leading-normal text-on-dark">
          {tool.line}
        </p>
        <GetIt tool={tool} preview={preview} />
      </ToolHero>

      {tool.pictures.length > 0 ? (
        <section aria-label={fileCopy.lookInside[extension]}>
          <Container className="relative -mt-[clamp(150px,14vw,200px)]">
            <PictureTabs
              fileName={fileCopy.fileName(tool.title, extension)}
              note={fileCopy.sample}
              label={fileCopy.pictures[extension]}
              pictures={tool.pictures}
              unoptimized={preview}
            />
          </Container>
        </section>
      ) : null}

      <section aria-labelledby="inside-title">
        <Container className="grid grid-cols-[minmax(0,1fr)] gap-x-24 gap-y-7 py-[clamp(56px,8vw,112px)] lg:grid-cols-2">
          <div>
            <h2 id="inside-title" className={h2}>
              {fileCopy.inside}
            </h2>
            <p className="mt-5 max-w-[520px] text-[17px] leading-relaxed whitespace-pre-line text-ink-soft">
              {tool.description}
            </p>
          </div>
          {tool.inside.length > 0 ? (
            <CheckList items={tool.inside} className="gap-4 text-[clamp(17px,1.4vw,19px)]" />
          ) : null}
        </Container>
      </section>

      {tool.priceCents > 0 ? (
        <section aria-labelledby="buying-title" className="border-t border-border">
          <Container className="py-[clamp(56px,7vw,96px)]">
            <h2 id="buying-title" className={h2}>
              {fileCopy.buying.title}
            </h2>
            <ol className="mt-9 grid gap-x-12 gap-y-8 md:grid-cols-3">
              {fileCopy.buying.steps(tool.priceCents).map((step) => (
                <li key={step.title} className="border-t-4 border-primary pt-5">
                  <h3 className="font-display text-xl font-bold tracking-[-0.02em]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-[17px] leading-relaxed text-ink-soft">{step.text}</p>
                </li>
              ))}
            </ol>
          </Container>
        </section>
      ) : null}

      {demo ? (
        <section aria-labelledby="software-title" className="overflow-hidden bg-tint">
          <Container className="grid grid-cols-[minmax(0,1fr)] gap-x-[72px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="py-[clamp(48px,7vw,96px)] max-lg:pb-9">
              <h2 id="software-title" className={h2}>
                {fileCopy.software.title}
              </h2>
              <p className="mt-5 text-[17px] leading-relaxed text-ink-soft">
                {fileCopy.software.text(demo.product.name)}
              </p>
              <Button asChild variant="outline" size="lg" className="mt-7 bg-transparent">
                <a href={demo.link.href}>{demo.link.label}</a>
              </Button>
            </div>
            <div className="-mr-[400px] h-[clamp(260px,34vw,420px)] self-end overflow-hidden rounded-tl-[14px]">
              <Image
                src={demo.product.shots.desktop.src}
                alt={demo.product.shots.desktop.alt}
                width={1600}
                height={1000}
                sizes="(min-width: 1280px) 900px, 640px"
                className="h-auto w-[clamp(620px,70vw,900px)] max-w-none"
              />
            </div>
          </Container>
        </section>
      ) : null}

      <section>
        <Container className="flex flex-wrap items-center gap-x-12 gap-y-3 py-12">
          <p className="max-w-[760px] flex-[1_1_420px] text-[clamp(18px,1.5vw,20px)] leading-normal text-ink">
            <strong>{fileCopy.privacy.strong}</strong> {fileCopy.privacy.text}
          </p>
          <Link
            href={fileCopy.privacy.href}
            className="inline-flex min-h-11 items-center font-bold text-primary underline underline-offset-4"
          >
            {fileCopy.privacy.link}
          </Link>
        </Container>
      </section>
    </>
  );
}
