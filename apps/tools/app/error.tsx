"use client";

import { Button } from "@corex/ui/components/button";
import { Message } from "@/components/message";

/** A fault in Corex Tools itself. Saved work is on the device and is not touched. */
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <Message title="Something went wrong on our side">
      <p>Your saved work is still here. Try again. If it happens a second time, reload the page.</p>
      <Button onClick={reset}>Try again</Button>
    </Message>
  );
}
