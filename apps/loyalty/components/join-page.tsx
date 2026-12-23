import { Badge } from "@corex/ui/components/badge";
import { JoinForm } from "@/components/join-form";
import { StampCard } from "@/components/stamp-card";
import { stepSentence } from "@/lib/card";
import { getWelcome } from "@/lib/guest";

const list = new Intl.ListFormat("en", { type: "conjunction" });

/** The first page after scanning: what you get, then a short form. */
export async function JoinPage({ place, friend }: { place?: string; friend?: string }) {
  const welcome = await getWelcome(place, friend);
  const { currency, options, steps, cardSize, orgName } = welcome;
  const { words } = options;
  const [first, ...others] = steps;
  const more = others.map((s) => stepSentence(s, currency, words));
  return (
    <>
      <div className="flex flex-col gap-2">
        {welcome.place ? <Badge className="self-start text-sm">{welcome.place}</Badge> : null}
        {welcome.friend ? (
          <Badge variant="brand" className="self-start text-sm">
            {welcome.friend} invited you
          </Badge>
        ) : null}
        <h1 className="text-[27px] leading-tight font-extrabold tracking-tight">
          {first
            ? `${words.invite}, and ${stepSentence(first, currency, words)}.`
            : `Collect stamps at ${orgName}.`}
        </h1>
        {more.length > 0 ? (
          <p className="text-[15px] text-ink-soft">
            {capital(list.format(more))}. Get your card, then show it when you pay.
          </p>
        ) : null}
      </div>
      <StampCard
        title="Your stamp card"
        detail={`One stamp for each ${words.visit}`}
        stamps={0}
        size={cardSize}
        steps={steps}
        business={options.business}
      />
      <JoinForm
        orgName={orgName}
        place={place}
        friend={friend}
        birthdayItem={welcome.birthdayItem}
      />
    </>
  );
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
