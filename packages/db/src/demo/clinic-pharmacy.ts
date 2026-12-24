// The pharmacy of the Hospital & Clinic demo (docs/clinic-plan.md, H9): a shelf that adds up.
// Every medicine that was given in the last month has its bill, its batch and its place in the
// list of changes; today four patients wait at the counter in four different states.
import { randomUUID } from "node:crypto";
import { addDays, asUser, day, insert, type Row, type SeedContext, userId } from "./seed.ts";

type Shelf = {
  name: string;
  form: string;
  /** Cents for one; null: the Admin has not set it yet. */
  price: number | null;
  low: number;
  /** Left in the batch in use, and the days until it ends. */
  left: number;
  ends: number;
  /** The next batch, and its days. */
  next?: [number, number];
};
const shelf = (
  name: string,
  form: string,
  price: number | null,
  low: number,
  left: number,
  ends: number,
  next?: [number, number],
): Shelf => ({ name, form, price, low, left, ends, ...(next ? { next } : {}) });

const SHELF: Shelf[] = [
  shelf("Paracetamol 500 mg", "Tablet", 5, 300, 420, 210, [1000, 520]),
  shelf("Artemether-lumefantrine 80/480 mg", "Tablet", 40, 60, 24, 130),
  shelf("Amoxicillin 500 mg", "Capsule", 10, 200, 180, 240),
  shelf("Amoxicillin-clavulanate 625 mg", "Tablet", 60, 40, 96, 45, [60, 400]),
  shelf("Azithromycin 500 mg", "Tablet", 75, 20, 66, 330),
  shelf("Ciprofloxacin 500 mg", "Tablet", 20, 100, 260, 300),
  shelf("Nitrofurantoin 100 mg", "Capsule", 25, 40, 140, 52),
  shelf("Doxycycline 100 mg", "Capsule", 12, 60, 210, 280),
  shelf("Metronidazole 400 mg", "Tablet", 6, 100, 340, 410),
  shelf("Metformin 500 mg", "Tablet", 8, 100, 480, 390),
  shelf("Amlodipine 10 mg", "Tablet", 12, 150, 110, 270),
  shelf("Hydrochlorothiazide 25 mg", "Tablet", 6, 100, 640, 350),
  shelf("Losartan 50 mg", "Tablet", 15, 60, 270, 320),
  shelf("Methyldopa 250 mg", "Tablet", 15, 60, 190, 230),
  shelf("Aspirin 75 mg", "Tablet", 3, 100, 380, 440),
  shelf("Ibuprofen 400 mg", "Tablet", 8, 100, 310, 260),
  shelf("Prednisolone 5 mg", "Tablet", 4, 80, 260, 290),
  shelf("Ferrous sulphate 200 mg", "Tablet", 5, 200, 760, 380),
  shelf("Ferrous sulphate with folic acid", "Tablet", 6, 100, 420, 370),
  shelf("Folic acid 5 mg", "Tablet", 4, 200, 690, 400),
  shelf("Vitamin C 500 mg", "Tablet", 5, 100, 350, 310),
  shelf("Zinc 20 mg", "Tablet", 10, 80, 240, 340),
  shelf("Albendazole 400 mg", "Tablet", 50, 20, 74, 420),
  shelf("Sulfadoxine-pyrimethamine", "Tablet", 25, 30, 96, 360),
  shelf("ORS sachets", "Sachet", 30, 60, 22, 450),
  shelf("Salbutamol inhaler", "Inhaler", 350, 5, 14, 480),
  shelf("Artesunate injection", "Vial", 400, 10, 26, 190),
  shelf("Ceftriaxone injection", "Vial", 250, 20, 64, 250, [100, 610]),
  shelf("Omeprazole injection", "Vial", 300, 6, 18, 220),
  shelf("Insulin", "Vial", 900, 4, 9, 56),
  shelf("Normal saline 1 liter", "Bottle", 200, 30, 75, 500),
  shelf("Gentamicin eye drops", "Bottle", 180, 5, 12, -9, [15, 300]),
  // The Admin still sets this price.
  shelf("Tetanus vaccine", "Vial", null, 5, 10, 160),
];

const TIMES: Record<string, number> = {
  Once: 1,
  "Once a day": 1,
  "At night": 1,
  "Morning and evening": 2,
  "Three times a day": 3,
  "Before meals": 3,
};
type Item = {
  id: string;
  encounter_id: string;
  patient_id: string;
  medicine: string;
  dose: string;
  how_often: string;
  days: number | null;
  allergies_seen: string | null;
  created_at: Date;
  ward: boolean;
  ward_id: string | null;
};
const quantityOf = (i: Item, form: string) =>
  form === "Inhaler" || form === "Bottle"
    ? 1
    : form === "Sachet"
      ? 6
      : Math.max(1, Number.parseInt(i.dose, 10) || 1) * (TIMES[i.how_often] ?? 2) * (i.days ?? 5);

type Move = { at: number; quantity: number; row: Row };

/** The stock, a month behind it, and who waits today. */
export async function seedPharmacy(ctx: SeedContext): Promise<void> {
  const { tx, schema: s } = ctx;
  const today = day();
  const pharmacist = userId(ctx, "pharmacist");
  const admin = userId(ctx, "admin");
  const now = Date.now() - 20 * 60_000;
  const at = (days: number, minutes: number) =>
    Date.parse(`${addDays(today, days)}T00:00:00Z`) + minutes * 60_000;
  const iso = (t: number) => new Date(Math.min(t, now)).toISOString();

  const known = new Map(
    SHELF.map((m) => [m.name.toLowerCase(), { ...m, id: randomUUID(), batch: randomUUID() }]),
  );
  const medicines = [...known.values()];
  await insert(
    ctx,
    "medicines",
    medicines.map((m, i) => ({
      id: m.id,
      name: m.name,
      form: m.form,
      price_minor: m.price,
      currency: m.price === null ? null : "USD",
      low_at: m.low,
      counted_at: i % 4 === 0 ? null : iso(at(-3 - ((i * 5) % 26), 17 * 60)),
      counted_by: i % 4 === 0 ? null : pharmacist,
      created_by: admin,
    })),
  );
  const moves = new Map(medicines.map((m) => [m.id, [] as Move[]]));

  const items = await tx.unsafe<Item[]>(
    `select x.id, x.encounter_id, x.patient_id, x.medicine, x.dose, x.how_often, x.days,
       x.allergies_seen, x.created_at, ${s}.is_ward_item(x) as ward,
       (select b.ward_id from ${s}.admissions a
        join ${s}.bed_stays t on t.admission_id = a.id and t.until_at is null
        join ${s}.beds b on b.id = t.bed_id
        where a.encounter_id = x.encounter_id and a.status = 'in') as ward_id
     from ${s}.prescription_items x
     where x.created_at >= current_date - 30 order by x.created_at, x.id`,
  );
  const dispensings: Row[] = [];
  const charges: Row[] = [];
  const give = (i: Item, t: number, kind: string, quantity: number, round: string | null) => {
    const m = known.get(i.medicine.toLowerCase());
    if (!m || m.price === null) return;
    const id = randomUUID();
    const charge = randomUUID();
    charges.push({
      id: charge,
      patient_id: i.patient_id,
      description: "Medicine from the pharmacy",
      unit_price_minor: m.price * quantity,
      currency: "USD",
      source: "medicine",
      encounter_id: i.encounter_id,
      created_by: pharmacist,
      created_at: iso(t - 15 * 60_000),
      done_at: iso(t),
      done_by: pharmacist,
    });
    dispensings.push({
      id,
      item_id: i.id,
      patient_id: i.patient_id,
      kind,
      medicine_id: m.id,
      quantity,
      charge_id: charge,
      round_id: round,
      allergies_seen: i.allergies_seen,
      prepared_by: pharmacist,
      prepared_at: iso(t - 15 * 60_000),
      given_by: pharmacist,
      given_at: iso(t),
    });
    moves.get(m.id)?.push({
      at: t,
      quantity: -quantity,
      row: { kind: "given", reason: null, delivery_id: null, dispensing_id: id },
    });
  };

  // Over the counter, until yesterday: most of them here, some in another pharmacy.
  const counter = items.filter((i) => !i.ward);
  const before = counter.filter((i) => i.created_at.getTime() < Date.parse(today));
  before.forEach((i, n) => {
    const m = known.get(i.medicine.toLowerCase());
    if (m && n % 11 !== 5) {
      give(i, i.created_at.getTime() + 25 * 60_000, "counter", quantityOf(i, m.form), null);
      return;
    }
    dispensings.push({
      id: randomUUID(),
      item_id: i.id,
      patient_id: i.patient_id,
      kind: "elsewhere",
      medicine_id: null,
      quantity: null,
      charge_id: null,
      round_id: null,
      allergies_seen: i.allergies_seen,
      prepared_by: pharmacist,
      prepared_at: iso(i.created_at.getTime() + 10 * 60_000),
      given_by: null,
      given_at: null,
    });
  });

  // To the wards, the last two evenings.
  const rounds: Row[] = [];
  for (const days of [-2, -1]) {
    const inWard = items.filter(
      (i) => i.ward_id && i.ward && i.created_at.getTime() < at(days, 17 * 60),
    );
    for (const ward of new Set(inWard.map((i) => i.ward_id))) {
      const t = at(days, 17 * 60 + 10);
      const id = randomUUID();
      rounds.push({ id, ward_id: ward, brought_by: pharmacist, brought_at: iso(t) });
      for (const i of inWard.filter((x) => x.ward_id === ward)) {
        const form = known.get(i.medicine.toLowerCase())?.form;
        give(i, t, "ward", form === "Tablet" || form === "Capsule" ? 6 : 2, id);
      }
    }
  }

  // The shelf: what came, what went and what is left, batch by batch.
  const deliveries = [
    { id: randomUUID(), supplier: "National Drug Service", t: at(-32, 10 * 60) },
    { id: randomUUID(), supplier: "Sinkor Medical Supplies", t: at(-12, 11 * 60 + 20) },
  ] as const;
  await insert(
    ctx,
    "deliveries",
    deliveries.map((d) => ({
      id: d.id,
      supplier: d.supplier,
      received_by: pharmacist,
      received_at: iso(d.t),
    })),
  );
  await insert(ctx, "ward_rounds", rounds);
  await insert(ctx, "charges", charges);
  await insert(ctx, "dispensings", dispensings);
  const counted: Record<string, [number, number, string]> = {
    "Ibuprofen 400 mg": [-6, -4, "Four tablets were broken"],
    "Zinc 20 mg": [-15, -10, "One strip is missing"],
    "Vitamin C 500 mg": [-20, 10, "One strip was behind the shelf"],
  };
  const batches: Row[] = [];
  const written: Row[] = [];
  medicines.forEach((m, n) => {
    const own = moves.get(m.id) ?? [];
    const count = counted[m.name];
    if (count)
      own.push({
        at: at(count[0], 17 * 60),
        quantity: count[1],
        row: { kind: "count", reason: count[2], delivery_id: null, dispensing_id: null },
      });
    const gone = own.reduce((sum, x) => sum + x.quantity, 0);
    own.push({
      at: deliveries[0].t,
      quantity: m.left - gone,
      row: { kind: "delivery", reason: null, delivery_id: deliveries[0].id, dispensing_id: null },
    });
    own.sort((a, b) => a.at - b.at);
    const no = (k: number) => `${m.name.slice(0, 2).toUpperCase()}${4100 + n * 7 + k}`;
    batches.push({
      id: m.batch,
      medicine_id: m.id,
      batch_no: no(0),
      expires_on: addDays(today, m.ends),
      units_left: m.left,
      created_at: iso(deliveries[0].t),
    });
    let left = 0;
    for (const x of own) {
      left += x.quantity;
      written.push({
        medicine_id: m.id,
        batch_id: m.batch,
        quantity: x.quantity,
        left_after: left,
        moved_by: pharmacist,
        moved_at: iso(x.at),
        ...x.row,
      });
    }
    if (!m.next) return;
    const id = randomUUID();
    batches.push({
      id,
      medicine_id: m.id,
      batch_no: no(1),
      expires_on: addDays(today, m.next[1]),
      units_left: m.next[0],
      created_at: iso(deliveries[1].t),
    });
    written.push({
      medicine_id: m.id,
      batch_id: id,
      quantity: m.next[0],
      left_after: m.next[0],
      moved_by: pharmacist,
      moved_at: iso(deliveries[1].t),
      kind: "delivery",
      reason: null,
      delivery_id: deliveries[1].id,
      dispensing_id: null,
    });
  });
  await insert(ctx, "medicine_batches", batches);
  await insert(ctx, "stock_moves", written);

  // The bills of what went over the counter; the wards pay when they leave.
  await tx.unsafe(
    `do $$
     declare
       x record;
       v_bill uuid;
     begin
       for x in
         select array_agg(c.id) as ids, max(c.done_at) - interval '6 minutes' as paid_at
         from ${s}.charges c join ${s}.dispensings d on d.charge_id = c.id and d.kind = 'counter'
         group by c.encounter_id order by 2
       loop
         v_bill := ${s}.bill_charges(x.ids);
         perform ${s}.record_payment(gen_random_uuid(), v_bill, b.total_minor, b.currency, 'cash',
           null, x.paid_at) from ${s}.invoice_balances b where b.invoice_id = v_bill;
         update ${s}.invoices set created_at = x.paid_at, issue_date = x.paid_at::date where id = v_bill;
         update ${s}.payments set received_by = '${userId(ctx, "cashier")}' where invoice_id = v_bill;
         update ${s}.receipts r set issued_at = x.paid_at from ${s}.payments p
         where p.id = r.payment_id and p.invoice_id = v_bill;
       end loop;
     end;
     $$`,
  );

  // Today, in the order of the list: paid and ready, two new ones, and one who pays first.
  const waiting = counter.filter((i) => i.created_at.getTime() >= Date.parse(today) && !i.ward_id);
  const visits = [...new Set(waiting.map((i) => i.encounter_id))]
    .map((visit) => waiting.filter((i) => i.encounter_id === visit))
    .sort((a, b) => b.length - a.length);
  const [ready, , pays] = visits;
  const lines = (of: Item[] | undefined) =>
    (of ?? []).flatMap((i) => {
      const m = known.get(i.medicine.toLowerCase());
      return m ? [{ item_id: i.id, medicine_id: m.id, quantity: quantityOf(i, m.form) }] : [];
    });
  const prepare = (of: Item[] | undefined) =>
    asUser(ctx, pharmacist, () =>
      tx.unsafe(`select ${s}.prepare_medicines($1::text::jsonb, true)`, [
        JSON.stringify(lines(of)),
      ]),
    );
  if (lines(ready).length) {
    const [first] = ready ?? [];
    // One with an allergy, so the red line shows; never to something they had before.
    if (first && !first.allergies_seen) {
      const [had] = await tx.unsafe<{ n: number }[]>(
        `select count(*)::integer as n from ${s}.prescription_items
         where patient_id = $1 and medicine ilike '%amoxicillin%'`,
        [first.patient_id],
      );
      const allergy = had?.n ? "Latex" : "Penicillin";
      await tx.unsafe(
        `update ${s}.patients set has_allergies = true, allergy_notes = $2 where id = $1`,
        [first.patient_id, allergy],
      );
      await tx.unsafe(
        `update ${s}.prescription_items set allergies_seen = $2 where patient_id = $1`,
        [first.patient_id, allergy],
      );
    }
    await prepare(ready);
    const [bill] = await tx.unsafe<{ id: string }[]>(
      `select ${s}.bill_charges(array_agg(id)) as id from ${s}.charges
       where encounter_id = $1 and source = 'medicine'`,
      [first?.encounter_id ?? ""],
    );
    await tx.unsafe(
      `select ${s}.record_payment(gen_random_uuid(), b.invoice_id, b.total_minor, b.currency, 'cash')
       from ${s}.invoice_balances b where b.invoice_id = $1`,
      [bill?.id ?? ""],
    );
    await tx.unsafe(`update ${s}.payments set received_by = $2 where invoice_id = $1`, [
      bill?.id ?? "",
      userId(ctx, "cashier"),
    ]);
  }
  if (lines(pays).length) await prepare(pays);
}
