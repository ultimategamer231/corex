import { buttonVariants } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { GoOn } from "@/components/go-on";
import { Papers, ToolPicture } from "@/components/home-art";
import { JsonLd } from "@/components/json-ld";
import { ToolLink } from "@/components/tool-link";
import { Diagonals } from "@/components/tool-page";
import { home, toolList, tools } from "@/content/tools";
import { homeSchema, pageMetadata } from "@/lib/seo";
import { website } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  title: tools.title,
  description: tools.description,
  path: "/",
  whole: true,
});

const wide = "mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)]";
const second = "text-[clamp(28px,3vw,36px)] leading-[1.08] font-extrabold tracking-[-0.03em]";

export default function HomePage() {
  return (
    <main id="main" tabIndex={-1} className="outline-none">
      <JsonLd data={homeSchema()} />
      <section className="dark-surface relative overflow-hidden bg-primary-dark text-white">
        <Diagonals />
        <div
          className={cn(
            wide,
            "relative grid lg:grid-cols-[minmax(0,520px)_minmax(0,1fr)] lg:gap-10",
          )}
        >
          <div className="pt-9 pb-6 lg:py-[84px]">
            <h1 className="max-w-[9.5em] text-[clamp(42px,5.4vw,62px)] leading-[1.02] font-extrabold tracking-[-0.035em] text-balance">
              {home.title}
            </h1>
            <p className="mt-4 max-w-[26em] text-[clamp(18px,1.6vw,20px)] leading-normal text-on-dark lg:mt-6">
              {home.lead}
            </p>
          </div>
          <Papers />
        </div>
      </section>

      <section aria-labelledby="tools" className={cn(wide, "py-[clamp(44px,6vw,80px)]")}>
        <h2
          id="tools"
          className="text-[clamp(32px,3.6vw,48px)] leading-[1.06] font-extrabold tracking-[-0.03em] text-balance"
        >
          {home.list}
        </h2>
        <ul className="mt-6 grid lg:mt-9 lg:grid-cols-2 lg:gap-x-14">
          {toolList.map((tool) => (
            <li
              key={tool.id}
              className="border-t border-border lg:border-t-[3px] lg:border-primary-dark"
            >
              <ToolLink
                href={tool.path}
                className="group flex items-center gap-4 py-5 lg:gap-7 lg:py-7"
              >
                <ToolPicture tool={tool.id} />
                <span className="min-w-0">
                  <span className="block font-display text-[21px] leading-tight font-extrabold tracking-[-0.02em] lg:text-[27px]">
                    {tool.name}
                  </span>
                  <span className="mt-1.5 block leading-snug text-ink-soft lg:mt-2.5 lg:text-[17px] lg:leading-normal">
                    {tool.text}
                  </span>
                  <span className="mt-2 flex items-center gap-1.5 font-bold text-primary group-hover:underline group-hover:underline-offset-4 lg:mt-4 lg:text-[17px]">
                    {tool.action}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </span>
                </span>
              </ToolLink>
            </li>
          ))}
        </ul>
      </section>

      <GoOn />

      <div className={cn(wide, "grid gap-12 py-[clamp(44px,6vw,80px)] lg:grid-cols-2 lg:gap-14")}>
        <section aria-labelledby="line">
          <h2 id="line" className={second}>
            {home.line.title}
          </h2>
          <p className="mt-3 text-[17px] leading-relaxed text-ink-soft">{home.line.text}</p>
          {/* The lower edge of a page, with the line as it is printed. */}
          <div className="mt-5 max-w-[440px] rounded-2xl bg-surface px-6 pb-6">
            <p className="rounded-b-sm bg-white px-2 pt-9 pb-3 text-center text-[13px] text-muted shadow-[0_8px_18px_-8px_rgb(6_70_68/0.35)]">
              {tools.madeWith}
            </p>
          </div>
          <ToolLink href="/account#join" className={cn(buttonVariants({ size: "lg" }), "mt-5")}>
            {home.line.action}
          </ToolLink>
        </section>
        <section aria-labelledby="hub">
          <h2 id="hub" className={second}>
            {home.hub.title}
          </h2>
          <p className="mt-3 text-[17px] leading-relaxed text-ink-soft">{home.hub.text}</p>
          <a
            href={website.hub}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "mt-5")}
          >
            {home.hub.action}
          </a>
        </section>
      </div>
    </main>
  );
}
