"use client";

import { Button } from "@corex/ui/components/button";
import { useRouter } from "next/navigation";
import { startTransition } from "react";
import { Container } from "@/components/layout";
import { hub } from "@/content/hub/copy";

/** A hub page that needs the database at that moment, such as a buyer's link, when it is down. */
export default function HubError({ reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const { title, text, button } = hub.error;
  return (
    <section className="py-[clamp(64px,10vw,140px)]">
      <Container className="flex flex-col items-start gap-5">
        <h1 className="max-w-[640px] text-[clamp(32px,4.4vw,52px)] leading-[1.08] font-extrabold tracking-[-0.03em]">
          {title}
        </h1>
        <p className="max-w-[600px] text-lg leading-relaxed text-ink-soft">{text}</p>
        <Button
          variant="accent"
          size="lg"
          onClick={() =>
            startTransition(() => {
              router.refresh();
              reset();
            })
          }
        >
          {button}
        </Button>
      </Container>
    </section>
  );
}
