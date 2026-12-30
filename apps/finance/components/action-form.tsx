"use client";

import {
  ActionForm as ProductActionForm,
  type ActionFormProps,
  SubmitButton as ProductSubmitButton,
} from "@corex/product/components/action-form";
import { ConfirmAction as ProductConfirmAction } from "@corex/product/components/confirm-action";
import type * as React from "react";
import { OFFLINE_FORMS, type OfflineFormName } from "@/lib/offline-forms";
import { words } from "@/words";
import { Working } from "./spinner";

/** The shared form, with this app's offline forms by name (lib/offline-forms.ts). */
export function ActionForm({
  offline,
  ...props
}: Omit<ActionFormProps, "offline"> & { offline?: OfflineFormName }) {
  return <ProductActionForm {...props} offline={offline ? OFFLINE_FORMS[offline] : undefined} />;
}

/** Saves. While it works it says so, and it cannot be pressed again (FIN-95). */
export function SubmitButton({
  pendingLabel = words.buttons.saving,
  ...props
}: Omit<React.ComponentProps<typeof ProductSubmitButton>, "pendingLabel"> & {
  pendingLabel?: string;
}) {
  return <ProductSubmitButton {...props} pendingLabel={<Working>{pendingLabel}</Working>} />;
}

/** Asks first, for what cannot be undone. */
export function ConfirmAction({
  pendingLabel = words.buttons.working,
  ...props
}: Omit<React.ComponentProps<typeof ProductConfirmAction>, "pendingLabel"> & {
  pendingLabel?: string;
}) {
  return <ProductConfirmAction {...props} pendingLabel={<Working>{pendingLabel}</Working>} />;
}

export { FormField, useFormResult } from "@corex/product/components/action-form";
