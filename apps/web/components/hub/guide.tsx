import { Button } from "@corex/ui/components/button";
import { MDXRemote } from "next-mdx-remote/rsc";
import Link from "next/link";
import { guideCopy } from "@/content/hub/guides";
import { demoBySubdomain } from "@/lib/demo";
import { hubTools } from "@/lib/hub/catalog";
import { type Guide, headings } from "@/lib/hub/guide";
import { Container } from "../layout";
import { guideParts } from "./guide-parts";
import { NextTools } from "./next-tools";
import { BigAmount } from "./parts";
import { Sheet } from "./sheet";
import { ToolTrail } from "./tool-hero";

/** "24 December 2026" */
const longDate = (day: string) =>
  new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(day));

function Hero({ tool, copy }: Guide) {
  const { label, first, second } = copy.figures;
  return (
    <section className="dark-surface overflow-hidden bg-primary-dark text-white print:bg-transparent print:text-ink">
      <Container className="grid grid-cols-[minmax(0,1fr)] items-end gap-x-16 pt-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="self-start pb-[clamp(28px,5vw,72px)]">
          <ToolTrail type={tool.type} title={tool.title} />
          <h1 className="mt-[clamp(16px,4vw,48px)] text-[clamp(36px,4.6vw,62px)] leading-[1.04] font-extrabold tracking-[-0.035em] text-balance">
            {tool.title}
          </h1>
          <p className="mt-5 max-w-[560px] text-[clamp(18px,1.6vw,21px)] leading-normal text-on-dark">
            {copy.lead}
          </p>
          <p className="mt-6 text-[15px] text-on-dark-muted">
            {guideCopy.byline(copy, longDate(tool.updated))}
          </p>
        </div>
        <div
          role="img"
          aria-label={label}
          className="overflow-hidden rounded-t-[20px] print:hidden"
        >
          {[
            { ...first, tone: "bg-tint text-primary-dark" },
            { ...second, tone: "bg-accent text-accent-foreground" },
          ].map(({ name, amount, tone }) => (
            <div
              key={name}
              className={`flex min-h-[clamp(130px,18vw,230px)] flex-col justify-between gap-5 p-[clamp(20px,2.4vw,32px)] ${tone}`}
            >
              <span className="text-[17px] font-semibold">{name}</span>
              <BigAmount max="clamp(44px, 5.2vw, 72px)">{amount}</BigAmount>
            </div>
          ))}
        </div>
      </Container>
    </section>
  );
}

/** The matching file. Left out while it is not published. */
async function FileBand({ file }: { file: Guide["copy"]["file"] }) {
  const published = (await hubTools()).some((tool) => tool.slug === file.slug);
  if (!published) return null;
  return (
    <section
      aria-labelledby="file-title"
      className="dark-surface overflow-hidden bg-primary text-white print:hidden"
    >
      <Container className="grid grid-cols-[minmax(0,1fr)] gap-x-[72px] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="py-[clamp(48px,7vw,96px)] max-lg:pb-9">
          <h2
            id="file-title"
            className="text-[clamp(30px,3.4vw,44px)] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance"
          >
            {file.title}
          </h2>
          <p className="mt-4 text-[clamp(18px,1.6vw,21px)] leading-normal">{file.text}</p>
          <Button asChild variant="accent" size="lg" className="mt-7">
            <Link href={`/hub/${file.slug}`}>{file.button}</Link>
          </Button>
        </div>
        <div className="-mr-[400px] h-[clamp(280px,30vw,380px)] self-end overflow-hidden rounded-tl-xl">
          <Sheet kind={file.sheet} decorative className="w-[760px]" />
        </div>
      </Container>
    </section>
  );
}

function Software({ software }: { software: Guide["copy"]["software"] }) {
  const link =
    "demo" in software
      ? { ...demoBySubdomain(software.demo)?.link, label: software.label }
      : { href: software.href, label: software.label };
  if (!link.href) return null;
  return (
    <section className="print:hidden">
      <Container className="flex flex-wrap items-center justify-between gap-x-12 gap-y-5 py-12">
        <p className="max-w-[640px] flex-[1_1_320px] text-[clamp(18px,1.6vw,21px)] leading-normal">
          {software.text}
        </p>
        <Button asChild variant="outline" size="lg">
          {link.href.startsWith("/") ? (
            <Link href={link.href}>{link.label}</Link>
          ) : (
            <a href={link.href}>{link.label}</a>
          )}
        </Button>
      </Container>
    </section>
  );
}

/** A guide: its text beside a list of contents, then the matching file and system. */
export function GuidePage({ guide }: { guide: Guide }) {
  const { copy, body } = guide;
  return (
    <>
      <Hero {...guide} />
      <Container className="grid grid-cols-[minmax(0,1fr)] items-start gap-x-[88px] gap-y-10 pt-[clamp(36px,6vw,80px)] pb-[clamp(56px,8vw,112px)] lg:grid-cols-[250px_minmax(0,700px)]">
        <nav aria-labelledby="contents-title" className="lg:sticky lg:top-28 print:hidden">
          <h2 id="contents-title" className="mb-2 text-lg font-bold">
            {guideCopy.contents}
          </h2>
          <ul>
            {headings(body).map(({ id, text }) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex min-h-11 items-center py-1.5 text-base leading-snug text-ink-soft hover:text-primary hover:underline hover:underline-offset-4"
                >
                  {text}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <article className="flex min-w-0 flex-col gap-5">
          <MDXRemote source={body} components={guideParts} />
        </article>
      </Container>
      <FileBand file={copy.file} />
      <Software software={copy.software} />
      <NextTools title={guideCopy.next} slugs={copy.next} />
    </>
  );
}
