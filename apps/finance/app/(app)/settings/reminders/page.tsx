import { Alert } from "@corex/ui/components/alert";
import type { Metadata } from "next";
import { PageHeader } from "@/components/page-head";
import { ReminderForm } from "@/components/settings/reminder-form";
import { demoInstance } from "@/lib/demo";
import { canEmail } from "@/lib/mail";
import { loadReminderRules } from "@/lib/reminders";
import { OWNER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";

const W = words.setup;
export const metadata: Metadata = { title: W.reminders.title };

export default async function ReminderRulesPage() {
  const { supabase } = await requireRoles(OWNER);
  const { mode, steps } = await loadReminderRules(supabase);
  const demo = demoInstance() !== null;
  return (
    <>
      <PageHeader
        title={W.reminders.title}
        description={W.reminders.about}
        back={{ href: "/settings", label: W.back }}
      />
      {demo || !canEmail() ? (
        <Alert tone="info" className="mb-5">
          {demo ? W.demo : W.reminders.noEmail}
        </Alert>
      ) : null}
      <ReminderForm mode={mode} steps={steps} />
    </>
  );
}
