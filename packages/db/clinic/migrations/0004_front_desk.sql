-- Hospital & Clinic Management, front desk (docs/clinic-plan.md, H2): sending a patient to a
-- doctor who answers (CLN-14), emergencies (CLN-15), the consultation fee before the visit,
-- and referrals.

-- What the center decides about its work ---------------------------------------------

create table {{schema}}.clinic_rules (
  id text primary key default 'rules' check (id = 'rules'),
  -- The service on the price list that is paid before seeing the doctor.
  consultation_service_id uuid references {{schema}}.services (id)
);

insert into {{schema}}.clinic_rules default values;

-- What a patient owes for ---------------------------------------------------------------

-- Everything ordered for a patient, at the price of that day, until it is on a bill. Later
-- parts (tests, plans, nights, medicines) add their own sources.
create table {{schema}}.charges (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references {{schema}}.patients (id),
  service_id uuid references {{schema}}.services (id),
  description text not null check (length(trim(description)) > 0),
  quantity integer not null default 1 check (quantity between 1 and 999),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  currency text not null check (currency in ('USD', 'LRD')),
  source text not null constraint charges_source_check check (source in ('consultation')),
  queue_entry_id uuid references {{schema}}.queue_entries (id),
  encounter_id uuid references {{schema}}.encounters (id),
  invoice_id uuid references {{schema}}.invoices (id),
  -- When the patient received it; empty while it still has to be done.
  done_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((cancelled_at is null) = (cancel_reason is null)),
  check (cancelled_at is null or invoice_id is null)
);

create index charges_patient_idx on {{schema}}.charges (patient_id, created_at desc);
create index charges_open_idx on {{schema}}.charges (created_at)
  where invoice_id is null and cancelled_at is null;
create index charges_invoice_idx on {{schema}}.charges (invoice_id);
-- One consultation fee for one arrival.
create unique index charges_consultation_once on {{schema}}.charges (queue_entry_id)
  where source = 'consultation' and cancelled_at is null;

-- Referrals -----------------------------------------------------------------------------

-- A doctor's letter to a colleague here, or to a department or hospital elsewhere. It says
-- why, so only doctors read it. Written once.
create table {{schema}}.referrals (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references {{schema}}.patients (id),
  encounter_id uuid not null references {{schema}}.encounters (id),
  from_doctor uuid not null default auth.uid() references auth.users (id),
  to_doctor uuid references auth.users (id),
  to_place text check (length(trim(to_place)) between 1 and 200),
  letter text not null check (length(trim(letter)) between 1 and 4000),
  created_at timestamptz not null default now(),
  check ((to_doctor is null) <> (to_place is null))
);

create index referrals_encounter_idx on {{schema}}.referrals (encounter_id);
create index referrals_patient_idx on {{schema}}.referrals (patient_id, created_at desc);

-- The queue --------------------------------------------------------------------------------

alter table {{schema}}.queue_entries
  -- An emergency is seen first and never waits for payment (CLN-15).
  add column emergency_at timestamptz,
  add column emergency_by uuid,
  add column referral_id uuid references {{schema}}.referrals (id),
  -- When the nurse took the vital signs: the front desk sees that it is done, not what
  -- was measured.
  add column vitals_at timestamptz;

-- A patient sent to a doctor, and what the doctor answered. The last row that is not
-- "declined" or "moved" is where the patient belongs now; none means the desk decides.
create table {{schema}}.doctor_requests (
  id uuid primary key default gen_random_uuid(),
  queue_entry_id uuid not null references {{schema}}.queue_entries (id),
  doctor_id uuid not null references auth.users (id),
  source text not null check (source in ('desk', 'appointment', 'referral', 'self')),
  answer text not null default 'waiting'
    check (answer in ('waiting', 'accepted', 'declined', 'moved')),
  -- For the front desk, so nothing medical belongs here.
  note text check (length(note) <= 200),
  asked_by uuid default auth.uid(),
  asked_at timestamptz not null default now(),
  answered_at timestamptz,
  check ((answer = 'waiting') = (answered_at is null))
);

create unique index doctor_requests_one_open on {{schema}}.doctor_requests (queue_entry_id)
  where answer in ('waiting', 'accepted');
create index doctor_requests_entry_idx on {{schema}}.doctor_requests (queue_entry_id, asked_at);
create index doctor_requests_doctor_idx on {{schema}}.doctor_requests (doctor_id)
  where answer in ('waiting', 'accepted');

-- Helpers ------------------------------------------------------------------------------------

create function {{schema}}.is_active_doctor(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from {{schema}}.memberships m
    where m.user_id = p_user and m.role = 'clinician' and m.status = 'active'
  );
$$;

revoke execute on function {{schema}}.is_active_doctor(uuid) from authenticated;

-- A bill that no longer keeps the patient waiting: paid in full, or sent to an insurer or
-- company, which pays later.
create function {{schema}}.bill_settled(p_invoice_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from {{schema}}.invoices i
    where i.id = p_invoice_id
      and (i.status = 'paid' or (i.payer_type <> 'self' and i.status in ('issued', 'partially_paid')))
  );
$$;

revoke execute on function {{schema}}.bill_settled(uuid) from authenticated;

-- True while a patient in the queue must pay the consultation first (CLN-15: never for an
-- emergency).
create function {{schema}}.fee_due(p_queue_entry_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.feature_on('consultation_fee_first') and exists (
    select 1
    from {{schema}}.queue_entries q
    join {{schema}}.charges c on c.queue_entry_id = q.id
    where q.id = p_queue_entry_id
      and q.emergency_at is null
      and c.source = 'consultation'
      and c.cancelled_at is null
      and (c.invoice_id is null or not {{schema}}.bill_settled(c.invoice_id))
  );
$$;

revoke execute on function {{schema}}.fee_due(uuid) from authenticated;

-- The fee is charged when somebody joins the queue. A referral inside the center is part of
-- the same visit, so it has none.
create function {{schema}}.queue_entries_charge()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_service {{schema}}.services%rowtype;
begin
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

revoke execute on function {{schema}}.queue_entries_charge() from authenticated;

create trigger queue_entries_charge after insert on {{schema}}.queue_entries
  for each row execute function {{schema}}.queue_entries_charge();

-- Somebody who leaves without being seen owes no fee, and no doctor waits for them.
create function {{schema}}.queue_entries_left()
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
    where c.queue_entry_id = new.id and c.invoice_id is null and c.cancelled_at is null;
    update {{schema}}.doctor_requests d
    set answer = 'moved', answered_at = now()
    where d.queue_entry_id = new.id and d.answer in ('waiting', 'accepted');
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.queue_entries_left() from authenticated;

create trigger queue_entries_left after update of status on {{schema}}.queue_entries
  for each row execute function {{schema}}.queue_entries_left();

-- A cancelled bill puts its charges back on the list, or cancels them when the patient has
-- left without being seen.
create function {{schema}}.invoices_free_charges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'void' and old.status <> 'void' then
    update {{schema}}.charges c set invoice_id = null where c.invoice_id = new.id;
    update {{schema}}.charges c
    set cancelled_at = now(), cancelled_by = (select auth.uid()),
        cancel_reason = 'Left without being seen'
    from {{schema}}.queue_entries q
    where q.id = c.queue_entry_id and q.status = 'done' and q.encounter_id is null
      and c.patient_id = new.party_id and c.invoice_id is null and c.cancelled_at is null
      and c.source = 'consultation';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.invoices_free_charges() from authenticated;

create trigger invoices_free_charges after update of status on {{schema}}.invoices
  for each row execute function {{schema}}.invoices_free_charges();

-- Vital signs taken: the patient is back in the waiting room, seen by the nurse. Works for
-- vitals that were saved offline too.
create function {{schema}}.vitals_seen_by_nurse()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.queue_entries q
  set vitals_at = new.recorded_at,
      status = case when q.status = 'with_nurse' then 'waiting' else q.status end
  where q.patient_id = new.patient_id and q.status in ('waiting', 'with_nurse')
    and q.arrived_at <= new.recorded_at + interval '1 hour'
    and q.vitals_at is null;
  return new;
end;
$$;

revoke execute on function {{schema}}.vitals_seen_by_nurse() from authenticated;

create trigger vitals_seen_by_nurse after insert on {{schema}}.vitals
  for each row execute function {{schema}}.vitals_seen_by_nurse();

-- Joining the queue ---------------------------------------------------------------------

create function {{schema}}.add_walk_in(p_patient_id uuid, p_emergency boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk can add patients to the queue' using errcode = '42501';
  end if;
  -- The lock makes two receptionists adding the same patient wait for each other.
  perform 1 from {{schema}}.patients p where p.id = p_patient_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from {{schema}}.queue_entries q
    where q.patient_id = p_patient_id and q.status <> 'done'
  ) then
    raise exception 'This patient is already in the queue.' using errcode = '23514';
  end if;
  insert into {{schema}}.queue_entries (patient_id, emergency_at, emergency_by)
  values (
    p_patient_id,
    case when p_emergency then now() end,
    case when p_emergency then (select auth.uid()) end
  )
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.add_walk_in(uuid, boolean) to authenticated;

-- As before, and the patient belongs to the doctor they booked, who agreed to the time.
create or replace function {{schema}}.check_in(p_appointment_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_appt {{schema}}.appointments%rowtype;
  v_entry uuid;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk can check patients in' using errcode = '42501';
  end if;
  select * into v_appt from {{schema}}.appointments where id = p_appointment_id for update;
  if not found then
    raise exception 'Appointment not found' using errcode = 'P0002';
  end if;
  if v_appt.status <> 'booked' then
    raise exception 'Only a booked appointment can be checked in' using errcode = '23514';
  end if;
  update {{schema}}.appointments set status = 'checked_in' where id = p_appointment_id;
  insert into {{schema}}.queue_entries (patient_id, appointment_id)
  values (v_appt.patient_id, p_appointment_id)
  returning id into v_entry;
  if {{schema}}.is_active_doctor(v_appt.clinician_id) then
    insert into {{schema}}.doctor_requests (queue_entry_id, doctor_id, source, answer, answered_at)
    values (v_entry, v_appt.clinician_id, 'appointment', 'accepted', now());
  end if;
  return v_entry;
end;
$$;

-- Who marked an emergency, and when, is kept with the entry and in the activity log.
create function {{schema}}.set_emergency(p_queue_entry_id uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry {{schema}}.queue_entries%rowtype;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk can mark an emergency' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'Choose on or off' using errcode = '22023';
  end if;
  select * into v_entry from {{schema}}.queue_entries where id = p_queue_entry_id for update;
  if not found then
    raise exception 'Queue entry not found' using errcode = 'P0002';
  end if;
  if v_entry.status = 'done' then
    raise exception 'This patient has already left the queue' using errcode = '23514';
  end if;
  if (v_entry.emergency_at is not null) = p_on then
    return;
  end if;
  update {{schema}}.queue_entries
  set emergency_at = case when p_on then now() end,
      emergency_by = case when p_on then (select auth.uid()) end
  where id = p_queue_entry_id;
end;
$$;

grant execute on function {{schema}}.set_emergency(uuid, boolean) to authenticated;

-- Sending to a doctor -----------------------------------------------------------------------

-- The front desk asks a doctor; a doctor can take a patient. The one asked before is told
-- by the patient leaving their list.
create function {{schema}}.send_to_doctor(p_queue_entry_id uuid, p_doctor_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry {{schema}}.queue_entries%rowtype;
  v_now {{schema}}.doctor_requests%rowtype;
  v_self boolean := p_doctor_id = (select auth.uid());
  v_id uuid;
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk can send a patient to a doctor' using errcode = '42501';
  end if;
  select * into v_entry from {{schema}}.queue_entries where id = p_queue_entry_id for update;
  if not found then
    raise exception 'Queue entry not found' using errcode = 'P0002';
  end if;
  if v_entry.status = 'done' then
    raise exception 'This patient has already left the queue' using errcode = '23514';
  end if;
  if v_entry.encounter_id is not null then
    raise exception 'The visit has already started' using errcode = '23514';
  end if;
  if not {{schema}}.is_active_doctor(p_doctor_id) then
    raise exception 'Choose a doctor from the list' using errcode = '23514';
  end if;
  if {{schema}}.fee_due(p_queue_entry_id) then
    raise exception 'The consultation fee is not paid yet. An emergency does not have to wait for it.'
      using errcode = '23514';
  end if;
  select * into v_now from {{schema}}.doctor_requests d
  where d.queue_entry_id = p_queue_entry_id and d.answer in ('waiting', 'accepted');
  if found then
    if v_now.doctor_id = p_doctor_id and (v_now.answer = 'accepted' or not v_self) then
      return v_now.id;
    end if;
    update {{schema}}.doctor_requests set answer = 'moved', answered_at = now() where id = v_now.id;
  end if;
  insert into {{schema}}.doctor_requests (queue_entry_id, doctor_id, source, answer, answered_at)
  values (
    p_queue_entry_id, p_doctor_id,
    case when v_self then 'self' else 'desk' end,
    case when v_self then 'accepted' else 'waiting' end,
    case when v_self then now() end
  )
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.send_to_doctor(uuid, uuid) to authenticated;

-- Yes or no from the doctor who was asked. After a yes, the patient can still be handed back
-- until the visit starts.
create function {{schema}}.answer_request(p_request_id uuid, p_accept boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request {{schema}}.doctor_requests%rowtype;
  v_entry {{schema}}.queue_entries%rowtype;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only the doctor who was asked can answer' using errcode = '42501';
  end if;
  if p_accept is null then
    raise exception 'Choose yes or no' using errcode = '22023';
  end if;
  -- The queue entry is locked first, as everywhere else, so two people never block each other.
  select q.* into v_entry from {{schema}}.queue_entries q
  join {{schema}}.doctor_requests d on d.queue_entry_id = q.id
  where d.id = p_request_id
  for update of q;
  if not found then
    raise exception 'This request was not found' using errcode = 'P0002';
  end if;
  select * into v_request from {{schema}}.doctor_requests where id = p_request_id;
  if v_request.doctor_id <> (select auth.uid()) then
    raise exception 'Only the doctor who was asked can answer' using errcode = '42501';
  end if;
  if v_request.answer in ('declined', 'moved') or v_entry.status = 'done' then
    raise exception 'This patient is no longer waiting for you' using errcode = '23514';
  end if;
  if v_entry.encounter_id is not null then
    raise exception 'The visit has already started' using errcode = '23514';
  end if;
  if p_accept then
    if v_request.answer = 'waiting' then
      update {{schema}}.doctor_requests set answer = 'accepted', answered_at = now()
      where id = p_request_id;
    end if;
    return;
  end if;
  update {{schema}}.doctor_requests
  set answer = 'declined', answered_at = now(), note = nullif(trim(p_note), '')
  where id = p_request_id;
end;
$$;

grant execute on function {{schema}}.answer_request(uuid, boolean, text) to authenticated;

-- As before, with the fee, and only for the doctor the patient belongs to: a colleague takes
-- the patient first, so nobody opens the wrong visit by accident.
create or replace function {{schema}}.start_encounter(p_queue_entry_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entry {{schema}}.queue_entries%rowtype;
  v_request {{schema}}.doctor_requests%rowtype;
  v_name text;
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can open a visit' using errcode = '42501';
  end if;
  select * into v_entry from {{schema}}.queue_entries where id = p_queue_entry_id for update;
  if not found then
    raise exception 'Queue entry not found' using errcode = 'P0002';
  end if;
  if v_entry.encounter_id is not null then
    return v_entry.encounter_id;
  end if;
  if v_entry.status = 'done' then
    raise exception 'This patient has already left the queue' using errcode = '23514';
  end if;
  if {{schema}}.fee_due(p_queue_entry_id) then
    raise exception 'The consultation fee is not paid yet. An emergency does not have to wait for it.'
      using errcode = '23514';
  end if;
  select * into v_request from {{schema}}.doctor_requests d
  where d.queue_entry_id = p_queue_entry_id and d.answer in ('waiting', 'accepted');
  if not found then
    insert into {{schema}}.doctor_requests (queue_entry_id, doctor_id, source, answer, answered_at)
    values (p_queue_entry_id, (select auth.uid()), 'self', 'accepted', now());
  elsif v_request.doctor_id <> (select auth.uid()) then
    select m.display_name into v_name from {{schema}}.memberships m
    where m.user_id = v_request.doctor_id and m.role = 'clinician' limit 1;
    raise exception 'This patient was sent to %. Take the patient first.', coalesce(v_name, 'another doctor')
      using errcode = '23514';
  elsif v_request.answer = 'waiting' then
    update {{schema}}.doctor_requests set answer = 'accepted', answered_at = now()
    where id = v_request.id;
  end if;
  insert into {{schema}}.encounters (patient_id, appointment_id, clinician_id)
  values (v_entry.patient_id, v_entry.appointment_id, (select auth.uid()))
  returning id into v_id;
  update {{schema}}.queue_entries set status = 'with_clinician', encounter_id = v_id
  where id = p_queue_entry_id;
  update {{schema}}.charges set encounter_id = v_id, done_at = now()
  where queue_entry_id = p_queue_entry_id and source = 'consultation' and cancelled_at is null;
  -- Vitals taken at intake before the visit opened belong to it.
  update {{schema}}.vitals set encounter_id = v_id
  where patient_id = v_entry.patient_id and encounter_id is null
    and recorded_at >= v_entry.arrived_at - interval '1 hour';
  return v_id;
end;
$$;

-- How busy each doctor is: patients who wait for them, visits open now, and about how long a
-- new patient waits, from how long their visits took in the last 60 days.
create function {{schema}}.doctors_load()
returns table (user_id uuid, display_name text, waiting integer, in_visit integer, minutes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select c.user_id, c.display_name, w.n, v.n,
    (ceil((w.n * t.per_visit + case when v.n > 0 then t.per_visit / 2 else 0 end) / 5) * 5)::integer
  from {{schema}}.clinicians() c
  cross join lateral (
    select count(*)::integer as n
    from {{schema}}.doctor_requests d
    join {{schema}}.queue_entries q on q.id = d.queue_entry_id
    where d.doctor_id = c.user_id and d.answer in ('waiting', 'accepted')
      and q.status in ('waiting', 'with_nurse')
  ) w
  cross join lateral (
    select count(*)::integer as n
    from {{schema}}.encounters e
    where e.clinician_id = c.user_id and e.status = 'open' and e.opened_at > now() - interval '12 hours'
  ) v
  cross join lateral (
    select coalesce(avg(extract(epoch from e.closed_at - e.opened_at) / 60), 15) as per_visit
    from {{schema}}.encounters e
    where e.clinician_id = c.user_id and e.status = 'closed'
      and e.opened_at > now() - interval '60 days'
      and e.closed_at - e.opened_at between interval '3 minutes' and interval '2 hours'
  ) t
  where {{schema}}.sees_patient_list()
  order by c.display_name;
$$;

grant execute on function {{schema}}.doctors_load() to authenticated;

-- Fees that keep somebody waiting now. The front desk does not read bills, so it gets only
-- the amount and whether the cashier has already made the bill.
create function {{schema}}.queue_fees()
returns table (queue_entry_id uuid, amount_minor bigint, currency text, billed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.queue_entry_id, c.unit_price_minor * c.quantity, c.currency, c.invoice_id is not null
  from {{schema}}.charges c
  join {{schema}}.queue_entries q on q.id = c.queue_entry_id
  where {{schema}}.sees_patient_list()
    and q.status <> 'done' and q.encounter_id is null
    and c.source = 'consultation' and c.cancelled_at is null
    and {{schema}}.fee_due(q.id);
$$;

grant execute on function {{schema}}.queue_fees() to authenticated;

-- Referring ------------------------------------------------------------------------------------

-- To a colleague: the patient joins the queue again for that doctor, who answers as usual.
-- Elsewhere: a letter to print.
create function {{schema}}.refer_patient(
  p_encounter_id uuid, p_letter text, p_doctor_id uuid default null, p_place text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit {{schema}}.encounters%rowtype;
  v_id uuid;
  v_entry uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can refer a patient' using errcode = '42501';
  end if;
  select * into v_visit from {{schema}}.encounters where id = p_encounter_id;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if length(trim(coalesce(p_letter, ''))) = 0 then
    raise exception 'Write why you refer the patient' using errcode = '23514';
  end if;
  if (p_doctor_id is null) = (length(trim(coalesce(p_place, ''))) = 0) then
    raise exception 'Choose a doctor here, or write the name of the department or hospital'
      using errcode = '23514';
  end if;
  if p_doctor_id is not null then
    if p_doctor_id = (select auth.uid()) then
      raise exception 'Choose another doctor' using errcode = '23514';
    end if;
    if not {{schema}}.is_active_doctor(p_doctor_id) then
      raise exception 'Choose a doctor from the list' using errcode = '23514';
    end if;
    if v_visit.status <> 'open' then
      raise exception 'This visit is finished. The front desk can send the patient to a doctor.'
        using errcode = '23514';
    end if;
    perform 1 from {{schema}}.patients p where p.id = v_visit.patient_id for update;
    if exists (
      select 1 from {{schema}}.queue_entries q
      where q.patient_id = v_visit.patient_id and q.status in ('waiting', 'with_nurse')
    ) then
      raise exception 'This patient is already waiting for a doctor' using errcode = '23514';
    end if;
  end if;
  insert into {{schema}}.referrals (patient_id, encounter_id, to_doctor, to_place, letter)
  values (v_visit.patient_id, p_encounter_id, p_doctor_id, nullif(trim(p_place), ''), trim(p_letter))
  returning id into v_id;
  if p_doctor_id is not null then
    insert into {{schema}}.queue_entries (patient_id, referral_id, emergency_at, emergency_by)
    select v_visit.patient_id, v_id, q.emergency_at, q.emergency_by
    from (select 1) one
    left join {{schema}}.queue_entries q on q.encounter_id = p_encounter_id
    limit 1
    returning id into v_entry;
    insert into {{schema}}.doctor_requests (queue_entry_id, doctor_id, source)
    values (v_entry, p_doctor_id, 'referral');
  end if;
  return v_id;
end;
$$;

grant execute on function {{schema}}.refer_patient(uuid, text, uuid, text) to authenticated;

-- Billing what was ordered ------------------------------------------------------------------------

-- One bill from open charges of one patient in one currency, issued at once. Whoever else
-- pays (insurance, company) is written on it.
create function {{schema}}.bill_charges(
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
  insert into {{schema}}.invoice_lines (invoice_id, description, quantity, unit_amount_minor, amount_minor)
  select v_invoice, c.description, c.quantity, c.unit_price_minor, c.unit_price_minor * c.quantity
  from {{schema}}.charges c where c.id = any(p_charge_ids) order by c.created_at, c.id;
  update {{schema}}.charges set invoice_id = v_invoice where id = any(p_charge_ids);
  perform {{schema}}.issue_invoice(v_invoice);
  return v_invoice;
end;
$$;

grant execute on function {{schema}}.bill_charges(uuid[], text, text) to authenticated;

-- Settings of the fee --------------------------------------------------------------------------------

create function {{schema}}.set_consultation_service(p_service_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_admin() then
    raise exception 'Only the Admin can choose the consultation fee' using errcode = '42501';
  end if;
  if not exists (select 1 from {{schema}}.services s where s.id = p_service_id and s.active) then
    raise exception 'Choose a service from the price list' using errcode = '23514';
  end if;
  update {{schema}}.clinic_rules set consultation_service_id = p_service_id;
end;
$$;

grant execute on function {{schema}}.set_consultation_service(uuid) to authenticated;

-- The service that is paid first cannot leave the price list while it is needed.
create function {{schema}}.services_in_use()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.active and not new.active and exists (
    select 1 from {{schema}}.clinic_rules r where r.consultation_service_id = new.id
  ) and {{schema}}.feature_on('consultation_fee_first') then
    raise exception 'Patients pay this service first. Choose another consultation fee under Features before you stop offering it.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.services_in_use() from authenticated;

create trigger services_in_use before update of active on {{schema}}.services
  for each row execute function {{schema}}.services_in_use();

-- What a feature still needs before it can be switched on, in words, or null.
create function {{schema}}.feature_missing(p_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_id = 'consultation_fee_first' and not exists (
      select 1 from {{schema}}.clinic_rules r
      join {{schema}}.services s on s.id = r.consultation_service_id and s.active
    ) then 'Choose the consultation fee from the price list first.'
  end;
$$;

revoke execute on function {{schema}}.feature_missing(text) from authenticated;

create or replace function {{schema}}.set_feature(p_id text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_feature {{schema}}.features%rowtype;
  v_problem text;
begin
  if not {{schema}}.is_admin() then
    raise exception 'Only the Admin can switch features' using errcode = '42501';
  end if;
  if p_on is null then
    raise exception 'Choose on or off' using errcode = '22023';
  end if;
  select * into v_feature from {{schema}}.features f where f.id = p_id for update;
  if not found then
    raise exception 'Choose a feature from the list' using errcode = 'P0002';
  end if;
  if not v_feature.bought then
    raise exception 'This feature is not part of your system yet. Ask Corex to add it.'
      using errcode = '23514';
  end if;
  if p_on and v_feature.needs is not null and not {{schema}}.feature_on(v_feature.needs) then
    raise exception 'Switch on the feature it needs first' using errcode = '23514';
  end if;
  v_problem := case when p_on then {{schema}}.feature_missing(p_id)
                    else {{schema}}.feature_open_work(p_id) end;
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '23514';
  end if;
  update {{schema}}.features f set enabled = p_on where f.id = p_id;
end;
$$;

-- Access ----------------------------------------------------------------------------------------------

alter table {{schema}}.clinic_rules enable row level security;
alter table {{schema}}.charges enable row level security;
alter table {{schema}}.referrals enable row level security;
alter table {{schema}}.doctor_requests enable row level security;

revoke insert, update, delete on {{schema}}.clinic_rules from authenticated;
revoke insert, update, delete on {{schema}}.charges from authenticated;
revoke insert, update, delete on {{schema}}.referrals from authenticated;
revoke insert, update, delete on {{schema}}.doctor_requests from authenticated;

create policy clinic_rules_read on {{schema}}.clinic_rules
  for select to authenticated using ((select {{schema}}.is_member()));
-- What was ordered can say why somebody is here, so the front desk only gets `queue_fees()`.
create policy charges_read on {{schema}}.charges
  for select to authenticated
  using ((select {{schema}}.has_role(array['admin', 'cashier', 'clinician'])));
create policy referrals_read on {{schema}}.referrals
  for select to authenticated using ((select {{schema}}.is_clinician()));
create policy doctor_requests_read on {{schema}}.doctor_requests
  for select to authenticated using ((select {{schema}}.sees_patient_list()));

-- A direct insert is a plain walk-in; emergencies and referrals go through their functions.
alter policy queue_insert on {{schema}}.queue_entries
  with check (
    (select {{schema}}.is_front_desk()) and status = 'waiting' and encounter_id is null
    and emergency_at is null and emergency_by is null and referral_id is null
    and vitals_at is null
  );

create or replace function {{schema}}.queue_direct_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user <> 'authenticated' then
    return new;
  end if;
  if new.patient_id <> old.patient_id or new.appointment_id is distinct from old.appointment_id
    or new.encounter_id is distinct from old.encounter_id or new.arrived_at <> old.arrived_at
    or new.emergency_at is distinct from old.emergency_at
    or new.emergency_by is distinct from old.emergency_by
    or new.referral_id is distinct from old.referral_id
    or new.vitals_at is distinct from old.vitals_at then
    raise exception 'Only the queue status can change here' using errcode = '23514';
  end if;
  if new.status <> old.status
    and (old.encounter_id is not null or old.status = 'done'
         or new.status not in ('waiting', 'with_nurse', 'done')) then
    raise exception 'The doctor opens and closes the visit; the queue follows it' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Referral letters say why, so the Admin does not see them in the activity log either.
create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals')
    or {{schema}}.has_role(array['clinician']);
$$;

select {{schema}}.enable_audit('{{schema}}.clinic_rules');
select {{schema}}.enable_audit('{{schema}}.charges');
select {{schema}}.enable_audit('{{schema}}.referrals');
select {{schema}}.enable_audit('{{schema}}.doctor_requests');
