"use client";

import { Button } from "@corex/ui/components/button";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { PagePreview } from "@/components/page-preview";
import { Panel, ToolPage } from "@/components/tool-page";
import { type CvStep, cvStepList, cvSteps } from "@/content/cv-steps";
import { useAccount } from "@/lib/account";
import { stepOf } from "@/lib/cv/boxes";
import { besideStep, type Cv, hideSection, isUntouched, readCv } from "@/lib/cv/draft";
import { useCvDraw } from "@/lib/cv/use-cv-draw";
import { useWide } from "@/lib/device";
import { loadFonts } from "@/lib/draw/fonts";
import { useDrawing } from "@/lib/draw/use-drawing";
import { useDraft } from "@/lib/use-draft";
import { useStep } from "@/lib/use-step";
import { useToday } from "@/lib/use-today";
import { useWarm } from "@/lib/warm";
import { type ChangeCv, StepBoxes, type Target, useFormProps, useTarget } from "./cv-form";
import { CvColor, type CvFile, CvLookPage, LookRow } from "./cv-look";
import { CvJoin, type CvPart, CvReady, editText, joinPage, wordFile } from "./cv-ready";
import { StepList } from "./step-list";

const steps = ["start", ...cvStepList, "look", "ready", "join", "after"] as const;
type Step = (typeof steps)[number];
const isForm = (step: string): step is CvStep => (cvStepList as readonly string[]).includes(step);

/** Next to the form on a computer: the CV as it is right now. */
function Beside({ cv, change, onLooks }: { cv: Cv; change: ChangeCv; onLooks: () => void }) {
  const { draw } = useCvDraw(cv, !useAccount());
  const { drawing, problem, again } = useDrawing(draw);
  const [first, ...others] = drawing?.pages ?? [];
  return (
    <>
      <div className="overflow-hidden bg-white shadow-[0_20px_44px_-22px_rgb(5_47_45/0.55)] ring-1 ring-border">
        {first ? (
          <PagePreview page={first} label="Your CV" />
        ) : (
          <div className="aspect-[210/297]" />
        )}
      </div>
      {problem ? (
        <div role="alert" className="mt-3">
          <p className="font-semibold">{problem}</p>
          <Button variant="outline" className="mt-3" onClick={again}>
            Try again
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-center text-sm text-muted">
          {others.length ? `Page 1 of ${others.length + 1}. ` : null}This is exactly what you
          download.
        </p>
      )}
      <div className="mt-5 grid gap-5">
        <LookRow cv={cv} onLooks={onLooks} />
        <CvColor cv={cv} change={change} />
      </div>
    </>
  );
}

function StepForm({
  cv,
  change,
  step,
  today,
  ready,
  target,
  goTo,
  onStep,
  onReady,
}: {
  cv: Cv;
  change: ChangeCv;
  step: CvStep;
  today: string;
  /** Until the saved work is there, the boxes wait. */
  ready: boolean;
  target: Target;
  goTo: (box: string) => void;
  onStep: (step: CvStep) => void;
  onReady: () => void;
}) {
  const form = useFormProps(cv, change, goTo, today, target?.box === "name");
  const [before, after] = [besideStep(cv, step, -1), besideStep(cv, step, 1)];
  return (
    <>
      <fieldset
        disabled={!ready}
        className="grid min-w-0 grid-cols-1 content-start gap-5 p-4 pt-5 pb-6 lg:p-9 [&_:is(input,textarea,button)]:scroll-mb-8"
      >
        <legend className="sr-only">{cvSteps[step]}</legend>
        <h2
          id="step"
          tabIndex={-1}
          className="text-[28px] leading-tight font-extrabold tracking-[-0.03em] outline-none max-lg:sr-only"
        >
          {cvSteps[step]}
        </h2>
        <StepBoxes step={step} form={form} target={target} />
        {after === null && cv.hidden.includes("own") && step !== "own" ? (
          <Button
            variant="ghost"
            className="justify-self-start px-3 text-primary"
            onClick={() => {
              change((now) => hideSection(now, "own", false));
              onStep("own");
            }}
          >
            <Plus aria-hidden="true" />
            Add a section of your own
          </Button>
        ) : null}
        <div className="-mx-4 mt-1 -mb-6 grid grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] gap-2.5 border-t border-border p-4 lg:mx-0 lg:mb-0 lg:flex lg:justify-between lg:px-0 lg:pb-0">
          {before ? (
            <Button variant="secondary" size="lg" onClick={() => onStep(before)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button
            variant="accent"
            size="lg"
            className="px-4"
            onClick={() => (after ? onStep(after) : onReady())}
          >
            {after ? `Next: ${cvSteps[after]}` : "See your CV"}
          </Button>
        </div>
      </fieldset>
    </>
  );
}

export function CvTool() {
  const { value: cv, set: change, ready: read } = useDraft<Cv>("cv", readCv);
  const today = useToday();
  const ready = read && today !== "";
  const [step, go] = useStep<Step>(steps);
  const [target, setTarget] = useState<Target>(null);
  const [file, setFile] = useState<CvFile>("pdf");
  const person = useAccount();
  const wide = useWide();
  useWarm(() => [
    loadFonts([
      "sans-400",
      "sans-600",
      "sans-700",
      "display-800",
      "serif-400",
      "serif-700",
      // Letters that only some languages use, such as ɛ in Kpɛlɛ.
      "sans-400-more",
      "sans-600-more",
      "sans-700-more",
    ]),
    editText(),
    joinPage(),
    wordFile(),
  ]);

  // Who comes back goes on where they stopped. It stays so until they leave the page.
  const [start, setStart] = useState<CvStep | "ready" | null>(null);
  if (ready && start === null) setStart(cv.at);
  // "Clear everything" starts at the beginning again.
  if (!read && start !== null) setStart(null);
  const at: Step = step === "start" ? (start ?? "details") : step;

  // The address of a later step does not lead past an empty form.
  const early = ready && !isForm(at) && at !== "look" && isUntouched(cv);
  const joining = early && at === "join" && !person;
  useEffect(() => {
    if (early && !joining) go("details", true);
  }, [early, joining, go]);

  const place = isForm(at) ? at : at === "look" ? cv.at : "ready";
  useEffect(() => {
    if (ready && cv.at !== place && !isUntouched(cv)) change((now) => ({ ...now, at: place }));
  }, [ready, cv, place, change]);

  // The name of the new step is read out, and not the title that stays the same.
  const last = useRef(at);
  useEffect(() => {
    if (last.current === at) return;
    last.current = at;
    if (isForm(at)) document.getElementById("step")?.focus({ preventScroll: true });
  }, [at]);
  useTarget(target);

  const goTo = useCallback((box: string) => setTarget({ box }), []);
  const onStep = (next: CvStep) => {
    setTarget(null);
    go(next);
  };
  const onBox = (box: string) => {
    go(stepOf(box));
    setTarget({ box });
  };
  const onReady = () => {
    // Without a name there is no CV; the first step says so.
    if (cv.name.trim()) go("ready");
    else onBox("name");
  };

  if (joining)
    return <CvJoin onDone={() => go("details", true)} onBack={() => go("details", true)} />;

  const onLooks = () => go("look");
  if (ready && at === "look")
    return (
      <CvLookPage
        cv={cv}
        change={change}
        // Chosen before the name is typed: on to the form.
        onDone={() => {
          if (cv.name.trim()) go("ready");
          else onStep(isForm(cv.at) ? cv.at : "details");
        }}
      />
    );

  if (ready && !isForm(at) && !early)
    return (
      <CvReady
        cv={cv}
        change={change}
        today={today}
        part={at as CvPart}
        file={file}
        onFile={setFile}
        go={go}
        onLooks={onLooks}
        onForm={() => onStep("details")}
        onBox={onBox}
      />
    );

  const shown: CvStep = isForm(at) ? at : "details";
  return (
    <ToolPage title="Write your CV" trail={[{ name: "CV" }]}>
      <Panel className="lg:grid lg:grid-cols-[230px_minmax(0,1fr)_minmax(0,430px)] lg:overflow-hidden">
        <StepList
          cv={cv}
          step={shown}
          change={change}
          onStep={onStep}
          onReady={onReady}
          onLooks={onLooks}
        />
        <StepForm
          key={`${shown} ${ready}`}
          cv={cv}
          change={change}
          step={shown}
          today={today}
          ready={ready}
          target={target}
          goTo={goTo}
          onStep={onStep}
          onReady={onReady}
        />
        <div className="border-l border-border bg-surface p-7 max-lg:hidden">
          <div className="sticky top-6">
            {wide && ready ? (
              <Beside cv={cv} change={change} onLooks={onLooks} />
            ) : (
              <div className="aspect-[210/297] bg-white ring-1 ring-border" />
            )}
          </div>
        </div>
      </Panel>
    </ToolPage>
  );
}
