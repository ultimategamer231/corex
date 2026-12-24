import { redirect } from "next/navigation";
import { JoinPage } from "@/components/join-page";
import { getGuest, getWelcome } from "@/lib/guest";

/** An invitation from another guest. Someone with a card goes straight to it. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  if (await getGuest()) redirect("/me");
  const { code } = await params;
  const { options } = await getWelcome();
  return <JoinPage friend={options.invitations ? code.slice(0, 20) : undefined} />;
}
