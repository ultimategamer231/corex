import type { Metadata } from "next";
import { OpenLinkForm } from "@/components/guest-forms";
import { getWelcome } from "@/lib/guest";

export const metadata: Metadata = { title: "Open my card" };

export default async function LinkPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { orgName }] = await Promise.all([params, getWelcome()]);
  return (
    <>
      <div className="flex flex-col gap-1.5 pt-6">
        <h1 className="text-[25px] leading-tight font-extrabold tracking-tight">
          Your stamp card, on this phone
        </h1>
        <p className="text-[15px] text-ink-soft">
          Your stamps and rewards at {orgName} move to this phone. A phone you used before stops
          showing them.
        </p>
      </div>
      <OpenLinkForm token={token} />
    </>
  );
}
