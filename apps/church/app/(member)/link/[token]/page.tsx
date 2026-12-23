import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { getChurch } from "@/lib/my";
import { openLink } from "../../actions";

export const metadata: Metadata = {
  title: "Open my page",
  robots: { index: false, follow: false },
};

export default async function LinkPage({ params }: { params: Promise<{ token: string }> }) {
  const [{ token }, { orgName }] = await Promise.all([params, getChurch()]);
  return (
    <>
      <div className="flex flex-col gap-2 pt-6">
        <h1 className="font-display text-[26px] leading-tight font-extrabold">
          Your page at {orgName}
        </h1>
        <p className="text-[17px] text-ink-soft">
          Your card for the door, your events and the Bible, on this phone. Only open it on your own
          phone.
        </p>
      </div>
      <ActionForm action={openLink} aria-label="Open my page">
        <input type="hidden" name="token" value={token} />
        <SubmitButton variant="accent" size="lg" className="w-full" pendingLabel="Opening...">
          Open my page on this phone
        </SubmitButton>
      </ActionForm>
    </>
  );
}
