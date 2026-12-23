import { rows } from "@corex/product/queries";
import { cache } from "react";
import { z } from "zod";
import type { Certificate } from "./certificates";
import { getAdminSupabase } from "./supabase";

type Shown = Pick<
  Certificate,
  | "kind"
  | "number"
  | "status"
  | "code"
  | "partner"
  | "parents"
  | "place"
  | "church"
  | "signer"
  | "preparer"
> & { name: string; held_on: string; done_by: string };

/** The certificate behind a QR code. Whoever holds the paper may read what is on it. */
export const certificateByCode = cache(async (code: string): Promise<Shown | null> => {
  if (!z.uuid().safeParse(code).success) return null;
  const found = rows(await getAdminSupabase().rpc("certificate_by_code", { p_code: code }));
  return (found.at(0) as Shown | undefined) ?? null;
});
