-- Money (docs/clinic-plan.md, H3): what a doctor orders in a visit, products, discounts,
-- paying in several ways, and giving money back only when a different person approves.

-- Services and products -----------------------------------------------------------------

alter table {{schema}}.services
  add column kind text not null default 'service'
    constraint services_kind_check check (kind in ('service', 'product'));

alter table {{schema}}.charges
  -- The line on the bill, so a refund knows what was given or done.
  add column invoice_line_id uuid references {{schema}}.invoice_lines (id),
  add column done_by uuid,
  drop constraint charges_source_check,
  add constraint charges_source_check check (source in ('consultation', 'order', 'product'));

create index charges_encounter_idx on {{schema}}.charges (encounter_id);
create index charges_line_idx on {{schema}}.charges (invoice_line_id);

-- Tables -----------------------------------------------------------------------------------

-- What comes off a bill that was issued. The bill's lines never change; its total does.
create table {{schema}}.bill_reductions (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references {{schema}}.invoices (id),
  kind text not null check (kind in ('discount', 'not_given')),
  invoice_line_id uuid references {{schema}}.invoice_lines (id),
  amount_minor bigint not null check (amount_minor > 0),
  reason text not null check (length(trim(reason)) between 1 and 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'not_given') = (invoice_line_id is not null))
);

create index bill_reductions_invoice_idx on {{schema}}.bill_reductions (invoice_id);

-- Asked by the cashier, decided by an Admin who neither asked nor took the money (CLN-30).
-- `not_given`: something on the bill was not done, or was on it twice. `payment`: a payment
-- was typed in by mistake.
create table {{schema}}.refunds (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references {{schema}}.invoices (id),
  kind text not null check (kind in ('not_given', 'payment')),
  invoice_line_id uuid references {{schema}}.invoice_lines (id),
  payment_id uuid references {{schema}}.payments (id),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('USD', 'LRD')),
  method text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  reference text,
  reason text not null check (length(trim(reason)) between 1 and 500),
  status text not null default 'waiting'
    check (status in ('waiting', 'approved', 'refused', 'withdrawn')),
  asked_by uuid default auth.uid(),
  asked_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  -- What the patient got back: less than the amount while something was still unpaid.
  paid_back_minor bigint check (paid_back_minor >= 0),
  check ((kind = 'not_given') = (invoice_line_id is not null)),
  check ((kind = 'payment') = (payment_id is not null)),
  check ((status = 'waiting') = (decided_at is null))
);

create index refunds_invoice_idx on {{schema}}.refunds (invoice_id);
create index refunds_status_idx on {{schema}}.refunds (status, asked_at desc);
create index refunds_decided_idx on {{schema}}.refunds (decided_at) where status = 'approved';
create unique index refunds_one_waiting_payment on {{schema}}.refunds (payment_id)
  where status = 'waiting';
create unique index refunds_one_waiting_line on {{schema}}.refunds (invoice_line_id)
  where status = 'waiting';

-- A payment made in cash and mobile money together is one payment for each way, so every
-- total by way of paying stays right, and one receipt (CLN-33). The first has the receipt;
-- the others are listed here.
create table {{schema}}.receipt_payments (
  payment_id uuid primary key references {{schema}}.payments (id),
  receipt_id uuid not null references {{schema}}.receipts (id)
);

create index receipt_payments_receipt_idx on {{schema}}.receipt_payments (receipt_id);

create trigger bill_reductions_never_delete before delete on {{schema}}.bill_reductions
  for each row execute function {{schema}}.never_delete();
create trigger refunds_never_delete before delete on {{schema}}.refunds
  for each row execute function {{schema}}.never_delete();
create trigger receipt_payments_never_delete before delete on {{schema}}.receipt_payments
  for each row execute function {{schema}}.never_delete();

-- Totals: what is owed after discounts and services not given, and what the center kept.
create or replace view {{schema}}.invoice_balances
with (security_invoker = true)
as
select
  i.id as invoice_id,
  i.currency,
  (coalesce((select sum(l.amount_minor) from {{schema}}.invoice_lines l where l.invoice_id = i.id), 0)
    - coalesce((select sum(r.amount_minor) from {{schema}}.bill_reductions r
                where r.invoice_id = i.id), 0))::bigint
    as total_minor,
  (coalesce((select sum(p.amount_minor) from {{schema}}.payments p
             where p.invoice_id = i.id and p.status = 'posted'), 0)
    - coalesce((select sum(f.paid_back_minor) from {{schema}}.refunds f
                where f.invoice_id = i.id and f.status = 'approved'), 0))::bigint
    as paid_minor
from {{schema}}.invoices i;

-- As in core, but a bill with nothing left to pay is paid, also after a full discount.
create or replace function {{schema}}.refresh_invoice_status(p_invoice_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_total bigint;
  v_paid bigint;
  v_next text;
begin
  select i.status, b.total_minor, b.paid_minor into v_status, v_total, v_paid
  from {{schema}}.invoices i
  join {{schema}}.invoice_balances b on b.invoice_id = i.id
  where i.id = p_invoice_id;
  if v_status in ('draft', 'void') then
    return v_status;
  end if;
  v_next := case
    when v_paid >= v_total then 'paid'
    when v_paid = 0 then 'issued'
    else 'partially_paid'
  end;
  if v_next <> v_status then
    update {{schema}}.invoices set status = v_next where id = p_invoice_id;
  end if;
  return v_next;
end;
$$;

-- Ordering in a visit --------------------------------------------------------------------------

-- The state of what was ordered. Only somebody who treats the patient calls this: it says
-- paid or not, never the bill.
create function {{schema}}.visit_services(p_encounter_id uuid)
returns table (
  id uuid, description text, quantity integer, amount_minor bigint, currency text,
  source text, state text, done_at timestamptz, created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.description, c.quantity, c.unit_price_minor * c.quantity, c.currency, c.source,
    case
      when exists (select 1 from {{schema}}.refunds f
                   where f.invoice_line_id = c.invoice_line_id and f.status = 'approved')
        and c.done_at is null then 'refunded'
      when c.done_at is not null then 'done'
      when c.invoice_id is not null and {{schema}}.bill_settled(c.invoice_id) then 'paid'
      else 'to_pay'
    end,
    c.done_at, c.created_at
  from {{schema}}.charges c
  where c.encounter_id = p_encounter_id and c.cancelled_at is null
    and ((select auth.uid()) is null or {{schema}}.is_clinical())
  order by c.created_at, c.id;
$$;

grant execute on function {{schema}}.visit_services(uuid) to authenticated;

create function {{schema}}.order_service(
  p_encounter_id uuid, p_service_id uuid, p_quantity integer default 1
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit {{schema}}.encounters%rowtype;
  v_service {{schema}}.services%rowtype;
  v_id uuid;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_clinical() then
    raise exception 'Only a doctor or nurse can order a service' using errcode = '42501';
  end if;
  select * into v_visit from {{schema}}.encounters where id = p_encounter_id for share;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v_visit.status <> 'open' then
    raise exception 'This visit is closed' using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity not between 1 and 99 then
    raise exception 'Enter a quantity from 1 to 99' using errcode = '23514';
  end if;
  select * into v_service from {{schema}}.services where id = p_service_id and active;
  if not found then
    raise exception 'Choose a service from the price list' using errcode = '23514';
  end if;
  if v_service.kind = 'product' and not {{schema}}.feature_on('product_sales') then
    raise exception 'Product sales are switched off' using errcode = '23514';
  end if;
  insert into {{schema}}.charges
    (patient_id, service_id, description, quantity, unit_price_minor, currency, source, encounter_id)
  values (v_visit.patient_id, v_service.id, v_service.name || ' (' || v_service.code || ')',
          p_quantity, v_service.price_minor, v_service.currency,
          case v_service.kind when 'product' then 'product' else 'order' end, p_encounter_id)
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.order_service(uuid, uuid, integer) to authenticated;

-- Done, or given to the patient. A wrong tick can be taken back.
create function {{schema}}.set_charge_done(p_charge_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_charge {{schema}}.charges%rowtype;
begin
  select * into v_charge from {{schema}}.charges where id = p_charge_id for update;
  if not found then
    raise exception 'Service not found' using errcode = 'P0002';
  end if;
  if (select auth.uid()) is not null and not (
    {{schema}}.is_clinical() or (v_charge.source = 'product' and {{schema}}.can_bill())
  ) then
    raise exception 'Only a doctor or nurse can mark this as done' using errcode = '42501';
  end if;
  if p_done is null or v_charge.source not in ('order', 'product') then
    raise exception 'This service is marked by itself' using errcode = '23514';
  end if;
  if v_charge.cancelled_at is not null then
    raise exception 'This service was cancelled' using errcode = '23514';
  end if;
  if p_done and exists (select 1 from {{schema}}.refunds f
                        where f.invoice_line_id = v_charge.invoice_line_id
                          and f.status in ('waiting', 'approved')) then
    raise exception 'The money for this is being given back' using errcode = '23514';
  end if;
  if p_done = (v_charge.done_at is not null) then
    return;
  end if;
  update {{schema}}.charges
  set done_at = case when p_done then now() end,
      done_by = case when p_done then (select auth.uid()) end
  where id = p_charge_id;
end;
$$;

grant execute on function {{schema}}.set_charge_done(uuid, boolean) to authenticated;

-- Takes something off the list before it is on a bill.
create function {{schema}}.cancel_charge(p_charge_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_charge {{schema}}.charges%rowtype;
begin
  if (select auth.uid()) is not null and not ({{schema}}.is_clinical() or {{schema}}.can_bill()) then
    raise exception 'Only a doctor, nurse or cashier can take this off the list' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select * into v_charge from {{schema}}.charges where id = p_charge_id for update;
  if not found then
    raise exception 'Service not found' using errcode = 'P0002';
  end if;
  if v_charge.source not in ('order', 'product') then
    raise exception 'This fee cannot be taken off here' using errcode = '23514';
  end if;
  if v_charge.cancelled_at is not null then
    return;
  end if;
  if v_charge.invoice_id is not null then
    raise exception 'This is on a bill already' using errcode = '23514';
  end if;
  if v_charge.done_at is not null then
    raise exception 'This was done, so it has to be paid. The Admin can give a discount.'
      using errcode = '23514';
  end if;
  update {{schema}}.charges
  set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = left(trim(p_reason), 500)
  where id = p_charge_id;
end;
$$;

grant execute on function {{schema}}.cancel_charge(uuid, text) to authenticated;

-- A visit with something paid and not done needs a second look before it closes (CLN-20).
drop function {{schema}}.close_encounter(uuid);

create function {{schema}}.close_encounter(p_encounter_id uuid, p_confirmed boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_enc {{schema}}.encounters%rowtype;
  v_left text;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can close a visit' using errcode = '42501';
  end if;
  select * into v_enc from {{schema}}.encounters where id = p_encounter_id for update;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v_enc.status = 'closed' then
    return;
  end if;
  if exists (
    select 1 from {{schema}}.clinical_notes n where n.encounter_id = p_encounter_id and n.signed_at is null
  ) then
    raise exception 'Sign or delete the draft note before closing the visit' using errcode = '23514';
  end if;
  if not coalesce(p_confirmed, false) then
    select string_agg(s.description, ', ') into v_left
    from {{schema}}.visit_services(p_encounter_id) s where s.state = 'paid';
    if v_left is not null then
      raise exception 'Paid and not done yet: %. Open the page again to see it.', v_left
        using errcode = '23514';
    end if;
  end if;
  update {{schema}}.encounters set status = 'closed', closed_at = now() where id = p_encounter_id;
  update {{schema}}.queue_entries set status = 'done' where encounter_id = p_encounter_id;
  update {{schema}}.appointments set status = 'completed'
  where id = v_enc.appointment_id and status = 'checked_in';
end;
$$;

grant execute on function {{schema}}.close_encounter(uuid, boolean) to authenticated;

-- Bills ------------------------------------------------------------------------------------------

-- As in 0004, and each charge now knows its line.
create or replace function {{schema}}.bill_charges(
  p_charge_ids uuid[], p_payer_type text default 'self', p_payer_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_patients integer;
  v_currencies integer;
  v_patient uuid;
  v_currency text;
  v_visit uuid;
  v_invoice uuid;
  v_line uuid;
  v_charge {{schema}}.charges%rowtype;
begin
  perform {{schema}}.require_billing_role();
  perform 1 from {{schema}}.charges c where c.id = any(p_charge_ids) order by c.id for update;
  select count(*), count(distinct c.patient_id), count(distinct c.currency),
         (array_agg(c.patient_id))[1], min(c.currency),
         (array_agg(c.encounter_id) filter (where c.encounter_id is not null))[1]
    into v_count, v_patients, v_currencies, v_patient, v_currency, v_visit
  from {{schema}}.charges c
  where c.id = any(p_charge_ids) and c.invoice_id is null and c.cancelled_at is null;
  if v_count = 0 or v_count <> (select count(distinct x) from unnest(p_charge_ids) x) then
    raise exception 'Something on this list is already on a bill. Open the page again.' using errcode = '23514';
  end if;
  if v_patients <> 1 then
    raise exception 'A bill is for one patient' using errcode = '23514';
  end if;
  if v_currencies <> 1 then
    raise exception 'US dollars and Liberian dollars need separate bills' using errcode = '23514';
  end if;
  insert into {{schema}}.invoices (party_type, party_id, currency, payer_type, payer_name, encounter_id)
  values ('patient', v_patient, v_currency, coalesce(p_payer_type, 'self'),
          case when coalesce(p_payer_type, 'self') = 'self' then null else nullif(trim(p_payer_name), '') end,
          v_visit)
  returning id into v_invoice;
  for v_charge in
    select * from {{schema}}.charges c where c.id = any(p_charge_ids) order by c.created_at, c.id
  loop
    -- Each line its own time, so a bill keeps the order in which things were asked for.
    insert into {{schema}}.invoice_lines
      (invoice_id, description, quantity, unit_amount_minor, amount_minor, created_at)
    values (v_invoice, v_charge.description, v_charge.quantity, v_charge.unit_price_minor,
            v_charge.unit_price_minor * v_charge.quantity, clock_timestamp())
    returning id into v_line;
    update {{schema}}.charges set invoice_id = v_invoice, invoice_line_id = v_line where id = v_charge.id;
  end loop;
  perform {{schema}}.issue_invoice(v_invoice);
  return v_invoice;
end;
$$;

-- As in 0004, and a question about the cancelled bill is answered by itself.
create or replace function {{schema}}.invoices_free_charges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'void' and old.status <> 'void' then
    update {{schema}}.charges c set invoice_id = null, invoice_line_id = null
    where c.invoice_id = new.id;
    update {{schema}}.charges c
    set cancelled_at = now(), cancelled_by = (select auth.uid()),
        cancel_reason = 'Left without being seen'
    from {{schema}}.queue_entries q
    where q.id = c.queue_entry_id and q.status = 'done' and q.encounter_id is null
      and c.patient_id = new.party_id and c.invoice_id is null and c.cancelled_at is null
      and c.source = 'consultation';
    update {{schema}}.refunds f
    set status = 'withdrawn', decided_at = now(), decided_by = (select auth.uid()),
        decision_note = 'The bill was cancelled'
    where f.invoice_id = new.id and f.status = 'waiting';
  end if;
  return new;
end;
$$;

-- A sale at the desk: the products go on a bill of their own, ready to be paid.
create function {{schema}}.sell_products(p_patient_id uuid, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[] := '{}';
  v_id uuid;
  v_item jsonb;
  v_quantity integer;
  v_product {{schema}}.services%rowtype;
begin
  perform {{schema}}.require_billing_role();
  if not {{schema}}.feature_on('product_sales') then
    raise exception 'Product sales are switched off' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.patients p where p.id = p_patient_id) then
    raise exception 'Choose the patient' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Choose at least one product' using errcode = '23514';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity is null or v_quantity not between 1 and 999 then
      raise exception 'Enter a quantity from 1 to 999' using errcode = '23514';
    end if;
    select * into v_product from {{schema}}.services s
    where s.id = (v_item ->> 'service_id')::uuid and s.active and s.kind = 'product';
    if not found then
      raise exception 'Choose a product from the price list' using errcode = '23514';
    end if;
    insert into {{schema}}.charges
      (patient_id, service_id, description, quantity, unit_price_minor, currency, source)
    values (p_patient_id, v_product.id, v_product.name || ' (' || v_product.code || ')',
            v_quantity, v_product.price_minor, v_product.currency, 'product')
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return {{schema}}.bill_charges(v_ids);
end;
$$;

grant execute on function {{schema}}.sell_products(uuid, jsonb) to authenticated;

-- Only the Admin gives a discount, and the bill shows it (CLN-32).
create function {{schema}}.give_discount(p_invoice_id uuid, p_amount_minor bigint, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_balance bigint;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_admin() then
    raise exception 'Only the Admin can give a discount' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select status into v_status from {{schema}}.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if v_status not in ('issued', 'partially_paid') then
    raise exception 'A discount needs a bill with something left to pay' using errcode = '23514';
  end if;
  select b.total_minor - b.paid_minor into v_balance
  from {{schema}}.invoice_balances b where b.invoice_id = p_invoice_id;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Enter the discount' using errcode = '23514';
  end if;
  if p_amount_minor > v_balance then
    raise exception 'The discount is more than what is left to pay' using errcode = '23514';
  end if;
  insert into {{schema}}.bill_reductions (invoice_id, kind, amount_minor, reason)
  values (p_invoice_id, 'discount', p_amount_minor, left(trim(p_reason), 500));
  return {{schema}}.refresh_invoice_status(p_invoice_id);
end;
$$;

grant execute on function {{schema}}.give_discount(uuid, bigint, text) to authenticated;

-- Payments ----------------------------------------------------------------------------------------

-- One payment in one or more ways, saved whole or not at all, with one receipt (CLN-33).
-- `p_parts` is a list of {method, amount_minor, reference}. Sending the same id again
-- returns the same receipt.
create function {{schema}}.take_payment(
  p_payment_id uuid, p_invoice_id uuid, p_currency text, p_parts jsonb
)
returns table (receipt_id uuid, receipt_number bigint, invoice_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_first record;
  v_part record;
  v_total numeric;
  v_balance bigint;
  v_id uuid;
begin
  perform {{schema}}.require_billing_role();
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 1 and 4 then
    raise exception 'Enter how it was paid' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_parts) x
    where coalesce((x ->> 'amount_minor')::bigint, 0) <= 0
      or coalesce(x ->> 'method', '') not in ('cash', 'mobile_money', 'bank', 'other')
  ) then
    raise exception 'Enter an amount for each way of paying' using errcode = '23514';
  end if;
  select sum((x ->> 'amount_minor')::numeric) into v_total from jsonb_array_elements(p_parts) x;
  perform 1 from {{schema}}.invoices where id = p_invoice_id for update;
  if exists (select 1 from {{schema}}.payments p where p.id = p_payment_id) then
    -- Sent twice: the same receipt, or an error when it is not the same payment.
    if v_total is distinct from (
      select sum(p.amount_minor) from {{schema}}.payments p
      where p.invoice_id = p_invoice_id and p.currency = p_currency and (
        p.id = p_payment_id or p.id in (
          select rp.payment_id from {{schema}}.receipt_payments rp
          join {{schema}}.receipts r on r.id = rp.receipt_id where r.payment_id = p_payment_id
        ))
    ) then
      raise exception 'Payment id already used for a different payment' using errcode = '23505';
    end if;
    return query
      select r.id, r.number, i.status
      from {{schema}}.receipts r, {{schema}}.invoices i
      where r.payment_id = p_payment_id and i.id = p_invoice_id;
    return;
  end if;
  select b.total_minor - b.paid_minor into v_balance
  from {{schema}}.invoice_balances b where b.invoice_id = p_invoice_id;
  if v_total > v_balance then
    raise exception 'This is more than what is left to pay' using errcode = '23514';
  end if;
  for v_part in
    select x.value as part, x.ordinality as place
    from jsonb_array_elements(p_parts) with ordinality x order by x.ordinality
  loop
    if v_part.place = 1 then
      select * into v_first from {{schema}}.record_payment(
        p_payment_id, p_invoice_id, (v_part.part ->> 'amount_minor')::bigint, p_currency,
        v_part.part ->> 'method', nullif(trim(v_part.part ->> 'reference'), ''));
    else
      insert into {{schema}}.payments (invoice_id, amount_minor, currency, method, reference, received_by)
      values (p_invoice_id, (v_part.part ->> 'amount_minor')::bigint, p_currency,
              v_part.part ->> 'method', nullif(trim(v_part.part ->> 'reference'), ''),
              (select auth.uid()))
      returning id into v_id;
      insert into {{schema}}.receipt_payments (payment_id, receipt_id) values (v_id, v_first.receipt_id);
    end if;
  end loop;
  return query select v_first.receipt_id, v_first.receipt_number,
                      {{schema}}.refresh_invoice_status(p_invoice_id);
end;
$$;

grant execute on function {{schema}}.take_payment(uuid, uuid, text, jsonb) to authenticated;

-- Nobody signed in cancels a payment alone; `decide_refund` does it after the approval.
create or replace function {{schema}}.void_payment(p_payment_id uuid, p_reason text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment {{schema}}.payments%rowtype;
begin
  if (select auth.uid()) is not null then
    raise exception 'You cannot cancel a payment alone. Ask for it on the bill, and the Admin decides.'
      using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'A reason is required to void a payment' using errcode = '23514';
  end if;
  select * into v_payment from {{schema}}.payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform 1 from {{schema}}.invoices where id = v_payment.invoice_id for update;
  if v_payment.status = 'void' then
    raise exception 'Payment is already void' using errcode = '23514';
  end if;
  update {{schema}}.payments set status = 'void', void_reason = trim(p_reason) where id = p_payment_id;
  return {{schema}}.refresh_invoice_status(v_payment.invoice_id);
end;
$$;

-- Giving money back -----------------------------------------------------------------------------------

-- What can still come off a line: its amount, less its share of the discount and what came
-- off before.
create function {{schema}}.line_left(p_line_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, l.amount_minor
    - ceil(l.amount_minor::numeric
        * coalesce((select sum(r.amount_minor) from {{schema}}.bill_reductions r
                    where r.invoice_id = l.invoice_id and r.kind = 'discount'), 0)
        / nullif((select sum(x.amount_minor) from {{schema}}.invoice_lines x
                  where x.invoice_id = l.invoice_id), 0))
    - coalesce((select sum(r.amount_minor) from {{schema}}.bill_reductions r
                where r.invoice_line_id = l.id), 0))::bigint
  from {{schema}}.invoice_lines l where l.id = p_line_id;
$$;

revoke execute on function {{schema}}.line_left(uuid) from authenticated;

-- What can be taken off each line of a bill, for the form.
create function {{schema}}.refundable_lines(p_invoice_id uuid)
returns table (line_id uuid, description text, left_minor bigint, done boolean, waiting boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.description, {{schema}}.line_left(l.id),
    (select c.done_at is not null from {{schema}}.charges c where c.invoice_line_id = l.id),
    exists (select 1 from {{schema}}.refunds f where f.invoice_line_id = l.id and f.status = 'waiting')
  from {{schema}}.invoice_lines l
  where l.invoice_id = p_invoice_id
    and ((select auth.uid()) is null or {{schema}}.can_bill() or {{schema}}.is_admin())
  -- What was not done comes first: it is what a refund is usually for.
  order by 4 nulls first, l.created_at, l.id;
$$;

grant execute on function {{schema}}.refundable_lines(uuid) to authenticated;

create function {{schema}}.ask_refund(
  p_line_id uuid, p_amount_minor bigint, p_method text, p_reason text, p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice {{schema}}.invoices%rowtype;
  v_id uuid;
begin
  perform {{schema}}.require_billing_role();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select i.* into v_invoice from {{schema}}.invoices i
  join {{schema}}.invoice_lines l on l.invoice_id = i.id
  where l.id = p_line_id for update of i;
  if not found then
    raise exception 'Choose what was not given' using errcode = 'P0002';
  end if;
  if v_invoice.status in ('draft', 'void') then
    raise exception 'This bill is not open for a refund' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.refunds f
             where f.invoice_line_id = p_line_id and f.status = 'waiting') then
    raise exception 'The Admin is already asked about this' using errcode = '23514';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Enter the amount' using errcode = '23514';
  end if;
  if p_amount_minor > {{schema}}.line_left(p_line_id) then
    raise exception 'This is more than what was charged for it' using errcode = '23514';
  end if;
  insert into {{schema}}.refunds
    (invoice_id, kind, invoice_line_id, amount_minor, currency, method, reference, reason)
  values (v_invoice.id, 'not_given', p_line_id, p_amount_minor, v_invoice.currency, p_method,
          nullif(trim(p_reference), ''), left(trim(p_reason), 500))
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.ask_refund(uuid, bigint, text, text, text) to authenticated;

-- The payments on the same receipt as this one, itself included.
create function {{schema}}.receipt_of(p_payment_id uuid)
returns table (payment_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  with receipt as (
    select r.id, r.payment_id from {{schema}}.receipts r
    where r.payment_id = p_payment_id
      or r.id = (select rp.receipt_id from {{schema}}.receipt_payments rp
                 where rp.payment_id = p_payment_id)
  )
  select r.payment_id from receipt r
  union
  select rp.payment_id from {{schema}}.receipt_payments rp join receipt r on r.id = rp.receipt_id;
$$;

revoke execute on function {{schema}}.receipt_of(uuid) from authenticated;

create function {{schema}}.ask_payment_cancel(p_payment_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment {{schema}}.payments%rowtype;
  v_main uuid;
  v_id uuid;
begin
  perform {{schema}}.require_billing_role();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  -- The whole receipt, so the question is always about its first payment.
  select r.payment_id into v_main from {{schema}}.receipts r
  where r.payment_id in (select x.payment_id from {{schema}}.receipt_of(p_payment_id) x);
  select * into v_payment from {{schema}}.payments where id = v_main;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform 1 from {{schema}}.invoices where id = v_payment.invoice_id for update;
  select * into v_payment from {{schema}}.payments where id = v_main;
  if v_payment.status = 'void' then
    raise exception 'This payment is already cancelled' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.refunds f where f.payment_id = v_main and f.status = 'waiting') then
    raise exception 'The Admin is already asked about this' using errcode = '23514';
  end if;
  insert into {{schema}}.refunds (invoice_id, kind, payment_id, amount_minor, currency, method, reason)
  values (v_payment.invoice_id, 'payment', v_main,
          (select sum(p.amount_minor) from {{schema}}.payments p
           where p.id in (select x.payment_id from {{schema}}.receipt_of(v_main) x)),
          v_payment.currency, v_payment.method, left(trim(p_reason), 500))
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.ask_payment_cancel(uuid, text) to authenticated;

create function {{schema}}.withdraw_refund(p_refund_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_billing_role();
  update {{schema}}.refunds
  set status = 'withdrawn', decided_at = now(), decided_by = (select auth.uid())
  where id = p_refund_id and status = 'waiting';
  if not found then
    raise exception 'This was already answered' using errcode = '23514';
  end if;
end;
$$;

grant execute on function {{schema}}.withdraw_refund(uuid) to authenticated;

create function {{schema}}.decide_refund(p_refund_id uuid, p_approve boolean, p_note text default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := (select auth.uid());
  v_refund {{schema}}.refunds%rowtype;
  v_total bigint;
  v_paid bigint;
  v_back bigint;
begin
  if v_me is not null and not {{schema}}.is_admin() then
    raise exception 'Only the Admin can decide about a refund' using errcode = '42501';
  end if;
  if p_approve is null then
    raise exception 'Choose approve or refuse' using errcode = '22023';
  end if;
  select * into v_refund from {{schema}}.refunds where id = p_refund_id;
  if not found then
    raise exception 'Refund not found' using errcode = 'P0002';
  end if;
  -- The bill first, as everywhere else, so two people never wait for each other.
  perform 1 from {{schema}}.invoices where id = v_refund.invoice_id for update;
  select * into v_refund from {{schema}}.refunds where id = p_refund_id for update;
  if v_refund.status <> 'waiting' then
    raise exception 'This was already answered' using errcode = '23514';
  end if;
  if v_me is not null and (v_refund.asked_by = v_me or exists (
    select 1 from {{schema}}.payments p
    where p.invoice_id = v_refund.invoice_id and p.status = 'posted' and p.received_by = v_me
  )) then
    raise exception 'You asked for this or took the money, so another Admin has to decide'
      using errcode = '42501';
  end if;

  if not p_approve then
    if length(trim(coalesce(p_note, ''))) = 0 then
      raise exception 'Write why not' using errcode = '23514';
    end if;
    update {{schema}}.refunds
    set status = 'refused', decided_by = v_me, decided_at = now(), decision_note = left(trim(p_note), 500)
    where id = p_refund_id;
    return 0;
  end if;

  select b.total_minor, b.paid_minor into v_total, v_paid
  from {{schema}}.invoice_balances b where b.invoice_id = v_refund.invoice_id;

  if v_refund.kind = 'payment' then
    if v_paid < v_refund.amount_minor then
      raise exception 'Part of this money was given back already, so the payment cannot be cancelled'
        using errcode = '23514';
    end if;
    update {{schema}}.payments p
    set status = 'void', void_reason = v_refund.reason
    where p.id in (select x.payment_id from {{schema}}.receipt_of(v_refund.payment_id) x)
      and p.status = 'posted';
    v_back := null;
  else
    if v_refund.amount_minor > {{schema}}.line_left(v_refund.invoice_line_id) then
      raise exception 'This is more than what is left of it on the bill' using errcode = '23514';
    end if;
    insert into {{schema}}.bill_reductions (invoice_id, kind, invoice_line_id, amount_minor, reason)
    values (v_refund.invoice_id, 'not_given', v_refund.invoice_line_id, v_refund.amount_minor, v_refund.reason);
    v_back := greatest(0, v_paid - (v_total - v_refund.amount_minor));
  end if;
  update {{schema}}.refunds
  set status = 'approved', decided_by = v_me, decided_at = now(), paid_back_minor = v_back,
      decision_note = nullif(left(trim(p_note), 500), '')
  where id = p_refund_id;
  perform {{schema}}.refresh_invoice_status(v_refund.invoice_id);
  return coalesce(v_back, 0);
end;
$$;

grant execute on function {{schema}}.decide_refund(uuid, boolean, text) to authenticated;

-- The names on refunds and discounts, for the cashier too, who cannot read the list of users.
create function {{schema}}.refund_people()
returns table (user_id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (m.user_id) m.user_id, m.display_name
  from {{schema}}.memberships m
  where m.user_id in (select f.asked_by from {{schema}}.refunds f
                      union select f.decided_by from {{schema}}.refunds f
                      union select r.created_by from {{schema}}.bill_reductions r)
    and ((select auth.uid()) is null or {{schema}}.can_bill() or {{schema}}.is_admin())
  order by m.user_id, m.created_at;
$$;

grant execute on function {{schema}}.refund_people() to authenticated;

create or replace function {{schema}}.feature_open_work(p_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_id = 'product_sales' and exists (
      select 1 from {{schema}}.charges c
      where c.source = 'product' and c.done_at is null and c.cancelled_at is null
        and not exists (select 1 from {{schema}}.refunds f
                        where f.invoice_line_id = c.invoice_line_id and f.status = 'approved')
    ) then 'Some products are sold and not given to the patient yet. Finish them under Product sales first.'
  end;
$$;

-- Access -------------------------------------------------------------------------------------------------

alter table {{schema}}.bill_reductions enable row level security;
alter table {{schema}}.refunds enable row level security;
alter table {{schema}}.receipt_payments enable row level security;

revoke insert, update, delete on {{schema}}.bill_reductions from authenticated;
revoke insert, update, delete on {{schema}}.refunds from authenticated;
revoke insert, update, delete on {{schema}}.receipt_payments from authenticated;

create policy bill_reductions_read on {{schema}}.bill_reductions
  for select to authenticated using ((select {{schema}}.can_bill()) or (select {{schema}}.is_admin()));
create policy refunds_read on {{schema}}.refunds
  for select to authenticated using ((select {{schema}}.can_bill()) or (select {{schema}}.is_admin()));
create policy receipt_payments_read on {{schema}}.receipt_payments
  for select to authenticated using ((select {{schema}}.can_bill()) or (select {{schema}}.is_admin()));

select {{schema}}.enable_audit('{{schema}}.bill_reductions');
select {{schema}}.enable_audit('{{schema}}.refunds');
select {{schema}}.enable_audit('{{schema}}.receipt_payments');
