"use server";

import type { Json } from "@corex/db/types/loyalty";
import type { FormState } from "@corex/product/form-state";
import { z } from "zod";
import {
  ActionError,
  createMemberUser,
  must,
  optionalText,
  requiredText,
  runAction,
} from "@/lib/action";
import { BUSINESS_KINDS } from "@/lib/business";
import { unknownPlaceholder } from "@/lib/messages";
import type { MessageKind } from "@/lib/options";
import { getSettings } from "@/lib/org";
import { OWNER, ROLES } from "@/lib/roles";
import { checkbox } from "@/lib/schemas";
import { smsSender } from "@corex/product/sms";

const businessSchema = z.object({
  business: z.enum(BUSINESS_KINDS, { error: "Choose the kind of business" }),
  org_name: requiredText("the name of the business", 80),
  address: optionalText,
  phone: optionalText,
  base_currency: z.enum(["USD", "LRD"]),
  google_review_url: z
    .string()
    .trim()
    .transform((v) => v || null)
    .pipe(
      z
        .url({ protocol: /^https$/, error: "Paste the whole link, starting with https://" })
        .nullable(),
    ),
  assistant: checkbox,
  ratings: checkbox,
  invitations: checkbox,
});

export async function saveBusiness(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: businessSchema, revalidate: ["/"], demoBlocked: true },
    async (d, { supabase }) => {
      const current = await getSettings();
      if (d.base_currency !== current.baseCurrency) {
        const { count, error } = await supabase
          .from("visits")
          .select("id", { count: "exact", head: true });
        if (error) throw error;
        if (count) throw new ActionError("The currency cannot change after the first stamp.");
      }
      const { business, google_review_url, assistant, ratings, invitations } = d;
      must(
        await supabase
          .from("settings")
          .update({
            org_name: d.org_name,
            address: d.address,
            phone: d.phone,
            base_currency: d.base_currency,
            enabled_currencies: [d.base_currency],
            // The rest of the settings (message texts, SMS) stays as it is.
            config: {
              ...current.config,
              business,
              google_review_url,
              assistant,
              ratings,
              invitations,
            } as NonNullable<Json>,
          })
          .eq("id", true),
      );
      return "Saved.";
    },
  );
}

const wordingField = (kind: MessageKind) =>
  requiredText("the message", 400).refine((text) => !unknownPlaceholder(kind, text), {
    error: (issue) =>
      `Nothing fills in ${unknownPlaceholder(kind, String(issue.input)) ?? "this"}. Use the words listed below.`,
  });

const messagesSchema = z.object({
  wording_reward: wordingField("reward"),
  wording_birthday: wordingField("birthday"),
  wording_miss_you: wordingField("miss_you"),
  sms_auto: checkbox,
});

export async function saveMessages(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    {
      roles: OWNER,
      schema: messagesSchema,
      revalidate: ["/settings", "/messages"],
      demoBlocked: true,
    },
    async ({ sms_auto, ...wording }, { supabase }) => {
      const { config } = await getSettings();
      const next = {
        ...config,
        ...wording,
        // Without a connection there is no switch on the page; the choice stays as it was.
        ...(smsSender() ? { sms_auto } : {}),
      };
      must(
        await supabase
          .from("settings")
          .update({ config: next as NonNullable<Json> })
          .eq("id", true),
      );
      return "Saved.";
    },
  );
}

const staffSchema = z.object({
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase()),
  display_name: requiredText("the name", 80),
  role: z.enum(ROLES, { error: "Choose a role" }),
});

/** Creates a sign-in with a temporary password shown once. */
export async function addStaff(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: staffSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase }) => {
      const { password } = await createMemberUser(supabase, {
        email: d.email,
        displayName: d.display_name,
        role: d.role,
      });
      return `Account created for ${d.email}. Temporary password: ${password} (shown once; ask them to change it).`;
    },
  );
}

const statusSchema = z.object({
  user_id: z.uuid(),
  role: z.enum(ROLES),
  status: z.enum(["active", "suspended"]),
});

export async function setStaffStatus(_previous: FormState, formData: FormData): Promise<FormState> {
  return runAction(
    formData,
    { roles: OWNER, schema: statusSchema, revalidate: ["/settings"], demoBlocked: true },
    async (d, { supabase, member }) => {
      if (d.user_id === member.userId)
        throw new ActionError("You cannot suspend your own account.");
      must(
        await supabase
          .from("memberships")
          .update({ status: d.status })
          .eq("user_id", d.user_id)
          .eq("role", d.role),
      );
      return d.status === "suspended" ? "Access suspended." : "Access restored.";
    },
  );
}
