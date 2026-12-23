import { appAddress } from "@corex/product/address";
import type { Metadata } from "next";
import { MyCard } from "@/components/my-card";
import { cardLink } from "@/lib/cards";
import { requireMe } from "@/lib/my";

export const metadata: Metadata = { title: "My card" };

/** Kept on the phone and shown when there is no internet: the card and nothing else. */
export default async function KeptCardPage() {
  const [me, address] = await Promise.all([requireMe(), appAddress()]);
  return (
    <>
      <h1 className="font-display text-[26px] leading-tight font-extrabold">My card</h1>
      <MyCard
        link={cardLink(address, me.code)}
        number={me.number}
        name={`${me.first_name} ${me.last_name}`}
      />
      <p className="text-[15px] text-ink-soft">
        Your card opens without internet, and the Bible too once you save it. Giving and events need
        a connection.
      </p>
    </>
  );
}
