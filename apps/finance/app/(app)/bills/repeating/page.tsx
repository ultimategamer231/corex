import type { Metadata } from "next";
import { RepeatingList } from "@/components/repeating/pages";
import { words } from "@/words";

export const metadata: Metadata = { title: words.repeating.title.bill };
type Props = { searchParams: Promise<{ state?: string; page?: string; at?: string }> };

export default function Page(props: Props) {
  return <RepeatingList kind="bill" {...props} />;
}
