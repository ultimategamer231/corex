"use client";

import { Button } from "@corex/ui/components/button";
import { Check, FileText, FileType } from "lucide-react";
import { useMemo } from "react";
import { Choice } from "@/components/choice";
import { ColorPick } from "@/components/color-pick";
import { Fold } from "@/components/fold";
import { LookPicker } from "@/components/look-picker";
import { PictureField } from "@/components/picture-field";
import { TextBox } from "@/components/text-box";
import { Panel, ToolPage } from "@/components/tool-page";
import { readyColors } from "@/content/colors";
import {
  cvHeadList,
  cvHeads,
  cvLetterList,
  cvLetters,
  cvLookGroups,
  cvLooks,
  cvNumbers,
  cvSizeList,
  cvSizes,
} from "@/content/cv-looks";
import { cvLookList } from "@/content/cv-steps";
import { boxOf, setBox } from "@/lib/cv/boxes";
import { type Cv, type CvStyle, isUntouched } from "@/lib/cv/draft";
import { cvColor, lookFacts, looksDraw, wantedColor } from "@/lib/cv/looks";
import { mary } from "@/lib/cv/mary";
import { useCvDraw } from "@/lib/cv/use-cv-draw";
import type { Draw } from "@/lib/draw/drawing";
import { useDrawing } from "@/lib/draw/use-drawing";
import { cn } from "@corex/ui/lib/utils";
import type { ChangeCv } from "./cv-form";

const setStyle = (change: ChangeCv, style: Partial<CvStyle>) =>
  change((before) => ({ ...before, style: { ...before.style, ...style } }));

export function CvColor({ cv, change }: { cv: Cv; change: ChangeCv }) {
  const own = wantedColor({ ...cv, style: { ...cv.style, color: null } });
  const colors = readyColors.some(({ color }) => color === own)
    ? readyColors
    : [{ name: "Color of this look", color: own }, ...readyColors];
  return (
    <ColorPick
      label="Color"
      colors={colors}
      value={wantedColor(cv)}
      onChange={(color) => setStyle(change, { color: color === own ? null : color })}
      hint={
        cvColor(cv) === wantedColor(cv)
          ? undefined
          : "This color is too light to read, so we print it darker."
      }
    />
  );
}

/** The look of now, and the way to the others. */
export function LookRow({ cv, onLooks }: { cv: Cv; onLooks: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-border bg-surface px-4 py-3">
      <p className="min-w-0">
        <span className="block text-sm text-muted">Look</span>
        <span className="block font-semibold">{cvLooks[cv.style.look]}</span>
      </p>
      <Button variant="outline" onClick={onLooks}>
        Choose a look
      </Button>
    </div>
  );
}

const named = <T extends string>(list: readonly T[], names: Record<T, string>) =>
  list.map((value) => ({ value, name: names[value] }));

/** Letters, headings and the size of the text. */
export function CvLetterChoice({ cv, change }: { cv: Cv; change: ChangeCv }) {
  const { style } = cv;
  const facts = lookFacts(style.look);
  return (
    <Fold title="Letters and headings" about="Letter style, headings and the size of the text">
      <div className="grid gap-5 pt-1 pb-5">
        <Choice
          label="Letters"
          className="grid-cols-3"
          options={named(cvLetterList, cvLetters)}
          value={style.letters ?? facts.letters}
          onChange={(value) =>
            setStyle(change, { letters: value === facts.letters ? null : value })
          }
        />
        {facts.ownHeads ? (
          <Choice
            label="Headings"
            options={named(cvHeadList, cvHeads)}
            value={style.heads ?? facts.heads}
            onChange={(value) => setStyle(change, { heads: value === facts.heads ? null : value })}
          />
        ) : null}
        <Choice
          label="Size of the text"
          className="grid-cols-3"
          options={named(cvSizeList, cvSizes)}
          value={style.size}
          onChange={(size) => setStyle(change, { size })}
        />
      </div>
    </Fold>
  );
}

/** A photo, only for those who want one. */
export function CvPhoto({ cv, change }: { cv: Cv; change: ChangeCv }) {
  return (
    <div>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-primary"
          aria-describedby="cv-photo"
          checked={cv.photoOn}
          onChange={(event) => {
            const photoOn = event.target.checked;
            change((before) => ({ ...before, photoOn }));
          }}
        />
        Add a photo
      </label>
      <p id="cv-photo" className="-mt-1.5 pl-8 text-sm text-muted">
        Most employers do not need one.
      </p>
      {cv.photoOn ? (
        <div className="mt-3">
          <PictureField
            label="Your photo"
            add="Choose a photo"
            value={cv.photo}
            onChange={(photo) => change((before) => ({ ...before, photo }))}
            longest={600}
            photo
          />
        </div>
      ) : null}
    </div>
  );
}

/** The three numbers of "Results first". */
export function CvNumbers({ cv, change }: { cv: Cv; change: ChangeCv }) {
  return (
    <div role="group" aria-labelledby="cv-numbers">
      <p id="cv-numbers" className="text-[15px] font-semibold">
        {cvNumbers.title}
      </p>
      <p className="mt-0.5 text-sm text-ink-soft">{cvNumbers.about}</p>
      <div className="mt-3 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
        {cvNumbers.examples.map((example, i) =>
          (["number", "about"] as const).map((part) => {
            const name = `numbers:${i}:${part}`;
            const box = boxOf(cv, name);
            return box ? (
              <TextBox
                key={name}
                box={box}
                bare={part === "number" ? `Number ${i + 1}` : `What number ${i + 1} says`}
                placeholder={example[part]}
                onChange={(value) => change((before) => setBox(before, name, value))}
              />
            ) : null;
          }),
        )}
      </div>
    </div>
  );
}

export type CvFile = "pdf" | "word";
const files = [
  {
    value: "pdf",
    name: "PDF",
    text: "To send or print. It looks the same everywhere.",
    icon: FileText,
  },
  {
    value: "word",
    name: "Word",
    text: "To change later in Word. The look is simpler.",
    icon: FileType,
  },
] as const;

export function CvFileChoice({
  cv,
  file,
  onFile,
}: {
  cv: Cv;
  file: CvFile;
  onFile: (file: CvFile) => void;
}) {
  return (
    <div role="group" aria-labelledby="cv-file">
      <p id="cv-file" className="mb-2 text-[15px] font-semibold">
        Which file do you need?
      </p>
      <div className="grid gap-2.5">
        {files.map(({ value, name, text, icon: Icon }) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === file}
            onClick={() => onFile(value)}
            className={cn(
              "flex min-h-16 cursor-pointer items-center gap-4 rounded-xl border-[1.5px] px-4 py-3 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
              value === file
                ? "border-primary-dark bg-tint"
                : "border-border-strong bg-background hover:border-primary",
            )}
          >
            <Icon className="size-6 shrink-0 text-primary" aria-hidden="true" />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{name}</span>
              <span className="block text-[15px] leading-snug text-ink-soft">{text}</span>
            </span>
            {value === file ? (
              <Check className="size-5 shrink-0 text-primary" aria-hidden="true" />
            ) : null}
          </button>
        ))}
      </div>
      {file === "word" ? (
        <p className="mt-2 text-sm text-ink-soft">
          The Word file has one column, with your words, letters and color
          {cv.photoOn && cv.photo ? ". Your photo is only in the PDF" : ""}.
        </p>
      ) : null}
    </div>
  );
}

/** All 16 looks with the person's own words, or with an invented person before that. */
export function CvLookPage({
  cv,
  change,
  onDone,
}: {
  cv: Cv;
  change: ChangeCv;
  onDone: () => void;
}) {
  const empty = isUntouched(cv);
  // The same look for all, so that choosing one does not draw the sixteen again.
  const { shown, picture } = useCvDraw(
    { ...(empty ? mary : cv), style: { ...cv.style, look: "simple" } },
    false,
  );
  const draw = useMemo<Draw | null>(
    () => (picture === undefined ? null : looksDraw(shown, picture, cvLookList)),
    [shown, picture],
  );
  const { drawing, problem, again } = useDrawing(draw);
  return (
    <ToolPage title="Choose a look" trail={[{ name: "CV" }]}>
      <Panel className="p-4 sm:p-6 lg:p-9">
        <p className="text-ink-soft lg:text-[17px]">
          {empty
            ? "Mary Doe is invented. Choose a look now, then type your own words."
            : "Your own CV in every look. Switch as often as you like."}
        </p>
        {problem ? (
          <div role="alert" className="mt-4">
            <p className="font-semibold">{problem}</p>
            <Button variant="outline" className="mt-3" onClick={again}>
              Try again
            </Button>
          </div>
        ) : null}
        {cvLookGroups.map(({ name, looks }) => (
          <section key={name} className="mt-7">
            <h2 className="mb-3 text-2xl font-extrabold tracking-[-0.02em]">{name}</h2>
            <LookPicker
              label={name}
              options={looks.map((value) => ({
                value,
                name: cvLooks[value],
                page: drawing?.pages[cvLookList.indexOf(value)],
              }))}
              value={cv.style.look}
              onChange={(look) => setStyle(change, { look })}
            />
          </section>
        ))}
        <div className="mt-8">
          <CvColor cv={cv} change={change} />
        </div>
        <div className="sticky bottom-0 -mx-4 mt-4 -mb-4 rounded-b-[20px] bg-background/95 p-4 sm:-mx-6 sm:-mb-6 lg:-mx-9 lg:-mb-9 lg:flex lg:justify-end lg:px-9 lg:py-5">
          <Button variant="accent" size="lg" className="w-full lg:w-auto lg:px-10" onClick={onDone}>
            Use this look
          </Button>
        </div>
      </Panel>
    </ToolPage>
  );
}
