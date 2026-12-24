import { Presentation } from "lucide-react";
import { startPresenting } from "@/app/demo-actions";
import { DemoButton } from "./demo-button";

/** On the demo's sign-in page: both screens at once, for a meeting. */
export function PresenterCard() {
  return (
    <section
      aria-label="Presenter mode"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-primary bg-tint p-4"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-white [&_svg]:size-5"
      >
        <Presentation />
      </span>
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="font-display text-[17px] font-bold">Presenter mode</h2>
        <p className="text-sm leading-snug text-ink-soft">
          The guest&apos;s phone and the owner&apos;s screen side by side, for a meeting.
        </p>
      </div>
      <DemoButton action={startPresenting}>Open</DemoButton>
    </section>
  );
}
