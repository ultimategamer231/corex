import type { Metadata } from "next";
import { StopForm } from "@/components/guest-forms";
import { getWelcome } from "@/lib/guest";

export const metadata: Metadata = { title: "Stop messages" };

export default async function StopPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { orgName }] = await Promise.all([params, getWelcome()]);
  return (
    <>
      <div className="flex flex-col gap-1.5 pt-6">
        <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">
          Stop messages from {orgName}?
        </h1>
        <p className="text-[15px] text-ink-soft">
          Your stamps and rewards stay on your card. Only the messages stop.
        </p>
      </div>
      <StopForm token={token} />
    </>
  );
}
