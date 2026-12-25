"use client";

import { Button } from "@corex/ui/components/button";
import type * as React from "react";
import { useFormStatus } from "react-dom";

/** The one large button of a step that only leads to the next page. */
export function SubmitStep({ children }: { children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="accent" size="lg" aria-disabled={pending}>
      {children}
    </Button>
  );
}
