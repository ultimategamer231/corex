import { personName } from "@corex/product/format";
import { Button, buttonVariants } from "@corex/ui/components/button";
import { CardList, CardListItem } from "@corex/ui/components/card-list";
import { EmptyState } from "@corex/ui/components/empty-state";
import { Initials } from "@corex/ui/components/initials";
import { Input } from "@corex/ui/components/input";
import { Label } from "@corex/ui/components/label";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { Select } from "@corex/ui/components/select";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { cn } from "@corex/ui/lib/utils";
import { Download, Search, UserPlus, Users } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import {
  findStudents,
  LOW_ATTENDANCE,
  mainGuardian,
  owesText,
  STUDENT_STATUSES,
  studentFilters,
} from "@/lib/people";
import { classOptions } from "@/lib/classes";
import { currentTerm } from "@/lib/queries";
import { GRADES_OFFICE, MONEY, REGISTRAR } from "@/lib/roles";
import { memberHas, type Session } from "@/lib/session";

type Props = Session & { params: Record<string, string | undefined> };

/** The High School's student list: search, filters, export; cards on phones. */
export async function StudentList({ supabase, member, params }: Props) {
  const seesMoney = memberHas(member, MONEY);
  // The Finance Admin does not see attendance.
  const seesAttendance = memberHas(member, GRADES_OFFICE);
  const filters = studentFilters(params, seesMoney);
  const page = pageFrom(params.page);
  const [term, list] = await Promise.all([
    currentTerm(supabase),
    findStudents(supabase, filters).range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
  ]);
  if (list.error) throw new Error(list.error.message);
  const classes = term ? await classOptions(supabase, term.academic_year_id) : [];
  const total = list.count ?? 0;
  const students = list.data.map((s) => ({
    id: s.id ?? "",
    number: s.student_number ?? "",
    name: personName({
      first_name: s.first_name ?? "",
      middle_name: s.middle_name,
      last_name: s.last_name ?? "",
    }),
    class: s.class,
    guardian: mainGuardian(s.guardian),
    attendance: s.attendance_rate,
    owes: owesText(s.balances, ", "),
    status: s.status ?? "active",
  }));

  const query = (change: Record<string, string>) => {
    const sp = new URLSearchParams();
    for (const key of ["q", "class", "sex", "balance", "status", "sort"]) {
      const value = change[key] ?? params[key];
      if (value) sp.set(key, value);
    }
    if (change.page) sp.set("page", change.page);
    return sp.toString();
  };
  const filtered = Boolean(
    filters.words.length > 0 ||
    filters.section ||
    filters.sex ||
    filters.balance ||
    (params.status && params.status !== "active"),
  );
  const rate = (value: number | null) => (value === null ? "-" : `${Math.round(value)}%`);
  const low = (value: number | null) => value !== null && value < LOW_ATTENDANCE;

  return (
    <>
      <PageHeader
        title="Students"
        description={`${total.toLocaleString("en-US")} ${total === 1 ? "student" : "students"}${filtered ? " found" : ` in ${classes.length} classes`}`}
        actions={
          <>
            {/* A file, not a page: a plain link. */}
            <a
              href={`/students/export?${query({})}`}
              className={buttonVariants({ variant: "secondary" })}
            >
              <Download aria-hidden="true" />
              Export to Excel
            </a>
            {memberHas(member, REGISTRAR) ? (
              <Link href="/admissions/new" className={buttonVariants({ variant: "accent" })}>
                <UserPlus aria-hidden="true" />
                Admit a student
              </Link>
            ) : null}
          </>
        }
      />
      <form
        className={cn(
          "mb-5 grid grid-cols-2 items-end gap-3 md:grid-cols-3",
          seesMoney
            ? "xl:grid-cols-[minmax(0,2fr)_repeat(4,minmax(0,1fr))_auto]"
            : "xl:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]",
        )}
        role="search"
        aria-label="Find students"
      >
        {params.sort === "class" ? <input type="hidden" name="sort" value="class" /> : null}
        <div className="col-span-2 flex flex-col gap-1.5 md:col-span-3 xl:col-span-1">
          <Label htmlFor="q">Name or student number</Label>
          <Input id="q" name="q" defaultValue={params.q ?? ""} type="search" />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="class">Class</Label>
          <Select id="class" name="class" defaultValue={filters.section ?? ""}>
            <option value="">All classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="sex">Girls or boys</Label>
          <Select id="sex" name="sex" defaultValue={filters.sex ?? ""}>
            <option value="">Girls and boys</option>
            <option value="female">Girls</option>
            <option value="male">Boys</option>
          </Select>
        </div>
        {seesMoney ? (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="balance">Balance</Label>
            <Select id="balance" name="balance" defaultValue={filters.balance ?? ""}>
              <option value="">Any balance</option>
              <option value="owes">Owes fees</option>
              <option value="clear">Paid up</option>
            </Select>
          </div>
        ) : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="status">Status</Label>
          <Select id="status" name="status" defaultValue={filters.status ?? "any"}>
            <option value="any">Any status</option>
            {STUDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s[0]?.toUpperCase() + s.slice(1)}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="secondary" className={cn(seesMoney && "max-md:col-span-2")}>
          <Search aria-hidden="true" />
          Search
        </Button>
      </form>
      {students.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={filtered ? "No students match" : "No students yet"}
          description={
            filtered ? "Try another name, or fewer filters." : "Admitted students appear here."
          }
          action={
            filtered ? (
              <Link href="/students" className={buttonVariants({ variant: "secondary" })}>
                Show all students
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <CardList label="Students">
            {students.map((s) => (
              <CardListItem
                key={s.id}
                title={
                  <Link
                    href={`/students/${s.id}`}
                    className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline"
                  >
                    {s.name}
                  </Link>
                }
                badge={
                  s.status === "active" ? (
                    <span className="text-sm font-semibold text-ink-soft">
                      {s.class ?? "No class"}
                    </span>
                  ) : (
                    <StatusBadge status={s.status} />
                  )
                }
              >
                <span>{s.number}</span>
                {seesAttendance ? (
                  <span className={low(s.attendance) ? "font-semibold text-warning" : undefined}>
                    {rate(s.attendance)} attendance
                  </span>
                ) : null}
                {seesMoney ? (
                  <span className={s.owes ? "font-semibold text-ink" : undefined}>
                    {s.owes ? `Owes ${s.owes}` : "Paid up"}
                  </span>
                ) : null}
              </CardListItem>
            ))}
          </CardList>
          <TableScroll label="Students" className="hidden md:block">
            <Table>
              <thead>
                <tr>
                  {(
                    [
                      ["name", "Student"],
                      ["class", "Class"],
                    ] as const
                  ).map(([sort, label]) => (
                    <Th key={sort} aria-sort={filters.sort === sort ? "ascending" : undefined}>
                      <Link
                        href={`/students?${query({ sort })}`}
                        className="-my-2.5 inline-flex min-h-11 min-w-11 items-center gap-1 underline-offset-4 hover:underline"
                        title={`Sort by ${sort}`}
                      >
                        {label}
                        {filters.sort === sort ? <span aria-hidden="true">↓</span> : null}
                      </Link>
                    </Th>
                  ))}
                  <Th>Guardian</Th>
                  {seesAttendance ? <Th className="text-right">Attendance</Th> : null}
                  {seesMoney ? <Th className="text-right">Balance</Th> : null}
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <Td>
                      <span className="flex items-center gap-3">
                        <Initials name={s.name} />
                        <span className="flex min-w-0 flex-col">
                          <Link
                            href={`/students/${s.id}`}
                            className="-my-2.5 inline-flex min-h-11 items-center py-2.5 font-semibold text-primary hover:underline"
                          >
                            {s.name}
                          </Link>
                          <span className="text-[13px] text-muted">{s.number}</span>
                        </span>
                      </span>
                    </Td>
                    <Td className="whitespace-nowrap">{s.class ?? "-"}</Td>
                    <Td>
                      {s.guardian ? (
                        <span className="flex flex-col">
                          <span>
                            {s.guardian.name}
                            {s.guardian.relationship
                              ? `, ${s.guardian.relationship.toLowerCase()}`
                              : ""}
                          </span>
                          <span className="text-[13px] whitespace-nowrap text-muted">
                            {s.guardian.phone}
                          </span>
                        </span>
                      ) : (
                        "-"
                      )}
                    </Td>
                    {seesAttendance ? (
                      <Td
                        className={cn(
                          "text-right tabular-nums",
                          low(s.attendance) && "font-semibold text-warning",
                        )}
                      >
                        {rate(s.attendance)}
                      </Td>
                    ) : null}
                    {seesMoney ? (
                      <Td className="text-right tabular-nums">
                        {s.owes ? (
                          <span className="font-semibold">{s.owes}</span>
                        ) : (
                          <span className="text-muted">Paid up</span>
                        )}
                      </Td>
                    ) : null}
                    <Td>
                      <StatusBadge status={s.status} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </TableScroll>
          <Pagination
            page={page}
            total={total}
            hrefFor={(p) => `/students?${query({ page: String(p) })}`}
          />
        </div>
      )}
    </>
  );
}
