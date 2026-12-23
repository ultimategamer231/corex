import { ActionError } from "./action";
import { getBranches } from "./branches";

/** The branch a form chose, else the one somebody is looking at, else the only one. */
export async function branchFor(chosen: string | undefined): Promise<string> {
  const { all, current } = await getBranches();
  const id = chosen ?? current?.id ?? (all.length === 1 ? all[0]?.id : undefined);
  if (!id) throw new ActionError("Choose a branch.");
  return id;
}
