import { formatDateTime } from "@corex/core/dates";
import { money, personName } from "@corex/product/format";
import { isUuid } from "@corex/product/ids";
import { rows } from "@corex/product/queries";
import { Badge } from "@corex/ui/components/badge";
import { Panel } from "@corex/ui/components/dashboard";
import { EmptyState } from "@corex/ui/components/empty-state";
import { PageHeader } from "@corex/ui/components/page-header";
import { PAGE_SIZE, Pagination, pageFrom } from "@corex/ui/components/pagination";
import { Table, TableScroll, Td, Th } from "@corex/ui/components/table";
import { ShoppingBag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, SubmitButton } from "@/components/action-form";
import { ChosenPatient, PatientPicker } from "@/components/patient-picker";
import { SellForm } from "@/components/sell-form";
import { requireFeature } from "@/lib/feature-state";
import { getSettings } from "@/lib/org";
import { loadPatient } from "@/lib/patients";
import { BILL_VIEW, BILLING } from "@/lib/roles";
import { memberHas, requireRoles } from "@/lib/session";
import { setGiven } from "./actions";

export const metadata: Metadata = { title: "Product sales" };

type Props = { searchParams: Promise<{ patient?: string; q?: string; page?: string }> };

/** Products such as glasses, crutches and belts: sold with or without a visit. */
export default async function ProductsPage({ searchParams }: Props) {
  const { supabase, member } = await requireRoles(BILL_VIEW);
  await requireFeature("product_sales");
  const cashier = memberHas(member, BILLING);
  const { timezone } = await getSettings();
  const params = await searchParams;
  const page = pageFrom(params.page);
  const [result, products, patient] = await Promise.all([
    supabase
      .from("charges")
      .select(
        "id, description, quantity, unit_price_minor, currency, created_at, done_at, invoice_id, invoices(number, status), patients(patient_number, first_name, middle_name, last_name)",
        { count: "exact" },
      )
      .eq("source", "product")
      .is("cancelled_at", null)
      .order("created_at", { ascending: false })
      .order("id")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
    supabase
      .from("services")
      .select("id, name, price_minor, currency")
      .eq("active", true)
      .eq("kind", "product")
      .order("name")
      .then(rows),
    cashier && isUuid(params.patient) ? loadPatient(supabase, params.patient) : null,
  ]);
  const sales = rows(result);
  return (
    <>
      <PageHeader
        title="Product sales"
        description="Sold with or without a visit. Give the product after the payment."
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,1fr)]">
        <div className="order-2 min-w-0 xl:order-1">
          {sales.length === 0 ? (
            <EmptyState
              icon={<ShoppingBag />}
              title="Nothing sold yet"
              description="Sales appear here with their bill."
            />
          ) : (
            <div className="flex flex-col gap-4">
              <TableScroll label="Product sales">
                <Table>
                  <thead>
                    <tr>
                      <Th>Product</Th>
                      <Th>Patient</Th>
                      <Th className="text-right">Amount</Th>
                      <Th>Bill</Th>
                      <Th>Given</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {sales.map((s) => {
                      const paid = s.invoices?.status === "paid";
                      return (
                        <tr key={s.id}>
                          <Td>
                            <p className="font-semibold">
                              {s.quantity > 1 ? `${s.quantity} times ` : ""}
                              {s.description}
                            </p>
                            <p className="text-sm whitespace-nowrap text-muted">
                              {formatDateTime(s.created_at, timezone)}
                            </p>
                          </Td>
                          <Td>
                            {s.patients ? personName(s.patients) : "Patient"}
                            <p className="text-sm whitespace-nowrap text-muted">
                              {s.patients?.patient_number}
                            </p>
                          </Td>
                          <Td className="text-right whitespace-nowrap">
                            {money(Number(s.unit_price_minor) * s.quantity, s.currency)}
                          </Td>
                          <Td className="whitespace-nowrap">
                            {s.invoice_id ? (
                              <Link
                                className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline"
                                href={`/billing/${s.invoice_id}`}
                              >
                                No. {s.invoices?.number}
                              </Link>
                            ) : (
                              "Not billed yet"
                            )}
                            {paid ? null : (
                              <Badge variant="warning" className="ml-2">
                                Not paid
                              </Badge>
                            )}
                          </Td>
                          <Td className="whitespace-nowrap">
                            {s.done_at ? (
                              <Badge variant="brand">Given</Badge>
                            ) : cashier && paid ? (
                              <ActionForm action={setGiven}>
                                <input type="hidden" name="id" value={s.id} />
                                <input type="hidden" name="done" value="true" />
                                <SubmitButton variant="primary" size="sm">
                                  Mark as given
                                  <span className="sr-only">
                                    {" "}
                                    {s.description} to{" "}
                                    {s.patients ? personName(s.patients) : "the patient"}
                                  </span>
                                </SubmitButton>
                              </ActionForm>
                            ) : (
                              <Badge>Not yet</Badge>
                            )}
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </TableScroll>
              <Pagination
                page={page}
                total={result.count ?? 0}
                hrefFor={(n) => `/products?page=${n}`}
              />
            </div>
          )}
        </div>
        {cashier ? (
          <Panel title="Sell a product" id="sell" className="order-1 scroll-mt-24 xl:order-2">
            {products.length === 0 ? (
              <p className="text-muted">
                No products in the price list. Ask the Admin to add them in Settings.
              </p>
            ) : patient ? (
              <>
                <ChosenPatient
                  name={personName(patient)}
                  number={patient.patient_number}
                  changeHref="/products"
                />
                <SellForm
                  key={patient.id}
                  patientId={patient.id}
                  products={products.map((p) => ({
                    id: p.id,
                    name: p.name,
                    price: Number(p.price_minor),
                    currency: p.currency,
                  }))}
                />
              </>
            ) : (
              <PatientPicker
                db={supabase}
                basePath="/products"
                q={params.q}
                timezone={timezone}
                canRegister={false}
                compact
                anchor="sell"
              />
            )}
          </Panel>
        ) : null}
      </div>
    </>
  );
}
