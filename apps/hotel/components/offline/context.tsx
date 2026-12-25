"use client";

import { useOffline } from "@corex/core/offline/react";
import { fieldErrorsOf } from "@corex/product/errors";
import { formObject } from "@corex/product/fields";
import type { FormState } from "@corex/product/form-state";
import { createContext, use, useCallback, useMemo } from "react";
import type { z } from "zod";
import type { FormAction } from "@/components/state-button";
import {
  alone,
  readFile,
  rememberedReceipt,
  rememberReceipt,
  workOf,
  writeFile,
} from "@/lib/offline/device";
import { type Desk, deskNow, lastReceipt, receiptNumber } from "@/lib/offline/state";
import type { DeviceFile, Work, WorkData, WorkKind } from "@/lib/offline/types";

/** What to write down; the id and the time come with it. */
export type NewWork = { [K in WorkKind]: { kind: K; data: WorkData[K] } }[WorkKind];

type Value = {
  file: DeviceFile;
  work: Work[];
  now: Date;
  /** Null on a housekeeper's phone, which knows rooms and nothing else. */
  desk: Desk | null;
  /** Reads the device again. */
  reload: () => Promise<void>;
  go: (path: string) => void;
};

const OfflineDeskContext = createContext<Value | null>(null);

export function OfflineDeskProvider({
  file,
  work,
  now,
  reload,
  go,
  children,
}: Omit<Value, "desk"> & { children: React.ReactNode }) {
  const value = useMemo(
    () => ({
      file,
      work,
      now,
      reload,
      go,
      desk: file.copy.kind === "desk" ? deskNow(file.copy, work, now) : null,
    }),
    [file, work, now, reload, go],
  );
  return <OfflineDeskContext value={value}>{children}</OfflineDeskContext>;
}

export function useOfflineDevice(): Value {
  const value = use(OfflineDeskContext);
  if (!value) throw new Error("This page is only for work without internet");
  return value;
}

/** The front desk; only pages of the front desk may ask. */
export function useDesk(): Value & { desk: Desk } {
  const value = useOfflineDevice();
  if (!value.desk) throw new Error("This page is only for the front desk");
  return { ...value, desk: value.desk };
}

/** A rule that says no, in words for the person at the desk. */
export class Refused extends Error {
  constructor(
    message: string,
    readonly field?: string,
  ) {
    super(message);
  }
}

/**
 * Writes work down on this device, all of it or nothing. `make` sees the newest state, also
 * when another window has just changed it, and throws Refused when a rule says no.
 */
export function useRecord() {
  const { save } = useOffline();
  const { reload } = useOfflineDevice();
  return useCallback(
    async (make: (desk: Desk | null, receipt: () => string) => NewWork[]): Promise<NewWork[]> => {
      const written = await alone(async () => {
        const file = await readFile();
        if (!file) throw new Refused("The list on this device is gone. Load this page again.");
        const { copy } = file;
        const work = await workOf(file);
        const now = new Date(Date.now() + file.offset);
        const desk = copy.kind === "desk" ? deskNow(copy, work, now) : null;
        let last = -1;
        const receipt = () => {
          if (copy.kind !== "desk") throw new Refused("Only the front desk takes money.");
          const { number } = copy.computer;
          last = Math.max(last, lastReceipt(copy, work, rememberedReceipt(number))) + 1;
          return receiptNumber(number, last);
        };
        const made = make(desk, receipt);
        // The number is used up before the receipt exists, so no number is ever used twice.
        if (last > 0 && copy.kind === "desk") rememberReceipt(copy.computer.number, last);
        // Later than everything before it, so the order never changes.
        let at = Math.max(now.getTime(), Date.parse(work.at(-1)?.at ?? "") + 1 || 0);
        for (const one of made) {
          const id = crypto.randomUUID();
          const entry = { id, at: new Date(at++).toISOString(), ...one } as Work;
          await save(entry.kind, { at: entry.at, data: entry.data }, id);
          file.work.push(entry);
        }
        await writeFile(file);
        return made;
      });
      await reload();
      return written;
    },
    [save, reload],
  );
}

/** Turns a form into work: the same checks and the same messages as with internet. */
export function useWorkForm<T>(
  schema: z.ZodType<T>,
  make: (d: T, desk: Desk | null, receipt: () => string) => NewWork[],
  /** Said when it is kept, or what happens then. */
  saved: string | ((made: NewWork[]) => void),
): FormAction {
  const record = useRecord();
  return async (_previous: FormState, form: FormData): Promise<FormState> => {
    const parsed = schema.safeParse(formObject(form));
    if (!parsed.success)
      return {
        status: "error",
        message: "Please check the highlighted fields.",
        fieldErrors: fieldErrorsOf(parsed.error.issues),
      };
    let made: NewWork[];
    try {
      made = await record((desk, receipt) => make(parsed.data, desk, receipt));
    } catch (error) {
      if (error instanceof Refused)
        return {
          status: "error",
          message: error.field ? "Please check the highlighted fields." : error.message,
          fieldErrors: error.field ? { [error.field]: error.message } : undefined,
        };
      return {
        status: "error",
        message: "This device could not keep it. Write it on paper, and tell the Manager.",
      };
    }
    if (typeof saved === "string") return { status: "success", message: saved };
    saved(made);
    return { status: "success", message: "" };
  };
}
