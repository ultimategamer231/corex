"use client";

import { Button } from "@corex/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@corex/ui/components/dialog";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Download } from "lucide-react";
import { useState } from "react";
import { words } from "@/words";

const F = words.books.file;

/** Chooses the days of the journal file. The browser saves it, the page stays. */
export function JournalFile({ from, to }: { from: string; to: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Download className="size-[18px]" aria-hidden="true" />
          {F.button}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle className="pr-10 text-xl font-bold">{F.title}</DialogTitle>
        <DialogDescription className="text-[15px] text-ink-soft">{F.about}</DialogDescription>
        <form
          method="get"
          action="/journal/export"
          aria-label={F.title}
          className="flex flex-col gap-4"
          onSubmit={() => {
            setOpen(false);
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="file-from">{F.from}</Label>
              <Input id="file-from" name="from" type="date" defaultValue={from} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="file-to">{F.to}</Label>
              <Input id="file-to" name="to" type="date" defaultValue={to} required />
            </div>
          </div>
          <Button type="submit">{F.download}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
