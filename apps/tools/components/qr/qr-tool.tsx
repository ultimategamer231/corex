"use client";

import { Field } from "@corex/ui/components/field";
import { Textarea } from "@corex/ui/components/textarea";
import { useDeferredValue, useMemo } from "react";
import { encode } from "uqr";
import { qrDraft } from "@/lib/qr/draft";
import { useDraft } from "@/lib/use-draft";

export function QrTool() {
  const { value, set, ready } = useDraft("qr", qrDraft);
  const text = useDeferredValue(value.text.trim());
  const code = useMemo(() => (text ? encode(text, { ecc: "M", border: 2 }) : null), [text]);
  return (
    <fieldset disabled={!ready} className="grid gap-6 p-4 lg:p-9">
      <Field name="text" label="Website or text">
        <Textarea
          value={value.text}
          maxLength={1000}
          onChange={(event) => set((before) => ({ ...before, text: event.target.value }))}
        />
      </Field>
      {code ? (
        <svg
          role="img"
          aria-label="QR code"
          viewBox={`0 0 ${code.size} ${code.size}`}
          className="w-60"
          shapeRendering="crispEdges"
        >
          {code.data.flatMap((row, y) =>
            row.map((on, x) =>
              on ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" /> : null,
            ),
          )}
        </svg>
      ) : null}
    </fieldset>
  );
}
