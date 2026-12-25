import { CorexLogo } from "@corex/ui/brand";
import { toolList, tools } from "@/content/tools";
import { website } from "@/lib/site";
import { ToolLink } from "./tool-link";

const link =
  "inline-flex min-h-11 min-w-11 items-center text-[15px] text-on-dark hover:text-white hover:underline";

export function Footer() {
  return (
    <footer className="dark-surface mt-auto bg-primary-darker pt-12 pb-6 text-white">
      <div className="mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)]">
        <div className="grid grid-cols-2 gap-8 lg:grid-cols-[1.6fr_1fr_1fr]">
          <div className="max-lg:col-span-2">
            <CorexLogo tone="dark" />
            <p className="mt-4 max-w-[320px] text-[15px] leading-relaxed text-on-dark">
              Corex Tools is made by Corex, a software company in Monrovia.
            </p>
          </div>
          <nav aria-labelledby="footer-tools">
            <h2 id="footer-tools" className="text-base font-bold">
              Tools
            </h2>
            <ul className="mt-1">
              {toolList.map((tool) => (
                <li key={tool.id}>
                  <ToolLink href={tool.path} className={link}>
                    {tool.name}
                  </ToolLink>
                </li>
              ))}
            </ul>
          </nav>
          <nav aria-labelledby="footer-corex">
            <h2 id="footer-corex" className="text-base font-bold">
              Corex
            </h2>
            <ul className="mt-1">
              {(
                [
                  [website.home, "Corex website"],
                  [website.hub, "Business Hub"],
                  [website.contact, "Contact"],
                ] as const
              ).map(([href, name]) => (
                <li key={href}>
                  <a href={href} className={link}>
                    {name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        <div className="mt-8 flex flex-col gap-x-8 border-t border-white/15 pt-4 text-sm text-on-dark-muted lg:flex-row lg:items-center lg:justify-between">
          <p>
            © {new Date().getFullYear()} {tools.company}. All rights reserved.
          </p>
          <ul className="flex gap-5">
            <li>
              <a
                href={website.terms}
                className="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline"
              >
                Terms
              </a>
            </li>
            <li>
              <ToolLink
                href="/privacy"
                className="inline-flex min-h-11 min-w-11 items-center hover:text-white hover:underline"
              >
                Privacy
              </ToolLink>
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
