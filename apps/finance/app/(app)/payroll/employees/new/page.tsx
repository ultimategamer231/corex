import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { Card } from "@/components/card";
import { PageHeader } from "@/components/page-head";
import { getBusiness } from "@/lib/business";
import { payCurrencies } from "@/lib/payroll";
import { requirePayroll } from "@/lib/payroll-access";
import { loadCurrencies } from "@/lib/sale-form";
import { words } from "@/words";
import { createEmployee } from "../../actions";
import { EmployeeFields } from "../../employee-fields";

const W = words.payroll;
export const metadata: Metadata = { title: W.addEmployee };

export default async function NewEmployeePage() {
  if (!(await requirePayroll({ single: true })).change) notFound();
  const [business, used] = await Promise.all([getBusiness(), loadCurrencies()]);
  return (
    <>
      <PageHeader title={W.addEmployee} back={{ href: "/payroll/employees", label: W.employees }} />
      <Card className="max-w-3xl p-4 sm:p-6">
        <ActionForm action={createEmployee} resetOnSuccess={false} aria-label={W.addEmployee}>
          <EmployeeFields currencies={payCurrencies(used, business.main_currency)} />
          <div>
            <SubmitButton>{W.save}</SubmitButton>
          </div>
        </ActionForm>
      </Card>
    </>
  );
}
