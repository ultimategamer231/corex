"use client";

import { ActionForm, SubmitButton } from "@/components/action-form";
import { finishAdmission } from "./actions";

export function FinishForm({ draftId, duplicate }: { draftId: string; duplicate: boolean }) {
  return (
    <ActionForm action={finishAdmission} resetOnSuccess={false} aria-label="Admit the student">
      <input type="hidden" name="draft_id" value={draftId} />
      {duplicate ? (
        <label className="flex min-h-11 items-center gap-3 rounded-lg border border-warning bg-warning-subtle px-4 py-2 font-medium text-warning">
          <input type="checkbox" name="confirm_duplicate" value="yes" className="size-5" />
          This is a different person.
        </label>
      ) : null}
      <div className="flex justify-end">
        <SubmitButton variant="accent" pendingLabel="Admitting...">
          Admit student
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
