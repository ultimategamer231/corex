"use client";

import type { ButtonProps } from "@corex/ui/components/button";
import type * as React from "react";
import { setRoomState } from "@/app/(app)/house-actions";
import { ActionForm, SubmitButton } from "@/components/action-form";

/** One press: a room is being cleaned, clean, or has to be cleaned again. */
export function StateButton({
  room,
  state,
  children,
  ...button
}: { room: string; state: "clean" | "dirty" | "cleaning"; children: React.ReactNode } & Omit<
  ButtonProps,
  "children"
>) {
  return (
    <ActionForm action={setRoomState} className="gap-2">
      <input type="hidden" name="id" value={room} />
      <input type="hidden" name="state" value={state} />
      <SubmitButton variant="secondary" {...button}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}
