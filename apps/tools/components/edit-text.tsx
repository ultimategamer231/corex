"use client";

import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Sheet } from "@corex/ui/components/sheet";
import { Textarea } from "@corex/ui/components/textarea";
import { RotateCcw } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "./bottom-sheet";

export type EditedText = {
  label: string;
  value: string;
  /** What stands there without a change; "Put back" goes back to it. */
  first: string;
  longest: number;
  hint?: string;
  /** What is wrong with it, and what to do. */
  error?: string | null;
  /** Has more than one line. */
  lines?: boolean;
  type?: "date" | "number";
  /** The words of the window; "Change this text" without them. */
  heading?: string;
};

/** The window for one text that was tapped on a page (TOOL-18). The page follows at once. */
export default function EditText({
  text,
  onChange,
  onPutBack,
  onClose,
}: {
  text: EditedText | null;
  onChange: (value: string) => void;
  onPutBack: () => void;
  onClose: () => void;
}) {
  // The words stay while the window closes.
  const [last, setLast] = useState(text);
  if (text && text !== last) setLast(text);
  const shown = text ?? last;
  return (
    <Sheet open={text !== null} onOpenChange={(open) => (open ? undefined : onClose())}>
      {shown ? (
        <BottomSheet title={shown.heading ?? "Change this text"}>
          <form
            method="post"
            className="mt-5 grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              onClose();
            }}
          >
            <Field
              name="edited-text"
              label={shown.label}
              error={shown.error}
              hint={
                shown.value.trim() === ""
                  ? "Empty: this text is left out."
                  : shown.value !== shown.first && shown.first && shown.type !== "date"
                    ? `It was “${shown.first}”.${shown.hint ? ` ${shown.hint}` : ""}`
                    : shown.hint
              }
            >
              {shown.lines || (shown.longest > 60 && !shown.type) ? (
                <Textarea
                  rows={3}
                  maxLength={shown.longest}
                  value={shown.value}
                  onChange={(event) =>
                    onChange(
                      shown.lines ? event.target.value : event.target.value.replace(/\n/g, " "),
                    )
                  }
                />
              ) : (
                <Input
                  type={shown.type === "date" ? "date" : "text"}
                  inputMode={shown.type === "number" ? "decimal" : undefined}
                  className="min-h-12"
                  autoComplete="off"
                  maxLength={shown.longest}
                  value={shown.value}
                  onChange={(event) => onChange(event.target.value)}
                />
              )}
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                variant="secondary"
                size="lg"
                disabled={shown.value === shown.first}
                onClick={onPutBack}
              >
                <RotateCcw aria-hidden="true" />
                Put back
              </Button>
              <Button type="submit" variant="accent" size="lg">
                Done
              </Button>
            </div>
          </form>
        </BottomSheet>
      ) : null}
    </Sheet>
  );
}
