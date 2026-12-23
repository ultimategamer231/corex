"use client";

import {
  ActionForm as ProductActionForm,
  type ActionFormProps,
} from "@corex/product/components/action-form";
import { OFFLINE_FORMS, type OfflineFormName } from "@/lib/offline-forms";

/** The shared form, with this app's offline forms by name (lib/offline-forms.ts). */
export function ActionForm({
  offline,
  ...props
}: Omit<ActionFormProps, "offline"> & { offline?: OfflineFormName }) {
  return <ProductActionForm {...props} offline={offline ? OFFLINE_FORMS[offline] : undefined} />;
}

export { FormField, SubmitButton, useFormResult } from "@corex/product/components/action-form";
