import { rows } from "@corex/product/queries";
import { BellOff } from "lucide-react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { getAdminSupabase } from "@/lib/supabase";
import { stopMessages } from "../actions";

export const metadata: Metadata = {
  title: "Stop messages",
  robots: { index: false, follow: false },
};

/** Opening the link changes nothing: phones and apps open links to look at them. */
export default async function StopPage({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const [{ token }, church] = await Promise.all([
    params,
    getAdminSupabase().from("settings").select("org_name").maybeSingle().then(rows),
  ]);
  return (
    <main
      id="main"
      className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center"
    >
      <span className="inline-flex size-16 items-center justify-center rounded-2xl bg-tint text-primary-dark">
        <BellOff aria-hidden="true" className="size-8" />
      </span>
      <h1 className="font-display text-2xl font-extrabold">
        Stop messages from {church?.org_name ?? "this church"}?
      </h1>
      <p className="text-[17px] text-ink-soft">
        You stay a member. Only the messages to this phone number stop. The church office can start
        them again when you ask.
      </p>
      <ActionForm action={stopMessages} aria-label="Stop messages" className="w-full">
        <input type="hidden" name="token" value={token} />
        <SubmitButton size="lg" className="w-full" pendingLabel="Stopping...">
          Stop messages
        </SubmitButton>
      </ActionForm>
    </main>
  );
}
