"use server";

import type { FormState } from "@corex/product/form-state";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isoDate, must, orNull, requiredText, runAction, uuid } from "@/lib/action";
import { branchFor } from "@/lib/branch-for";
import { KINDS } from "@/lib/certificates";
import { tidyName } from "@/lib/names";
import { OFFICE } from "@/lib/roles";
import { checkbox, keyOf } from "@/lib/schemas";

const revalidate = ["/"];
const PASTORS = ["admin", "pastor"] as const;
const short = (max: number) =>
  z.string().trim().max(max, `Use at most ${max} characters`).optional();
const person = z.uuid({ error: "Choose a member" }).or(z.literal("")).optional();

/** A new certificate, or one nobody signed yet (CHU-18). */
export async function saveCertificate(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  let made = "";
  const result = await runAction(
    formData,
    {
      roles: OFFICE,
      schema: z
        .object({
          id: z.uuid(),
          is_new: checkbox,
          kind: z.enum(keyOf(KINDS)),
          branch: z.uuid({ error: "Choose a branch" }).optional(),
          member: person,
          partner: person,
          name: short(120),
          partner_name: short(120),
          parents: short(160),
          date: isoDate("the day"),
          place: short(120),
          by: requiredText("who did it", 120),
        })
        .superRefine((d, ctx) => {
          const issue = (path: string, message: string) =>
            ctx.addIssue({ code: "custom", path: [path], message });
          if (d.kind === "membership" && !d.member) issue("member", "Choose the member");
          if (d.kind === "dedication" && !d.name) issue("name", "Write the child's name");
          if ((d.kind === "baptism" || d.kind === "marriage") && !d.member && !d.name)
            issue("member", "Choose a member, or write a name below");
          if (d.kind === "marriage" && !d.partner && !d.partner_name)
            issue("partner", "Choose a member, or write a name below");
        }),
      revalidate,
    },
    async (d, { supabase }) => {
      const name = d.name ? tidyName(d.name) : null;
      must(
        await supabase.rpc("save_certificate", {
          p_id: d.id,
          // A member's own branch counts; only somebody who is no member needs one here.
          p_branch:
            d.is_new && !d.member && !d.partner ? await branchFor(d.branch) : orNull<string>(null),
          p_kind: d.kind,
          p_member: orNull<string>(d.member || null),
          p_partner: orNull<string>(d.partner || null),
          p_name: orNull<string>(name),
          p_partner_name: orNull<string>(d.partner_name ? tidyName(d.partner_name) : null),
          p_parents: orNull<string>(d.parents || null),
          p_on: d.date,
          p_place: orNull<string>(d.place || null),
          p_by: d.by,
        }),
      );
      if (d.is_new) made = d.id;
      return "Saved.";
    },
  );
  if (made) redirect(`/certificates/${made}`);
  return result;
}

export async function signCertificate(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: PASTORS,
      schema: z.object({ certificate: uuid(), version: z.coerce.number().int() }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("sign_certificate", {
          p_certificate: d.certificate,
          p_version: d.version,
        }),
      );
      return "Signed. It can be printed now.";
    },
  );
}

export async function cancelCertificate(_previous: FormState, formData: FormData) {
  return runAction(
    formData,
    {
      roles: OFFICE,
      schema: z.object({
        certificate: uuid(),
        reason: requiredText("why", 200).pipe(z.string().min(3, "Write why")),
      }),
      revalidate,
    },
    async (d, { supabase }) => {
      must(
        await supabase.rpc("cancel_certificate", {
          p_certificate: d.certificate,
          p_reason: d.reason,
        }),
      );
      return "Cancelled. Make a new one when it is needed.";
    },
  );
}
