"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { CircleAlert, CircleCheck, ScanLine } from "lucide-react";
import type { ReactNode } from "react";
import { lightColors, readyColors } from "@/content/colors";
import type { CodeProblem } from "@/lib/qr/check";
import { logoCovers } from "@/lib/qr/code";
import type { QrDraft } from "@/lib/qr/draft";
import type { Change } from "./qr-fields";
import type { Checked } from "./use-check";

/** What the scan of the finished picture said. */
export function QrStatus({
  state,
  hasLogo,
  children,
}: {
  state: Checked | "empty" | "unfinished";
  hasLogo: boolean;
  /** The button that goes on. */
  children?: ReactNode;
}) {
  const bad = Array.isArray(state);
  const Icon = bad ? CircleAlert : state === "good" ? CircleCheck : ScanLine;
  const [title, text] = bad
    ? ["It does not scan", "The download waits until you fix it below."]
    : {
        good: [
          "It scans well",
          hasLogo
            ? "Checked with your logo and colors."
            : "We scanned the finished picture to check.",
        ],
        "no-reader": [
          "Not checked yet",
          "The part that scans your code could not be loaded. Check your internet.",
        ],
        waiting: ["Checking", "We scan the finished picture for you."],
        empty: ["Your code comes here", "Fill in the first box."],
        unfinished: ["Almost there", "Something in the boxes is missing or wrong."],
      }[state];
  return (
    <div className="min-w-0 flex-1">
      <div role="status">
        <p
          className={cn(
            "flex items-center gap-1.5 font-bold lg:text-[17px]",
            bad ? "text-warning" : state === "good" ? "text-primary-dark" : "text-ink",
          )}
        >
          <Icon className="size-5 shrink-0" aria-hidden="true" />
          {title}
        </p>
        <p className="mt-1 text-sm text-ink-soft lg:text-[15px]">{text}</p>
      </div>
      {children}
    </div>
  );
}

const nameOf = (color: string) =>
  [...readyColors, ...lightColors].find((ready) => ready.color === color)?.name;

/** One card per problem, each with the button that solves it. */
export function QrProblems({
  problems,
  draft,
  change,
}: {
  problems: CodeProblem[];
  draft: QrDraft;
  change: Change;
}) {
  const color = nameOf(draft.color) ?? "This color";
  const ground = nameOf(draft.ground)?.toLowerCase() ?? "this background";
  const cards: Record<
    CodeProblem,
    { title: string; text: string; fix?: [string, Partial<QrDraft>] }
  > = {
    "too-light": {
      title: `${color} is too light on ${ground}`,
      text: "A camera cannot tell it from the background.",
      fix: ["Use green on white", { color: "#14532d", ground: "#ffffff" }],
    },
    "turned-around": {
      title: "The code must be darker than its background",
      text: "Many phones cannot read a light code on a dark background.",
      fix: ["Swap the two colors", { color: draft.ground, ground: draft.color }],
    },
    logo: {
      title: "The logo is too big",
      text: `It hides ${logoCovers(draft.logoSize)}% of the code. ${logoCovers("small")}% is safe.`,
      fix: ["Make the logo smaller", { logoSize: draft.logoSize === "large" ? "medium" : "small" }],
    },
    "too-much": {
      title: "There is too much in this code",
      text: draft.logo
        ? "Its squares get too small for a cheap camera. Shorten the text, or leave the logo out."
        : "Its squares get too small for a cheap camera. Shorten the text.",
      ...(draft.logo ? { fix: ["Leave the logo out", { logo: null }] as const } : {}),
    } as { title: string; text: string; fix?: [string, Partial<QrDraft>] },
    unreadable: {
      title: "We could not read this code",
      text: "Black on white without a logo is the safest.",
      fix: ["Use black on white", { color: "#0f1f1e", ground: "#ffffff", logo: null }],
    },
  };
  return (
    <section aria-labelledby="qr-problems">
      <h2 id="qr-problems" className="text-xl font-extrabold tracking-[-0.02em]">
        {problems.length > 1 ? "Change these things" : "Change this"}
      </h2>
      <ul className="mt-3 flex flex-col gap-3">
        {problems.map((problem) => {
          const { title, text, fix } = cards[problem];
          return (
            <li
              key={problem}
              className="rounded-xl border border-notice-border bg-notice-subtle p-4"
            >
              <p className="font-semibold">{title}</p>
              <p className="mt-0.5 text-[15px] text-ink-soft">{text}</p>
              {fix ? (
                <Button className="mt-3 w-full" onClick={() => change(fix[1])}>
                  {fix[0]}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
