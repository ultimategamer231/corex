"use client";

import { Button } from "@corex/ui/components/button";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown, Eye, Lightbulb, Plus, Trash2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { TextBox } from "@/components/text-box";
import { cvHelp, cvLevels, cvNeverAsk } from "@/content/cv";
import type { CvStep } from "@/content/cv-steps";
import { adviceFor } from "@/lib/cv/advice";
import { boxOf, type CvList, entryBoxes, setBox } from "@/lib/cv/boxes";
import {
  type Cv,
  hasLine,
  hideSection,
  isEmptyEntry,
  isHidden,
  lastLanguage,
  lastLevel,
  limits,
  moved,
  newJob,
  newPerson,
  newSchool,
  startLine,
  startSentence,
  timeOf,
  toggleLine,
  withLevel,
} from "@/lib/cv/draft";
import { cutText } from "@/lib/saved-text";
import { MoveButtons, useMoveFocus } from "./step-list";

export type ChangeCv = (change: (before: Cv) => Cv) => void;
/** A box that gets the cursor; a new object each time, so that the same one can get it again. */
export type Target = { box: string } | null;

type FormProps = {
  cv: Cv;
  change: ChangeCv;
  goTo: (box: string) => void;
  /** What to say under a box: a fault, or a tip. */
  fault: (name: string) => string | undefined;
  tip: (name: string) => string | undefined;
};

/** Sends the cursor to a box, behind its last word. */
export function useTarget(target: Target) {
  useEffect(() => {
    if (!target) return;
    const box = [...document.querySelectorAll<HTMLElement>("[data-box]")].find(
      (one) => one.dataset.box === target.box,
    );
    box?.focus({ preventScroll: true });
    box?.scrollIntoView({ block: "center" });
    if (box instanceof HTMLTextAreaElement)
      box.setSelectionRange(box.value.length, box.value.length);
  }, [target]);
}

function Box({
  name,
  hint,
  form: { cv, change, fault, tip },
  ...more
}: { name: string; form: FormProps } & Omit<
  React.ComponentProps<typeof TextBox>,
  "box" | "error" | "onChange"
>) {
  const box = boxOf(cv, name);
  if (!box) return null;
  const said = tip(name);
  return (
    <TextBox
      box={box}
      error={fault(name)}
      hint={
        said ? (
          <>
            <span className="font-medium text-warning">{said}</span>
            {hint ? <span className="mt-1 block">{hint}</span> : null}
          </>
        ) : (
          hint
        )
      }
      onChange={(value) => change((before) => setBox(before, name, value))}
      {...more}
    />
  );
}

/** Words to tap. The first few are in sight, the others come with a button. */
function Words({
  label,
  words,
  on,
  onWord,
  first = 6,
}: {
  label: string;
  words: readonly string[];
  /** Words that are chosen already; without it a tap only adds. */
  on?: (word: string) => boolean;
  onWord: (word: string) => void;
  first?: number;
}) {
  const [all, setAll] = useState(false);
  const shown = all || words.length <= first + 1 ? words : words.slice(0, first);
  const chip =
    "min-h-11 cursor-pointer rounded-full px-4 text-[15px] font-semibold transition-[background-color,color,transform] duration-150 active:scale-[0.97]";
  return (
    <div role="group" aria-label={label}>
      <p aria-hidden="true" className="text-[15px] font-semibold">
        {label}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {shown.map((word) => (
          <button
            key={word}
            type="button"
            aria-pressed={on?.(word)}
            onClick={() => onWord(word)}
            className={cn(
              chip,
              on?.(word)
                ? "bg-primary-dark text-white"
                : "bg-tint text-primary-dark hover:bg-primary/20",
            )}
          >
            {word}
          </button>
        ))}
        {shown.length < words.length ? (
          <button
            type="button"
            onClick={() => setAll(true)}
            className={cn(chip, "text-primary underline underline-offset-4")}
          >
            {words.length - shown.length} more
          </button>
        ) : null}
      </div>
    </div>
  );
}

function HelpFold({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-xl bg-surface">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 px-4 py-2 font-semibold [&::-webkit-details-marker]:hidden [&>svg]:size-5 [&>svg]:shrink-0 [&>svg]:text-primary">
        {icon}
        <span className="min-w-0 flex-1">{title}</span>
        <ChevronDown
          aria-hidden="true"
          className="transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <div className="px-4 pb-4 text-[15px] leading-relaxed text-ink-soft">{children}</div>
    </details>
  );
}

/** What another person wrote here, and a word for everybody who thinks "I have nothing". */
function Help({ step }: { step: Exclude<CvStep, "details"> }) {
  const { example, tip } = cvHelp[step];
  return (
    <div className="grid gap-2.5">
      <HelpFold icon={<Eye aria-hidden="true" />} title="See an example">
        {example.map((line) => (
          <p key={line}>{line}</p>
        ))}
      </HelpFold>
      <HelpFold icon={<Lightbulb aria-hidden="true" />} title={tip.title}>
        <p>{tip.text}</p>
      </HelpFold>
    </div>
  );
}

const blank = { work: newJob, volunteer: newJob, education: newSchool, references: newPerson };
const most = {
  work: limits.jobs,
  volunteer: limits.jobs,
  education: limits.schools,
  references: limits.people,
};
const addWords = {
  work: "Add another job",
  volunteer: "Add more volunteer work",
  education: "Add another school",
  references: "Add another person",
};

/** What a closed entry shows of itself. */
function aboutEntry(cv: Cv, list: CvList, i: number): { name: string; about: string } {
  if (list === "education") {
    const entry = cv.education[i];
    return {
      name: entry?.title.trim() || entry?.school.trim() || `School ${i + 1}`,
      about: [entry?.title.trim() ? entry.school : "", entry?.year].filter(Boolean).join(", "),
    };
  }
  if (list === "references") {
    const entry = cv.references[i];
    return { name: entry?.name.trim() || `Person ${i + 1}`, about: entry?.about ?? "" };
  }
  const entry = cv[list][i];
  return {
    name:
      entry?.job.trim() ||
      entry?.place.trim() ||
      (list === "work" ? `Job ${i + 1}` : `Work ${i + 1}`),
    about: entry ? timeOf(entry) : "",
  };
}

/** A list of jobs, schools or people: one is open, the others wait in a row each. */
function Entries({
  list,
  form,
  target,
  children,
}: {
  list: CvList;
  form: FormProps;
  target: Target;
  children: (at: string, i: number) => ReactNode;
}) {
  const { cv, change, goTo, tip } = form;
  const entries = cv[list];
  const aimed = (to: Target) => {
    const [group, i] = to?.box.split(":") ?? [];
    return group === list && i !== undefined ? Number(i) : null;
  };
  const [chosen, setChosen] = useState({ i: aimed(target) ?? 0, after: target });
  // A tip or a tap on the paper opens its entry; what the person opens after that counts again.
  const open = Math.min(
    (target === chosen.after ? null : aimed(target)) ?? chosen.i,
    entries.length - 1,
  );
  const choose = (i: number) => setChosen({ i, after: target });
  const set = (make: (before: Cv[CvList]) => unknown[]) =>
    change((before) => ({ ...before, [list]: make(before[list]) }));
  const [rows, follow] = useMoveFocus();
  // Said to people who cannot see the list move.
  const [said, setSaid] = useState("");
  const firstBox = (i: number) => entryBoxes(list, i)[0] ?? "";

  return (
    <>
      <ul ref={rows} className="grid grid-cols-1">
        {entries.map((entry, i) => {
          const { name, about } = aboutEntry(cv, list, i);
          if (i === open)
            return (
              <li
                key={i}
                aria-label={name}
                className={cn(
                  "grid grid-cols-1 gap-5",
                  entries.length > 1 &&
                    "my-2 rounded-xl border-[1.5px] border-primary p-3.5 lg:p-5",
                )}
              >
                {children(`${list}:${i}`, i)}
                {entries.length > 1 || !isEmptyEntry(entry) ? (
                  <button
                    type="button"
                    onClick={() => {
                      set((before) => {
                        const rest = before.filter((_, other) => other !== i);
                        return rest.length ? rest : [blank[list]()];
                      });
                      choose(Math.max(0, i - 1));
                      goTo(entries.length > 1 ? `add:${list}` : firstBox(0));
                    }}
                    className="-my-2 inline-flex min-h-11 cursor-pointer items-center gap-1.5 justify-self-start font-semibold text-danger"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Remove
                  </button>
                ) : null}
              </li>
            );
          return (
            <li key={i} className="flex items-center border-b border-border-subtle">
              <button
                type="button"
                onClick={() => {
                  choose(i);
                  goTo(firstBox(i));
                }}
                className="min-h-16 min-w-0 flex-1 cursor-pointer py-2 text-left"
              >
                <b className="block [overflow-wrap:anywhere]">{name}</b>
                <span className="block text-sm text-muted">{about}</span>
                {entryBoxes(list, i).some((box) => tip(box)) ? (
                  <span className="block text-sm font-medium text-warning">Tap to read a tip</span>
                ) : null}
              </button>
              <MoveButtons
                name={name}
                first={i === 0}
                last={i === entries.length - 1}
                onMove={(by) => {
                  set((before) => moved<Cv[CvList][number]>(before, i, by));
                  // The open one stays open wherever it goes.
                  if (i + by === open) choose(i);
                  follow(i, by);
                  setSaid(`${name} is number ${i + by + 1} now.`);
                }}
              />
            </li>
          );
        })}
      </ul>
      <p role="status" className="sr-only">
        {said}
      </p>
      {entries.length < most[list] ? (
        <Button
          variant="outline"
          data-box={`add:${list}`}
          className="min-h-12 w-full"
          onClick={() => {
            set((before) => [...before, blank[list]()]);
            choose(entries.length);
            goTo(firstBox(entries.length));
          }}
        >
          <Plus aria-hidden="true" />
          {addWords[list]}
        </Button>
      ) : (
        <p className="text-[15px] text-ink-soft">
          This is all that fits here. Remove an older one to add a new one.
        </p>
      )}
    </>
  );
}

function JobBoxes({ at, list, form }: { at: string; list: "work" | "volunteer"; form: FormProps }) {
  const { words } = cvHelp[list];
  return (
    <>
      <Box form={form} name={`${at}:job`} label={list === "work" ? "Job" : "Your role"} />
      <Box form={form} name={`${at}:place`} />
      <div className="grid grid-cols-2 gap-3">
        <Box form={form} name={`${at}:from`} placeholder="March 2023" />
        <Box form={form} name={`${at}:to`} placeholder="Today" />
      </div>
      <Box
        form={form}
        name={`${at}:did`}
        rows={5}
        hint="One thing on each line. Start with what you did, then add a number."
      />
      {words ? (
        <Words
          {...words}
          onWord={(word) => {
            form.change((before) =>
              setBox(before, `${at}:did`, startLine(boxOf(before, `${at}:did`)?.value ?? "", word)),
            );
            form.goTo(`${at}:did`);
          }}
        />
      ) : null}
    </>
  );
}

const twoColumns = "grid grid-cols-1 gap-5 sm:grid-cols-2";

function Details({ form }: { form: FormProps }) {
  return (
    <>
      <Box form={form} name="name" fill="name" />
      <Box
        form={form}
        name="role"
        hint="Such as Accounts Clerk, or: Looking for a first job in sales."
      />
      <div className={twoColumns}>
        <Box form={form} name="phone" keyboard="tel" fill="tel" />
        <Box form={form} name="email" optional keyboard="email" fill="email" />
      </div>
      <Box
        form={form}
        name="place"
        optional
        hint="Your town or community is enough, such as Sinkor, Monrovia."
      />
      <Box form={form} name="link" optional keyboard="url" />
      <p className="rounded-xl bg-surface p-4 text-[15px] leading-relaxed text-ink-soft">
        <b className="text-ink">{cvNeverAsk.title}</b> {cvNeverAsk.text}
      </p>
    </>
  );
}

function Lines({
  form,
  name,
  hint,
}: {
  form: FormProps;
  name: "skills" | "certificates" | "languages";
  hint: string;
}) {
  const { words } = cvHelp[name];
  const text = form.cv[name];
  const set = (change: (text: string) => string) =>
    form.change((before) => ({ ...before, [name]: cutText(change(before[name]), limits.list) }));
  const language = name === "languages" ? lastLanguage(text) : "";
  return (
    <>
      {words ? (
        <Words
          {...words}
          first={name === "languages" ? 6 : 8}
          on={(word) => hasLine(text, word)}
          onWord={(word) => set((before) => toggleLine(before, word))}
        />
      ) : null}
      {language ? (
        <Words
          label={`How well do you speak ${language}?`}
          words={cvLevels}
          on={(level) => lastLevel(text) === level}
          onWord={(level) => set((before) => withLevel(before, level))}
        />
      ) : null}
      <Box form={form} name={name} rows={6} hint={hint} />
    </>
  );
}

/** The boxes of one step. */
export function StepBoxes({
  step,
  form,
  target,
}: {
  step: CvStep;
  form: FormProps;
  target: Target;
}) {
  const { change, goTo } = form;
  if (step === "details") return <Details form={form} />;
  const { words } = cvHelp[step];
  const boxes = {
    summary: () => (
      <>
        <Box form={form} name="summary" rows={6} />
        {words ? (
          <Words
            {...words}
            onWord={(word) => {
              change((before) => setBox(before, "summary", startSentence(before.summary, word)));
              goTo("summary");
            }}
          />
        ) : null}
      </>
    ),
    work: () => (
      <Entries list="work" form={form} target={target}>
        {(at) => <JobBoxes at={at} list="work" form={form} />}
      </Entries>
    ),
    volunteer: () => (
      <Entries list="volunteer" form={form} target={target}>
        {(at) => <JobBoxes at={at} list="volunteer" form={form} />}
      </Entries>
    ),
    education: () => (
      <Entries list="education" form={form} target={target}>
        {(at) => (
          <>
            <Box form={form} name={`${at}:title`} />
            {words ? (
              <Words
                {...words}
                on={(word) => boxOf(form.cv, `${at}:title`)?.value === word}
                onWord={(word) => change((before) => setBox(before, `${at}:title`, word))}
              />
            ) : null}
            <Box form={form} name={`${at}:school`} />
            <Box form={form} name={`${at}:year`} placeholder="2020" />
            <Box
              form={form}
              name={`${at}:more`}
              optional
              hint="Such as Mathematics B3, English C4."
            />
          </>
        )}
      </Entries>
    ),
    skills: () => <Lines form={form} name="skills" hint="Five to ten skills are enough." />,
    certificates: () => (
      <Lines form={form} name="certificates" hint="Add the year, such as First Aid, 2023." />
    ),
    languages: () => <Lines form={form} name="languages" hint="Such as Kpelle, first language." />,
    references: () => (
      <Entries list="references" form={form} target={target}>
        {(at) => (
          <>
            <Box form={form} name={`${at}:name`} />
            <Box form={form} name={`${at}:about`} />
            <Box form={form} name={`${at}:contact`} />
          </>
        )}
      </Entries>
    ),
    own: () => (
      <>
        <Box form={form} name="title:own" label="Title" />
        {words ? (
          <Words
            {...words}
            on={(word) => boxOf(form.cv, "title:own")?.value === word}
            onWord={(word) => change((before) => setBox(before, "title:own", word))}
          />
        ) : null}
        <Box form={form} name="own" rows={6} hint="One thing on each line." />
      </>
    ),
  }[step]();
  return (
    <>
      {isHidden(form.cv, step) ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-notice-border bg-notice-subtle p-4">
          <p className="font-semibold">This part is hidden. It does not show on your CV.</p>
          <Button
            variant="outline"
            onClick={() => change((before) => hideSection(before, step, false))}
          >
            <Eye aria-hidden="true" />
            Show it
          </Button>
        </div>
      ) : null}
      {boxes}
      <Help step={step} />
    </>
  );
}

/** What there is to say about the boxes of this step. */
export function useFormProps(
  cv: Cv,
  change: ChangeCv,
  goTo: (box: string) => void,
  today: string,
  asked: boolean,
): FormProps {
  const tips = adviceFor(cv, today);
  // Slips are named when the person comes back to a step, not while they are still typing.
  const [before] = useState(() => new Set(tips.map(({ box, kind }) => `${kind} ${box}`)));
  return {
    cv,
    change,
    goTo,
    fault: (name) => (asked && name === "name" && !cv.name.trim() ? "Type your name." : undefined),
    tip: (name) =>
      tips.find(
        ({ box, kind }) =>
          box === name && kind !== "missing" && (kind === "long" || before.has(`${kind} ${box}`)),
      )?.text,
  };
}
