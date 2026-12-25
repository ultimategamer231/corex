"use client";

import { Button } from "@corex/ui/components/button";
import { Field } from "@corex/ui/components/field";
import { Input } from "@corex/ui/components/input";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { ChevronDown, Plus, Store, X } from "lucide-react";
import {
  createContext,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { PictureField } from "@/components/picture-field";
import type { SavedPicture } from "@/lib/draw/open-picture";
import { boxOf, setBox } from "@/lib/invoice/boxes";
import { limits, type Paper } from "@/lib/invoice/draft";
import { type BoxName, type Troubles, troublesOf } from "@/lib/invoice/troubles";

export type ChangePaper = (next: Paper) => void;

type Form = {
  paper: Paper;
  change: ChangePaper;
  troubles: Troubles;
  /** What is wrong with a box, once it is time to say so. */
  fault: (name: BoxName) => string | undefined;
  leave: (name: BoxName) => void;
};
const FormContext = createContext<Form | null>(null);
export function useForm(): Form {
  const form = use(FormContext);
  if (!form) throw new Error("no form around this box");
  return form;
}

/**
 * The boxes of an invoice or a receipt. A wrong box says so after it is left, an empty one
 * only when the person wants to go on (TOOL-07).
 */
export function useBoxes(paper: Paper, change: ChangePaper) {
  const [left, setLeft] = useState<ReadonlySet<BoxName>>(new Set());
  const [asked, setAsked] = useState(false);
  // A new object for every try, so that the same box can get the cursor again.
  const [target, setTarget] = useState<{ box: BoxName } | null>(null);
  const [stopped, setStopped] = useState<{ box: BoxName } | null>(null);
  const troubles = useMemo(() => troublesOf(paper), [paper]);
  const leave = useCallback((name: BoxName) => setLeft((before) => new Set(before).add(name)), []);
  const form = useMemo<Form>(
    () => ({
      paper,
      change,
      troubles,
      fault: (name) =>
        asked || (left.has(name) && !troubles.empty.has(name))
          ? troubles.boxes.get(name)
          : undefined,
      leave,
    }),
    [paper, change, troubles, asked, left, leave],
  );
  useEffect(() => {
    if (!target) return;
    const box = [...document.querySelectorAll<HTMLElement>("[data-box]")].find(
      (one) => one.dataset.box === target.box,
    );
    box?.focus({ preventScroll: true });
    box?.scrollIntoView({ block: "center" });
  }, [target]);
  return {
    form,
    /** Shows every fault and goes to the first one. True when there is none. */
    finished: (): boolean => {
      const [first] = troubles.boxes.keys();
      if (first === undefined) return true;
      setAsked(true);
      const box = { box: first };
      setStopped(box);
      setTarget(box);
      return false;
    },
    stopped,
    goTo: (box: BoxName) => setTarget({ box }),
    /** A part of the form that must be open, because its box has a fault. */
    hasFault: (...names: BoxName[]) => names.some((name) => form.fault(name) !== undefined),
  };
}

export function FormBoxes({ form, children }: { form: Form; children: ReactNode }) {
  return <FormContext value={form}>{children}</FormContext>;
}

const optionalWord = <span className="font-normal text-muted"> (optional)</span>;

/** One box of the paper. Its value, its length and its keyboard come from the paper itself. */
export function Box({
  name,
  label,
  optional,
  hint,
  className,
  input,
  bare,
  placeholder,
}: {
  name: BoxName;
  label?: ReactNode;
  optional?: boolean;
  hint?: ReactNode;
  className?: string;
  /** More for the input itself. */
  input?: string;
  /** Without a label in sight, in a table that has its own titles. */
  bare?: string;
  placeholder?: string;
}) {
  const { paper, change, fault, leave } = useForm();
  const box = boxOf(paper, name);
  if (!box) return null;
  const common = {
    "data-box": name,
    maxLength: box.longest,
    value: box.value,
    placeholder,
    autoComplete: "off",
    onBlur: () => leave(name),
  } as const;
  const control = box.lines ? (
    <Textarea
      rows={2}
      className={cn("min-h-12", input)}
      onChange={(event) => change(setBox(paper, name, event.target.value))}
      {...common}
    />
  ) : (
    <Input
      type={box.type === "date" ? "date" : "text"}
      inputMode={box.type === "number" ? "decimal" : undefined}
      className={cn("min-h-12", box.type === "number" && "tabular-nums", input)}
      onChange={(event) => change(setBox(paper, name, event.target.value))}
      aria-label={bare}
      aria-invalid={bare && fault(name) ? true : undefined}
      {...common}
    />
  );
  if (bare) return control;
  return (
    <Field
      name={name.replace(/\W/g, "-")}
      label={
        <>
          {label ?? box.label}
          {optional ? optionalWord : null}
        </>
      }
      hint={hint}
      error={fault(name)}
      className={className}
    >
      {control}
    </Field>
  );
}

export function Section({
  title,
  action,
  children,
  first,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  first?: boolean;
}) {
  return (
    <section className={first ? undefined : "border-t border-border pt-5"}>
      {title ? (
        <div className="mb-1 flex min-h-11 items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold tracking-[-0.02em]">{title}</h2>
          {action}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function AddButton({
  onClick,
  children,
  box,
}: {
  onClick: () => void;
  children: ReactNode;
  /** A name for `goTo`, when the cursor comes back here. */
  box?: BoxName;
}) {
  return (
    <Button variant="secondary" className="min-h-12 px-3" data-box={box} onClick={onClick}>
      <Plus aria-hidden="true" />
      {children}
    </Button>
  );
}

/** A line such as "Delivery 15.00" that opens its box; on wide screens the box is there. */
export function Extra({
  name,
  value,
  open,
  onOpen,
  children,
}: {
  name: string;
  value: string | null;
  open: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <div className="border-b border-border-subtle lg:border-0">
      {open ? null : (
        <button
          type="button"
          onClick={onOpen}
          className="flex min-h-12 w-full cursor-pointer items-center justify-between gap-3 text-left lg:hidden"
        >
          <span>{name}</span>
          {value === null ? (
            <span className="inline-flex items-center gap-1.5 font-bold text-primary">
              <Plus className="size-4" aria-hidden="true" />
              Add
            </span>
          ) : (
            <span className="font-semibold tabular-nums">{value}</span>
          )}
        </button>
      )}
      <div className={cn("py-3 lg:py-0", !open && "max-lg:hidden")}>{children}</div>
    </div>
  );
}

/** Who sends the document. Typed once, then shown in two lines. */
export function BusinessPart({
  logo,
  onLogo,
  first,
  goTo,
}: {
  logo: SavedPicture | null;
  onLogo: (logo: SavedPicture | null) => void;
  first?: boolean;
  goTo: (box: BoxName) => void;
}) {
  const { paper } = useForm();
  const { name, phone, address, email, taxNumber } = paper.business;
  // Open for a new person, and it stays open while they type their name.
  const [open, setOpen] = useState(false);
  if (!name.trim() && !open) setOpen(true);
  const [more, setMore] = useState<ReadonlySet<string>>(new Set());
  const add = (part: "email" | "taxNumber") => {
    setMore((before) => new Set(before).add(part));
    goTo(`business:${part}`);
  };
  return (
    <Section
      first={first}
      title="Your business"
      action={
        name.trim() ? (
          <Button
            variant="ghost"
            className="-mr-3 px-3 text-primary"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {open ? "Done" : "Change"}
          </Button>
        ) : null
      }
    >
      {open ? (
        <div className="grid gap-4">
          <Box name="business:name" label="Name" />
          <Box name="business:phone" label="Phone" optional />
          <Box name="business:address" label="Address" optional />
          {email || more.has("email") ? <Box name="business:email" label="Email" optional /> : null}
          {taxNumber || more.has("taxNumber") ? (
            <Box name="business:taxNumber" label="Tax number" optional />
          ) : null}
          <div className="flex flex-wrap gap-2 empty:hidden max-lg:[&>*]:flex-1">
            {email || more.has("email") ? null : (
              <AddButton onClick={() => add("email")}>Email</AddButton>
            )}
            {taxNumber || more.has("taxNumber") ? null : (
              <AddButton onClick={() => add("taxNumber")}>Tax number</AddButton>
            )}
          </div>
          <PictureField
            label="Logo"
            add="Add your logo"
            value={logo}
            onChange={onLogo}
            longest={600}
          />
          <p className="text-sm text-muted">You type this once. It is there again next time.</p>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center text-primary">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- made on this device
              <img src={logo.data} alt="" className="size-12 object-contain" />
            ) : (
              <Store className="size-7" aria-hidden="true" />
            )}
          </span>
          <p className="min-w-0 text-[15px] leading-snug">
            <b className="block [overflow-wrap:anywhere]">{name}</b>
            <span className="block truncate text-ink-soft">{phone || address || email}</span>
          </p>
        </div>
      )}
    </Section>
  );
}

/** The person's own lines, such as "Order number: A-118". */
export function OwnLines({ goTo }: { goTo: (box: BoxName) => void }) {
  const { paper, change } = useForm();
  const { lines } = paper.content;
  const set = (next: typeof lines) =>
    change({ ...paper, content: { ...paper.content, lines: next } } as Paper);
  return lines.map((line, i) => (
    <fieldset key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] items-end gap-2">
      <legend className="sr-only">Your own line {i + 1}</legend>
      <Box name={`line:${i}:name`} label="Title" />
      <Box name={`line:${i}:value`} label="Text" />
      <Button
        variant="ghost"
        size="icon"
        className="mb-0.5"
        aria-label={`Remove the line ${line.name || i + 1}`}
        onClick={() => {
          set(lines.filter((_, other) => other !== i));
          goTo("add-line");
        }}
      >
        <X aria-hidden="true" />
      </Button>
    </fieldset>
  ));
}

export const withLine = (paper: Paper): Paper =>
  ({
    ...paper,
    content: {
      ...paper.content,
      lines: [
        ...paper.content.lines,
        { name: paper.content.lines.length ? "" : "Order number", value: "" },
      ],
    },
  }) as Paper;
export const canAddLine = (paper: Paper) => paper.content.lines.length < limits.lines;

/** The order of the sums, for the person who wants to check them. */
export function HowWeCount() {
  return (
    <details className="group text-[15px]">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 font-semibold text-primary [&::-webkit-details-marker]:hidden">
        How we count the total
        <ChevronDown
          aria-hidden="true"
          className="size-4 transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <ol className="mt-1 mb-3 grid list-decimal gap-1.5 pl-5 text-ink-soft">
        <li>Quantity times price, for every item.</li>
        <li>The discount comes off the items.</li>
        <li>Tax is added on what is left after the discount.</li>
        <li>Delivery is added. It is not taxed.</li>
        <li>The deposit comes off. What remains is the balance due.</li>
      </ol>
    </details>
  );
}
