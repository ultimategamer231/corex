-- Hospital & Clinic Management, pharmacy stock (docs/clinic-plan.md, H9): stock that changes only
-- by a delivery, a medicine given out or a count (CLN-26); the batch that ends first goes first,
-- and nothing past its date (CLN-27); the pharmacist confirms the allergies (CLN-28). A bill says
-- "Medicine from the pharmacy" and never which one, because the cashier and the Admin read bills.

create function {{schema}}.is_pharmacist()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['pharmacist']);
$$;
grant execute on function {{schema}}.is_pharmacist() to authenticated, service_role;

create function {{schema}}.require_pharmacist()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_pharmacist() then
    raise exception 'Only the pharmacist can do this' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('pharmacy') then
    raise exception 'Pharmacy stock is switched off' using errcode = '23514';
  end if;
end;
$$;
revoke execute on function {{schema}}.require_pharmacist() from authenticated;

-- Tables -----------------------------------------------------------------------------------------

create table {{schema}}.medicines (
  id uuid primary key default gen_random_uuid(),
  -- With the strength, as the doctor writes it.
  name text not null check (length(trim(name)) between 1 and 120),
  -- What one is: a tablet, a bottle, a sachet.
  form text not null check (length(trim(form)) between 1 and 40),
  -- For one. Empty: the Admin has not set it yet. Zero: it costs nothing.
  price_minor bigint check (price_minor between 0 and 1000000000),
  currency text check (currency in ('USD', 'LRD')),
  -- At this number or less it is time to order.
  low_at integer not null default 0 check (low_at between 0 and 1000000),
  active boolean not null default true,
  counted_at timestamptz,
  counted_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((price_minor is null) = (currency is null))
);
create unique index medicines_name_key on {{schema}}.medicines (lower(name));
create trigger medicines_never_delete before delete on {{schema}}.medicines
  for each row execute function {{schema}}.never_delete();

create table {{schema}}.medicine_batches (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references {{schema}}.medicines (id),
  batch_no text check (length(trim(batch_no)) between 1 and 40),
  -- The last day it can be used.
  expires_on date not null,
  units_left integer not null default 0 check (units_left >= 0),
  created_at timestamptz not null default now()
);
create unique index medicine_batches_key
  on {{schema}}.medicine_batches (medicine_id, expires_on, lower(coalesce(batch_no, '')));
create trigger medicine_batches_never_delete before delete on {{schema}}.medicine_batches
  for each row execute function {{schema}}.never_delete();

create table {{schema}}.deliveries (
  -- Made by the page, so a second press is the same delivery.
  id uuid primary key,
  supplier text check (length(trim(supplier)) between 1 and 120),
  received_by uuid default auth.uid(),
  received_at timestamptz not null default now()
);
create table {{schema}}.ward_rounds (
  id uuid primary key,
  ward_id uuid not null references {{schema}}.wards (id),
  brought_by uuid default auth.uid(),
  brought_at timestamptz not null default now()
);

-- What the pharmacist does with one line of a prescription. `counter`: for the patient, paid
-- first. `ward`: brought to the ward, on the bill of the stay. `elsewhere`: not from here.
create table {{schema}}.dispensings (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references {{schema}}.prescription_items (id),
  patient_id uuid not null references {{schema}}.patients (id),
  kind text not null check (kind in ('counter', 'ward', 'elsewhere')),
  medicine_id uuid references {{schema}}.medicines (id),
  quantity integer check (quantity between 1 and 10000),
  charge_id uuid references {{schema}}.charges (id),
  round_id uuid references {{schema}}.ward_rounds (id),
  -- The allergies the pharmacist saw, as they were that day.
  allergies_seen text,
  prepared_by uuid default auth.uid(),
  prepared_at timestamptz not null default clock_timestamp(),
  given_by uuid,
  given_at timestamptz,
  undone_by uuid,
  undone_at timestamptz,
  undo_reason text check (length(trim(undo_reason)) between 1 and 300),
  check ((kind = 'elsewhere') = (medicine_id is null)),
  check ((medicine_id is null) = (quantity is null)),
  check ((kind = 'ward') = (round_id is not null)),
  check ((undone_at is null) = (undo_reason is null)),
  check (undone_at is null or given_at is null)
);
create unique index dispensings_once on {{schema}}.dispensings (item_id)
  where kind <> 'ward' and undone_at is null;
create unique index dispensings_round_once on {{schema}}.dispensings (round_id, item_id)
  where round_id is not null;
create index dispensings_item_idx on {{schema}}.dispensings (item_id, prepared_at);
create index dispensings_open_idx on {{schema}}.dispensings (medicine_id)
  where given_at is null and undone_at is null;
create index dispensings_charge_idx on {{schema}}.dispensings (charge_id);
create trigger dispensings_never_delete before delete on {{schema}}.dispensings
  for each row execute function {{schema}}.never_delete();

-- Every change of the stock, never changed later (CLN-26). `undo`: a medicine that was marked as
-- given by mistake is back on the shelf.
create table {{schema}}.stock_moves (
  id uuid primary key default gen_random_uuid(),
  medicine_id uuid not null references {{schema}}.medicines (id),
  batch_id uuid not null references {{schema}}.medicine_batches (id),
  kind text not null check (kind in ('delivery', 'given', 'undo', 'count')),
  quantity integer not null check (quantity <> 0),
  -- In this batch, after the change.
  left_after integer not null check (left_after >= 0),
  reason text check (length(trim(reason)) between 1 and 300),
  delivery_id uuid references {{schema}}.deliveries (id),
  dispensing_id uuid references {{schema}}.dispensings (id),
  moved_by uuid default auth.uid(),
  moved_at timestamptz not null default clock_timestamp(),
  check ((kind = 'delivery') = (delivery_id is not null)),
  check ((kind in ('given', 'undo')) = (dispensing_id is not null)),
  check (kind not in ('undo', 'count') or reason is not null),
  check (case kind when 'given' then quantity < 0 when 'count' then true else quantity > 0 end)
);
create index stock_moves_medicine_idx on {{schema}}.stock_moves (medicine_id, moved_at desc);
create index stock_moves_dispensing_idx on {{schema}}.stock_moves (dispensing_id)
  where dispensing_id is not null;
create index stock_moves_kind_idx on {{schema}}.stock_moves (kind, moved_at desc);
create trigger stock_moves_never_change before update or delete on {{schema}}.stock_moves
  for each row execute function {{schema}}.never_change();

alter table {{schema}}.charges
  drop constraint charges_source_check,
  add constraint charges_source_check
    check (source in ('consultation', 'order', 'product', 'plan', 'plan_part', 'night', 'medicine'));

-- One place changes a batch, and writes it down in the same step.
create function {{schema}}.move_stock(
  p_batch_id uuid, p_kind text, p_quantity integer, p_reason text default null,
  p_delivery_id uuid default null, p_dispensing_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch {{schema}}.medicine_batches%rowtype;
begin
  update {{schema}}.medicine_batches set units_left = units_left + p_quantity
  where id = p_batch_id returning * into v_batch;
  insert into {{schema}}.stock_moves
    (medicine_id, batch_id, kind, quantity, left_after, reason, delivery_id, dispensing_id)
  values (v_batch.medicine_id, v_batch.id, p_kind, p_quantity, v_batch.units_left,
          nullif(left(trim(p_reason), 300), ''), p_delivery_id, p_dispensing_id);
end;
$$;
revoke execute on function {{schema}}.move_stock(uuid, text, integer, text, uuid, uuid) from authenticated;

-- The batch that ends first is used first, and never one past its date (CLN-27).
create function {{schema}}.take_stock(p_medicine_id uuid, p_quantity integer, p_dispensing_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_need integer := p_quantity;
  v_take integer;
  v_batch {{schema}}.medicine_batches%rowtype;
begin
  -- One at a time for a medicine, so the last box is not given to two people.
  select name into v_name from {{schema}}.medicines where id = p_medicine_id for update;
  for v_batch in
    select * from {{schema}}.medicine_batches b
    where b.medicine_id = p_medicine_id and b.units_left > 0 and b.expires_on >= {{schema}}.local_today()
    order by b.expires_on, b.created_at, b.id for update
  loop
    v_take := least(v_need, v_batch.units_left);
    perform {{schema}}.move_stock(v_batch.id, 'given', -v_take, null, null, p_dispensing_id);
    v_need := v_need - v_take;
    exit when v_need = 0;
  end loop;
  if v_need > 0 then
    raise exception 'Only % left of %', p_quantity - v_need, v_name using errcode = '23514';
  end if;
end;
$$;
revoke execute on function {{schema}}.take_stock(uuid, integer, uuid) from authenticated;

-- What is promised to patients who paid, or whose bill was made in the last day.
create function {{schema}}.medicine_promised(p_medicine_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(d.quantity), 0)::integer
  from {{schema}}.dispensings d left join {{schema}}.charges c on c.id = d.charge_id
  where d.medicine_id = p_medicine_id and d.kind = 'counter' and d.given_at is null
    and d.undone_at is null
    and (d.prepared_at > now() - interval '1 day'
         or (c.invoice_id is not null and {{schema}}.bill_settled(c.invoice_id)));
$$;
revoke execute on function {{schema}}.medicine_promised(uuid) from authenticated;

-- The list of medicines -------------------------------------------------------------------------

create function {{schema}}.set_medicine(
  p_name text, p_form text, p_low_at integer default 0, p_active boolean default true,
  p_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_form text := trim(coalesce(p_form, ''));
  v_id uuid := p_id;
begin
  if not {{schema}}.is_admin() then
    perform {{schema}}.require_pharmacist();
  elsif not {{schema}}.feature_on('pharmacy') then
    raise exception 'Pharmacy stock is switched off' using errcode = '23514';
  end if;
  if v_name = '' or v_form = '' then
    raise exception 'Write the medicine and what one is' using errcode = '23514';
  end if;
  if p_low_at is null or p_low_at not between 0 and 1000000 then
    raise exception 'Enter when to order again' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.medicines m
             where lower(m.name) = lower(v_name) and m.id is distinct from p_id) then
    raise exception '% is on the list already', v_name using errcode = '23505';
  end if;
  if p_id is null then
    insert into {{schema}}.medicines (name, form, low_at) values (v_name, v_form, p_low_at)
    returning id into v_id;
    return v_id;
  end if;
  perform 1 from {{schema}}.medicines where id = p_id for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if not coalesce(p_active, true) and exists (
    select 1 from {{schema}}.medicine_batches b where b.medicine_id = p_id and b.units_left > 0
  ) then
    raise exception 'There is still some left. Count it to zero first.' using errcode = '23514';
  end if;
  update {{schema}}.medicines
  set name = v_name, form = v_form, low_at = p_low_at, active = coalesce(p_active, true)
  where id = p_id;
  return p_id;
end;
$$;
grant execute on function {{schema}}.set_medicine(text, text, integer, boolean, uuid) to authenticated;

-- Prices come from the Admin (CLN-32). What is on a bill keeps its price.
create function {{schema}}.set_medicine_price(p_id uuid, p_price_minor bigint, p_currency text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_admin() then
    raise exception 'Only the Admin sets prices' using errcode = '42501';
  end if;
  if p_price_minor is null or p_price_minor not between 0 and 1000000000
    or p_currency is null or p_currency not in ('USD', 'LRD') then
    raise exception 'Enter the price' using errcode = '23514';
  end if;
  update {{schema}}.medicines set price_minor = p_price_minor, currency = p_currency where id = p_id;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
end;
$$;
grant execute on function {{schema}}.set_medicine_price(uuid, bigint, text) to authenticated;

-- `p_lines`: [{"medicine_id", "quantity", "expires_on", "batch_no"}].
create function {{schema}}.add_delivery(p_id uuid, p_lines jsonb, p_supplier text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_medicine {{schema}}.medicines%rowtype;
  v_quantity integer;
  v_expires date;
  v_no text;
  v_batch uuid;
begin
  perform {{schema}}.require_pharmacist();
  if p_id is null or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines) not between 1 and 100 then
    raise exception 'Write what was delivered' using errcode = '23514';
  end if;
  insert into {{schema}}.deliveries (id, supplier) values (p_id, nullif(left(trim(p_supplier), 120), ''))
  on conflict (id) do nothing;
  if not found then
    return;
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) order by value ->> 'medicine_id' loop
    select * into v_medicine from {{schema}}.medicines
    where id = (v_line ->> 'medicine_id')::uuid and active for update;
    if not found then
      raise exception 'Choose a medicine from the list' using errcode = '23514';
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    v_expires := (v_line ->> 'expires_on')::date;
    v_no := nullif(trim(v_line ->> 'batch_no'), '');
    if v_quantity is null or v_quantity not between 1 and 1000000 then
      raise exception 'Enter how many of % came', v_medicine.name using errcode = '23514';
    end if;
    if v_expires is null or v_expires <= {{schema}}.local_today() then
      raise exception 'Check the date on %: it must be still to come', v_medicine.name
        using errcode = '23514';
    end if;
    insert into {{schema}}.medicine_batches (medicine_id, batch_no, expires_on)
    values (v_medicine.id, v_no, v_expires)
    on conflict (medicine_id, expires_on, lower(coalesce(batch_no, ''))) do nothing;
    select b.id into v_batch from {{schema}}.medicine_batches b
    where b.medicine_id = v_medicine.id and b.expires_on = v_expires
      and lower(coalesce(b.batch_no, '')) = lower(coalesce(v_no, ''));
    perform {{schema}}.move_stock(v_batch, 'delivery', v_quantity, null, p_id);
  end loop;
end;
$$;
grant execute on function {{schema}}.add_delivery(uuid, jsonb, text) to authenticated;

-- `p_lines`: [{"batch_id", "was", "counted"}] with every batch that has something left. A
-- difference needs a reason, and the Admin sees it (CLN-26).
create function {{schema}}.count_stock(p_medicine_id uuid, p_lines jsonb, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_batch {{schema}}.medicine_batches%rowtype;
  v_counted integer;
  v_difference integer := 0;
begin
  perform {{schema}}.require_pharmacist();
  perform 1 from {{schema}}.medicines where id = p_medicine_id for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then
    raise exception 'Write what you counted' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.medicine_batches b
    where b.medicine_id = p_medicine_id and b.units_left > 0
      and not exists (select 1 from jsonb_array_elements(p_lines) l
                      where (l ->> 'batch_id')::uuid = b.id)
  ) then
    raise exception 'The stock changed while you were counting. Open the page again.' using errcode = '23514';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    select * into v_batch from {{schema}}.medicine_batches
    where id = (v_line ->> 'batch_id')::uuid and medicine_id = p_medicine_id for update;
    if not found then
      raise exception 'Medicine not found' using errcode = 'P0002';
    end if;
    if v_batch.units_left is distinct from (v_line ->> 'was')::integer then
      raise exception 'The stock changed while you were counting. Open the page again.'
        using errcode = '23514';
    end if;
    v_counted := (v_line ->> 'counted')::integer;
    if v_counted is null or v_counted not between 0 and 1000000 then
      raise exception 'Write what you counted' using errcode = '23514';
    end if;
    if v_counted <> v_batch.units_left then
      if length(trim(coalesce(p_reason, ''))) = 0 then
        raise exception 'The number differs. Write why.' using errcode = '23514';
      end if;
      perform {{schema}}.move_stock(v_batch.id, 'count', v_counted - v_batch.units_left, p_reason);
      v_difference := v_difference + v_counted - v_batch.units_left;
    end if;
  end loop;
  update {{schema}}.medicines set counted_at = now(), counted_by = (select auth.uid())
  where id = p_medicine_id;
  return v_difference;
end;
$$;
grant execute on function {{schema}}.count_stock(uuid, jsonb, text) to authenticated;

-- Giving out -------------------------------------------------------------------------------------

-- A line the ward gives during a stay; everything else goes over the counter.
create function {{schema}}.is_ward_item(p_item {{schema}}.prescription_items)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not p_item.for_home and exists (
    select 1 from {{schema}}.admissions a
    where a.encounter_id = p_item.encounter_id and a.status in ('in', 'left'));
$$;
revoke execute on function {{schema}}.is_ward_item({{schema}}.prescription_items) from authenticated;

-- Nobody waits for money in an emergency (CLN-15), or when leaving a bed (CLN-25).
create function {{schema}}.gives_before_paying(p_encounter_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from {{schema}}.queue_entries q
                 where q.encounter_id = p_encounter_id and q.emergency_at is not null)
    or exists (select 1 from {{schema}}.admissions a
               where a.encounter_id = p_encounter_id and a.status in ('waiting', 'in', 'left'));
$$;
revoke execute on function {{schema}}.gives_before_paying(uuid) from authenticated;

-- What becomes of a prepared line: `to_pay`, `ready`, `refund` (the money goes back) or `given`.
create function {{schema}}.dispensing_state(p {{schema}}.dispensings, p_encounter_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.kind = 'elsewhere' then 'elsewhere'
    when p.given_at is not null then 'given'
    when exists (select 1 from {{schema}}.charges c join {{schema}}.refunds f
                   on f.invoice_line_id = c.invoice_line_id and f.status in ('waiting', 'approved')
                 where c.id = p.charge_id) then 'refund'
    when p.charge_id is null or {{schema}}.gives_before_paying(p_encounter_id) then 'ready'
    when exists (select 1 from {{schema}}.charges c
                 where c.id = p.charge_id and c.invoice_id is not null
                   and {{schema}}.bill_settled(c.invoice_id)) then 'ready'
    else 'to_pay'
  end;
$$;
revoke execute on function {{schema}}.dispensing_state({{schema}}.dispensings, uuid) from authenticated;

-- Checks one line before it is prepared or brought to a ward, and gives the allergies back.
create function {{schema}}.pharmacy_item(p_item_id uuid, p_ward boolean, p_allergies_seen boolean)
returns {{schema}}.prescription_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item {{schema}}.prescription_items%rowtype;
  v_patient {{schema}}.patients%rowtype;
begin
  select * into v_item from {{schema}}.prescription_items where id = p_item_id for update;
  if not found or {{schema}}.is_ward_item(v_item) <> p_ward then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if v_item.stopped_at is not null then
    raise exception 'The doctor has taken % off', v_item.medicine using errcode = '23514';
  end if;
  select * into v_patient from {{schema}}.patients where id = v_item.patient_id;
  -- CLN-28, as when the doctor writes it.
  if v_patient.has_allergies and not coalesce(p_allergies_seen, false) then
    raise exception 'Check the allergies first: %',
      coalesce(nullif(trim(v_patient.allergy_notes), ''), 'see the patient record')
      using errcode = '23514';
  end if;
  v_item.allergies_seen := case when v_patient.has_allergies
    then coalesce(nullif(trim(v_patient.allergy_notes), ''), 'Allergies on record') end;
  return v_item;
end;
$$;
revoke execute on function {{schema}}.pharmacy_item(uuid, boolean, boolean) from authenticated;

create function {{schema}}.pharmacy_medicine(p_medicine_id uuid, p_quantity integer)
returns {{schema}}.medicines
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_medicine {{schema}}.medicines%rowtype;
begin
  select * into v_medicine from {{schema}}.medicines where id = p_medicine_id and active for update;
  if not found then
    raise exception 'Choose a medicine from the stock' using errcode = '23514';
  end if;
  if p_quantity is null or p_quantity not between 1 and 10000 then
    raise exception 'Enter how many of %', v_medicine.name using errcode = '23514';
  end if;
  if v_medicine.price_minor is null then
    raise exception '% has no price yet. The Admin sets it.', v_medicine.name using errcode = '23514';
  end if;
  return v_medicine;
end;
$$;
revoke execute on function {{schema}}.pharmacy_medicine(uuid, integer) from authenticated;

create function {{schema}}.charge_medicine(
  p_item {{schema}}.prescription_items, p_medicine {{schema}}.medicines, p_quantity integer, p_done boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_medicine.price_minor = 0 then
    return null;
  end if;
  insert into {{schema}}.charges
    (patient_id, description, unit_price_minor, currency, source, encounter_id, done_at, done_by)
  values (p_item.patient_id, 'Medicine from the pharmacy', p_medicine.price_minor * p_quantity,
          p_medicine.currency, 'medicine', p_item.encounter_id,
          case when p_done then now() end, case when p_done then (select auth.uid()) end)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function {{schema}}.charge_medicine(
  {{schema}}.prescription_items, {{schema}}.medicines, integer, boolean) from authenticated;

-- `p_lines`: [{"item_id", "medicine_id", "quantity"}], or only "item_id" for a medicine that the
-- patient gets elsewhere. The cashier sees the amount at once.
create function {{schema}}.prepare_medicines(p_lines jsonb, p_allergies_seen boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_item {{schema}}.prescription_items%rowtype;
  v_medicine {{schema}}.medicines%rowtype;
  v_quantity integer;
  v_left integer;
begin
  perform {{schema}}.require_pharmacist();
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 50 then
    raise exception 'Choose at least one medicine' using errcode = '23514';
  end if;
  for v_line in
    select * from jsonb_array_elements(p_lines) order by value ->> 'medicine_id', value ->> 'item_id'
  loop
    v_item := {{schema}}.pharmacy_item((v_line ->> 'item_id')::uuid, false, p_allergies_seen);
    if exists (select 1 from {{schema}}.dispensings d
               where d.item_id = v_item.id and d.kind <> 'ward' and d.undone_at is null) then
      raise exception '% is prepared already. Open the page again.', v_item.medicine using errcode = '23505';
    end if;
    if v_line ->> 'medicine_id' is null then
      insert into {{schema}}.dispensings (item_id, patient_id, kind, allergies_seen)
      values (v_item.id, v_item.patient_id, 'elsewhere', v_item.allergies_seen);
      continue;
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    v_medicine := {{schema}}.pharmacy_medicine((v_line ->> 'medicine_id')::uuid, v_quantity);
    select coalesce(sum(b.units_left), 0) - {{schema}}.medicine_promised(v_medicine.id) into v_left
    from {{schema}}.medicine_batches b
    where b.medicine_id = v_medicine.id and b.expires_on >= {{schema}}.local_today();
    if v_left < v_quantity then
      raise exception 'Only % left of %', greatest(v_left, 0), v_medicine.name using errcode = '23514';
    end if;
    insert into {{schema}}.dispensings (item_id, patient_id, kind, medicine_id, quantity, charge_id, allergies_seen)
    values (v_item.id, v_item.patient_id, 'counter', v_medicine.id, v_quantity,
            {{schema}}.charge_medicine(v_item, v_medicine, v_quantity, false), v_item.allergies_seen);
  end loop;
end;
$$;
grant execute on function {{schema}}.prepare_medicines(jsonb, boolean) to authenticated;

create function {{schema}}.give_medicines(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_given {{schema}}.dispensings%rowtype;
  v_item {{schema}}.prescription_items%rowtype;
  v_state text;
  v_count integer := 0;
begin
  perform {{schema}}.require_pharmacist();
  -- The lines first, like the doctor who takes one off at the same second.
  perform 1 from {{schema}}.prescription_items x
  where x.id in (select d.item_id from {{schema}}.dispensings d where d.id = any (p_ids))
  order by x.id for share;
  for v_given in
    select * from {{schema}}.dispensings d where d.id = any (p_ids) and d.kind = 'counter'
    order by d.medicine_id, d.id for update
  loop
    -- A second press is the same hand-over.
    continue when v_given.given_at is not null;
    select * into v_item from {{schema}}.prescription_items where id = v_given.item_id;
    if v_given.undone_at is not null or v_item.stopped_at is not null then
      raise exception '% was taken off. Open the page again.', v_item.medicine using errcode = '23514';
    end if;
    v_state := {{schema}}.dispensing_state(v_given, v_item.encounter_id);
    if v_state = 'to_pay' then
      raise exception 'This is not paid yet. Send the patient to the cashier.' using errcode = '23514';
    elsif v_state = 'refund' then
      raise exception 'The money for this is being given back' using errcode = '23514';
    end if;
    perform {{schema}}.take_stock(v_given.medicine_id, v_given.quantity, v_given.id);
    update {{schema}}.dispensings set given_at = now(), given_by = (select auth.uid()) where id = v_given.id;
    update {{schema}}.charges set done_at = now(), done_by = (select auth.uid()) where id = v_given.charge_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;
grant execute on function {{schema}}.give_medicines(uuid[]) to authenticated;

-- A mistake. Marked as given: the medicine is back on the shelf and waits again. Only prepared:
-- the line is new again, and nothing is to be paid.
create function {{schema}}.undo_medicine(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_given {{schema}}.dispensings%rowtype;
  v_charge {{schema}}.charges%rowtype;
  v_move record;
begin
  perform {{schema}}.require_pharmacist();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select * into v_given from {{schema}}.dispensings where id = p_id for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if v_given.undone_at is not null then
    return;
  end if;
  select * into v_charge from {{schema}}.charges where id = v_given.charge_id for update;
  if v_given.given_at is not null then
    if v_given.kind = 'ward' and v_charge.invoice_id is not null then
      raise exception 'This is on a bill already. The cashier asks for the money back.' using errcode = '23514';
    end if;
    perform 1 from {{schema}}.medicines where id = v_given.medicine_id for update;
    -- What is still out from this line, batch by batch.
    for v_move in
      select m.batch_id, -sum(m.quantity)::integer as units from {{schema}}.stock_moves m
      where m.dispensing_id = p_id group by m.batch_id having sum(m.quantity) < 0 order by m.batch_id
    loop
      perform {{schema}}.move_stock(v_move.batch_id, 'undo', v_move.units, p_reason, null, p_id);
    end loop;
    if v_given.kind = 'counter' then
      update {{schema}}.dispensings set given_at = null, given_by = null where id = p_id;
      update {{schema}}.charges set done_at = null, done_by = null where id = v_charge.id;
      return;
    end if;
  elsif v_charge.invoice_id is not null and not exists (
    select 1 from {{schema}}.refunds f
    where f.invoice_line_id = v_charge.invoice_line_id and f.status = 'approved'
  ) then
    raise exception 'This is on a bill already. The cashier gives the money back first.'
      using errcode = '23514';
  end if;
  update {{schema}}.dispensings
  set given_at = null, given_by = null, undone_at = now(), undone_by = (select auth.uid()),
      undo_reason = left(trim(p_reason), 300)
  where id = p_id;
  update {{schema}}.charges
  set done_at = null, done_by = null, cancelled_at = now(), cancelled_by = (select auth.uid()),
      cancel_reason = 'Taken back by the pharmacy'
  where id = v_charge.id and invoice_id is null and cancelled_at is null;
end;
$$;
grant execute on function {{schema}}.undo_medicine(uuid, text) to authenticated;

-- One round to a ward: `p_lines` as in `prepare_medicines`. It goes on the bill of the stay.
create function {{schema}}.bring_to_ward(
  p_id uuid, p_ward_id uuid, p_lines jsonb, p_allergies_seen boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_item {{schema}}.prescription_items%rowtype;
  v_medicine {{schema}}.medicines%rowtype;
  v_quantity integer;
  v_dispensing uuid;
begin
  perform {{schema}}.require_pharmacist();
  if p_id is null or jsonb_typeof(p_lines) is distinct from 'array'
    or jsonb_array_length(p_lines) not between 1 and 200 then
    raise exception 'Write how many of at least one medicine' using errcode = '23514';
  end if;
  insert into {{schema}}.ward_rounds (id, ward_id) values (p_id, p_ward_id) on conflict (id) do nothing;
  if not found then
    return;
  end if;
  for v_line in
    select * from jsonb_array_elements(p_lines) order by value ->> 'medicine_id', value ->> 'item_id'
  loop
    v_item := {{schema}}.pharmacy_item((v_line ->> 'item_id')::uuid, true, p_allergies_seen);
    if not exists (
      select 1 from {{schema}}.admissions a
      join {{schema}}.bed_stays b on b.admission_id = a.id and b.until_at is null
      join {{schema}}.beds d on d.id = b.bed_id
      where a.encounter_id = v_item.encounter_id and a.status = 'in' and d.ward_id = p_ward_id
    ) then
      raise exception 'A patient is not in this ward any more. Open the page again.' using errcode = '23514';
    end if;
    v_quantity := (v_line ->> 'quantity')::integer;
    v_medicine := {{schema}}.pharmacy_medicine((v_line ->> 'medicine_id')::uuid, v_quantity);
    insert into {{schema}}.dispensings
      (item_id, patient_id, kind, medicine_id, quantity, charge_id, round_id, allergies_seen, given_at, given_by)
    values (v_item.id, v_item.patient_id, 'ward', v_medicine.id, v_quantity,
            {{schema}}.charge_medicine(v_item, v_medicine, v_quantity, true), p_id, v_item.allergies_seen,
            now(), (select auth.uid()))
    returning id into v_dispensing;
    perform {{schema}}.take_stock(v_medicine.id, v_quantity, v_dispensing);
  end loop;
end;
$$;
grant execute on function {{schema}}.bring_to_ward(uuid, uuid, jsonb, boolean) to authenticated;

-- The doctor may always take a medicine off. What was prepared is then not given and not billed.
create function {{schema}}.prescription_items_stopped()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.charges c
  set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = 'Taken off by the doctor'
  from {{schema}}.dispensings d
  where d.item_id = new.id and d.charge_id = c.id and d.given_at is null and d.undone_at is null
    and c.invoice_id is null and c.cancelled_at is null;
  -- With a bill it stays on the list of the pharmacy until the money is back.
  update {{schema}}.dispensings d
  set undone_at = now(), undone_by = (select auth.uid()), undo_reason = 'Taken off by the doctor'
  where d.item_id = new.id and d.given_at is null and d.undone_at is null and d.kind <> 'ward'
    and not exists (select 1 from {{schema}}.charges c where c.id = d.charge_id and c.invoice_id is not null);
  return new;
end;
$$;
revoke execute on function {{schema}}.prescription_items_stopped() from authenticated;
create trigger prescription_items_stopped after update of stopped_at on {{schema}}.prescription_items
  for each row when (new.stopped_at is not null and old.stopped_at is null)
  execute function {{schema}}.prescription_items_stopped();

-- Lists ------------------------------------------------------------------------------------------

-- The pharmacist reads names, allergies and prescriptions here, never the patient record.
-- `p_list`: `open` for what waits, `done` for what was given or bought elsewhere since `p_since`.
create function {{schema}}.pharmacy_list(p_list text default 'open', p_since timestamptz default null)
returns table (
  item_id uuid, encounter_id uuid, patient_id uuid, patient_number text, first_name text,
  middle_name text, last_name text, date_of_birth date, has_allergies boolean, allergy_notes text,
  doctor_name text, medicine text, dose text, how_often text, days integer, note text,
  written_at timestamptz, stopped boolean, dispensing_id uuid, medicine_id uuid, stock_name text,
  form text, quantity integer, amount_minor bigint, currency text, state text, given_at timestamptz,
  before_paying boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.item, l.encounter_id, l.patient_id, l.patient_number, l.first_name, l.middle_name, l.last_name,
    l.date_of_birth, l.has_allergies, l.allergy_notes, l.doctor, l.medicine, l.dose, l.how_often, l.days,
    l.note, l.written_at, l.stopped, l.dispensing, l.stock, l.stock_name, l.form, l.quantity, l.amount,
    l.currency, l.state, l.given_at, l.before_paying
  from (
    select x.id as item, d.prepared_at, x.encounter_id, x.patient_id, p.patient_number, p.first_name, p.middle_name, p.last_name,
      p.date_of_birth, p.has_allergies, p.allergy_notes,
      (select m.display_name from {{schema}}.memberships m
       where m.user_id = x.doctor_id order by m.role = 'clinician' desc, m.created_at limit 1) as doctor,
      x.medicine, x.dose, x.how_often, x.days, x.note, x.created_at as written_at,
      x.stopped_at is not null as stopped, d.id as dispensing, coalesce(d.medicine_id, s.id) as stock,
      coalesce(sd.name, s.name) as stock_name, coalesce(sd.form, s.form) as form, d.quantity,
      c.unit_price_minor * c.quantity as amount, c.currency,
      case when d.id is null then 'new' else {{schema}}.dispensing_state(d, x.encounter_id) end as state,
      coalesce(d.given_at, case when d.kind = 'elsewhere' then d.prepared_at end) as given_at,
      {{schema}}.gives_before_paying(x.encounter_id) as before_paying
    from {{schema}}.prescription_items x
    join {{schema}}.patients p on p.id = x.patient_id
    left join {{schema}}.dispensings d on d.item_id = x.id and d.kind <> 'ward' and d.undone_at is null
    left join {{schema}}.medicines sd on sd.id = d.medicine_id
    left join {{schema}}.medicines s on d.id is null and s.active and lower(s.name) = lower(x.medicine)
    left join {{schema}}.charges c on c.id = d.charge_id
    where {{schema}}.is_pharmacist()
      and (d.id is not null
           -- Nobody comes for a prescription of last month.
           or (x.stopped_at is null and x.created_at > now() - interval '7 days'
               and not {{schema}}.is_ward_item(x)))
      and case p_list
        when 'done' then coalesce(d.given_at, d.prepared_at) >= coalesce(p_since, now() - interval '1 day')
        else d.id is null or (d.given_at is null and d.kind = 'counter') end
  ) l
  where case p_list when 'done' then l.state in ('given', 'elsewhere')
                    -- One that was never paid leaves the list, and comes back with the money.
                    else l.state in ('new', 'ready', 'refund')
                      or (l.state = 'to_pay' and l.prepared_at > now() - interval '7 days') end
  order by case p_list when 'done' then null else l.written_at end, l.given_at desc, l.item
  limit 1000;
$$;
grant execute on function {{schema}}.pharmacy_list(text, timestamptz) to authenticated;

-- The medicines of everybody in a bed, and what was brought. For the pharmacist.
create function {{schema}}.pharmacy_wards(p_ward_id uuid default null)
returns table (
  ward_id uuid, ward_name text, bed_name text, item_id uuid, patient_id uuid, patient_number text,
  first_name text, middle_name text, last_name text, has_allergies boolean, allergy_notes text,
  medicine text, dose text, how_often text, note text, times time[], medicine_id uuid, stock_name text,
  form text, brought_at timestamptz, brought_quantity integer, brought_total integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select w.id, w.name, b.name, x.id, p.id, p.patient_number, p.first_name, p.middle_name, p.last_name,
    p.has_allergies, p.allergy_notes, x.medicine, x.dose, x.how_often, x.note,
    (select t.times from {{schema}}.medicine_times t where t.item_id = x.id and t.until_at is null),
    coalesce(last.medicine_id, s.id), coalesce(lm.name, s.name), coalesce(lm.form, s.form),
    last.given_at, last.quantity,
    (select coalesce(sum(d.quantity), 0)::integer from {{schema}}.dispensings d
     where d.item_id = x.id and d.kind = 'ward' and d.undone_at is null)
  from {{schema}}.admissions a
  join {{schema}}.bed_stays bs on bs.admission_id = a.id and bs.until_at is null
  join {{schema}}.beds b on b.id = bs.bed_id
  join {{schema}}.wards w on w.id = b.ward_id
  join {{schema}}.patients p on p.id = a.patient_id
  join {{schema}}.prescription_items x
    on x.encounter_id = a.encounter_id and not x.for_home and x.stopped_at is null
  left join lateral (
    select d.medicine_id, d.given_at, d.quantity from {{schema}}.dispensings d
    where d.item_id = x.id and d.kind = 'ward' and d.undone_at is null
    order by d.given_at desc, d.id limit 1
  ) last on true
  left join {{schema}}.medicines lm on lm.id = last.medicine_id
  left join {{schema}}.medicines s on s.active and lower(s.name) = lower(x.medicine)
  where a.status = 'in' and {{schema}}.is_pharmacist() and (p_ward_id is null or w.id = p_ward_id)
  order by w.name, length(b.name), b.name, x.created_at, x.id
  limit 1000;
$$;
grant execute on function {{schema}}.pharmacy_wards(uuid) to authenticated;

-- What is on the shelf. For the pharmacist and the Admin.
create function {{schema}}.medicine_stock(p_medicine_id uuid default null)
returns table (
  id uuid, name text, form text, price_minor bigint, currency text, low_at integer, active boolean,
  in_stock integer, promised integer, past_date integer, first_expiry date, used_30_days integer,
  counted_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.name, m.form, m.price_minor, m.currency, m.low_at, m.active,
    coalesce(b.usable, 0)::integer, {{schema}}.medicine_promised(m.id), coalesce(b.past, 0)::integer,
    b.first_expiry,
    coalesce((select -sum(v.quantity) from {{schema}}.stock_moves v
              where v.medicine_id = m.id and v.kind in ('given', 'undo')
                and v.moved_at > now() - interval '30 days'), 0)::integer,
    m.counted_at
  from {{schema}}.medicines m
  left join lateral (
    select sum(x.units_left) filter (where x.expires_on >= t.today) as usable,
           sum(x.units_left) filter (where x.expires_on < t.today) as past,
           min(x.expires_on) filter (where x.expires_on >= t.today) as first_expiry
    from {{schema}}.medicine_batches x cross join (select {{schema}}.local_today() as today) t
    where x.medicine_id = m.id and x.units_left > 0
  ) b on true
  where ({{schema}}.is_pharmacist() or {{schema}}.is_admin())
    and (p_medicine_id is null or m.id = p_medicine_id)
  order by lower(m.name), m.id;
$$;
grant execute on function {{schema}}.medicine_stock(uuid) to authenticated;

-- Every change of the stock with who made it, newest first. No patient is named, so the Admin
-- reads it too. `p_kind`: only counts, for example.
create function {{schema}}.stock_history(
  p_medicine_id uuid default null, p_kind text default null, p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  id uuid, medicine_id uuid, medicine text, form text, batch_no text, expires_on date, kind text,
  quantity integer, left_after integer, reason text, supplier text, moved_by text,
  moved_at timestamptz, total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, m.id, m.name, m.form, b.batch_no, b.expires_on, v.kind, v.quantity, v.left_after, v.reason,
    d.supplier,
    (select x.display_name from {{schema}}.memberships x
     where x.user_id = v.moved_by order by x.role = 'pharmacist' desc, x.created_at limit 1),
    v.moved_at, count(*) over ()
  from {{schema}}.stock_moves v
  join {{schema}}.medicines m on m.id = v.medicine_id
  join {{schema}}.medicine_batches b on b.id = v.batch_id
  left join {{schema}}.deliveries d on d.id = v.delivery_id
  where ({{schema}}.is_pharmacist() or {{schema}}.is_admin())
    and (p_medicine_id is null or v.medicine_id = p_medicine_id)
    and (p_kind is null or v.kind = p_kind)
  order by v.moved_at desc, v.id
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;
grant execute on function {{schema}}.stock_history(uuid, text, integer, integer) to authenticated;

-- Names for the doctor: the pharmacy's list with what is left, then names written before.
drop function {{schema}}.medicine_names();
create function {{schema}}.medicine_names()
returns table (medicine text, in_stock integer)
language sql
stable
security definer
set search_path = ''
as $$
  with used as (
    select lower(x.medicine) as key, (array_agg(x.medicine order by x.created_at desc))[1] as name,
           count(*) as times
    from {{schema}}.prescription_items x group by 1
  ),
  shelf as (
    select lower(m.name) as key, m.name,
      (select coalesce(sum(b.units_left), 0)::integer from {{schema}}.medicine_batches b
       where b.medicine_id = m.id and b.expires_on >= {{schema}}.local_today()) as units
    from {{schema}}.medicines m where m.active and {{schema}}.feature_on('pharmacy')
  )
  select coalesce(s.name, u.name), s.units
  from shelf s full join used u on u.key = s.key
  where {{schema}}.is_clinician()
  order by s.key is null, coalesce(u.times, 0) desc, coalesce(s.key, u.key)
  limit 400;
$$;
grant execute on function {{schema}}.medicine_names() to authenticated;

-- What the pharmacy did with the medicines of a visit, for the doctor.
create function {{schema}}.visit_dispensings(p_encounter_id uuid)
returns table (item_id uuid, kind text, state text, quantity integer, at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select d.item_id, d.kind, {{schema}}.dispensing_state(d, p_encounter_id), d.quantity,
    coalesce(d.given_at, d.prepared_at)
  from {{schema}}.dispensings d join {{schema}}.prescription_items x on x.id = d.item_id
  where x.encounter_id = p_encounter_id and d.undone_at is null and {{schema}}.is_clinician()
  order by d.prepared_at, d.id;
$$;
grant execute on function {{schema}}.visit_dispensings(uuid) to authenticated;

-- As in 0005, without medicines: the pharmacy looks after them, also after the visit is closed.
create or replace function {{schema}}.visit_services(p_encounter_id uuid)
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
  where c.encounter_id = p_encounter_id and c.cancelled_at is null and c.source <> 'medicine'
    and ((select auth.uid()) is null or {{schema}}.is_clinical())
  order by c.created_at, c.id;
$$;

-- As in 0009, with the pharmacy.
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
    when p_id = 'lab_tests' and exists (
      select 1 from {{schema}}.lab_requests r join {{schema}}.charges c on c.id = r.charge_id
      where r.sent_at is null and c.cancelled_at is null
        and not exists (select 1 from {{schema}}.refunds f
                        where f.invoice_line_id = c.invoice_line_id and f.status = 'approved')
    ) then 'Some lab tests still wait for a result. Send the results or take the tests off first.'
    when p_id = 'treatment_plans' and exists (
      select 1 from {{schema}}.treatment_plans p where p.status = 'accepted'
    ) then 'Some patients are in the middle of a treatment plan. Finish or stop those plans first.'
    when p_id = 'booking_deposit' and exists (
      select 1 from {{schema}}.deposits d where d.booking_id is not null and d.status = 'waiting'
    ) then 'Some booking deposits still wait for a check. Check them under Deposits first.'
    when p_id = 'wards' and exists (
      select 1 from {{schema}}.admissions a where a.status in ('waiting', 'in')
    ) then 'Some patients are in a bed or wait for one. Finish those stays under Wards first.'
    when p_id = 'pharmacy' and exists (
      select 1 from {{schema}}.dispensings d join {{schema}}.charges c on c.id = d.charge_id
      where d.kind = 'counter' and d.given_at is null and d.undone_at is null and c.invoice_id is not null
        and not exists (select 1 from {{schema}}.refunds f
                        where f.invoice_line_id = c.invoice_line_id and f.status = 'approved')
    ) then 'Some medicines are on a bill and not given to the patient yet. Finish them under Pharmacy first.'
  end;
$$;

-- Access -----------------------------------------------------------------------------------------

alter table {{schema}}.medicines enable row level security;
alter table {{schema}}.medicine_batches enable row level security;
alter table {{schema}}.deliveries enable row level security;
alter table {{schema}}.ward_rounds enable row level security;
alter table {{schema}}.dispensings enable row level security;
alter table {{schema}}.stock_moves enable row level security;

revoke insert, update, delete on {{schema}}.medicines, {{schema}}.medicine_batches, {{schema}}.deliveries,
  {{schema}}.ward_rounds, {{schema}}.dispensings, {{schema}}.stock_moves from authenticated;

create policy medicines_read on {{schema}}.medicines
  for select to authenticated using ((select {{schema}}.is_pharmacist() or {{schema}}.is_admin()));
create policy medicine_batches_read on {{schema}}.medicine_batches
  for select to authenticated using ((select {{schema}}.is_pharmacist() or {{schema}}.is_admin()));
create policy deliveries_read on {{schema}}.deliveries
  for select to authenticated using ((select {{schema}}.is_pharmacist() or {{schema}}.is_admin()));
create policy stock_moves_read on {{schema}}.stock_moves
  for select to authenticated using ((select {{schema}}.is_pharmacist() or {{schema}}.is_admin()));
create policy ward_rounds_read on {{schema}}.ward_rounds
  for select to authenticated using ((select {{schema}}.is_pharmacist()));
-- Which patient got which medicine: not for the Admin (CLN-01).
create policy dispensings_read on {{schema}}.dispensings
  for select to authenticated using ((select {{schema}}.is_pharmacist() or {{schema}}.is_clinician()));

create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals', 'lab_requests', 'lab_results',
                              'prescription_items', 'admission_details', 'medicine_times',
                              'medicine_doses', 'ward_orders', 'ward_notes', 'stay_summaries',
                              'dispensings')
    or {{schema}}.has_role(array['clinician']);
$$;

select {{schema}}.enable_audit('{{schema}}.medicines');
select {{schema}}.enable_audit('{{schema}}.medicine_batches');
select {{schema}}.enable_audit('{{schema}}.deliveries');
select {{schema}}.enable_audit('{{schema}}.ward_rounds');
select {{schema}}.enable_audit('{{schema}}.dispensings');
select {{schema}}.enable_audit('{{schema}}.stock_moves');
