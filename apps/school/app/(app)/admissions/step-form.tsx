"use client";

import { buttonVariants } from "@corex/ui/components/button";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { STEP_LABEL, STEPS, type Step } from "@/lib/admission";
import { saveAdmissionStep } from "./actions";

/** One step's boxes with Back, "Save and close" and Next. */
export function StepForm({
  draftId,
  isNew,
  step,
  children,
}: {
  draftId: string;
  isNew: boolean;
  step: Step;
  children: React.ReactNode;
}) {
  // Set just before the form is sent, so the action knows which button it was.
  const setMode = (value: "next" | "close") => (event: React.MouseEvent<HTMLButtonElement>) => {
    const mode = event.currentTarget.form?.elements.namedItem("mode");
    if (mode instanceof HTMLInputElement) mode.value = value;
  };
  const at = STEPS.indexOf(step);
  const back = STEPS[at - 1];
  const next = STEPS[at + 1] ?? "review";
  return (
    <ActionForm
      action={saveAdmissionStep}
      resetOnSuccess={false}
      aria-label={STEP_LABEL[step]}
      className="gap-4 md:gap-5"
    >
      <input type="hidden" name="draft_id" value={draftId} />
      {isNew ? <input type="hidden" name="is_new" value="yes" /> : null}
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="mode" defaultValue="next" />
      {children}
      {/* Next comes first, so the Enter key goes on instead of closing. */}
      <div className="flex flex-wrap gap-2 sm:flex-row-reverse sm:items-center">
        <SubmitButton variant="accent" onClick={setMode("next")} className="max-sm:w-full">
          Next: {STEP_LABEL[next].toLowerCase()}
        </SubmitButton>
        <SubmitButton variant="secondary" onClick={setMode("close")} className="max-sm:flex-1">
          Save and close
        </SubmitButton>
        {back ? (
          <Link
            href={`/admissions/${draftId}?step=${back}`}
            className={buttonVariants({ variant: "secondary", className: "sm:mr-auto" })}
          >
            <ArrowLeft aria-hidden="true" />
            Back
          </Link>
        ) : null}
      </div>
    </ActionForm>
  );
}
