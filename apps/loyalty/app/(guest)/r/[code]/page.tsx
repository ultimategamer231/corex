import { redirect } from "next/navigation";
import { JoinPage } from "@/components/join-page";
import { getGuest } from "@/lib/guest";

/** An invitation from another guest. Someone with a card goes straight to it. */
export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  if (await getGuest()) redirect("/me");
  const { code } = await params;
  return <JoinPage friend={code.slice(0, 20)} />;
}
