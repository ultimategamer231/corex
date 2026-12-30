import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { tryPackage } from "@/app/(app)/settings/package/actions";
import type { PackageName } from "@/lib/parts";
import { words } from "@/words";

const W = words.package;

/** In the demo: the same business with another package, on this screen only. */
export function TryPackage({ now, packages }: { now: PackageName; packages: PackageName[] }) {
  return (
    <Card className="p-4 sm:p-6" aria-labelledby="try">
      <h2 id="try" className="font-display text-[19px] font-bold">
        {W.try.title}
      </h2>
      <p className="mt-1 mb-4 text-[15px] text-muted">{W.try.about}</p>
      <div className="flex flex-wrap gap-3">
        {packages
          .filter((p) => p !== now)
          .map((p) => (
            <ActionForm key={p} action={tryPackage} aria-label={W.try.use(W.names[p])}>
              <input type="hidden" name="name" value={p} />
              <SubmitButton variant="secondary">{W.try.use(W.names[p])}</SubmitButton>
            </ActionForm>
          ))}
      </div>
    </Card>
  );
}
