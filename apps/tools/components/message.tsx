import type * as React from "react";

/** A page with a few words and one way on. */
export function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <main
      id="main"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col items-start justify-center px-[clamp(16px,4vw,40px)] py-16 outline-none"
    >
      <h1 className="max-w-[640px] text-[clamp(33px,4vw,48px)] leading-[1.05] font-extrabold tracking-[-0.035em]">
        {title}
      </h1>
      <div className="mt-4 flex max-w-[56ch] flex-col gap-4 text-[17px] leading-relaxed text-ink-soft [&_a]:font-bold [&_a]:text-primary [&_a]:underline [&_a]:underline-offset-4 [&_button]:self-start">
        {children}
      </div>
    </main>
  );
}
