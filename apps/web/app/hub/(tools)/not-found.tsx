import { Button } from "@corex/ui/components/button";
import Link from "next/link";
import { Container } from "@/components/layout";
import { hub } from "@/content/hub/copy";

export default function HubNotFound() {
  const { title, text, button } = hub.notFound;
  return (
    <section className="py-[clamp(64px,10vw,140px)]">
      <Container className="flex flex-col items-start gap-5">
        <h1 className="max-w-[640px] text-[clamp(32px,4.4vw,52px)] leading-[1.08] font-extrabold tracking-[-0.03em]">
          {title}
        </h1>
        <p className="max-w-[600px] text-lg leading-relaxed text-ink-soft">{text}</p>
        <Button asChild variant="accent" size="lg">
          <Link href={hub.path}>{button}</Link>
        </Button>
      </Container>
    </section>
  );
}
