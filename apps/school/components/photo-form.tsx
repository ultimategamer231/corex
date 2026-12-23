"use client";

import { Input } from "@corex/ui/components/input";
import { useEffect, useState } from "react";
import { changePhoto } from "@/app/(app)/students/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";

const WIDTH = 480;
const HEIGHT = 600;

/** Cuts the middle out of any picture, as an upright passport photo of about 60 KB. */
async function passportPhoto(file: File): Promise<File> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.max(WIDTH / picture.width, HEIGHT / picture.height);
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const width = picture.width * scale;
  const height = picture.height * scale;
  const paper = canvas.getContext("2d");
  if (!paper) throw new Error("No canvas");
  paper.fillStyle = "white";
  paper.fillRect(0, 0, WIDTH, HEIGHT);
  // Faces sit above the middle, so a tall picture loses more at the bottom.
  paper.drawImage(picture, (WIDTH - width) / 2, (HEIGHT - height) / 3, width, height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => {
    canvas.toBlob(done, "image/jpeg", 0.85);
  });
  if (!blob) throw new Error("No picture");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

/** Choose or take a photo, see how it will look, then save it. */
export function PhotoForm({
  studentId,
  name,
  demo,
}: {
  studentId: string;
  name: string;
  demo: boolean;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [state, setState] = useState<"empty" | "working" | "ready" | "failed">("empty");
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    setPreview(null);
    if (!file) return setState("empty");
    setState("working");
    try {
      const photo = await passportPhoto(file);
      const files = new DataTransfer();
      files.items.add(photo);
      input.files = files.files;
      setPreview(URL.createObjectURL(photo));
      setState("ready");
    } catch {
      input.value = "";
      setState("failed");
    }
  }

  return (
    <ActionForm
      action={changePhoto}
      aria-label={`Photo of ${name}`}
      onSuccess={() => {
        setPreview(null);
        setState("empty");
      }}
    >
      <input type="hidden" name="student_id" value={studentId} />
      <div className="flex flex-wrap items-start gap-5">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- a picture in this browser only
          <img
            src={preview}
            alt={`${name}, as it will look`}
            className="h-35 w-28 rounded-xl object-cover"
          />
        ) : null}
        <FormField
          name="photo"
          label="New photo"
          required
          hint="The face in the middle, on a plain background. Corex cuts it to passport size."
          className="min-w-0 flex-1 basis-64"
        >
          <Input
            type="file"
            accept="image/*"
            onChange={(event) => void choose(event.currentTarget)}
          />
        </FormField>
      </div>
      <p role="status" className="text-[15px] text-ink-soft empty:hidden">
        {state === "failed" ? "This file could not be opened as a photo. Choose another." : null}
        {state === "ready" && demo
          ? "This is how it will look. Photos are not saved in the demo, because everyone shares it."
          : null}
      </p>
      {demo ? null : (
        <SubmitButton
          variant="secondary"
          pendingLabel="Saving..."
          disabled={state === "working"}
          className="self-start"
        >
          Save photo
        </SubmitButton>
      )}
    </ActionForm>
  );
}
