import type { Metadata } from "next";
import { NewRepeating } from "@/components/repeating/pages";
import { words } from "@/words";

export const metadata: Metadata = { title: words.repeating.add.bill };
type Props = { searchParams: Promise<{ from?: string }> };

export default function Page(props: Props) {
  return <NewRepeating kind="bill" {...props} />;
}
