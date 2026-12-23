"use client";

import { Card } from "@corex/ui/components/card";
import { Input } from "@corex/ui/components/input";
import { useState } from "react";
import type * as React from "react";
import { saveCertificate } from "@/app/(app)/certificates/actions";
import type { FoundMember } from "@/app/(app)/members/actions";
import { ActionForm, FormField, SubmitButton } from "@/components/action-form";
import { CertificatePaper } from "@/components/certificate-paper";
import { MemberPicker } from "@/components/member-picker";
import { type Certificate, type Kind, KINDS, paper } from "@/lib/certificates";

/**
 * What is written on a certificate, with the paper beside it as it will be printed. The
 * full name may differ from the name on the member's card.
 */
export function CertificateForm({
  id,
  kind,
  church,
  number,
  today,
  certificate,
  member = null,
  partner = null,
  by,
  branch,
  code,
  preparer,
  children,
}: {
  id: string;
  kind: Kind;
  church: string;
  number: string;
  today: string;
  /** Null for a new one. */
  certificate: Certificate | null;
  member?: FoundMember | null;
  partner?: FoundMember | null;
  /** Who usually does it. */
  by: string;
  branch?: React.ReactNode;
  code?: React.ReactNode;
  preparer: string | null;
  /** Under the form: signing and cancelling. */
  children?: React.ReactNode;
}) {
  const words = KINDS[kind];
  const [written, setWritten] = useState({
    name: certificate?.name ?? "",
    partner_name: certificate?.partner ?? "",
    parents: certificate?.parents ?? "",
    date: certificate?.held_on ?? (kind === "membership" ? "" : today),
    place: certificate?.place ?? "",
    by: certificate?.done_by ?? by,
  });
  const [chosen, setChosen] = useState({ member, partner });
  const choose = (who: "member" | "partner", found: FoundMember | null) => {
    setChosen((c) => ({ ...c, [who]: found }));
    // The name of the person before does not stay on the paper. A child keeps its own.
    if (found && kind !== "dedication")
      setWritten((w) => ({ ...w, [who === "member" ? "name" : "partner_name"]: "" }));
  };
  const field = (name: keyof typeof written) => ({
    value: written[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setWritten((w) => ({ ...w, [name]: e.target.value })),
    autoComplete: "off",
  });
  const married = kind === "marriage";
  const shown = paper({
    kind,
    name: written.name.trim() || (kind === "dedication" ? "" : (chosen.member?.name ?? "")),
    partner: married ? written.partner_name.trim() || (chosen.partner?.name ?? "") : null,
    parents: written.parents.trim() || null,
    held_on: written.date,
    place: written.place.trim() || null,
    done_by: written.by.trim(),
    signer: null,
    preparer,
  });
  const optional = kind === "membership" ? "Leave empty to use the name above." : undefined;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <Card className="p-5">
        <ActionForm action={saveCertificate} aria-label={words.title}>
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="kind" value={kind} />
          {certificate ? null : <input type="hidden" name="is_new" value="on" />}
          <MemberPicker
            name="member"
            label={words.member}
            initial={chosen.member}
            onChoose={(m) => choose("member", m)}
          />
          <FormField
            name="name"
            label={
              kind === "dedication" ? "Name of the child" : married ? "His full name" : "Full name"
            }
            required={kind === "dedication"}
            hint={
              kind === "dedication"
                ? undefined
                : (optional ??
                  "Leave empty to use the name above. For somebody who is no member, only write it here.")
            }
          >
            <Input {...field("name")} maxLength={120} />
          </FormField>
          {married ? (
            <>
              <MemberPicker
                name="partner"
                label="Wife"
                initial={chosen.partner}
                onChoose={(m) => choose("partner", m)}
              />
              <FormField
                name="partner_name"
                label="Her full name"
                hint="The same: only when it is another name, or she is no member."
              >
                <Input {...field("partner_name")} maxLength={120} />
              </FormField>
            </>
          ) : null}
          {kind === "dedication" ? (
            <FormField name="parents" label="Parents" hint="For example Moses and Comfort Dennis">
              <Input {...field("parents")} maxLength={160} />
            </FormField>
          ) : null}
          <FormField name="date" label={words.day} required>
            <Input type="date" max={today} {...field("date")} />
          </FormField>
          <FormField name="place" label="Place">
            <Input {...field("place")} maxLength={120} />
          </FormField>
          <FormField name="by" label={words.by} required>
            <Input {...field("by")} maxLength={120} />
          </FormField>
          {!certificate && !chosen.member && !chosen.partner ? branch : null}
          <SubmitButton className="self-start">
            {certificate ? "Save changes" : "Save"}
          </SubmitButton>
        </ActionForm>
        {children}
      </Card>
      <CertificatePaper church={church} paper={shown} number={number} code={code} />
    </div>
  );
}
