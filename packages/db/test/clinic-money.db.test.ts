// Hospital & Clinic Management, money (docs/clinic-plan.md, H3): CLN-20 paid and not done,
// CLN-29 currencies apart, CLN-30 refunds with two people, CLN-32 discounts by the Admin,
// CLN-33 one payment in several ways.
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setBoughtFeatures } from "../src/clinic-features.ts";
import { migrateSchema } from "../src/migrations.ts";
import {
  asUser,
  createTestUser,
  deleteTestUsers,
  dropSchemas,
  localKeys,
  testDb,
  testEmail,
  uniqueSchema,
} from "./helpers.ts";

const sql = testDb();
const keys = localKeys();
const s = uniqueSchema("clinicmoney");
const ROLES = {
  admin: ["admin"],
  // Works at the desk too, so this Admin may not decide about their own work.
  owner: ["admin", "cashier"],
  doctor: ["clinician"],
  nurse: ["nurse"],
  receptionist: ["receptionist"],
  cashier: ["cashier"],
} as const;
type Person = keyof typeof ROLES;
const users = {} as Record<Person, string>;
const price: Record<string, string> = {};

const as = <T extends object>(who: Person, query: string, params: unknown[] = []) =>
  asUser(sql, users[who], (tx) => tx.unsafe<T[]>(query, params as never[])).then((r) => [...r]);
async function call(who: Person, name: string, ...params: unknown[]): Promise<string> {
  const places = params.map((_, i) => `$${i + 1}`).join(", ");
  const [row] = await as<{ v: string }>(who, `select ${s}.${name}(${places}) as v`, params);
  return row?.v ?? "";
}
async function newPatient(first: string): Promise<string> {
  const id = randomUUID();
  await as(
    "receptionist",
    `insert into ${s}.patients (id, patient_number, first_name, last_name) values ($1, '', $2, 'Test')`,
    [id, first],
  );
  return id;
}
/** An open visit with these services ordered. */
async function visit(first: string, ...codes: string[]) {
  const patient = await newPatient(first);
  const entry = await call("receptionist", "add_walk_in", patient, false);
  const encounter = await call("doctor", "start_encounter", entry);
  const charges: string[] = [];
  for (const code of codes)
    charges.push(await call("doctor", "order_service", encounter, price[code], 1));
  return { patient, encounter, charges };
}
const bill = (charges: string[]) => call("cashier", "bill_charges", charges);
const pay = (
  invoice: string,
  parts: { method: string; amount_minor: number; reference?: string }[],
  who: Person = "cashier",
  id = randomUUID() as string,
) =>
  as<{ receipt_id: string; receipt_number: string; invoice_status: string }>(
    who,
    `select * from ${s}.take_payment($1, $2, 'USD', $3::text::jsonb)`,
    [id, invoice, JSON.stringify(parts)],
  ).then((r) => ({ ...r[0], id }));
async function balance(invoice: string) {
  const [row] = await as<{ total_minor: string; paid_minor: string; status: string }>(
    "cashier",
    `select b.total_minor, b.paid_minor, i.status from ${s}.invoice_balances b
     join ${s}.invoices i on i.id = b.invoice_id where i.id = $1`,
    [invoice],
  );
  return [Number(row?.total_minor), Number(row?.paid_minor), row?.status];
}
async function lineOf(charge: string): Promise<string> {
  const [row] = await as<{ invoice_line_id: string }>(
    "cashier",
    `select invoice_line_id from ${s}.charges where id = $1`,
    [charge],
  );
  return row?.invoice_line_id ?? "";
}
const states = async (encounter: string) =>
  (
    await as<{ state: string }>("nurse", `select state from ${s}.visit_services($1)`, [encounter])
  ).map((r) => r.state);

beforeAll(async () => {
  await migrateSchema(sql, s, "clinic");
  await sql.unsafe(`insert into ${s}.settings (org_name) values ('Test Hospital')`);
  await setBoughtFeatures(sql, s, { add: "all" });
  for (const [who, roles] of Object.entries(ROLES) as [Person, readonly string[]][]) {
    users[who] = await createTestUser(keys, testEmail(`money-${who}`), "Test@2026pass");
    for (const role of roles)
      await sql.unsafe(
        `insert into ${s}.memberships (user_id, role, display_name) values ($1, $2, $3)`,
        [users[who], role, who],
      );
  }
  const list = await sql.unsafe<{ id: string; code: string }[]>(
    `insert into ${s}.services (name, code, price_minor, currency, kind) values
       ('X-ray', 'XRAY', 1500, 'USD', 'service'), ('Dressing', 'DRESS', 500, 'USD', 'service'),
       ('Injection', 'INJ', 50000, 'LRD', 'service'), ('Back belt', 'BELT', 1200, 'USD', 'product'),
       ('Crutches', 'CRUT', 300000, 'LRD', 'product') returning id, code`,
  );
  for (const x of list) price[x.code] = x.id;
});

afterAll(async () => {
  await dropSchemas(sql, s);
  await deleteTestUsers(keys, ...Object.values(users));
  await sql.end();
});

describe("ordering in a visit (CLN-20)", () => {
  it("follows a service from the order to done", async () => {
    const v = await visit("Hawa", "DRESS");
    const [charge = ""] = v.charges;
    expect(await states(v.encounter)).toEqual(["to_pay"]);
    const invoice = await bill(v.charges);
    expect(await states(v.encounter)).toEqual(["to_pay"]);
    await pay(invoice, [{ method: "cash", amount_minor: 500 }]);
    expect(await states(v.encounter)).toEqual(["paid"]);
    await expect(call("doctor", "close_encounter", v.encounter)).rejects.toThrow(
      /Paid and not done yet: Dressing/,
    );
    await expect(call("receptionist", "set_charge_done", charge, true)).rejects.toThrow(
      /Only a doctor or nurse/,
    );
    await call("nurse", "set_charge_done", charge, true);
    expect(await states(v.encounter)).toEqual(["done"]);
    await call("doctor", "close_encounter", v.encounter);
    await expect(call("doctor", "order_service", v.encounter, price.DRESS, 1)).rejects.toThrow(
      /visit is closed/,
    );
  });

  it("closes anyway when the doctor says so", async () => {
    const v = await visit("Boima", "XRAY");
    await pay(await bill(v.charges), [{ method: "cash", amount_minor: 1500 }]);
    await call("doctor", "close_encounter", v.encounter, true);
    const [row] = await as<{ status: string }>(
      "doctor",
      `select status from ${s}.encounters where id = $1`,
      [v.encounter],
    );
    expect(row?.status).toBe("closed");
  });

  it("keeps the order on the bill, and offers what was not done first for a refund", async () => {
    const v = await visit("Korto", "DRESS", "XRAY", "DRESS", "XRAY", "DRESS");
    const invoice = await bill(v.charges);
    const lines = await Promise.all(v.charges.map(lineOf));
    const listed = async () =>
      (
        await as<{ line_id: string }>("cashier", `select * from ${s}.refundable_lines($1)`, [
          invoice,
        ])
      ).map((r) => r.line_id);
    expect(await listed()).toEqual(lines);
    await call("nurse", "set_charge_done", v.charges[0], true);
    expect(await listed()).toEqual([...lines.slice(1), lines[0]]);
  });

  it("shows nothing to somebody who does not treat the patient", async () => {
    const v = await visit("Decontee", "DRESS");
    for (const who of ["receptionist", "cashier", "admin"] as const)
      expect(
        await as(who, `select * from ${s}.visit_services($1)`, [v.encounter]),
        who,
      ).toHaveLength(0);
    await expect(
      call("receptionist", "order_service", v.encounter, price.DRESS, 1),
    ).rejects.toThrow(/Only a doctor or nurse/);
  });

  it("takes an order back only before it is billed or done", async () => {
    const v = await visit("Teta", "DRESS", "XRAY", "DRESS");
    const [first = "", second = "", third = ""] = v.charges;
    await call("doctor", "cancel_charge", first, "Not needed");
    await call("nurse", "set_charge_done", second, true);
    await expect(call("doctor", "cancel_charge", second, "Oops")).rejects.toThrow(/was done/);
    await bill([third]);
    await expect(call("cashier", "cancel_charge", third, "Oops")).rejects.toThrow(/on a bill/);
    await expect(bill([first])).rejects.toThrow(/already on a bill/);
  });
});

describe("one payment in several ways (CLN-33, CLN-29)", () => {
  it("is saved whole with one receipt, and once when sent twice", async () => {
    const v = await visit("Musu", "XRAY");
    const invoice = await bill(v.charges);
    const parts = [
      { method: "cash", amount_minor: 1000 },
      { method: "mobile_money", amount_minor: 500, reference: "OM-48213340" },
    ];
    const first = await pay(invoice, parts);
    expect(first.invoice_status).toBe("paid");
    const again = await pay(invoice, parts, "cashier", first.id);
    expect(again.receipt_number).toBe(first.receipt_number);
    await expect(
      pay(invoice, [{ method: "cash", amount_minor: 1400 }], "cashier", first.id),
    ).rejects.toThrow(/different payment/);
    const rows = await as<{ method: string; amount_minor: string }>(
      "cashier",
      `select method, amount_minor from ${s}.payments where invoice_id = $1 order by amount_minor`,
      [invoice],
    );
    expect(rows.map((r) => [r.method, Number(r.amount_minor)])).toEqual([
      ["mobile_money", 500],
      ["cash", 1000],
    ]);
    const receipts = await as(
      "cashier",
      `select 1 from ${s}.receipts r join ${s}.payments p on p.id = r.payment_id where p.invoice_id = $1`,
      [invoice],
    );
    expect(receipts).toHaveLength(1);
  });

  it("saves nothing when one part is wrong", async () => {
    const v = await visit("Kou", "XRAY");
    const invoice = await bill(v.charges);
    for (const parts of [
      [
        { method: "cash", amount_minor: 1000 },
        { method: "mobile_money", amount_minor: 501 },
      ],
      [
        { method: "cash", amount_minor: 1000 },
        { method: "shells", amount_minor: 100 },
      ],
      [
        { method: "cash", amount_minor: 1600 },
        { method: "bank", amount_minor: -100 },
      ],
      [],
    ])
      await expect(pay(invoice, parts)).rejects.toThrow(/more than what is left|Enter/);
    expect(await balance(invoice)).toEqual([1500, 0, "issued"]);
    await expect(pay(invoice, [{ method: "cash", amount_minor: 100 }], "admin")).rejects.toThrow(
      /cannot record billing/,
    );
  });

  it("never mixes US and Liberian dollars on one bill", async () => {
    const v = await visit("Garmai", "XRAY", "INJ");
    await expect(bill(v.charges)).rejects.toThrow(/separate bills/);
    const invoice = await bill([v.charges[1] ?? ""]);
    await expect(pay(invoice, [{ method: "cash", amount_minor: 500 }])).rejects.toThrow(
      /does not match/,
    );
  });

  it("two cashiers cannot take more than the bill together", async () => {
    const v = await visit("Weade", "XRAY");
    const invoice = await bill(v.charges);
    const done = await Promise.allSettled([
      pay(invoice, [{ method: "cash", amount_minor: 1500 }]),
      pay(invoice, [{ method: "cash", amount_minor: 1500 }], "owner"),
    ]);
    expect(done.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(await balance(invoice)).toEqual([1500, 1500, "paid"]);
  });
});

describe("discounts (CLN-32)", () => {
  it("come from the Admin only, and never go below zero", async () => {
    const v = await visit("Ruth", "XRAY", "DRESS");
    const invoice = await bill(v.charges);
    await expect(call("cashier", "give_discount", invoice, 500, "Friend")).rejects.toThrow(
      /Only the Admin/,
    );
    await expect(call("admin", "give_discount", invoice, 500, " ")).rejects.toThrow(/Write why/);
    await expect(call("admin", "give_discount", invoice, 2001, "Staff")).rejects.toThrow(
      /more than what is left/,
    );
    await call("admin", "give_discount", invoice, 400, "Staff family");
    expect(await balance(invoice)).toEqual([1600, 0, "issued"]);
    await pay(invoice, [{ method: "cash", amount_minor: 1000 }]);
    expect(await call("admin", "give_discount", invoice, 600, "Cannot pay")).toBe("paid");
    expect(await balance(invoice)).toEqual([1000, 1000, "paid"]);
    await expect(call("admin", "give_discount", invoice, 1, "More")).rejects.toThrow(
      /something left to pay/,
    );
  });

  it("counts a bill that became free as paid", async () => {
    const v = await visit("Peter", "DRESS");
    const invoice = await bill(v.charges);
    expect(await call("admin", "give_discount", invoice, 500, "Free day")).toBe("paid");
    expect(await states(v.encounter)).toEqual(["paid"]);
  });
});

describe("the price list (CLN-32)", () => {
  it("sets the price of every line, also for a cashier who does not use the app", async () => {
    const patient = await newPatient("Tenneh");
    const [draft] = await as<{ id: string }>(
      "cashier",
      `insert into ${s}.invoices (party_type, party_id, currency, payer_type)
       values ('patient', $1, 'USD', 'self') returning id`,
      [patient],
    );
    const id = draft?.id ?? "";
    const line = (description: string, quantity: number, unit: number) =>
      as<{ unit_amount_minor: string; amount_minor: string }>(
        "cashier",
        `insert into ${s}.invoice_lines (invoice_id, description, quantity, unit_amount_minor)
         values ($1, $2, $3, $4) returning unit_amount_minor, amount_minor`,
        [id, description, quantity, unit],
      ).then((r) => r.map((x) => [Number(x.unit_amount_minor), Number(x.amount_minor)]));
    expect(await line("X-ray (XRAY)", 2, 1)).toEqual([[1500, 3000]]);
    await expect(line("X-ray (XRAY)", 0.01, 1500)).rejects.toThrow(/whole number/);
    await expect(line("Something else", 1, 1)).rejects.toThrow(/price list/);
    // In Liberian dollars, so not on a bill in US dollars.
    await expect(line("Injection (INJ)", 1, 1)).rejects.toThrow(/price list/);
    await expect(
      as("cashier", `update ${s}.invoice_lines set unit_amount_minor = 1 where invoice_id = $1`, [
        id,
      ]),
    ).rejects.toThrow(/permission denied/);
  });

  it("dates a bill on the day it is made final, under the name of who started it", async () => {
    const patient = await newPatient("Yassah");
    const [draft] = await as<{ id: string; issue_date: string | null; created_by: string }>(
      "cashier",
      `insert into ${s}.invoices (party_type, party_id, currency, payer_type, issue_date, created_by)
       values ('patient', $1, 'USD', 'self', '2020-01-01', $2) returning id, issue_date, created_by`,
      [patient, users.nurse],
    );
    expect(draft).toMatchObject({ issue_date: null, created_by: users.cashier });
    await as(
      "cashier",
      `insert into ${s}.invoice_lines (invoice_id, description, quantity, unit_amount_minor)
       values ($1, 'X-ray (XRAY)', 1, 0)`,
      [draft?.id],
    );
    await call("cashier", "issue_invoice", draft?.id);
    const [today] = await sql.unsafe<{ ok: boolean }[]>(
      `select issue_date = ${s}.local_today() as ok from ${s}.invoices where id = $1`,
      [draft?.id ?? ""],
    );
    expect(today?.ok).toBe(true);
  });
});

describe("giving money back (CLN-30)", () => {
  it("needs a different person, who did not take the money either", async () => {
    const v = await visit("Prince", "XRAY", "DRESS");
    const [xray = ""] = v.charges;
    const invoice = await bill(v.charges);
    await pay(invoice, [{ method: "cash", amount_minor: 2000 }], "owner");
    const line = await lineOf(xray);
    await expect(
      call("receptionist", "ask_refund", line, 1500, "cash", "Machine is broken"),
    ).rejects.toThrow(/cannot record billing/);
    await expect(call("cashier", "ask_refund", line, 1501, "cash", "Broken")).rejects.toThrow(
      /more than what was charged/,
    );
    const refund = await call("cashier", "ask_refund", line, 1500, "cash", "Machine is broken");
    await expect(call("cashier", "ask_refund", line, 1500, "cash", "Again")).rejects.toThrow(
      /already asked/,
    );
    // Asked is not given: nothing changed, and the X-ray cannot be done meanwhile.
    expect(await balance(invoice)).toEqual([2000, 2000, "paid"]);
    await expect(call("nurse", "set_charge_done", xray, true)).rejects.toThrow(/being given back/);
    await expect(call("cashier", "decide_refund", refund, true)).rejects.toThrow(/Only the Admin/);
    await expect(call("owner", "decide_refund", refund, true)).rejects.toThrow(
      /another Admin has to decide/,
    );
    expect(Number(await call("admin", "decide_refund", refund, true))).toBe(1500);
    expect(await balance(invoice)).toEqual([500, 500, "paid"]);
    expect(await states(v.encounter)).toEqual(["refunded", "paid"]);
    await expect(call("admin", "decide_refund", refund, true)).rejects.toThrow(/already answered/);
    await expect(call("cashier", "ask_refund", line, 1, "cash", "More")).rejects.toThrow(
      /more than what was charged/,
    );
  });

  it("does not let an Admin approve what they asked for", async () => {
    const v = await visit("Oretha", "DRESS");
    await pay(await bill(v.charges), [{ method: "cash", amount_minor: 500 }]);
    const refund = await call(
      "owner",
      "ask_refund",
      await lineOf(v.charges[0] ?? ""),
      500,
      "cash",
      "Not done",
    );
    await expect(call("owner", "decide_refund", refund, true)).rejects.toThrow(/another Admin/);
    await expect(call("admin", "decide_refund", refund, false)).rejects.toThrow(/Write why not/);
    await call("admin", "decide_refund", refund, false, "It was done on Monday");
    expect(await states(v.encounter)).toEqual(["paid"]);
  });

  it("takes an unpaid part off the bill before it gives money back", async () => {
    const v = await visit("Alieu", "XRAY", "DRESS");
    const invoice = await bill(v.charges);
    await pay(invoice, [{ method: "cash", amount_minor: 1200 }]);
    const refund = await call(
      "cashier",
      "ask_refund",
      await lineOf(v.charges[0] ?? ""),
      1500,
      "cash",
      "Not possible",
    );
    // 800 was still owed, so 700 of the 1500 goes back.
    expect(Number(await call("admin", "decide_refund", refund, true))).toBe(700);
    expect(await balance(invoice)).toEqual([500, 500, "paid"]);
  });

  it("gives back only what was paid after a discount", async () => {
    const v = await visit("Lorpu", "XRAY", "DRESS");
    const invoice = await bill(v.charges);
    await call("admin", "give_discount", invoice, 1000, "Half price");
    await pay(invoice, [{ method: "cash", amount_minor: 1000 }]);
    const line = await lineOf(v.charges[0] ?? "");
    await expect(call("cashier", "ask_refund", line, 751, "cash", "Not done")).rejects.toThrow(
      /more than what was charged/,
    );
    const refund = await call("cashier", "ask_refund", line, 750, "cash", "Not done");
    expect(Number(await call("admin", "decide_refund", refund, true))).toBe(750);
    expect(await balance(invoice)).toEqual([250, 250, "paid"]);
  });

  it("cancels a payment typed by mistake only after the approval, with its whole receipt", async () => {
    const v = await visit("Saye", "XRAY");
    const invoice = await bill(v.charges);
    const paid = await pay(invoice, [
      { method: "cash", amount_minor: 1000 },
      { method: "mobile_money", amount_minor: 500 },
    ]);
    await expect(call("cashier", "void_payment", paid.id, "Mistake")).rejects.toThrow(
      /cannot cancel a payment alone/,
    );
    const [other] = await as<{ payment_id: string }>(
      "cashier",
      `select payment_id from ${s}.receipt_payments where receipt_id = $1`,
      [paid.receipt_id],
    );
    const refund = await call("cashier", "ask_payment_cancel", other?.payment_id, "Wrong patient");
    await expect(call("cashier", "ask_payment_cancel", paid.id, "Again")).rejects.toThrow(
      /already asked/,
    );
    await call("admin", "decide_refund", refund, true);
    expect(await balance(invoice)).toEqual([1500, 0, "issued"]);
    const rows = await as<{ status: string; void_reason: string }>(
      "cashier",
      `select status, void_reason from ${s}.payments where invoice_id = $1`,
      [invoice],
    );
    expect(rows).toEqual([
      { status: "void", void_reason: "Wrong patient" },
      { status: "void", void_reason: "Wrong patient" },
    ]);
  });

  it("closes the question when it is taken back or the bill is cancelled", async () => {
    const v = await visit("Zoe", "DRESS");
    const invoice = await bill(v.charges);
    const line = await lineOf(v.charges[0] ?? "");
    const first = await call("cashier", "ask_refund", line, 500, "cash", "Not done");
    await call("cashier", "withdraw_refund", first);
    await expect(call("admin", "decide_refund", first, true)).rejects.toThrow(/already answered/);
    const second = await call("cashier", "ask_refund", line, 500, "cash", "Not done");
    await call("cashier", "void_invoice", invoice, "Wrong patient");
    await expect(call("admin", "decide_refund", second, true)).rejects.toThrow(/already answered/);
    expect(await states(v.encounter)).toEqual(["to_pay"]);
  });

  it("keeps every step, and nobody writes the tables directly", async () => {
    for (const table of ["refunds", "bill_reductions", "receipt_payments"]) {
      for (const who of ["cashier", "admin"] as const)
        await expect(as(who, `delete from ${s}.${table}`), `${who} ${table}`).rejects.toThrow(
          /permission denied/,
        );
      for (const who of ["doctor", "nurse", "receptionist"] as const)
        expect(await as(who, `select 1 from ${s}.${table}`), `${who} ${table}`).toHaveLength(0);
      await expect(sql.unsafe(`delete from ${s}.${table}`)).rejects.toThrow(/never deleted/);
    }
    const log = await as<{ actor_id: string }>(
      "admin",
      `select distinct actor_id from ${s}.audit_events where table_name = 'refunds'`,
    );
    expect(log.map((r) => r.actor_id)).toEqual(
      expect.arrayContaining([users.cashier, users.admin]),
    );
  });
});

describe("product sales", () => {
  it("make a bill at the price of the list, given after paying", async () => {
    const patient = await newPatient("Moses");
    const sell = (who: Person, items: object[]) =>
      as<{ v: string }>(who, `select ${s}.sell_products($1, $2::text::jsonb) as v`, [
        patient,
        JSON.stringify(items),
      ]).then((r) => r[0]?.v ?? "");
    await expect(sell("cashier", [{ service_id: price.XRAY, quantity: 1 }])).rejects.toThrow(
      /Choose a product/,
    );
    await expect(sell("doctor", [{ service_id: price.BELT, quantity: 1 }])).rejects.toThrow(
      /cannot record billing/,
    );
    await expect(
      sell("cashier", [
        { service_id: price.BELT, quantity: 1 },
        { service_id: price.CRUT, quantity: 1 },
      ]),
    ).rejects.toThrow(/separate bills/);
    const invoice = await sell("cashier", [{ service_id: price.BELT, quantity: 2 }]);
    expect(await balance(invoice)).toEqual([2400, 0, "issued"]);
    await expect(call("admin", "set_feature", "product_sales", false)).rejects.toThrow(
      /not given to the patient yet/,
    );
    const [charge] = await as<{ id: string }>(
      "cashier",
      `select id from ${s}.charges where invoice_id = $1`,
      [invoice],
    );
    await call("cashier", "set_charge_done", charge?.id, true);
    await call("admin", "set_feature", "product_sales", false);
    await expect(sell("cashier", [{ service_id: price.BELT, quantity: 1 }])).rejects.toThrow(
      /switched off/,
    );
    await call("admin", "set_feature", "product_sales", true);
  });
});
