"use client";

import type { ButtonProps } from "@corex/ui/components/button";
import type { FormState } from "@corex/product/form-state";
import type * as React from "react";
import { setRoomState } from "@/app/(app)/house-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";

export type FormAction = (previous: FormState, formData: FormData) => Promise<FormState>;

/** One press: a room is being cleaned, clean, or has to be cleaned again. */
export function StateButton({
  room,
  state,
  action = setRoomState,
  children,
  ...button
}: {
  room: string;
  state: "clean" | "dirty" | "cleaning";
  /** Without internet something else than the server keeps it. */
  action?: FormAction;
  children: React.ReactNode;
} & Omit<ButtonProps, "children" | "action">) {
  return (
    <ActionForm action={action} className="gap-2">
      <input type="hidden" name="id" value={room} />
      <input type="hidden" name="state" value={state} />
      <SubmitButton variant="secondary" {...button}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
