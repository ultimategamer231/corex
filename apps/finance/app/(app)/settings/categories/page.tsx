import { Input } from "@corex/ui/components/input";
import { Select } from "@corex/ui/components/select";
import type { Metadata } from "next";
import { ConfirmAction, FormField } from "@/components/action-form";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { DialogForm } from "@/components/settings/dialog-form";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { loadCategories } from "@/lib/finance";
import { pageFrom, pageOf } from "@/lib/pages";
import { pageHref } from "@/lib/read-page";
import { MANAGER } from "@/lib/roles";
import { requireRoles } from "@/lib/session";
import { words } from "@/words";
import { addCategory, setCategoryActive } from "../actions";

const W = words.setup;
const C = W.categories;
export const metadata: Metadata = { title: C.title };

type Props = { searchParams: Promise<{ page?: string }> };

export default async function CategoriesPage({ searchParams }: Props) {
  const { supabase } = await requireRoles(MANAGER);
  const page = pageFrom((await searchParams).page);
  const categories = await loadCategories(supabase);
  return (
    <>
      <PageHeader
        title={C.title}
        description={C.about}
        back={{ href: "/settings", label: W.back }}
        actions={
          <DialogForm action={addCategory} button={C.add} look="accent" title={C.add} save={C.add}>
            <FormField name="name" label={C.name} required>
              <Input maxLength={80} />
            </FormField>
            <FormField name="type" label={C.type} required>
              <Select defaultValue="">
                <option value="">{C.errors.type}</option>
                <option value="income">{C.types.income}</option>
                <option value="cost">{C.types.cost}</option>
              </Select>
            </FormField>
          </DialogForm>
        }
      />
      <TableScroll
        className="max-w-3xl"
        label={C.title}
        foot={
          <Pages
            label={C.title}
            page={page}
            total={categories.length}
            hrefFor={pageHref("/settings/categories", {})}
          />
        }
      >
        <Table>
          <thead>
            <tr>
              <Th>{C.name}</Th>
              <Th>{C.type}</Th>
              <Th>
                <span className="sr-only">{words.menu.more}</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {pageOf(categories, page).map((c) => (
              <tr key={c.id}>
                <Td className="font-semibold">
                  <span className="mr-2">{c.name}</span>
                  {c.active ? null : <State look="quiet">{C.hidden}</State>}
                </Td>
                <Td>{C.types[c.type]}</Td>
                <Td className="text-right">
                  <ConfirmAction
                    action={setCategoryActive}
                    fields={{ id: c.id, active: c.active ? "false" : "true" }}
                    triggerLabel={
                      <>
                        {c.active ? C.hide : C.show}
                        <span className="sr-only">: {c.name}</span>
                      </>
                    }
                    title={c.active ? C.hideAsk(c.name) : C.showAsk(c.name)}
                    description={c.active ? C.hideAbout : C.showAbout}
                    confirmLabel={c.active ? C.hide : C.show}
                    variant={c.active ? "danger" : "primary"}
                  />
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableScroll>
    </>
  );
}
