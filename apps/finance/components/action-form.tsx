"use client";

import {
  ActionForm as ProductActionForm,
  type ActionFormProps,
  SubmitButton as ProductSubmitButton,
} from "@corex/product/components/action-form";
import { ConfirmAction as ProductConfirmAction } from "@corex/product/components/confirm-action";
import type { FormState } from "@corex/product/form-state";
import { isLeaving } from "@corex/product/leaving";
import type * as React from "react";
import { useDesk, type Desk } from "@/components/books/desk";
import type { WorkKind } from "@/lib/books/work";
import { OFFLINE_FORMS, type OfflineFormName } from "@/lib/offline-forms";
import { RATE_CHECK } from "@/lib/rates";
import { words } from "@/words";
import { useReads } from "./reads";
import { Working } from "./spinner";

type Save = (previous: FormState, data: FormData) => Promise<FormState>;
/**
 * On a device that works without internet the work is kept there (lib/books). Otherwise, without
 * internet, or when the server fails, a save ends with a message above the form. An error
 * would open the "Something went wrong" page, and everything somebody typed would be gone.
 */
const keeping =
  (save: Save, desk?: Desk | null, work?: WorkKind): Save =>
  async (previous, data) => {
    if (data.getAll(RATE_CHECK).includes("ask"))
      return { status: "error", message: words.money.rateAsk };
    if (desk && work && desk.keeps()) return desk.take(work, data);
    try {
      return await save(previous, data);
    } catch (error) {
      if (isLeaving(error)) throw error;
      return {
        status: "error",
        message: navigator.onLine ? words.status.notSaved : words.status.notSavedOffline,
      };
    }
  };

/**
 * The shared form. `work`: what it is on a device that works without internet. `offline`: how any
 * other browser keeps it (lib/offline-forms.ts).
 */
export function ActionForm({
  offline,
  work,
  action,
  ...props
}: Omit<ActionFormProps, "offline"> & { offline?: OfflineFormName; work?: WorkKind }) {
  const desk = useDesk();
  const here = work && desk?.lists && desk.file?.state === "allowed";
  if (useReads()) return null;
  return (
    <ProductActionForm
      {...props}
      action={keeping(action, desk, work)}
      offline={offline && !here ? OFFLINE_FORMS[offline] : undefined}
    />
  );
}

/** Saves. While it works it says so, and it cannot be pressed again (FIN-95). */
export function SubmitButton({
  pendingLabel = words.buttons.saving,
  pressed = true,
  ...props
}: Omit<React.ComponentProps<typeof ProductSubmitButton>, "pendingLabel"> & {
  pendingLabel?: string;
  /** False for the other button of a form with two: only the pressed one says that it works. */
  pressed?: boolean;
}) {
  return (
    <ProductSubmitButton
      {...props}
      pendingLabel={pressed ? <Working>{pendingLabel}</Working> : props.children}
    />
  );
}

/** Asks first, for what cannot be undone. */
export function ConfirmAction({
  pendingLabel = words.buttons.working,
  action,
  ...props
}: Omit<React.ComponentProps<typeof ProductConfirmAction>, "pendingLabel"> & {
  pendingLabel?: string;
}) {
  if (useReads()) return null;
  return (
    <ProductConfirmAction
      {...props}
      action={keeping(action)}
      pendingLabel={<Working>{pendingLabel}</Working>}
    />
  );
}

export { FormField, useFormResult } from "@corex/product/components/action-form";
