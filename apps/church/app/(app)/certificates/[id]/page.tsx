import { whatsappNumber } from "@corex/core/phone";
import { appAddress } from "@corex/product/address";
import { ConfirmAction } from "@corex/product/components/confirm-action";
import { QrCode } from "@corex/product/components/qr-code";
import { date, todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { buttonVariants } from "@corex/ui/components/button";
import { Card } from "@corex/ui/components/card";
import { PageHeader } from "@corex/ui/components/page-header";
import { Clock, MessageCircle, PenLine, Printer } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CertificateForm } from "@/components/certificate-form";
import { CertificatePaper } from "@/components/certificate-paper";
import { demoInstance } from "@/lib/demo";
import { type Certificate, checkLink, kindOf, KINDS, paper, stateOf } from "@/lib/certificates";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { cancelCertificate, signCertificate } from "../actions";

export const metadata: Metadata = { title: "Certificate" };

export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { supabase, member: me } = await requireRoles(OFFICE);
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const [settings, address, c] = await Promise.all([
    getSettings(),
    appAddress(),
    supabase
      .rpc("certificate_list", { p_id: id })
      .then(rows)
      .then((r) => r.at(0) as Certificate | undefined),
  ]);
  if (!c) notFound();
  const people = [c.member_id, c.partner_id].filter((p) => p !== null);
  const members =
    people.length === 0
      ? []
      : rows(
          await supabase
            .from("members")
            .select("id, first_name, last_name, number, phone, erased_at")
            .in("id", people),
        ).filter((m) => m.erased_at === null);
  const person = (which: string | null) => {
    const m = members.find((x) => x.id === which);
    return m ? { id: m.id, name: `${m.first_name} ${m.last_name}`, number: m.number } : null;
  };
  const kind = kindOf(c.kind);
  const state = stateOf(c.status);
  const pastor = memberHas(me, ["admin", "pastor"]);
  const link = checkLink(address, c.code);
  const phone = members.find((m) => m.phone)?.phone;
  const cancel =
    c.status === "cancelled" || (c.status === "signed" && !pastor) ? null : (
      <ConfirmAction
        action={cancelCertificate}
        fields={{ certificate: id }}
        triggerLabel="Cancel this certificate"
        title={`Cancel ${c.number}?`}
        description="It stays on record with your reason, and its QR code says it is not valid. For a mistake, make a new one after this."
        reasonLabel="Why"
        confirmLabel="Cancel the certificate"
      />
    );
  const qr = <QrCode text={link} label="QR code to check the certificate" className="size-20" />;
  return (
    <>
      <PageHeader
        title={KINDS[kind].title}
        description={c.number}
        actions={
          c.status === "signed" ? (
            <>
              {phone && !demoInstance() ? (
                <a
                  href={`https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(
                    `${KINDS[kind].title} from ${c.church ?? settings.orgName}: ${link}`,
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: "secondary" })}
                >
                  <MessageCircle aria-hidden="true" />
                  Send to phone
                </a>
              ) : null}
              <a
                href={`/certificates/${id}/pdf`}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ variant: "accent" })}
              >
                <Printer aria-hidden="true" />
                Print or save PDF
              </a>
            </>
          ) : null
        }
      />
      {c.status === "waiting" ? (
        <CertificateForm
          id={id}
          kind={kind}
          church={settings.orgName}
          number={c.number}
          today={todayIso(settings.timezone)}
          certificate={c}
          member={person(c.member_id)}
          partner={person(c.partner_id)}
          by={c.done_by}
          preparer={c.preparer}
          code={qr}
        >
          <div className="mt-5 flex flex-col items-start gap-4 border-t border-border-subtle pt-5">
            {pastor ? (
              <>
                <p className="text-[15px] text-ink-soft">
                  Save changes first. After signing, nothing on it can change.
                </p>
                <ConfirmAction
                  action={signCertificate}
                  fields={{ certificate: id, version: String(c.version) }}
                  triggerLabel={
                    <>
                      <PenLine aria-hidden="true" />
                      Sign it
                    </>
                  }
                  triggerVariant="accent"
                  triggerSize="md"
                  title={`Sign the certificate of ${paper(c).name}?`}
                  description={`It then says: ${paper(c).sentence} Nothing on it can change afterwards.`}
                  confirmLabel="Sign"
                  variant="primary"
                />
              </>
            ) : (
              <Badge variant="warning">
                <Clock aria-hidden="true" className="size-4" />
                {state.label}
              </Badge>
            )}
            {cancel}
          </div>
        </CertificateForm>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[22rem_minmax(0,1fr)]">
          <Card className="flex flex-col items-start gap-4 p-5">
            <Badge variant={state.tone}>{state.label}</Badge>
            <dl className="flex w-full flex-col gap-3 text-[15px]">
              {[
                ["Signed", c.signed_at ? `${date(c.signed_at)}, ${c.signer ?? ""}` : null],
                ["Prepared by", c.preparer],
                [
                  "Cancelled",
                  c.cancelled_at ? `${date(c.cancelled_at)}, ${c.cancelled_by ?? ""}` : null,
                ],
                ["Why", c.reason],
              ].map(([label, value]) =>
                value ? (
                  <div key={label}>
                    <dt className="text-sm text-muted">{label}</dt>
                    <dd className="font-semibold break-words">{value}</dd>
                  </div>
                ) : null,
              )}
            </dl>
            {members.map((m) => (
              <Link
                key={m.id}
                href={`/members/${m.id}`}
                className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
              >
                {m.first_name} {m.last_name}, {m.number}
              </Link>
            ))}
            {c.status === "signed" ? (
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4"
              >
                What the QR code shows
              </a>
            ) : null}
            {c.status === "cancelled" ? (
              <Link
                href={`/certificates/new?kind=${kind}${c.member_id ? `&member=${c.member_id}` : ""}`}
                className={buttonVariants({ variant: "secondary" })}
              >
                Make a new one
              </Link>
            ) : null}
            {cancel}
          </Card>
          <CertificatePaper
            church={c.church ?? settings.orgName}
            paper={paper(c)}
            number={c.status === "cancelled" ? `${c.number}, cancelled` : c.number}
            code={c.status === "signed" ? qr : null}
          />
        </div>
      )}
    </>
  );
}
