import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import { Textarea } from "@corex/ui/components/textarea";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormField } from "@/components/action-form";
import { options } from "@/components/money/options";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { NothingYet } from "@/components/selling/list";
import { DemoNote } from "@/components/settings/demo-note";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { type Branch, loadBranches } from "@/lib/labels";
import { pageFrom, pageOf } from "@/lib/pages";
import { requirePartPage } from "@/lib/part-page";
import { pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { memberHas } from "@/lib/session";
import { words } from "@/words";
import { saveBranch } from "./actions";

const W = words.branches;
export const metadata: Metadata = { title: W.title };
type Props = { searchParams: Promise<{ page?: string }> };

/** Shops, offices and departments (F17). A department stands under the branch it is part of. */
export default async function BranchesPage({ searchParams }: Props) {
  const { supabase, member, only } = await requirePartPage("branches");
  if (!memberHas(member, MANAGER)) notFound();
  const [all, { page: asked }] = await Promise.all([loadBranches(supabase), searchParams]);
  const page = pageFrom(asked);
  const parents = all.filter((b) => b.kind === "branch");
  const list = [
    ...parents.flatMap((b) => [b, ...all.filter((d) => d.parent_id === b.id)]),
    ...all.filter((d) => d.kind === "department" && d.parent_id === null),
  ];
  const add = (
    <DialogForm action={saveBranch} button={W.add} look="accent" title={W.addTitle}>
      <Fields parents={parents.filter((p) => p.active)} />
    </DialogForm>
  );
  return (
    <>
      <PageHeader
        title={W.title}
        description={W.about}
        back={{ href: "/settings", label: words.setup.back }}
        actions={only || list.length === 0 ? null : add}
      />
      <DemoNote />
      {only ? <PartNote part="branches" /> : null}
      {list.length === 0 ? (
        <NothingYet title={W.none} about={W.noneAbout}>
          {only ? null : add}
        </NothingYet>
      ) : (
        <TableScroll
          label={W.title}
          foot={
            <Pages
              label={W.title}
              page={page}
              total={list.length}
              hrefFor={pageHref("/settings/branches", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.name}</Th>
                <Th className="@max-lg:hidden">{W.kind}</Th>
                <Th className="@max-xl:hidden">{W.active}</Th>
                <Th>
                  <span className="sr-only">{words.menu.more}</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {pageOf(list, page).map((b) => {
                const parent = parents.find((p) => p.id === b.parent_id);
                return (
                  <tr key={b.id}>
                    <Td className={parent ? "pl-9! sm:pl-12!" : undefined}>
                      <span className="font-semibold break-words">{b.name}</span>
                      {parent ? (
                        <span className="sr-only">{`, ${W.parent} ${parent.name}`}</span>
                      ) : null}
                      {b.note ? <span className="block text-sm text-muted">{b.note}</span> : null}
                      {b.active ? null : (
                        <span className="block text-sm text-muted @xl:hidden">{W.notInUse}</span>
                      )}
                    </Td>
                    <Td className="@max-lg:hidden">
                      {b.kind === "branch" ? W.kinds.branch : W.kinds.department}
                    </Td>
                    <Td className="@max-xl:hidden">
                      <State look={b.active ? "done" : "quiet"}>
                        {b.active ? W.active : W.notInUse}
                      </State>
                    </Td>
                    <Td className="text-right">
                      {only ? null : (
                        <DialogForm
                          action={saveBranch}
                          button={W.edit}
                          named={b.name}
                          small
                          title={W.editTitle}
                        >
                          <Fields
                            branch={b}
                            parents={parents.filter(
                              (p) => p.id !== b.id && (p.active || p.id === b.parent_id),
                            )}
                          />
                        </DialogForm>
                      )}
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </TableScroll>
      )}
    </>
  );
}

function Fields({ branch, parents }: { branch?: Branch; parents: Branch[] }) {
  return (
    <>
      <input type="hidden" name="id" value={branch?.id ?? crypto.randomUUID()} />
      <FormField name="name" label={W.name} required>
        <Input maxLength={80} autoComplete="off" defaultValue={branch?.name} />
      </FormField>
      <FormField name="kind" label={W.kind} required>
        <Select defaultValue={branch?.kind ?? "branch"}>
          <option value="branch">{W.kinds.branch}</option>
          <option value="department">{W.kinds.department}</option>
        </Select>
      </FormField>
      <FormField name="parent" label={W.parent} hint={W.parentHint}>
        <Select defaultValue={branch?.parent_id ?? ""}>
          <option value="">{W.noParent}</option>
          {options(parents)}
        </Select>
      </FormField>
      <FormField name="note" label={W.note}>
        <Textarea rows={2} maxLength={500} defaultValue={branch?.note ?? ""} />
      </FormField>
      {branch ? (
        <div>
          <input type="hidden" name="asked" value="yes" />
          <label className="flex min-h-11 items-center gap-3 font-medium">
            <input
              type="checkbox"
              name="active"
              defaultChecked={branch.active}
              className="size-5 accent-primary"
            />
            {W.active}
          </label>
          <p className="text-sm text-muted">{W.activeAbout}</p>
        </div>
      ) : null}
    </>
  );
}
