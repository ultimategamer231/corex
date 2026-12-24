-- Hospital & Clinic Management, prescriptions and treatment plans (docs/clinic-plan.md, H5):
-- medicines as rows of their own with the allergy check (CLN-28), and care over several visits
-- that is billed only after the patient says yes, at the prices of the offer (CLN-19).

-- Prescriptions --------------------------------------------------------------------------------

-- One medicine for one patient, written in a visit. Never changed: a mistake is stopped with a
-- reason and written again. The free text in old notes stays as it is.
create table {{schema}}.prescription_items (
  id uuid primary key default gen_random_uuid(),
  encounter_id uuid not null references {{schema}}.encounters (id),
  patient_id uuid not null references {{schema}}.patients (id),
  doctor_id uuid not null default auth.uid() references auth.users (id),
  medicine text not null check (length(trim(medicine)) between 1 and 120),
  dose text not null check (length(trim(dose)) between 1 and 80),
  how_often text not null check (length(trim(how_often)) between 1 and 80),
  days integer check (days between 1 and 365),
  note text check (length(trim(note)) between 1 and 300),
  -- The allergies the doctor saw and confirmed before writing this, as they were that day.
  allergies_seen text,
  created_at timestamptz not null default clock_timestamp(),
  stopped_at timestamptz,
  stopped_by uuid,
  stop_reason text,
  check ((stopped_at is null) = (stop_reason is null))
);

create index prescription_items_encounter_idx on {{schema}}.prescription_items (encounter_id, created_at);
create index prescription_items_patient_idx on {{schema}}.prescription_items (patient_id, created_at desc);

create trigger prescription_items_never_delete before delete on {{schema}}.prescription_items
  for each row execute function {{schema}}.never_delete();

create function {{schema}}.prescribe(
  p_encounter_id uuid, p_medicine text, p_dose text, p_how_often text,
  p_days integer default null, p_note text default null, p_allergies_seen boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit {{schema}}.encounters%rowtype;
  v_patient {{schema}}.patients%rowtype;
  v_medicine text := regexp_replace(trim(coalesce(p_medicine, '')), '\s+', ' ', 'g');
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can prescribe' using errcode = '42501';
  end if;
  -- One at a time for a visit, so the same medicine cannot be written twice by a double click.
  select * into v_visit from {{schema}}.encounters where id = p_encounter_id for update;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v_visit.status <> 'open' then
    raise exception 'This visit is closed' using errcode = '23514';
  end if;
  if v_medicine = '' or length(trim(coalesce(p_dose, ''))) = 0
    or length(trim(coalesce(p_how_often, ''))) = 0 then
    raise exception 'Write the medicine, how much and how often' using errcode = '23514';
  end if;
  select * into v_patient from {{schema}}.patients where id = v_visit.patient_id;
  -- CLN-28: with any allergy on record the doctor confirms having read it, every time. The
  -- system never says that a medicine is safe.
  if v_patient.has_allergies and not coalesce(p_allergies_seen, false) then
    raise exception 'Check the allergies first: %',
      coalesce(nullif(trim(v_patient.allergy_notes), ''), 'see the patient record')
      using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.prescription_items x
    where x.encounter_id = p_encounter_id and x.stopped_at is null
      and lower(x.medicine) = lower(v_medicine)
  ) then
    raise exception '% is on this prescription already. Take it off first to change it.', v_medicine
      using errcode = '23514';
  end if;
  insert into {{schema}}.prescription_items
    (encounter_id, patient_id, medicine, dose, how_often, days, note, allergies_seen)
  values (p_encounter_id, v_visit.patient_id, v_medicine, trim(p_dose), trim(p_how_often), p_days,
          nullif(trim(p_note), ''),
          case when v_patient.has_allergies
               then coalesce(nullif(trim(v_patient.allergy_notes), ''), 'Allergies on record') end)
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.prescribe(uuid, text, text, text, integer, text, boolean) to authenticated;

create function {{schema}}.stop_medicine(p_item_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item {{schema}}.prescription_items%rowtype;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can take a medicine off' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select * into v_item from {{schema}}.prescription_items where id = p_item_id for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if v_item.stopped_at is not null then
    return;
  end if;
  update {{schema}}.prescription_items
  set stopped_at = now(), stopped_by = (select auth.uid()), stop_reason = left(trim(p_reason), 300)
  where id = p_item_id;
end;
$$;

grant execute on function {{schema}}.stop_medicine(uuid, text) to authenticated;

-- Names written before, so the next doctor writes them the same way.
create function {{schema}}.medicine_names()
returns table (medicine text)
language sql
stable
security definer
set search_path = ''
as $$
  select (array_agg(x.medicine order by x.created_at desc))[1]
  from {{schema}}.prescription_items x
  where {{schema}}.is_clinician()
  group by lower(x.medicine)
  order by count(*) desc, lower(x.medicine)
  limit 200;
$$;

grant execute on function {{schema}}.medicine_names() to authenticated;

-- Treatment plans ------------------------------------------------------------------------------

create table {{schema}}.treatment_plans (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references {{schema}}.patients (id),
  encounter_id uuid not null references {{schema}}.encounters (id),
  doctor_id uuid not null default auth.uid() references auth.users (id),
  currency text not null check (currency in ('USD', 'LRD')),
  status text not null default 'offered'
    check (status in ('offered', 'thinking', 'accepted', 'declined', 'finished', 'stopped')),
  answered_at timestamptz,
  answered_by uuid,
  -- All at once, a visit at a time, or in parts. Chosen when it goes to the cashier.
  pay_how text check (pay_how in ('once', 'sessions', 'parts')),
  sent_at timestamptz,
  sent_by uuid,
  finished_at timestamptz,
  stopped_at timestamptz,
  stopped_by uuid,
  stop_reason text,
  created_at timestamptz not null default now(),
  check ((pay_how is null) = (sent_at is null)),
  check ((status = 'stopped') = (stopped_at is not null)),
  check ((stopped_at is null) = (stop_reason is null)),
  check ((status = 'finished') = (finished_at is not null)),
  check (status <> 'finished' or sent_at is not null)
);

create index treatment_plans_patient_idx on {{schema}}.treatment_plans (patient_id, created_at desc);
create index treatment_plans_status_idx on {{schema}}.treatment_plans (status, created_at desc);

-- What belongs to it, at the price of the day of the offer. The note is read at the front desk.
create table {{schema}}.plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references {{schema}}.treatment_plans (id),
  position integer not null,
  service_id uuid not null references {{schema}}.services (id),
  kind text not null check (kind in ('service', 'product')),
  description text not null,
  note text check (length(trim(note)) between 1 and 200),
  quantity integer not null check (quantity between 1 and 60),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  charge_id uuid references {{schema}}.charges (id),
  -- Products only: when the patient got it.
  given_at timestamptz,
  given_by uuid,
  unique (plan_id, position)
);

create table {{schema}}.plan_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references {{schema}}.treatment_plans (id),
  item_id uuid not null references {{schema}}.plan_items (id),
  number integer not null,
  appointment_id uuid unique references {{schema}}.appointments (id),
  charge_id uuid references {{schema}}.charges (id),
  done_at timestamptz,
  done_by uuid,
  unique (item_id, number)
);

create index plan_sessions_plan_idx on {{schema}}.plan_sessions (plan_id);

create table {{schema}}.plan_parts (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references {{schema}}.treatment_plans (id),
  number integer not null,
  due_on date not null,
  amount_minor bigint not null check (amount_minor > 0),
  charge_id uuid references {{schema}}.charges (id),
  unique (plan_id, number)
);

create trigger treatment_plans_never_delete before delete on {{schema}}.treatment_plans
  for each row execute function {{schema}}.never_delete();

-- A plan puts its own things on the cashier's list. A payment that is not due yet waits there
-- with its date.
alter table {{schema}}.charges
  add column plan_id uuid references {{schema}}.treatment_plans (id),
  add column due_on date,
  drop constraint charges_source_check,
  add constraint charges_source_check
    check (source in ('consultation', 'order', 'product', 'plan', 'plan_part')),
  add constraint charges_plan_check check ((source in ('plan', 'plan_part')) = (plan_id is not null)),
  add constraint charges_due_check check (due_on is null or source = 'plan_part');

create index charges_plan_idx on {{schema}}.charges (plan_id) where plan_id is not null;

-- Making and answering ------------------------------------------------------------------------

create function {{schema}}.make_plan(p_encounter_id uuid, p_items jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit {{schema}}.encounters%rowtype;
  v_service {{schema}}.services%rowtype;
  v_item jsonb;
  v_currency text;
  v_quantity integer;
  v_total bigint := 0;
  v_position integer := 0;
  v_plan uuid;
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can make a treatment plan' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('treatment_plans') then
    raise exception 'Treatment plans are switched off' using errcode = '23514';
  end if;
  select * into v_visit from {{schema}}.encounters where id = p_encounter_id for share;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v_visit.status <> 'open' then
    raise exception 'This visit is closed' using errcode = '23514';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'Choose at least one treatment' using errcode = '23514';
  end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_position := v_position + 1;
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity is null or v_quantity not between 1 and 60 then
      raise exception 'Enter how many times, from 1 to 60' using errcode = '23514';
    end if;
    select * into v_service from {{schema}}.services s
    where s.id = (v_item ->> 'service_id')::uuid and s.active and s.kind in ('service', 'product');
    if not found then
      raise exception 'Choose a treatment from the price list' using errcode = '23514';
    end if;
    if v_service.kind = 'product' and not {{schema}}.feature_on('product_sales') then
      raise exception 'Product sales are switched off' using errcode = '23514';
    end if;
    if v_currency is null then
      v_currency := v_service.currency;
      insert into {{schema}}.treatment_plans (patient_id, encounter_id, currency)
      values (v_visit.patient_id, p_encounter_id, v_currency)
      returning id into v_plan;
    elsif v_currency <> v_service.currency then
      raise exception 'US dollars and Liberian dollars need separate plans' using errcode = '23514';
    end if;
    insert into {{schema}}.plan_items
      (plan_id, position, service_id, kind, description, note, quantity, unit_price_minor)
    values (v_plan, v_position, v_service.id, v_service.kind,
            v_service.name || ' (' || v_service.code || ')', nullif(trim(v_item ->> 'note'), ''),
            v_quantity, v_service.price_minor)
    returning id into v_id;
    if v_service.kind = 'service' then
      insert into {{schema}}.plan_sessions (plan_id, item_id, number)
      select v_plan, v_id, n from generate_series(1, v_quantity) n;
    end if;
    v_total := v_total + v_quantity * v_service.price_minor;
  end loop;
  if v_total = 0 then
    raise exception 'A treatment plan needs a price' using errcode = '23514';
  end if;
  return v_plan;
end;
$$;

grant execute on function {{schema}}.make_plan(uuid, jsonb) to authenticated;

create function {{schema}}.free_plan_bookings(p_plan_id uuid, p_reason text)
returns void
language sql
security definer
set search_path = ''
as $$
  update {{schema}}.appointments a set status = 'cancelled', cancel_reason = p_reason
  from {{schema}}.plan_sessions s
  where s.plan_id = p_plan_id and s.appointment_id = a.id and a.status = 'booked';
$$;

revoke execute on function {{schema}}.free_plan_bookings(uuid, text) from authenticated;

-- The patient's answer. It can change until the plan is with the cashier.
create function {{schema}}.answer_plan(p_plan_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk or the doctor can write the answer' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('treatment_plans') then
    raise exception 'Treatment plans are switched off' using errcode = '23514';
  end if;
  if p_answer is null or p_answer not in ('accepted', 'thinking', 'declined') then
    raise exception 'Choose the answer' using errcode = '22023';
  end if;
  select * into v_plan from {{schema}}.treatment_plans where id = p_plan_id for update;
  if not found then
    raise exception 'Treatment plan not found' using errcode = 'P0002';
  end if;
  if v_plan.status in ('finished', 'stopped') then
    raise exception 'This plan is over' using errcode = '23514';
  end if;
  if v_plan.sent_at is not null then
    raise exception 'The plan is with the cashier already. Stop it instead.' using errcode = '23514';
  end if;
  if v_plan.status = p_answer then
    return;
  end if;
  update {{schema}}.treatment_plans
  set status = p_answer, answered_at = now(), answered_by = (select auth.uid())
  where id = p_plan_id;
  if v_plan.status = 'accepted' then
    perform {{schema}}.free_plan_bookings(p_plan_id, 'The patient does not want the treatment now');
  end if;
end;
$$;

grant execute on function {{schema}}.answer_plan(uuid, text) to authenticated;

-- Money of a plan -----------------------------------------------------------------------------

-- A visit that is paid by itself: on the cashier's list once, from the moment the patient is
-- here, somebody asks for it, or it is done.
create function {{schema}}.charge_session(p_session_id uuid, p_queue_entry_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_id uuid;
begin
  -- Two people at once put it on the list one time.
  perform 1 from {{schema}}.plan_sessions s where s.id = p_session_id for update;
  select s.charge_id, s.number, s.done_at, i.description, i.quantity, i.unit_price_minor, i.service_id,
         p.id as plan_id, p.patient_id, p.currency, p.pay_how, p.status, c.cancelled_at
    into v
  from {{schema}}.plan_sessions s
  join {{schema}}.plan_items i on i.id = s.item_id
  join {{schema}}.treatment_plans p on p.id = s.plan_id
  left join {{schema}}.charges c on c.id = s.charge_id
  where s.id = p_session_id;
  if not found or v.pay_how is distinct from 'sessions' or v.status not in ('accepted', 'finished')
    or (v.charge_id is not null and v.cancelled_at is null) then
    return;
  end if;
  insert into {{schema}}.charges
    (patient_id, service_id, description, unit_price_minor, currency, source, plan_id, queue_entry_id,
     created_at)
  values (v.patient_id, v.service_id, format('%s, %s of %s', v.description, v.number, v.quantity),
          v.unit_price_minor, v.currency, 'plan', v.plan_id, p_queue_entry_id,
          clock_timestamp())
  returning id into v_id;
  update {{schema}}.plan_sessions set charge_id = v_id where id = p_session_id;
end;
$$;

revoke execute on function {{schema}}.charge_session(uuid, uuid) from authenticated;

-- After something was done or given: marks what is paid as done, and the plan as finished when
-- nothing is left to do. What is still to be paid stays on the cashier's list.
create function {{schema}}.refresh_plan(p_plan_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left boolean;
begin
  update {{schema}}.charges c
  set done_at = x.done_at, done_by = case when x.done_at is not null then x.done_by end
  from (
    select i.charge_id,
      case when i.kind = 'product' then i.given_at
           when bool_and(s.done_at is not null) then max(s.done_at) end as done_at,
      case when i.kind = 'product' then i.given_by
           else (array_agg(s.done_by order by s.done_at desc))[1] end as done_by
    from {{schema}}.plan_items i left join {{schema}}.plan_sessions s on s.item_id = i.id
    where i.plan_id = p_plan_id and i.charge_id is not null
    group by i.id
    union all
    select s.charge_id, s.done_at, s.done_by
    from {{schema}}.plan_sessions s where s.plan_id = p_plan_id and s.charge_id is not null
  ) x
  where c.id = x.charge_id and c.cancelled_at is null and c.done_at is distinct from x.done_at;

  select exists (select 1 from {{schema}}.plan_sessions s where s.plan_id = p_plan_id and s.done_at is null)
      or exists (select 1 from {{schema}}.plan_items i
                 where i.plan_id = p_plan_id and i.kind = 'product' and i.given_at is null)
    into v_left;
  update {{schema}}.treatment_plans p
  set status = case when v_left then 'accepted' else 'finished' end,
      finished_at = case when v_left then null else now() end
  where p.id = p_plan_id and p.status in ('accepted', 'finished')
    and (p.status = 'finished') = v_left;
end;
$$;

revoke execute on function {{schema}}.refresh_plan(uuid) from authenticated;

-- How the patient pays, and onto the cashier's list. Never before the patient said yes
-- (CLN-19). Another way can be chosen until something is on a bill.
create function {{schema}}.send_plan_to_cashier(
  p_plan_id uuid, p_pay_how text, p_parts jsonb default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
  v_today date;
  v_before date;
  v_total bigint;
  v_sum bigint := 0;
  v_count integer;
  v_number integer := 0;
  v_due date;
  v_amount bigint;
  v_part jsonb;
  v_item {{schema}}.plan_items%rowtype;
  v_session uuid;
  v_id uuid;
begin
  if not ({{schema}}.is_front_desk() or {{schema}}.can_bill()) then
    raise exception 'Only the front desk or the cashier can arrange the payment' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('treatment_plans') then
    raise exception 'Treatment plans are switched off' using errcode = '23514';
  end if;
  if p_pay_how is null or p_pay_how not in ('once', 'sessions', 'parts') then
    raise exception 'Choose how the patient pays' using errcode = '22023';
  end if;
  select * into v_plan from {{schema}}.treatment_plans where id = p_plan_id for update;
  if not found then
    raise exception 'Treatment plan not found' using errcode = 'P0002';
  end if;
  if v_plan.status <> 'accepted' then
    raise exception 'Nothing is billed before the patient says yes' using errcode = '23514';
  end if;
  -- Locked, so the cashier cannot put one on a bill at the same moment.
  perform 1 from {{schema}}.charges c where c.plan_id = p_plan_id order by c.id for update;
  if exists (select 1 from {{schema}}.charges c
             where c.plan_id = p_plan_id and c.invoice_id is not null) then
    raise exception 'Part of this plan is on a bill already' using errcode = '23514';
  end if;
  update {{schema}}.charges c
  set cancelled_at = now(), cancelled_by = (select auth.uid()),
      cancel_reason = 'Another way to pay was chosen'
  where c.plan_id = p_plan_id and c.cancelled_at is null;
  update {{schema}}.plan_items set charge_id = null where plan_id = p_plan_id;
  update {{schema}}.plan_sessions set charge_id = null where plan_id = p_plan_id;
  delete from {{schema}}.plan_parts where plan_id = p_plan_id;

  update {{schema}}.treatment_plans
  set pay_how = p_pay_how, sent_at = now(), sent_by = (select auth.uid()) where id = p_plan_id;

  if p_pay_how = 'parts' then
    select sum(i.quantity * i.unit_price_minor) into v_total
    from {{schema}}.plan_items i where i.plan_id = p_plan_id;
    select (now() at time zone coalesce(s.timezone, 'Africa/Monrovia'))::date into v_today
    from {{schema}}.settings s;
    if jsonb_typeof(p_parts) is distinct from 'array' then
      raise exception 'Choose from 2 to 12 payments' using errcode = '23514';
    end if;
    v_count := jsonb_array_length(p_parts);
    if v_count not between 2 and 12 then
      raise exception 'Choose from 2 to 12 payments' using errcode = '23514';
    end if;
    for v_part in select * from jsonb_array_elements(p_parts) loop
      v_number := v_number + 1;
      v_due := (v_part ->> 'due_on')::date;
      v_amount := (v_part ->> 'amount_minor')::bigint;
      if v_due is null or v_due < coalesce(v_today, current_date) or v_due <= v_before then
        raise exception 'Put the payments in order, from today on' using errcode = '23514';
      end if;
      if v_amount is null or v_amount <= 0 then
        raise exception 'Enter the amount of every payment' using errcode = '23514';
      end if;
      v_before := v_due;
      v_sum := v_sum + v_amount;
      insert into {{schema}}.charges
        (patient_id, description, unit_price_minor, currency, source, plan_id, due_on, created_at)
      values (v_plan.patient_id, format('Treatment plan, payment %s of %s', v_number, v_count),
              v_amount, v_plan.currency, 'plan_part', p_plan_id, v_due, clock_timestamp())
      returning id into v_id;
      insert into {{schema}}.plan_parts (plan_id, number, due_on, amount_minor, charge_id)
      values (p_plan_id, v_number, v_due, v_amount, v_id);
    end loop;
    if v_sum <> v_total then
      raise exception 'The payments must add up to the price of the plan' using errcode = '23514';
    end if;
  else
    for v_item in
      select * from {{schema}}.plan_items i
      where i.plan_id = p_plan_id and (p_pay_how = 'once' or i.kind = 'product') order by i.position
    loop
      insert into {{schema}}.charges
        (patient_id, service_id, description, quantity, unit_price_minor, currency, source, plan_id,
         created_at)
      values (v_plan.patient_id, v_item.service_id, v_item.description, v_item.quantity,
              v_item.unit_price_minor, v_plan.currency, 'plan', p_plan_id, clock_timestamp())
      returning id into v_id;
      update {{schema}}.plan_items set charge_id = v_id where id = v_item.id;
    end loop;
    if p_pay_how = 'sessions' then
      -- The next visit is paid now or on the day; the ones already done are owed.
      for v_session in
        select s.id from {{schema}}.plan_sessions s
        join {{schema}}.plan_items i on i.id = s.item_id
        where s.plan_id = p_plan_id and s.done_at is not null order by i.position, s.number
      loop
        perform {{schema}}.charge_session(v_session);
      end loop;
    end if;
  end if;
  perform {{schema}}.refresh_plan(p_plan_id);
end;
$$;

grant execute on function {{schema}}.send_plan_to_cashier(uuid, text, jsonb) to authenticated;

-- A patient who wants to pay a visit before it: the front desk or the cashier puts it on the list.
create function {{schema}}.send_session_to_cashier(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
begin
  if not ({{schema}}.is_front_desk() or {{schema}}.can_bill()) then
    raise exception 'Only the front desk or the cashier can arrange the payment' using errcode = '42501';
  end if;
  select p.* into v_plan from {{schema}}.treatment_plans p
  join {{schema}}.plan_sessions s on s.plan_id = p.id where s.id = p_session_id for update of p;
  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;
  if v_plan.status <> 'accepted' or v_plan.pay_how is distinct from 'sessions' then
    raise exception 'This plan is not paid session by session' using errcode = '23514';
  end if;
  perform {{schema}}.charge_session(p_session_id);
end;
$$;

grant execute on function {{schema}}.send_session_to_cashier(uuid) to authenticated;

-- Doing it --------------------------------------------------------------------------------------

create function {{schema}}.set_session_done(p_session_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
  v_session {{schema}}.plan_sessions%rowtype;
begin
  if not {{schema}}.is_clinical() then
    raise exception 'Only a doctor or nurse can mark this as done' using errcode = '42501';
  end if;
  if p_done is null then
    raise exception 'Choose done or not done' using errcode = '22023';
  end if;
  select p.* into v_plan from {{schema}}.treatment_plans p
  join {{schema}}.plan_sessions s on s.plan_id = p.id where s.id = p_session_id for update of p;
  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;
  if v_plan.status not in ('accepted', 'finished') then
    raise exception 'This plan is not running' using errcode = '23514';
  end if;
  if v_plan.sent_at is null then
    raise exception 'The front desk arranges the payment first' using errcode = '23514';
  end if;
  select * into v_session from {{schema}}.plan_sessions where id = p_session_id for update;
  if p_done = (v_session.done_at is not null) then
    return;
  end if;
  if p_done and v_plan.pay_how = 'sessions' and exists (
    select 1 from {{schema}}.refunds f join {{schema}}.charges c on c.invoice_line_id = f.invoice_line_id
    where c.id = v_session.charge_id and f.status in ('waiting', 'approved')
  ) then
    raise exception 'The money for this is being given back' using errcode = '23514';
  end if;
  update {{schema}}.plan_sessions
  set done_at = case when p_done then clock_timestamp() end,
      done_by = case when p_done then (select auth.uid()) end
  where id = p_session_id;
  if p_done then
    perform {{schema}}.charge_session(p_session_id);
  end if;
  perform {{schema}}.refresh_plan(v_plan.id);
end;
$$;

grant execute on function {{schema}}.set_session_done(uuid, boolean) to authenticated;

create function {{schema}}.set_plan_product_given(p_item_id uuid, p_given boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
  v_item {{schema}}.plan_items%rowtype;
begin
  if not ({{schema}}.is_front_desk() or {{schema}}.can_bill()) then
    raise exception 'Only the front desk, a doctor or the cashier can mark this as given'
      using errcode = '42501';
  end if;
  if p_given is null then
    raise exception 'Choose given or not given' using errcode = '22023';
  end if;
  select p.* into v_plan from {{schema}}.treatment_plans p
  join {{schema}}.plan_items i on i.plan_id = p.id where i.id = p_item_id for update of p;
  if not found then
    raise exception 'Product not found' using errcode = 'P0002';
  end if;
  select * into v_item from {{schema}}.plan_items where id = p_item_id for update;
  if v_item.kind <> 'product' then
    raise exception 'This is not a product' using errcode = '23514';
  end if;
  if v_plan.status not in ('accepted', 'finished') or v_plan.sent_at is null then
    raise exception 'The patient has not arranged the payment yet' using errcode = '23514';
  end if;
  if p_given = (v_item.given_at is not null) then
    return;
  end if;
  if p_given and exists (
    select 1 from {{schema}}.refunds f join {{schema}}.charges c on c.invoice_line_id = f.invoice_line_id
    where c.id = v_item.charge_id and f.status in ('waiting', 'approved')
  ) then
    raise exception 'The money for this is being given back' using errcode = '23514';
  end if;
  update {{schema}}.plan_items
  set given_at = case when p_given then clock_timestamp() end,
      given_by = case when p_given then (select auth.uid()) end
  where id = p_item_id;
  perform {{schema}}.refresh_plan(v_plan.id);
end;
$$;

grant execute on function {{schema}}.set_plan_product_given(uuid, boolean) to authenticated;

-- An appointment for one visit of the plan. The doctor's other patients are respected as for
-- any booking (CLN-04); a cancelled or missed appointment frees the visit again.
create function {{schema}}.book_session(
  p_session_id uuid, p_doctor_id uuid, p_starts_at timestamptz, p_minutes integer default 30
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_id uuid;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk can book a session' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('treatment_plans') then
    raise exception 'Treatment plans are switched off' using errcode = '23514';
  end if;
  select s.number, s.done_at, a.status as booked, i.description, i.quantity, p.patient_id, p.status
    into v
  from {{schema}}.plan_sessions s
  join {{schema}}.plan_items i on i.id = s.item_id
  join {{schema}}.treatment_plans p on p.id = s.plan_id
  left join {{schema}}.appointments a on a.id = s.appointment_id
  where s.id = p_session_id for update of s;
  if not found then
    raise exception 'Session not found' using errcode = 'P0002';
  end if;
  if v.status <> 'accepted' then
    raise exception 'The patient has to say yes first' using errcode = '23514';
  end if;
  if v.done_at is not null then
    raise exception 'This session is done already' using errcode = '23514';
  end if;
  if v.booked in ('booked', 'checked_in') then
    raise exception 'This session is booked already' using errcode = '23514';
  end if;
  insert into {{schema}}.appointments (patient_id, clinician_id, starts_at, duration_minutes, reason)
  values (v.patient_id, p_doctor_id, p_starts_at, coalesce(p_minutes, 30),
          format('%s, %s of %s', v.description, v.number, v.quantity))
  returning id into v_id;
  update {{schema}}.plan_sessions set appointment_id = v_id where id = p_session_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.book_session(uuid, uuid, timestamptz, integer) to authenticated;

-- Stopping --------------------------------------------------------------------------------------

-- What the patient received, and what is on the cashier's list or a bill for it.
create function {{schema}}.plan_balance(p_plan_id uuid, out received_minor bigint, out charged_minor bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select coalesce(sum(i.unit_price_minor * case
              when i.kind = 'product' then case when i.given_at is null then 0 else i.quantity end
              else (select count(*) from {{schema}}.plan_sessions s
                    where s.item_id = i.id and s.done_at is not null) end), 0)
     from {{schema}}.plan_items i where i.plan_id = p_plan_id)::bigint,
    ((select coalesce(sum(c.unit_price_minor * c.quantity), 0) from {{schema}}.charges c
      where c.plan_id = p_plan_id and c.cancelled_at is null)
     - (select coalesce(sum(r.amount_minor), 0) from {{schema}}.bill_reductions r
        join {{schema}}.charges c on c.invoice_line_id = r.invoice_line_id
        where c.plan_id = p_plan_id and c.cancelled_at is null))::bigint;
$$;

revoke execute on function {{schema}}.plan_balance(uuid) from authenticated;

-- After a plan is stopped only what the patient received is owed: the rest leaves the list,
-- and what was received and is on no bill comes back as one line.
create function {{schema}}.settle_plan(p_plan_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
  v_received bigint;
  v_charged bigint;
begin
  select * into v_plan from {{schema}}.treatment_plans where id = p_plan_id;
  update {{schema}}.charges c
  set cancelled_at = now(), cancelled_by = (select auth.uid()), cancel_reason = 'Treatment plan stopped'
  where c.plan_id = p_plan_id and c.invoice_id is null and c.cancelled_at is null and c.done_at is null;
  select b.received_minor, b.charged_minor into v_received, v_charged
  from {{schema}}.plan_balance(p_plan_id) b;
  if v_received > v_charged then
    insert into {{schema}}.charges
      (patient_id, description, unit_price_minor, currency, source, plan_id, done_at)
    values (v_plan.patient_id, 'Treatment plan, received and not paid yet', v_received - v_charged,
            v_plan.currency, 'plan', p_plan_id, now());
  end if;
end;
$$;

revoke execute on function {{schema}}.settle_plan(uuid) from authenticated;

create function {{schema}}.stop_plan(p_plan_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan {{schema}}.treatment_plans%rowtype;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk or the doctor can stop a plan' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select * into v_plan from {{schema}}.treatment_plans where id = p_plan_id for update;
  if not found then
    raise exception 'Treatment plan not found' using errcode = 'P0002';
  end if;
  if v_plan.status in ('finished', 'stopped') then
    raise exception 'This plan is over' using errcode = '23514';
  end if;
  update {{schema}}.treatment_plans
  set status = 'stopped', stopped_at = now(), stopped_by = (select auth.uid()),
      stop_reason = left(trim(p_reason), 300)
  where id = p_plan_id;
  perform {{schema}}.free_plan_bookings(p_plan_id, 'Treatment plan stopped');
  if v_plan.sent_at is not null then
    perform 1 from {{schema}}.charges c where c.plan_id = p_plan_id order by c.id for update;
    perform {{schema}}.settle_plan(p_plan_id);
  end if;
end;
$$;

grant execute on function {{schema}}.stop_plan(uuid, text) to authenticated;

-- A cancelled bill puts its charges back (0005); for a stopped plan only what was received stays.
create function {{schema}}.invoices_free_plans()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan uuid;
begin
  if new.status = 'void' and old.status <> 'void' then
    for v_plan in
      select p.id from {{schema}}.treatment_plans p
      where p.patient_id = new.party_id and p.status = 'stopped' and p.sent_at is not null
      order by p.id for update
    loop
      perform {{schema}}.settle_plan(v_plan);
    end loop;
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.invoices_free_plans() from authenticated;

-- Runs after `invoices_free_charges`: triggers of one kind run in the order of their names.
create trigger invoices_free_plans after update of status on {{schema}}.invoices
  for each row execute function {{schema}}.invoices_free_plans();

-- Arriving ---------------------------------------------------------------------------------------

-- As in 0004, and a patient who comes for a visit of a plan pays that visit, not a consultation.
create or replace function {{schema}}.queue_entries_charge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service {{schema}}.services%rowtype;
  v_session uuid;
begin
  if new.appointment_id is not null then
    select s.id into v_session from {{schema}}.plan_sessions s
    join {{schema}}.treatment_plans p on p.id = s.plan_id
    where s.appointment_id = new.appointment_id and p.status in ('accepted', 'finished');
    if found then
      perform {{schema}}.charge_session(v_session, new.id);
      return new;
    end if;
  end if;
  if new.referral_id is not null or not {{schema}}.feature_on('consultation_fee_first') then
    return new;
  end if;
  select s.* into v_service
  from {{schema}}.clinic_rules r
  join {{schema}}.services s on s.id = r.consultation_service_id;
  if found then
    insert into {{schema}}.charges
      (patient_id, service_id, description, unit_price_minor, currency, source, queue_entry_id)
    values
      (new.patient_id, v_service.id, v_service.name || ' (' || v_service.code || ')',
       v_service.price_minor, v_service.currency, 'consultation', new.id);
  end if;
  return new;
end;
$$;

-- As in 0004, but a visit of a plan that a nurse did without opening a visit stays owed.
create or replace function {{schema}}.queue_entries_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'done' and old.status <> 'done' and new.encounter_id is null then
    update {{schema}}.charges c
    set cancelled_at = now(), cancelled_by = (select auth.uid()),
        cancel_reason = 'Left without being seen'
    where c.queue_entry_id = new.id and c.invoice_id is null and c.cancelled_at is null
      and c.done_at is null;
    update {{schema}}.doctor_requests d
    set answer = 'moved', answered_at = now()
    where d.queue_entry_id = new.id and d.answer in ('waiting', 'accepted');
  end if;
  return new;
end;
$$;

-- Reading ----------------------------------------------------------------------------------------

-- The payments of plans for the front desk, which cannot read bills: due, on a bill, or paid.
create function {{schema}}.plan_charges(p_plan_ids uuid[])
returns table (
  plan_id uuid, id uuid, description text, amount_minor bigint, currency text, source text,
  due_on date, state text, invoice_id uuid
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.plan_id, c.id, c.description, c.unit_price_minor * c.quantity, c.currency, c.source, c.due_on,
    case
      when exists (select 1 from {{schema}}.refunds f
                   where f.invoice_line_id = c.invoice_line_id and f.status = 'approved') then 'refunded'
      when c.invoice_id is null then 'to_pay'
      when {{schema}}.bill_settled(c.invoice_id) then 'paid'
      else 'billed'
    end,
    case when {{schema}}.can_bill() or {{schema}}.is_admin() then c.invoice_id end
  from {{schema}}.charges c
  where c.plan_id = any(p_plan_ids) and c.cancelled_at is null
    and ((select auth.uid()) is null or {{schema}}.sees_patient_list())
  order by c.plan_id, c.due_on nulls first, c.created_at, c.id;
$$;

grant execute on function {{schema}}.plan_charges(uuid[]) to authenticated;

-- What a stopped plan still has too much on its bills: for the cashier, who asks for a refund.
create function {{schema}}.plan_overpaid(p_plan_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.status = 'stopped' and p.sent_at is not null
      and ((select auth.uid()) is null or {{schema}}.sees_patient_list())
    then (select greatest(0, b.charged_minor - b.received_minor) from {{schema}}.plan_balance(p.id) b)
    else 0 end
  from {{schema}}.treatment_plans p where p.id = p_plan_id;
$$;

grant execute on function {{schema}}.plan_overpaid(uuid) to authenticated;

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
  end;
$$;

-- Access -----------------------------------------------------------------------------------------

alter table {{schema}}.prescription_items enable row level security;
alter table {{schema}}.treatment_plans enable row level security;
alter table {{schema}}.plan_items enable row level security;
alter table {{schema}}.plan_sessions enable row level security;
alter table {{schema}}.plan_parts enable row level security;

revoke insert, update, delete on {{schema}}.prescription_items from authenticated;
revoke insert, update, delete on {{schema}}.treatment_plans from authenticated;
revoke insert, update, delete on {{schema}}.plan_items from authenticated;
revoke insert, update, delete on {{schema}}.plan_sessions from authenticated;
revoke insert, update, delete on {{schema}}.plan_parts from authenticated;

-- Medicines say what somebody has: the doctors, and the pharmacist who gives them out. Ward
-- nurses get their own way in with the wards.
create policy prescription_items_read on {{schema}}.prescription_items
  for select to authenticated
  using ((select {{schema}}.has_role(array['clinician', 'pharmacist'])));
create policy treatment_plans_read on {{schema}}.treatment_plans
  for select to authenticated using ((select {{schema}}.sees_patient_list()));
create policy plan_items_read on {{schema}}.plan_items
  for select to authenticated using ((select {{schema}}.sees_patient_list()));
create policy plan_sessions_read on {{schema}}.plan_sessions
  for select to authenticated using ((select {{schema}}.sees_patient_list()));
create policy plan_parts_read on {{schema}}.plan_parts
  for select to authenticated using ((select {{schema}}.sees_patient_list()));

create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals', 'lab_requests', 'lab_results',
                              'prescription_items')
    or {{schema}}.has_role(array['clinician']);
$$;

select {{schema}}.enable_audit('{{schema}}.prescription_items');
select {{schema}}.enable_audit('{{schema}}.treatment_plans');
select {{schema}}.enable_audit('{{schema}}.plan_items');
select {{schema}}.enable_audit('{{schema}}.plan_sessions');
select {{schema}}.enable_audit('{{schema}}.plan_parts');
