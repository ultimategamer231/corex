import { Button } from "@corex/ui/components/button";
import { Input } from "@corex/ui/components/input";
import { Search } from "lucide-react";

/** One search field for a list; `keep` are the other choices of the page. */
export function Find({
  label,
  value,
  keep = {},
}: {
  label: string;
  value: string;
  keep?: Record<string, string | undefined>;
}) {
  return (
    <form role="search" className="flex max-w-xl gap-2">
      {Object.entries(keep).map(([name, v]) =>
        v ? <input key={name} type="hidden" name={name} value={v} /> : null,
      )}
      <Input type="search" name="q" aria-label={label} placeholder={label} defaultValue={value} />
      <Button type="submit" variant="secondary">
        <Search aria-hidden="true" />
        Find
      </Button>
    </form>
  );
}
