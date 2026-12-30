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
import { OFFLINE_FORMS, type OfflineFormName } from "@/lib/offline-forms";
import { RATE_CHECK } from "@/lib/rates";
import { words } from "@/words";
import { Working } from "./spinner";

type Save = (previous: FormState, data: FormData) => Promise<FormState>;
/**
 * Without internet, or when the server fails, a save ends with a message above the form. An error
 * would open the "Something went wrong" page, and everything somebody typed would be gone.
 */
const keeping =
  (save: Save): Save =>
  async (previous, data) => {
    if (data.getAll(RATE_CHECK).includes("ask"))
      return { status: "error", message: words.money.rateAsk };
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

/** The shared form, with this app's offline forms by name (lib/offline-forms.ts). */
export function ActionForm({
  offline,
  action,
  ...props
}: Omit<ActionFormProps, "offline"> & { offline?: OfflineFormName }) {
  return (
    <ProductActionForm
      {...props}
      action={keeping(action)}
      offline={offline ? OFFLINE_FORMS[offline] : undefined}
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
  return (
    <ProductConfirmAction
      {...props}
      action={keeping(action)}
      pendingLabel={<Working>{pendingLabel}</Working>}
    />
  );
}

export { FormField, useFormResult } from "@corex/product/components/action-form";
