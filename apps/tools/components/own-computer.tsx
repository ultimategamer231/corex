"use client";

import { Sheet } from "@corex/ui/components/sheet";
import { cn } from "@corex/ui/lib/utils";
import { Check } from "lucide-react";
import { answerOwn } from "@/lib/store";
import { useKeeping } from "@/lib/use-draft";
import { BottomSheet } from "./bottom-sheet";

function Answers({ onAnswer }: { onAnswer?: () => void }) {
  const keeping = useKeeping();
  const answers = [
    { own: true, text: "It is mine. Save my work here.", on: keeping === "keep" },
    { own: false, text: "It is shared. Do not save anything.", on: keeping === "memory" },
  ];
  return (
    <div className="grid gap-2.5">
      {answers.map((answer) => (
        <button
          key={answer.text}
          type="button"
          aria-pressed={answer.on}
          onClick={() => {
            void answerOwn(answer.own)
              // The bar at the top already says that this computer cannot save.
              .catch(() => undefined)
              .then(onAnswer);
          }}
          className={cn(
            "flex min-h-15 cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] px-5 text-left font-bold transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
            answer.on
              ? "border-primary bg-primary text-white"
              : "border-border-strong bg-background text-primary hover:border-primary",
          )}
        >
          {answer.on ? <Check className="size-5 shrink-0" aria-hidden="true" /> : null}
          {answer.text}
        </button>
      ))}
    </div>
  );
}

const why =
  "On your own computer we save your work while you type, so nothing gets lost. In a cyber cafe or an office, choose not to save. Then everything is gone when you close the page.";

/** Asked on computers before anything is written (TOOL-04). */
export function OwnComputer() {
  const keeping = useKeeping();
  if (keeping !== "ask") return null;
  return (
    <section
      aria-labelledby="own-computer"
      className="mb-6 grid gap-x-12 gap-y-6 rounded-[20px] border border-border bg-background p-[clamp(20px,3.5vw,40px)] shadow-preview lg:grid-cols-2 lg:items-center"
    >
      <div>
        <h2
          id="own-computer"
          className="text-[28px] leading-[1.1] font-extrabold tracking-[-0.03em]"
        >
          Is this your own computer?
        </h2>
        <p className="mt-2.5 leading-relaxed text-ink-soft">{why}</p>
      </div>
      <div>
        <Answers />
        <p className="mt-3 text-[15px] text-ink-soft">
          You can change this at any time at the top of the page.
        </p>
      </div>
    </section>
  );
}

export function OwnSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <BottomSheet title="Is this your own computer?">
        <p className="mt-3 mb-5 text-ink-soft">{why}</p>
        <Answers onAnswer={() => onOpenChange(false)} />
      </BottomSheet>
    </Sheet>
  );
}
