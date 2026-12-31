"use client";

import { Button } from "@corex/ui/components/button";
import { Printer } from "lucide-react";
import { words } from "@/words";

export function PrintButton() {
  return (
    <Button
      variant="secondary"
      onClick={() => {
        window.print();
      }}
    >
      <Printer className="size-4" aria-hidden="true" />
      {words.grants.print}
    </Button>
  );
}
