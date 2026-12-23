import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { Card } from "@corex/ui/components/card";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Input } from "@corex/ui/components/input";
import { PageHeader } from "@corex/ui/components/page-header";
import { Network, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { FormField } from "@/components/action-form";
import { BranchField } from "@/components/branch-field";
import { FormDialog } from "@/components/form-dialog";
import { getBranches } from "@/lib/branches";
import { OFFICE } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { saveDepartment } from "./actions";

export const metadata: Metadata = { title: "Departments" };

export default async function DepartmentsPage() {
  const { supabase, member } = await requireRoles([...OFFICE, "dept_head"]);
  const office = memberHas(member, OFFICE);
  const [branches, all, heads, people] = await Promise.all([
    getBranches(),
    supabase
      .from("departments")
      .select("id, name, meets, branch_id, department_members(count)")
      .eq("active", true)
      .order("name")
      .order("id")
      .then(rows),
    supabase.from("department_heads").select("department_id, user_id").then(rows),
    supabase.from("memberships").select("user_id, display_name").then(rows),
  ]);
  const mine = new Set(
    heads.filter((h) => h.user_id === member.userId).map((h) => h.department_id),
  );
  const list = all.filter(
    (d) => (office || mine.has(d.id)) && (!branches.current || d.branch_id === branches.current.id),
  );
  if (!office && list.length === 1 && list[0]) redirect(`/departments/${list[0].id}`);
  const ledBy = (id: string) =>
    heads
      .filter((h) => h.department_id === id)
      .map((h) => people.find((p) => p.user_id === h.user_id)?.display_name)
      .filter(Boolean)
      .join(", ");
  return (
    <>
      <PageHeader
        title={office ? "Departments" : "My departments"}
        description="Choir, ushers, youth: who belongs where, and who leads."
        actions={
          office ? (
            <FormDialog
              trigger={
                <>
                  <Plus aria-hidden="true" />
                  Add a department
                </>
              }
              variant="accent"
              title="Add a department"
              description="You can add its members and its head afterwards."
              action={saveDepartment}
            >
              <input type="hidden" name="id" value={randomUUID()} />
              <FormField name="name" label="Name" required>
                <Input maxLength={60} autoComplete="off" />
              </FormField>
              <FormField name="meets" label="When it meets" hint="For example Thursdays, 5:00 pm.">
                <Input maxLength={80} autoComplete="off" />
              </FormField>
              <BranchField branches={branches} />
            </FormDialog>
          ) : undefined
        }
      />
      {list.length === 0 ? (
        <EmptyState
          icon={<Network />}
          title={office ? "No departments yet" : "You do not lead a department yet"}
          description={
            office
              ? "Add the choir, the ushers or the youth to begin."
              : "The secretary or the pastor can put you in charge of one."
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((d) => {
            const count = (d.department_members as unknown as { count: number }[])[0]?.count ?? 0;
            const head = ledBy(d.id);
            return (
              <li key={d.id}>
                <Card className="relative h-full gap-1 p-5 transition-colors duration-150 hover:border-primary">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-bold">
                      <Link
                        href={`/departments/${d.id}`}
                        className="inline-flex min-h-11 min-w-11 items-center after:absolute after:inset-0 after:rounded-2xl"
                      >
                        {d.name}
                      </Link>
                    </h2>
                    <Badge variant="brand">{count === 1 ? "1 member" : `${count} members`}</Badge>
                  </div>
                  <p className="text-[15px] text-ink-soft">
                    {head ? `Led by ${head}` : "Nobody leads it yet"}
                  </p>
                  {d.meets ? <p className="text-sm text-muted">{d.meets}</p> : null}
                  {branches.several && !branches.current ? (
                    <p className="text-sm text-muted">
                      {branches.all.find((b) => b.id === d.branch_id)?.name}
                    </p>
                  ) : null}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
