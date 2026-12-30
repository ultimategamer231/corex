import { Alert } from "@corex/ui/components/alert";
import Link from "next/link";
import { fieldLabel } from "@/lib/attention";
import { words } from "@/words";

const W = words.attention;

/** Saved, but somebody else had changed some of it since the form was opened (FIN-41). */
export function KeptNote({ fields }: { fields?: string }) {
  const names = (fields ?? "").split(".").flatMap((f) => fieldLabel(f) ?? []);
  if (names.length === 0) return null;
  return (
    <Alert tone="warning" className="mb-5">
      {`${W.kept(names.join(", "))} `}
      <Link href="/attention" className="font-semibold underline underline-offset-[3px]">
        {W.see}
      </Link>
    </Alert>
  );
}
