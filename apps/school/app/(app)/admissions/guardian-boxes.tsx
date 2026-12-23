"use client";

import { Button } from "@corex/ui/components/button";
import { Panel } from "@corex/ui/components/dashboard";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { Select } from "@corex/ui/components/select";
import { Plus, Trash2 } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { FormField } from "@/components/action-form";
import { type DraftGuardian, MAX_GUARDIANS, RELATIONSHIPS } from "@/lib/admission";
import { findGuardians, type KnownGuardian } from "./actions";

const ORDER = ["Main", "Second", "Third", "Fourth", "Fifth", "Sixth"];

export function RelationshipSelect({ value }: { value?: string }) {
  return (
    <Select defaultValue={value ?? ""}>
      <option value="">Choose</option>
      {RELATIONSHIPS.map((r) => (
        <option key={r}>{r}</option>
      ))}
    </Select>
  );
}

/** The guardians of a new student: new ones, or parents the school already knows. */
export function GuardianStep({ guardians }: { guardians: DraftGuardian[] }) {
  const [list, setList] = useState(() =>
    (guardians.length > 0 ? guardians : [{}]).map((g, i) => ({ key: i, value: g })),
  );
  const add = (value: DraftGuardian) =>
    setList((all) => {
      const key = Math.max(-1, ...all.map((g) => g.key)) + 1;
      return [...all, { key, value }];
    });
  const addKnown = (g: KnownGuardian) => {
    const value: DraftGuardian = {
      id: g.id,
      first_name: g.first_name,
      last_name: g.last_name,
      ...(g.relationship ? { relationship: g.relationship } : {}),
      ...(g.phone ? { phone: g.phone } : {}),
    };
    setList((all) => {
      if (all.some((x) => x.value.id === g.id)) return all;
      const key = Math.max(-1, ...all.map((x) => x.key)) + 1;
      // The parent just found is the main contact.
      return [{ key, value }, ...all].slice(0, MAX_GUARDIANS);
    });
  };
  return (
    <>
      <FindKnown onChoose={addKnown} />
      {list.map(({ key, value }, i) => {
        const at = (field: string) => `g${i}_${field}`;
        const title = `${ORDER[i] ?? ""} guardian`;
        return (
          <Panel
            key={key}
            id={`guardian-${key}`}
            title={title}
            caption={
              i === 0 ? "This person gets the messages and can have a parent sign-in." : undefined
            }
          >
            {value.id ? (
              <>
                <input type="hidden" name={at("id")} value={value.id} />
                {(["first_name", "last_name", "relationship", "phone"] as const).map((f) => (
                  <input key={f} type="hidden" name={at(f)} value={value[f] ?? ""} />
                ))}
                <p>
                  <strong>
                    {value.first_name} {value.last_name}
                  </strong>
                  <br />
                  <span className="text-muted">
                    {[value.relationship, value.phone, "already at the school"]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </p>
              </>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField name={at("first_name")} label="First name" required>
                  <Input defaultValue={value.first_name} autoComplete="off" />
                </FormField>
                <FormField name={at("last_name")} label="Last name" required>
                  <Input defaultValue={value.last_name} autoComplete="off" />
                </FormField>
                <FormField name={at("relationship")} label="Relationship">
                  <RelationshipSelect value={value.relationship} />
                </FormField>
                <FormField name={at("phone")} label="Phone" required={i === 0}>
                  <Input type="tel" defaultValue={value.phone} autoComplete="off" />
                </FormField>
                <FormField
                  name={at("whatsapp")}
                  label="WhatsApp"
                  hint="Leave empty if it is the phone number"
                >
                  <Input type="tel" defaultValue={value.whatsapp} autoComplete="off" />
                </FormField>
                <FormField name={at("email")} label="Email">
                  <Input type="email" defaultValue={value.email} autoComplete="off" />
                </FormField>
              </div>
            )}
            {list.length > 1 ? (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setList((all) => all.filter((g) => g.key !== key))}
                >
                  <Trash2 aria-hidden="true" />
                  Remove<span className="sr-only"> {title.toLowerCase()}</span>
                </Button>
              </div>
            ) : null}
          </Panel>
        );
      })}
      {list.length < MAX_GUARDIANS ? (
        <div>
          <Button variant="secondary" onClick={() => add({})}>
            <Plus aria-hidden="true" />
            Add another guardian
          </Button>
        </div>
      ) : null}
    </>
  );
}

function FindKnown({ onChoose }: { onChoose: (guardian: KnownGuardian) => void }) {
  const id = useId();
  const [text, setText] = useState("");
  const [found, setFound] = useState<KnownGuardian[] | null>(null);
  const [pending, start] = useTransition();
  const search = () =>
    start(async () => {
      setFound(await findGuardians(text));
    });
  return (
    <Panel
      id={`${id}-find`}
      title="Brother or sister at the school?"
      caption="Find the parent instead of typing them again."
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex min-w-48 flex-1 flex-col gap-1.5">
          <Label htmlFor={`${id}-q`}>Name or phone of the parent or child</Label>
          {/* No name: this box is not part of the admission. */}
          <Input
            id={`${id}-q`}
            type="search"
            value={text}
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              search();
            }}
          />
        </div>
        <Button variant="secondary" onClick={search} disabled={pending}>
          {pending ? "Searching..." : "Find"}
        </Button>
      </div>
      <div role="status">
        {found?.length === 0 ? <p className="text-muted">Nobody found with that name.</p> : null}
        {found && found.length > 0 ? (
          <ul className="divide-y divide-border-subtle">
            {found.map((g) => (
              <li key={g.id} className="flex items-center justify-between gap-3 py-2.5">
                <span>
                  <strong>
                    {g.first_name} {g.last_name}
                  </strong>
                  <br />
                  <span className="text-sm text-muted">
                    {g.children
                      .map((c) => `${c.name}${c.class ? `, ${c.class}` : ""}`)
                      .join("; ") || g.phone}
                  </span>
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    onChoose(g);
                    setFound(null);
                    setText("");
                  }}
                >
                  Choose
                  <span className="sr-only">
                    {" "}
                    {g.first_name} {g.last_name}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </Panel>
  );
}
