import { Alert } from "@corex/ui/components/alert";
import type { PartId } from "@/lib/parts";
import { words } from "@/words";

/** Above the records of a part that is not in the package any more. */
export function PartNote({ part }: { part: PartId }) {
  return (
    <Alert tone="info" className="mb-5">
      {words.package.readOnly(words.package.parts[part].name)}
    </Alert>
  );
}
