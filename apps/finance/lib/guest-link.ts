import "server-only";
// The page behind a private link (FIN-26). There is no account: the secret in the address is
// the key, and the database knows only its fingerprint.
import { secretHash } from "@corex/product/device-secret";
import { rows } from "@corex/product/queries";
import { cache } from "react";
import type { SalesDocument } from "./document";
import { getAdminSupabase } from "./supabase";

/** The fingerprint of a secret, or null when it cannot be one of ours. */
export const linkHash = (token: string): string | null =>
  /^[A-Za-z0-9_-]{43}$/.test(token) ? secretHash(token) : null;

/** The document of a link that still works. */
export const linkedDocument = cache(async (token: string): Promise<SalesDocument | null> => {
  const hash = linkHash(token);
  if (!hash) return null;
  const doc: unknown = rows(
    await getAdminSupabase().rpc("linked_document", { p_token_hash: hash }),
  );
  return doc as SalesDocument | null;
});
