"use client";

import { Button } from "@corex/ui/components/button";
import { Sheet } from "@corex/ui/components/sheet";
import { cn } from "@corex/ui/lib/utils";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  LayoutTemplate,
  ListOrdered,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BottomSheet } from "@/components/bottom-sheet";
import { type CvSection, type CvStep, cvStepList, cvSteps } from "@/content/cv-steps";
import {
  type Cv,
  hasText,
  hideSection,
  isHidden,
  moveSection,
  orderOf,
  stepsOf,
} from "@/lib/cv/draft";

type ChangeCv = (change: (before: Cv) => Cv) => void;

const arrow =
  "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary transition-[background-color,transform] duration-150 hover:bg-tint active:scale-95 disabled:pointer-events-none disabled:text-border-strong [&_svg]:size-5";

/**
 * After a move the cursor stays with what moved, so that the same key moves it on. The rows
 * of the list are its direct children; at an end the other arrow gets the cursor.
 */
export function useMoveFocus() {
  const list = useRef<HTMLUListElement>(null);
  const [went, setWent] = useState<{ to: number; by: -1 | 1 } | null>(null);
  useEffect(() => {
    if (!went) return;
    const buttons = [
      ...(list.current?.children[went.to]?.querySelectorAll<HTMLButtonElement>("[data-move]") ??
        []),
    ].filter((button) => !button.disabled);
    (buttons.find((button) => button.dataset.move === `${went.by}`) ?? buttons[0])?.focus();
  }, [went]);
  return [list, (from: number, by: -1 | 1) => setWent({ to: from + by, by })] as const;
}

/** Two arrows to move something up or down in its list. */
export function MoveButtons({
  name,
  first,
  last,
  onMove,
}: {
  name: string;
  first: boolean;
  last: boolean;
  onMove: (by: -1 | 1) => void;
}) {
  return (
    <>
      <button
        type="button"
        className={arrow}
        aria-label={`Move ${name} up`}
        disabled={first}
        data-move="-1"
        onClick={() => onMove(-1)}
      >
        <ChevronUp aria-hidden="true" />
      </button>
      <button
        type="button"
        className={arrow}
        aria-label={`Move ${name} down`}
        disabled={last}
        data-move="1"
        onClick={() => onMove(1)}
      >
        <ChevronDown aria-hidden="true" />
      </button>
    </>
  );
}

/** The window in which parts of the CV change places or are left out. */
function OrderSheet({
  cv,
  change,
  open,
  onOpenChange,
}: {
  cv: Cv;
  change: ChangeCv;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const order = orderOf(cv);
  // Said to people who cannot see the list move.
  const [said, setSaid] = useState("");
  const [list, follow] = useMoveFocus();
  const move = (section: CvSection, by: -1 | 1) => {
    const next = moveSection(cv, section, by);
    change((before) => moveSection(before, section, by));
    follow(order.indexOf(section), by);
    setSaid(`${cvSteps[section]} is number ${orderOf(next).indexOf(section) + 1} now.`);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <BottomSheet title="Move or hide steps">
        <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">
          Your CV follows this order. A hidden part keeps its words, but it does not show.
        </p>
        <ul ref={list} className="mt-3 border-y border-border">
          {order.map((section, i) => {
            const hidden = isHidden(cv, section);
            const name = cvSteps[section];
            return (
              <li
                key={section}
                className="flex items-center border-t border-border-subtle first:border-t-0"
              >
                <span
                  className={cn(
                    "min-w-0 flex-1 font-semibold",
                    hidden && "font-normal text-muted line-through decoration-border-strong",
                  )}
                >
                  {name}
                </span>
                <MoveButtons
                  name={name}
                  first={i === 0}
                  last={i === order.length - 1}
                  onMove={(by) => move(section, by)}
                />
                <button
                  type="button"
                  className={arrow}
                  aria-label={`Show ${name}`}
                  aria-pressed={!hidden}
                  onClick={() => change((before) => hideSection(before, section, !hidden))}
                >
                  {hidden ? (
                    <EyeOff className="text-muted" aria-hidden="true" />
                  ) : (
                    <Eye aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
        <p role="status" className="sr-only">
          {said}
        </p>
        <Button
          variant="accent"
          size="lg"
          className="mt-5 w-full"
          onClick={() => onOpenChange(false)}
        >
          Done
        </Button>
      </BottomSheet>
    </Sheet>
  );
}

/** All steps: beside the form on a computer, behind "All steps" on a phone. */
export function StepList({
  cv,
  step,
  change,
  onStep,
  onReady,
  onLooks,
}: {
  cv: Cv;
  step: CvStep;
  change: ChangeCv;
  onStep: (step: CvStep) => void;
  onReady: () => void;
  onLooks: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const steps = stepsOf(cv);
  const at = steps.indexOf(step);
  const row =
    "flex min-h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg px-3 text-left text-[15px] font-semibold transition-colors duration-150";
  return (
    <div className="border-border bg-surface max-lg:rounded-t-[20px] max-lg:border-b lg:border-r lg:p-4">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="cv-steps"
        onClick={() => setOpen(!open)}
        className="flex w-full cursor-pointer items-center gap-3 p-4 pb-3 text-left lg:hidden"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">
            Step {at + 1} of {cvStepList.length}
          </span>
          <span className="block font-display text-[22px] leading-tight font-extrabold tracking-[-0.02em]">
            {cvSteps[step]}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 font-bold text-primary">
          All steps
          <ChevronDown
            className={cn("size-5 transition-transform duration-200", open && "rotate-180")}
            aria-hidden="true"
          />
        </span>
      </button>
      <div aria-hidden="true" className="flex gap-1 px-4 pb-4 lg:hidden">
        {steps.map((one, i) => (
          <span
            key={one}
            className={cn("h-1.5 flex-1 rounded-full", i <= at ? "bg-primary" : "bg-border")}
          />
        ))}
      </div>
      <nav
        id="cv-steps"
        aria-label="Steps"
        className={cn("max-lg:border-t max-lg:border-border max-lg:p-3", !open && "max-lg:hidden")}
      >
        <ol>
          {steps.map((one) => {
            const here = one === step;
            const hidden = isHidden(cv, one);
            const done = !here && hasText(cv, one);
            return (
              <li key={one}>
                <button
                  type="button"
                  aria-current={here ? "step" : undefined}
                  onClick={() => {
                    setOpen(false);
                    onStep(one);
                  }}
                  className={cn(
                    row,
                    here ? "bg-primary-dark text-white" : "text-ink hover:bg-tint",
                  )}
                >
                  <span className="min-w-0 flex-1">{cvSteps[one]}</span>
                  {hidden ? (
                    <EyeOff
                      className={cn("size-4", here ? "text-white" : "text-muted")}
                      role="img"
                      aria-label="Hidden"
                    />
                  ) : done ? (
                    <Check
                      className="size-4 text-primary"
                      strokeWidth={3}
                      role="img"
                      aria-label="Has words"
                    />
                  ) : null}
                </button>
              </li>
            );
          })}
          <li className="mt-2 border-t border-border pt-2">
            <button
              type="button"
              className={cn(row, "text-primary hover:bg-tint")}
              onClick={() => {
                setOpen(false);
                onReady();
              }}
            >
              <FileText className="size-4" aria-hidden="true" />
              See your CV
            </button>
          </li>
          <li>
            <button
              type="button"
              className={cn(row, "text-primary hover:bg-tint")}
              onClick={onLooks}
            >
              <LayoutTemplate className="size-4" aria-hidden="true" />
              Choose a look
            </button>
          </li>
          <li>
            <button
              type="button"
              className={cn(row, "text-primary hover:bg-tint")}
              onClick={() => setOrdering(true)}
            >
              <ListOrdered className="size-4" aria-hidden="true" />
              Move or hide steps
            </button>
          </li>
        </ol>
      </nav>
      <OrderSheet cv={cv} change={change} open={ordering} onOpenChange={setOrdering} />
    </div>
  );
}
