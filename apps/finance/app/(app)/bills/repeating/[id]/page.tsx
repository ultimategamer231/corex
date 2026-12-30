import type { Metadata } from "next";
import { OneRepeating } from "@/components/repeating/pages";
import { words } from "@/words";

export const metadata: Metadata = { title: words.repeating.edit.bill };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> };

export default function Page(props: Props) {
  return <OneRepeating kind="bill" {...props} />;
}
