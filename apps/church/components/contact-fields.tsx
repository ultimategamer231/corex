import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { FormField } from "@/components/action-form";
import type { Contact } from "@/lib/souls";

export type Follower = { user_id: string; name: string; teams: string | null };
export type Team = { id: string; name: string };

/** Somebody the church met. Only the office chooses who follows them up. */
export function ContactFields({
  id,
  contact,
  today,
  teams,
  followers,
}: {
  id: string;
  contact?: Contact;
  today: string;
  /** Null for a department head: the person is theirs. */
  teams: Team[] | null;
  followers: Follower[] | null;
}) {
  return (
    <>
      <input type="hidden" name="id" value={id} />
      {contact ? null : <input type="hidden" name="is_new" value="on" />}
      <FormField name="name" label="Name" required>
        <Input defaultValue={contact?.name} maxLength={120} autoComplete="off" />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField name="phone" label="Phone">
          <Input type="tel" defaultValue={contact?.phone ?? ""} autoComplete="off" />
        </FormField>
        <FormField name="address" label="Lives in">
          <Input defaultValue={contact?.address ?? ""} maxLength={160} autoComplete="off" />
        </FormField>
        <FormField name="met_where" label="Where you met" hint="For example Market outreach">
          <Input defaultValue={contact?.met_where ?? ""} maxLength={120} autoComplete="off" />
        </FormField>
        <FormField name="met_on" label="On" required>
          <Input type="date" defaultValue={contact?.met_on ?? today} max={today} />
        </FormField>
        {teams ? (
          <FormField name="team" label="Team">
            <Select defaultValue={contact?.department_id ?? ""}>
              <option value="">None</option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
        {followers ? (
          <FormField name="follower" label="Who follows up">
            <Select defaultValue={contact?.follower ?? ""}>
              <option value="">Nobody yet</option>
              {followers.map((f) => (
                <option key={f.user_id} value={f.user_id}>
                  {f.teams ? `${f.name}, ${f.teams}` : f.name}
                </option>
              ))}
            </Select>
          </FormField>
        ) : null}
      </div>
    </>
  );
}
