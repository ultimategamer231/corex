import { deliverEmail, simpleEmailHtml } from "./email";
import type { AdminDb } from "./supabase";
import { websiteUrl } from "./hub";

/**
 * Accounts of Corex Tools that nobody used for 2 years get one email, and are deleted 30 days
 * later unless the person comes back. Without a sent email nothing is deleted. The address
 * is not written to the email log, because deleting an account removes it everywhere (ACC-05).
 */
export async function cleanToolsAccounts(
  service: AdminDb,
): Promise<{ deleted: number; problem?: string }> {
  const cleaned = await service.rpc("tools_clean_up", {});
  if (cleaned.error) return { deleted: 0, problem: cleaned.error.message };
  const deleted = cleaned.data;
  const unused = await service.rpc("tools_unused", { p_limit: 10 });
  if (unused.error) return { deleted, problem: unused.error.message };
  const url = `${websiteUrl().replace("://", "://tools.")}/account`;
  for (const person of unused.data) {
    const heading = "Do you still need your Corex Tools account?";
    const lines = [
      `Hello ${person.name},`,
      "You have not used your free Corex Tools account for 2 years. We delete it in 30 days, with your name and email address.",
      "To keep it, sign in once before then. To let it go, do nothing.",
    ];
    const { status } = await deliverEmail({
      to: person.email,
      subject: heading,
      text: [...lines, url].join("\n\n"),
      html: simpleEmailHtml(heading, lines, { label: "Keep my account", url }, "Corex Tools"),
      audience: "client",
    });
    if (status !== "sent") continue;
    const warned = await service.rpc("tools_warned", { p_person: person.id });
    if (warned.error) return { deleted, problem: warned.error.message };
  }
  return { deleted };
}
