"use client";

import { MAX_HUB_BYTES } from "@corex/core/hub";
import { Alert } from "@corex/ui/components/alert";
import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { createClient } from "@supabase/supabase-js";
import { Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import type * as React from "react";
import { useRef, useState } from "react";
import {
  finishFileUpload,
  finishPictureUpload,
  startFileUpload,
  startPictureUpload,
} from "@/app/(app)/hub/actions";
import { adminEnv } from "@/lib/env";
import { type FormState, idleState } from "@/lib/form-state";

type Action = (previous: FormState, formData: FormData) => Promise<FormState>;

/**
 * A file goes straight from the browser into the private bucket through a one-time link,
 * because it is too large to pass through the app. The server then opens it and checks it.
 */
function UploadForm({
  toolId,
  start,
  finish,
  accept,
  label,
  hint,
  button,
  children,
}: {
  toolId: string;
  start: Action;
  finish: Action;
  accept: Record<string, string>;
  label: string;
  hint: string;
  button: string;
  children: (errors: Record<string, string>) => React.ReactNode;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [step, setStep] = useState<"idle" | "sending" | "checking">("idle");
  const [result, setResult] = useState<FormState>(idleState);

  async function upload(form: FormData): Promise<FormState> {
    const file = form.get("file");
    const problem = (message: string): FormState => ({
      status: "error",
      fieldErrors: { file: message },
    });
    if (!(file instanceof File) || file.size === 0) return problem("Choose a file first.");
    if (!(file.type in accept)) return problem(`${hint.split(",")[0]} only.`);
    if (file.size > MAX_HUB_BYTES) return problem("Use a file of at most 20 MB.");
    form.delete("file");
    form.set("toolId", toolId);
    form.set("size", String(file.size));
    form.set("type", file.type);
    const started = await start(idleState, form);
    const { uploadId, path, token, bucket } = started.data ?? {};
    if (started.status !== "success" || !uploadId || !path || !token || !bucket) return started;
    const env = adminEnv();
    await createClient(env.supabaseUrl, env.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
      .storage.from(bucket)
      .uploadToSignedUrl(path, token, file, { contentType: file.type });
    // The server looks at what arrived, so a failed transfer is found there as well.
    setStep("checking");
    const done = new FormData();
    done.set("toolId", toolId);
    done.set("uploadId", uploadId);
    return finish(idleState, done);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStep("sending");
    setResult(idleState);
    try {
      const next = await upload(form);
      setResult(next);
      if (next.status === "success") {
        formRef.current?.reset();
        router.refresh();
      }
    } catch {
      setResult({
        status: "error",
        message: "The upload failed. Check your internet and try again.",
      });
    } finally {
      setStep("idle");
    }
  }

  const errors = result.fieldErrors ?? {};
  return (
    <form
      method="post"
      ref={formRef}
      noValidate
      aria-label={label}
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4 rounded-xl border border-dashed border-border-strong p-4"
    >
      <div role="status" className="empty:hidden">
        {result.message ? (
          <Alert tone={result.status === "success" ? "success" : "danger"}>{result.message}</Alert>
        ) : null}
      </div>
      <Field name="file" label={label} hint={hint} error={errors.file}>
        <Input
          type="file"
          accept={[...Object.keys(accept), ...Object.values(accept).map((e) => `.${e}`)].join(",")}
        />
      </Field>
      {children(errors)}
      <div>
        <Button type="submit" variant="primary" disabled={step !== "idle"}>
          <Upload aria-hidden="true" />
          {step === "sending" ? "Uploading..." : step === "checking" ? "Checking..." : button}
        </Button>
      </div>
    </form>
  );
}

export function FileUpload({
  toolId,
  accept,
  first,
}: {
  toolId: string;
  accept: Record<string, string>;
  /** The tool has no file yet. */
  first: boolean;
}) {
  return (
    <UploadForm
      toolId={toolId}
      start={startFileUpload}
      finish={finishFileUpload}
      accept={accept}
      label={first ? "Upload the file" : "Upload a new version"}
      hint="An Excel workbook (.xlsx) or a PDF, up to 20 MB. No macros and no links to other files."
      button="Upload"
    >
      {(errors) => (
        <Field name="note" label="What changed" hint="Only the team sees this." error={errors.note}>
          <Input maxLength={300} />
        </Field>
      )}
    </UploadForm>
  );
}

export function PictureUpload({
  toolId,
  accept,
}: {
  toolId: string;
  accept: Record<string, string>;
}) {
  return (
    <UploadForm
      toolId={toolId}
      start={startPictureUpload}
      finish={finishPictureUpload}
      accept={accept}
      label="Add a picture"
      hint="A PNG or JPG picture, at least 400 pixels wide. Show sample data only."
      button="Add"
    >
      {(errors) => (
        <>
          <Field name="name" label="Name of the sheet or page" error={errors.name} required>
            <Input maxLength={40} />
          </Field>
          <Field
            name="alt"
            label="What it shows"
            hint="Read out to people who cannot see the picture."
            error={errors.alt}
            required
          >
            <Input maxLength={250} />
          </Field>
        </>
      )}
    </UploadForm>
  );
}
