import { buttonVariants } from "@corex/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-head";
import { Pages } from "@/components/pages";
import { PartNote } from "@/components/part-note";
import { PayrollTabs } from "@/components/payroll/tabs";
import { NothingYet } from "@/components/selling/list";
import { State } from "@/components/state";
import { Table, TableScroll, Td, Th } from "@/components/table";
import { getShow } from "@/lib/business";
import { pageFrom } from "@/lib/pages";
import { pageHref, readPage } from "@/lib/read-page";
import { requirePayroll } from "@/lib/payroll-access";
import { words } from "@/words";

const W = words.payroll;
export const metadata: Metadata = { title: W.employees };

type Props = { searchParams: Promise<{ page?: string }> };

export default async function EmployeesPage({ searchParams }: Props) {
  const access = await requirePayroll({ single: true });
  const { supabase, change, only } = access;
  const [show, params] = await Promise.all([getShow(), searchParams]);
  const employees = await readPage(pageFrom(params.page), (from, to) =>
    supabase
      .from("employees")
      .select(
        "id, first_name, last_name, employee_number, position, base_salary_minor, currency, status",
        { count: "exact" },
      )
      .order("status")
      .order("employee_number")
      .order("id")
      .range(from, to),
  );
  const add = change ? (
    <Link href="/payroll/employees/new" className={buttonVariants({ variant: "accent" })}>
      {W.addEmployee}
    </Link>
  ) : null;
  return (
    <>
      <PageHeader
        title={W.employees}
        description={W.employeesAbout}
        actions={employees.total > 0 ? add : null}
      />
      <PayrollTabs here="/payroll/employees" access={access} />
      {only ? <PartNote part="payroll" /> : null}
      {employees.total === 0 ? (
        <NothingYet title={W.noEmployees} about={W.noEmployeesAbout}>
          {add}
        </NothingYet>
      ) : (
        <TableScroll
          label={W.employees}
          foot={
            <Pages
              label={W.employees}
              page={employees.page}
              total={employees.total}
              hrefFor={pageHref("/payroll/employees", {})}
            />
          }
        >
          <Table>
            <thead>
              <tr>
                <Th>{W.employee}</Th>
                <Th className="@max-2xl:hidden">{W.position}</Th>
                <Th className="@max-xl:hidden">{W.state}</Th>
                <Th numeric>{W.salary}</Th>
              </tr>
            </thead>
            <tbody>
              {employees.list.map((e) => {
                const active = e.status === "active";
                return (
                  <tr key={e.id}>
                    <Td className="py-1">
                      <Link
                        className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-[3px] hover:decoration-2"
                        href={`/payroll/employees/${e.id}`}
                      >
                        {e.first_name} {e.last_name}
                      </Link>
                      <span className="block text-sm text-muted">{e.employee_number}</span>
                    </Td>
                    <Td className="@max-2xl:hidden">{e.position}</Td>
                    <Td className="@max-xl:hidden">
                      <State look={active ? "done" : "quiet"}>
                        {active ? W.active : W.inactive}
                      </State>
                    </Td>
                    <Td numeric>{show.money(e.base_salary_minor, e.currency)}</Td>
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
