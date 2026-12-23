"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { QrCode as QrIcon } from "lucide-react";
import type * as React from "react";

/** Presenter mode: people in the room scan this and get a card on their own phones. */
export function TryOnPhone({ children }: { children: React.ReactNode }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <QrIcon aria-hidden="true" />
          Try it on your phone
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Scan this with your phone</DialogTitle>
        <DialogDescription>
          It is the code on a table. You get a stamp card of your own in a few seconds.
        </DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}
