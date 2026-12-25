import { ArrowRight } from "lucide-react";
import { ToolLink } from "@/components/tool-link";
import { toolList } from "@/content/tools";

export default function HomePage() {
  return (
    <main id="main" tabIndex={-1} className="outline-none">
      <section className="dark-surface bg-primary-dark text-white">
        <div className="mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)] py-[clamp(36px,6vw,88px)]">
          <h1 className="max-w-[9.5em] text-[clamp(42px,5.4vw,64px)] leading-[1.02] font-extrabold tracking-[-0.035em]">
            Make it on your phone. It stays on your phone.
          </h1>
          <p className="mt-4 max-w-[30em] text-[clamp(18px,1.6vw,21px)] leading-normal text-on-dark">
            Free tools for QR codes, invoices, CVs and PDF files. You need no account.
          </p>
        </div>
      </section>
      <section
        aria-labelledby="tools"
        className="mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)] py-[clamp(44px,6vw,88px)]"
      >
        <h2
          id="tools"
          className="text-[clamp(32px,3.6vw,46px)] leading-[1.06] font-extrabold tracking-[-0.03em]"
        >
          What do you want to make?
        </h2>
        <ul className="mt-6">
          {toolList.map((tool) => (
            <li key={tool.id} className="border-t border-border">
              <ToolLink href={tool.path} className="block py-5">
                <span className="block font-display text-[21px] font-extrabold tracking-[-0.02em]">
                  {tool.name}
                </span>
                <span className="mt-1.5 block text-ink-soft">{tool.text}</span>
                <span className="mt-2 flex items-center gap-1.5 font-bold text-primary">
                  {tool.action}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </span>
              </ToolLink>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
