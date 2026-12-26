"use client";

import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Choice } from "@/components/choice";
import { ColorPick } from "@/components/color-pick";
import { PictureField } from "@/components/picture-field";
import { lightColors, readyColors } from "@/content/colors";
import { qrKinds } from "@/content/qr";
import { logoCovers } from "@/lib/qr/code";
import { codeWords } from "@/lib/qr/content";
import { limits, type QrDraft } from "@/lib/qr/draft";
import type { Change } from "./qr-fields";

/** The words under the code, with ready ones to start from. */
export function WordsField({ draft, change }: { draft: QrDraft; change: Change }) {
  const words = codeWords(draft);
  const ready: readonly string[] = qrKinds[draft.kind].ready;
  return (
    <div>
      <Field name="words" label="Words under the code">
        <Input
          className="min-h-12"
          maxLength={limits.words}
          value={words}
          onChange={(event) => change({ words: event.target.value })}
        />
      </Field>
      <ul aria-label="Ready words" className="mt-2 flex flex-wrap gap-2">
        {ready
          .filter((line) => line !== words)
          .map((line) => (
            <li key={line}>
              <button
                type="button"
                onClick={() => change({ words: line === ready[0] ? null : line })}
                className="min-h-11 cursor-pointer rounded-full border border-border bg-surface px-4 text-sm font-semibold text-ink transition-[border-color,transform] duration-150 hover:border-primary active:scale-[0.98]"
              >
                {line}
              </button>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function QrStyle({ draft, change }: { draft: QrDraft; change: Change }) {
  return (
    <>
      <ColorPick
        label="Color of the code"
        colors={readyColors}
        value={draft.color}
        onChange={(color) => change({ color })}
      />
      <ColorPick
        label="Background"
        colors={lightColors}
        value={draft.ground}
        onChange={(ground) => change({ ground })}
        hint="A light background is easiest to read."
      />
      <div>
        <PictureField
          label="Logo in the middle"
          add="Add your logo"
          value={draft.logo}
          onChange={(logo) => change({ logo })}
          longest={600}
          detail={`Covers ${logoCovers(draft.logoSize)}% of the code`}
        />
        {draft.logo ? (
          <div className="mt-4">
            <Choice
              label="Size of the logo"
              options={[
                { value: "small", name: "Small" },
                { value: "medium", name: "Medium" },
                { value: "large", name: "Large" },
              ]}
              value={draft.logoSize}
              onChange={(logoSize) => change({ logoSize })}
              className="grid-cols-3"
            />
            <p className="mt-2 text-sm text-muted">
              A logo hides a part of the code. We add more spare squares, so the code still works.
            </p>
          </div>
        ) : null}
      </div>
    </>
  );
}
