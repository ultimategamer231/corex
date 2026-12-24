import { Button } from "@corex/ui/components/button";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { OrderDownloadButton } from "@/components/hub/order-download";
import { Diagonals } from "@/components/hub/art";
import { Container } from "@/components/layout";
import { orderPage } from "@/content/hub/files";
import { whatsappLink } from "@/lib/contact";
import { hubStoreFromEnv } from "@/lib/hub/store";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: orderPage.meta,
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type Props = { params: Promise<{ token: string }> };

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "long",
  timeZone: "Africa/Monrovia",
});

/**
 * A buyer's personal link. Opening it uses nothing up: WhatsApp opens links by itself to
 * show a preview. Only the Download button counts.
 */
export default async function OrderPage({ params }: Props) {
  const { token } = await params;
  const link = await hubStoreFromEnv().link(token);
  if (!link) notFound();
  const { state, number, title } = link;
  const ended = state === "ready" ? null : orderPage.ended[state];
  return (
    <section className="dark-surface relative min-h-[60vh] overflow-hidden bg-primary-dark text-white">
      <Diagonals />
      <Container className="relative flex flex-col items-start gap-5 py-[clamp(56px,9vw,120px)]">
        <p className="text-base font-semibold text-on-dark">{orderPage.order(number)}</p>
        <h1 className="max-w-[640px] text-[clamp(36px,5vw,60px)] leading-[1.04] font-extrabold tracking-[-0.035em]">
          {ended ? ended.heading : orderPage.heading}
        </h1>
        <p className="max-w-[560px] text-[clamp(19px,1.7vw,22px)] leading-normal font-semibold">
          {title}
        </p>
        {ended ? (
          <>
            <p className="max-w-[560px] text-lg leading-relaxed text-on-dark">{ended.text}</p>
            <Button asChild variant="accent" size="lg" className="mt-2">
              <a href={whatsappLink(orderPage.newLinkMessage(number, title))}>
                {state === "refunded" ? orderPage.help : orderPage.newLink}
              </a>
            </Button>
          </>
        ) : (
          <>
            <OrderDownloadButton token={token} />
            <p className="max-w-[560px] text-[17px] leading-relaxed text-on-dark">
              {orderPage.left(link.left, day.format(new Date(link.expiresAt)))} {orderPage.private}
            </p>
            <p className="max-w-[560px] text-[17px] leading-relaxed text-on-dark">
              {orderPage.broken}{" "}
              <a
                href={whatsappLink(orderPage.helpMessage(number, title))}
                className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4"
              >
                {orderPage.help}
              </a>
            </p>
          </>
        )}
      </Container>
    </section>
  );
}
