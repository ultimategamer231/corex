"use client";

import { Button, type ButtonProps } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { MessageCircle } from "lucide-react";
import type * as React from "react";
import { useState } from "react";
import { MessagePanel } from "./message-panel";

/** A button on the page of a booking, a bill or an event that opens its message. */
export function MessageDialog({
  label,
  detail,
  size = "sm",
  ...panel
}: {
  label: React.ReactNode;
  detail: string;
  size?: ButtonProps["size"];
} & Omit<React.ComponentProps<typeof MessagePanel>, "hand" | "onDone">) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" size={size}>
          <MessageCircle aria-hidden="true" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogTitle className="pr-10 text-xl font-bold">
          Message to {panel.message.name}
        </DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">{detail}</DialogDescription>
        <MessagePanel {...panel} hand onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
