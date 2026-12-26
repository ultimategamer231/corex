import { cn } from "@corex/ui/lib/utils";
import type * as React from "react";
import { OwnComputer } from "./own-computer";
import { ToolLink } from "./tool-link";

/** The slanted panels of the Corex website, on wide screens. */
export function Diagonals() {
  return (
    <div aria-hidden="true" className="max-lg:hidden">
      <div className="absolute inset-y-0 right-0 w-[46%] bg-primary [clip-path:polygon(26%_0,100%_0,100%_100%,0_100%)]" />
      <div className="absolute inset-y-0 right-[39%] w-[5%] bg-accent [clip-path:polygon(70%_0,100%_0,30%_100%,0_100%)]" />
    </div>
  );
}

/** A tool: the dark top with its title, and the work in a panel over its lower edge. */
export function ToolPage({
  title,
  trail,
  asks = true,
  children,
}: {
  title: string;
  /** The names behind "Corex Tools /", the last one is this page. */
  trail: { name: string; path?: string }[];
  /** Whether this tool saves work, and so asks whose computer this is. */
  asks?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main id="main" tabIndex={-1} className="outline-none">
      <section className="dark-surface relative overflow-hidden bg-primary-dark text-white">
        <Diagonals />
        <div className="relative mx-auto w-full max-w-[1200px] px-[clamp(16px,4vw,40px)] pt-6 pb-[92px] lg:pt-4 lg:pb-[170px]">
          <nav aria-label="Breadcrumb" className="text-sm max-lg:hidden">
            <ol className="flex items-center gap-1.5">
              <li>
                <ToolLink
                  href="/"
                  className="inline-flex min-h-11 min-w-11 items-center font-semibold hover:underline"
                >
                  Corex Tools
                </ToolLink>
              </li>
              {trail.map((step) => (
                <li key={step.name} className="flex items-center gap-1.5 font-semibold">
                  <span aria-hidden="true" className="text-on-dark-muted">
                    /
                  </span>
                  {step.path ? (
                    <ToolLink
                      href={step.path}
                      className="-mx-2 inline-flex min-h-11 min-w-11 items-center justify-center px-2 hover:underline"
                    >
                      {step.name}
                    </ToolLink>
                  ) : (
                    <span aria-current="page">{step.name}</span>
                  )}
                </li>
              ))}
            </ol>
          </nav>
          <h1
            id="title"
            tabIndex={-1}
            className="max-w-[640px] text-[clamp(33px,4vw,48px)] leading-[1.05] font-extrabold tracking-[-0.035em] outline-none [word-spacing:0.06em] lg:mt-2"
          >
            {title}
          </h1>
        </div>
      </section>
      <div className="relative mx-auto -mt-[68px] w-full max-w-[1200px] px-[clamp(16px,4vw,40px)] pb-12 lg:-mt-[126px] lg:pb-20">
        {asks ? <OwnComputer /> : null}
        {children}
      </div>
    </main>
  );
}

export function Panel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "rounded-[20px] border border-border bg-background shadow-[0_40px_80px_-36px_rgb(5_47_45/0.5)]",
        className,
      )}
      {...props}
    />
  );
}
