import { todayIso } from "@corex/product/format";
import { rows } from "@corex/product/queries";
import { PageHeader } from "@corex/ui/components/page-header";
import { TabLinks } from "@corex/ui/components/tab-links";
import type { Metadata } from "next";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { BranchField } from "@/components/branch-field";
import { CertificateForm } from "@/components/certificate-form";
import { getBranches } from "@/lib/branches";
import { type Kind, kindOf, KINDS } from "@/lib/certificates";
import { getSettings } from "@/lib/org";
import { OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";

export const metadata: Metadata = { title: "New certificate" };

export default async function NewCertificatePage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; member?: string }>;
}) {
  const { supabase, member: me } = await requireRoles(OFFICE);
  const [params, settings, branches] = await Promise.all([
    searchParams,
    getSettings(),
    getBranches(),
  ]);
  const kind = kindOf(params.kind ?? "");
  const wanted = z.uuid().safeParse(params.member).data;
  const [found, last] = await Promise.all([
    wanted
      ? supabase
          .from("members")
          .select("id, first_name, last_name, number")
          .eq("id", wanted)
          .is("erased_at", null)
          .maybeSingle()
          .then(rows)
      : null,
    // Who did it last time does it most of the time.
    supabase
      .rpc("certificate_list", {})
      .order("created_at", { ascending: false })
      .limit(1)
      .then(rows)
      .then((r) => r.at(0)?.done_by),
  ]);
  const pastor = memberHas(me, ["admin", "pastor"]);
  const query = found ? `&member=${found.id}` : "";
  return (
    <>
      <PageHeader
        title="New certificate"
        description="Every certificate has its own number and is kept in the member's records"
      />
      <TabLinks
        label="Kind of certificate"
        className="mb-6"
        tabs={(Object.keys(KINDS) as Kind[]).map((k) => ({
          href: `/certificates/new?kind=${k}${query}`,
          label: KINDS[k].label,
          active: k === kind,
        }))}
      />
      <CertificateForm
        key={`${kind} ${found?.id ?? ""}`}
        id={randomUUID()}
        kind={kind}
        church={settings.orgName}
        number="The number comes when you save"
        today={todayIso(settings.timezone)}
        certificate={null}
        member={
          found
            ? { id: found.id, name: `${found.first_name} ${found.last_name}`, number: found.number }
            : null
        }
        by={last ?? (pastor ? `Pastor ${me.displayName}` : "")}
        branch={<BranchField branches={branches} />}
        preparer={pastor ? null : me.displayName}
      />
    </>
  );
}
