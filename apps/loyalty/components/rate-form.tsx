"use client";

import { ActionForm, SubmitButton } from "@corex/product/components/action-form";
import { Label } from "@corex/ui/components/label";
import { Textarea } from "@corex/ui/components/textarea";
import { cn } from "@corex/ui/lib/utils";
import { Star } from "lucide-react";
import { useState } from "react";
import { rate } from "@/app/(guest)/actions";

const STARS = [1, 2, 3, 4, 5];

export function RateForm({ orgName }: { orgName: string }) {
  const [stars, setStars] = useState(0);
  return (
    <ActionForm action={rate} resetOnSuccess={false} aria-label="Rate your visit">
      <fieldset>
        <legend className="sr-only">Stars</legend>
        <div className="flex justify-between gap-2">
          {STARS.map((n) => (
            <label
              key={n}
              htmlFor={`stars-${n}`}
              className={cn(
                "flex aspect-square max-w-16 flex-1 cursor-pointer items-center justify-center rounded-2xl border bg-background transition-[background-color,border-color,transform] duration-150 active:scale-95",
                "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary",
                n <= stars ? "border-warning text-warning" : "border-border-strong text-muted",
              )}
            >
              <input
                type="radio"
                id={`stars-${n}`}
                name="stars"
                value={n}
                checked={stars === n}
                onChange={() => setStars(n)}
                className="sr-only"
              />
              <Star aria-hidden="true" className={cn("size-8", n <= stars && "fill-current")} />
              <span className="sr-only">
                {n} {n === 1 ? "star" : "stars"}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="comment">Tell the owner more (optional)</Label>
        <Textarea id="comment" name="comment" rows={4} maxLength={1000} />
        <p className="text-sm text-muted">Private. Only {orgName} sees this.</p>
      </div>
      <SubmitButton size="lg" className="w-full" pendingLabel="Sending...">
        Send to the owner
      </SubmitButton>
    </ActionForm>
  );
}
