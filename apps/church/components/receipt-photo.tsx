"use client";

import { Input } from "@corex/ui/components/input";
import { useState } from "react";
import { FormField } from "@/components/action-form";

/** The longest side: a receipt stays readable, and the photo travels on a slow line. */
const LONGEST = 1600;

async function smallPhoto(file: File): Promise<File> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const paper = canvas.getContext("2d");
  if (!paper) throw new Error("No canvas");
  paper.fillStyle = "white";
  paper.fillRect(0, 0, canvas.width, canvas.height);
  paper.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => {
    canvas.toBlob(done, "image/jpeg", 0.75);
  });
  if (!blob) throw new Error("No picture");
  return new File([blob], "receipt.jpg", { type: "image/jpeg" });
}

/** Takes or chooses a photo and makes it small before it is sent. */
export function ReceiptPhoto({ required = false, demo }: { required?: boolean; demo: boolean }) {
  const [state, setState] = useState<"empty" | "working" | "ready" | "failed">("empty");

  async function choose(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return setState("empty");
    setState("working");
    try {
      const files = new DataTransfer();
      files.items.add(await smallPhoto(file));
      input.files = files.files;
      setState("ready");
    } catch {
      input.value = "";
      setState("failed");
    }
  }

  // Everyone shares the demo, so it keeps no pictures.
  if (demo)
    return <p className="text-[15px] text-muted">Photos of receipts are not saved in the demo.</p>;
  return (
    <div>
      <FormField name="photo" label="Photo of the receipt" required={required}>
        <Input
          type="file"
          accept="image/*"
          onChange={(event) => void choose(event.currentTarget)}
        />
      </FormField>
      <p role="status" className="mt-1 text-sm text-ink-soft empty:hidden">
        {state === "working" ? "Getting the photo ready..." : null}
        {state === "failed" ? "This file could not be opened as a photo. Choose another." : null}
      </p>
    </div>
  );
}
