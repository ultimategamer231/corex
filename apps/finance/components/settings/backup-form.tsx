"use client";

import { Input } from "@corex/ui/components/input";
import { useState } from "react";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { sendBackup } from "@/lib/books/backup";
import { words } from "@/words";

const W = words.device.settings;

/** The Owner puts in what a device could not send any more (FIN-43). */
export function BackupForm() {
  const [at, setAt] = useState<[number, number] | null>(null);
  return (
    <Card aria-labelledby="backup-file" className="gap-4 p-4 sm:p-6">
      <div>
        <h2 id="backup-file" className="font-display text-[19px] font-bold">
          {W.file}
        </h2>
        <p className="mt-1 text-[15px] text-muted">{W.fileAbout}</p>
      </div>
      <ActionForm
        aria-label={W.file}
        action={async (_previous, form) => {
          const file = form.get("file");
          if (!(file instanceof File) || file.size === 0)
            return { status: "error", message: "", fieldErrors: { file: W.fileField } };
          const result = await sendBackup(file, (n, of) => setAt([n, of]));
          setAt(null);
          if (result === "wrong") return { status: "error", message: W.fileWrong };
          if (result === "cut") return { status: "error", message: W.fileCut };
          const { arrived, attention } = result;
          return {
            status: "success",
            message: [W.fileDone(arrived), attention > 0 && W.fileAttention(attention)]
              .filter(Boolean)
              .join(" "),
          };
        }}
      >
        <FormField name="file" label={W.fileField} required>
          <Input type="file" accept="application/json,.json" />
        </FormField>
        <div>
          <SubmitButton pendingLabel={at ? W.fileWorking(...at) : undefined}>
            {W.filePut}
          </SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}
