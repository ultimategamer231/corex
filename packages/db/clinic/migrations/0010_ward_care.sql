-- Hospital & Clinic Management, care in the ward (docs/clinic-plan.md, H8): the medicine chart,
-- where every dose is ticked once and a mistake gets a correction (CLN-22); vital signs on time;
-- what the doctor asked for; ward notes and handing over; the summary for the patient. Nurses
-- read results and medicines of patients in a bed, and of nobody else (CLN-18).

-- Who reads what ---------------------------------------------------------------------------------

create function {{schema}}.is_nurse()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['nurse']);
$$;
grant execute on function {{schema}}.is_nurse() to authenticated, service_role;

-- The patients in a bed now, for the policies below.
create function {{schema}}.patients_in_bed()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.patient_id from {{schema}}.admissions a
  where a.status = 'in' and {{schema}}.sees_patient_list();
$$;
grant execute on function {{schema}}.patients_in_bed() to authenticated;

-- A result for the lab, the doctors, and the nurses while the patient is in a bed.
create function {{schema}}.sees_result(p_request_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.sees_results() or ({{schema}}.is_nurse() and exists (
    select 1 from {{schema}}.lab_requests r
    join {{schema}}.admissions a on a.patient_id = r.patient_id and a.status = 'in'
    where r.id = p_request_id));
$$;
grant execute on function {{schema}}.sees_result(uuid) to authenticated;

create policy prescription_items_ward_read on {{schema}}.prescription_items
  for select to authenticated
  using ((select {{schema}}.is_nurse()) and patient_id in (select {{schema}}.patients_in_bed()));

create policy lab_results_ward_read on {{schema}}.lab_results
  for select to authenticated
  using ((select {{schema}}.is_nurse()) and {{schema}}.sees_result(request_id));

-- The photo of a result follows the result.
create function {{schema}}.sees_result_file(p_result_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from {{schema}}.lab_results x
                 where x.id = p_result_id and {{schema}}.sees_result(x.request_id));
$$;
grant execute on function {{schema}}.sees_result_file(uuid) to authenticated;
drop policy files_lab_only on {{schema}}.files;
create policy files_lab_only on {{schema}}.files
  as restrictive for select to authenticated
  using (owner_table <> 'lab_results' or {{schema}}.sees_result_file(owner_id));
drop policy files_lab_read on {{schema}}.files;
create policy files_lab_read on {{schema}}.files
  for select to authenticated
  using (owner_table = 'lab_results' and {{schema}}.sees_result_file(owner_id));

-- As in 0006, with the nurses of the ward.
create or replace function {{schema}}.lab_results_of(p_request_ids uuid[])
returns table (
  id uuid, request_id uuid, version integer, findings jsonb, abnormal boolean, note text,
  correction_reason text, sent_at timestamptz, sent_by_name text, read_at timestamptz,
  read_by_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select x.id, x.request_id, x.version, x.findings, x.abnormal, x.note, x.correction_reason, x.sent_at,
    (select d.display_name from {{schema}}.memberships d
     where d.user_id = x.sent_by order by d.role = 'lab' desc, d.created_at limit 1),
    x.read_at,
    (select d.display_name from {{schema}}.memberships d
     where d.user_id = x.read_by order by d.role = 'clinician' desc, d.created_at limit 1)
  from {{schema}}.lab_results x
  where x.request_id = any (p_request_ids) and {{schema}}.sees_result(x.request_id)
  order by x.request_id, x.version desc;
$$;

-- Medicines --------------------------------------------------------------------------------------

-- Written for the days after the ward: on the paper the patient takes along, not on the chart.
alter table {{schema}}.prescription_items add column for_home boolean not null default false;

-- As in 0007, with `p_for_home`. The same medicine may be on the chart and on the paper.
drop function {{schema}}.prescribe(uuid, text, text, text, integer, text, boolean);
create function {{schema}}.prescribe(
  p_encounter_id uuid, p_medicine text, p_dose text, p_how_often text,
  p_days integer default null, p_note text default null, p_allergies_seen boolean default false,
  p_for_home boolean default false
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
  v_home boolean := coalesce(p_for_home, false);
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
    where x.encounter_id = p_encounter_id and x.stopped_at is null and x.for_home = v_home
      and lower(x.medicine) = lower(v_medicine)
  ) then
    raise exception '% is on this prescription already. Take it off first to change it.', v_medicine
      using errcode = '23514';
  end if;
  insert into {{schema}}.prescription_items
    (encounter_id, patient_id, medicine, dose, how_often, days, note, allergies_seen, for_home)
  values (p_encounter_id, v_visit.patient_id, v_medicine, trim(p_dose), trim(p_how_often), p_days,
          nullif(trim(p_note), ''),
          case when v_patient.has_allergies
               then coalesce(nullif(trim(v_patient.allergy_notes), ''), 'Allergies on record') end,
          v_home)
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function {{schema}}.prescribe(uuid, text, text, text, integer, text, boolean, boolean)
  to authenticated;

-- The hours a medicine is given in the ward. A person chooses them; new hours are a new row, so
-- the doses of yesterday keep theirs. No hours: only when the patient needs it.
create table {{schema}}.medicine_times (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references {{schema}}.prescription_items (id),
  times time[] not null check (cardinality(times) <= 12),
  from_at timestamptz not null default now(),
  until_at timestamptz check (until_at >= from_at),
  set_by uuid default auth.uid()
);
create unique index medicine_times_current on {{schema}}.medicine_times (item_id) where until_at is null;
create index medicine_times_item_idx on {{schema}}.medicine_times (item_id, from_at);
create trigger medicine_times_never_delete before delete on {{schema}}.medicine_times
  for each row execute function {{schema}}.never_delete();

-- One tick: given, or not given with the reason (CLN-22). Never changed: a mistake is a new row
-- that names the row it corrects.
create table {{schema}}.medicine_doses (
  -- Made by the page, so a second press is the same tick.
  id uuid primary key,
  admission_id uuid not null references {{schema}}.admissions (id),
  item_id uuid not null references {{schema}}.prescription_items (id),
  -- The hour on the chart; empty for a dose outside it.
  due_at timestamptz,
  given boolean not null,
  reason text check (length(trim(reason)) between 1 and 300),
  corrects uuid unique references {{schema}}.medicine_doses (id),
  correction_reason text check (length(trim(correction_reason)) between 1 and 300),
  ticked_by uuid default auth.uid(),
  ticked_at timestamptz not null default clock_timestamp(),
  check (given or reason is not null),
  check ((corrects is null) = (correction_reason is null))
);
create unique index medicine_doses_once on {{schema}}.medicine_doses (item_id, due_at)
  where due_at is not null and corrects is null;
create index medicine_doses_admission_idx on {{schema}}.medicine_doses (admission_id, ticked_at);

create function {{schema}}.never_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'This is kept as it was written' using errcode = '23514';
end;
$$;
revoke execute on function {{schema}}.never_change() from authenticated;
create trigger medicine_doses_never_change before update or delete on {{schema}}.medicine_doses
  for each row execute function {{schema}}.never_change();

-- Every hour on the chart of these stays, until the end of tomorrow. Only for the functions here.
create function {{schema}}.chart_hours(p_admission_ids uuid[])
returns table (admission_id uuid, item_id uuid, due_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, x.id, h.due_at
  from {{schema}}.admissions a
  cross join {{schema}}.settings s
  join {{schema}}.prescription_items x on x.encounter_id = a.encounter_id and not x.for_home
  join {{schema}}.medicine_times m on m.item_id = x.id
  -- "For 5 days" counts from the first hour that was set.
  cross join lateral (
    select min(f.from_at) as first_at from {{schema}}.medicine_times f where f.item_id = x.id
  ) f
  cross join lateral generate_series(
    (m.from_at at time zone s.timezone)::date::timestamp,
    least(coalesce(m.until_at, 'infinity'), now() + interval '1 day') at time zone s.timezone,
    interval '1 day') d(day)
  cross join lateral unnest(m.times) t(hour)
  cross join lateral (select (d.day::date + t.hour) at time zone s.timezone as due_at) h
  where a.id = any (p_admission_ids)
    and h.due_at >= greatest(m.from_at, a.admitted_at)
    and h.due_at < least(m.until_at, x.stopped_at, a.left_at, f.first_at + x.days * interval '1 day',
                         'infinity');
$$;
revoke execute on function {{schema}}.chart_hours(uuid[]) from authenticated;

-- The chart of one stay: every hour with its tick, and the doses outside the hours.
create function {{schema}}.medicine_chart(p_admission_id uuid)
returns table (
  item_id uuid, due_at timestamptz, dose_id uuid, given boolean, reason text,
  ticked_at timestamptz, ticked_by_name text, correction_reason text
)
language sql
stable
security definer
set search_path = ''
as $$
  with current_ticks as (
    select t.* from {{schema}}.medicine_doses t
    where t.admission_id = p_admission_id
      and not exists (select 1 from {{schema}}.medicine_doses c where c.corrects = t.id)
  )
  select coalesce(h.item_id, t.item_id), coalesce(h.due_at, t.due_at), t.id, t.given, t.reason,
    t.ticked_at,
    (select d.display_name from {{schema}}.memberships d
     where d.user_id = t.ticked_by order by d.role = 'nurse' desc, d.created_at limit 1),
    t.correction_reason
  from {{schema}}.chart_hours(array[p_admission_id]) h
  full join current_ticks t on t.item_id = h.item_id and t.due_at = h.due_at
  where {{schema}}.is_clinician()
    or ({{schema}}.is_nurse() and exists (
      select 1 from {{schema}}.admissions a where a.id = p_admission_id and a.status = 'in'))
  order by coalesce(h.due_at, t.due_at, t.ticked_at), coalesce(h.item_id, t.item_id);
$$;
grant execute on function {{schema}}.medicine_chart(uuid) to authenticated;

-- Doctors and nurses, for a patient who is in a bed.
create function {{schema}}.ward_stay(p_admission_id uuid)
returns {{schema}}.admissions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
begin
  if not {{schema}}.is_clinical() then
    raise exception 'Only doctors and nurses can do this' using errcode = '42501';
  end if;
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for share;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_admission.status <> 'in' then
    raise exception 'This patient is not in a bed' using errcode = '23514';
  end if;
  return v_admission;
end;
$$;
revoke execute on function {{schema}}.ward_stay(uuid) from authenticated;

create function {{schema}}.set_medicine_times(p_admission_id uuid, p_item_id uuid, p_times time[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype := {{schema}}.ward_stay(p_admission_id);
  v_item {{schema}}.prescription_items%rowtype;
  v_times time[] := coalesce((select array_agg(distinct t order by t) from unnest(p_times) t), '{}');
  v_now timestamptz := now();
begin
  select * into v_item from {{schema}}.prescription_items
  where id = p_item_id and encounter_id = v_admission.encounter_id and not for_home for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if v_item.stopped_at is not null then
    raise exception 'The doctor has stopped this medicine' using errcode = '23514';
  end if;
  if cardinality(v_times) > 12 or array_position(v_times, null) is not null then
    raise exception 'Choose at most 12 times' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.medicine_times m
             where m.item_id = p_item_id and m.until_at is null and m.times = v_times) then
    return;
  end if;
  update {{schema}}.medicine_times set until_at = v_now where item_id = p_item_id and until_at is null;
  insert into {{schema}}.medicine_times (item_id, times, from_at) values (p_item_id, v_times, v_now);
end;
$$;
grant execute on function {{schema}}.set_medicine_times(uuid, uuid, time[]) to authenticated;

-- `p_due_at` is an hour of the chart, or null for a dose outside it: the first one, or one the
-- patient asked for.
create function {{schema}}.tick_dose(
  p_id uuid, p_admission_id uuid, p_item_id uuid, p_given boolean, p_due_at timestamptz default null,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype := {{schema}}.ward_stay(p_admission_id);
  v_item {{schema}}.prescription_items%rowtype;
  v_reason text := nullif(left(trim(p_reason), 300), '');
begin
  -- One tick at a time for a medicine, so two nurses do not both give it.
  select * into v_item from {{schema}}.prescription_items
  where id = p_item_id and encounter_id = v_admission.encounter_id and not for_home for update;
  if not found then
    raise exception 'Medicine not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from {{schema}}.medicine_doses d
             where d.id = p_id and d.item_id = p_item_id and d.ticked_by = (select auth.uid())) then
    return;
  end if;
  if p_given is null then
    raise exception 'Choose given or not given' using errcode = '23514';
  end if;
  if not p_given and v_reason is null then
    raise exception 'Write why it was not given' using errcode = '23514';
  end if;
  if p_due_at is null then
    if v_item.stopped_at is not null then
      raise exception 'The doctor has stopped this medicine' using errcode = '23514';
    end if;
    if not p_given then
      raise exception 'Choose the time on the chart' using errcode = '23514';
    end if;
    -- A second press on a slow phone is not a second dose.
    if exists (
      select 1 from {{schema}}.medicine_doses d
      where d.item_id = p_item_id and d.due_at is null and d.given
        and d.ticked_at > now() - interval '5 minutes'
        and not exists (select 1 from {{schema}}.medicine_doses c where c.corrects = d.id)
    ) then
      raise exception 'This medicine was given a moment ago' using errcode = '23514';
    end if;
  else
    if exists (select 1 from {{schema}}.medicine_doses d
               where d.item_id = p_item_id and d.due_at = p_due_at) then
      raise exception 'This dose is ticked already. Look at the chart again.' using errcode = '23505';
    end if;
    if not exists (select 1 from {{schema}}.chart_hours(array[p_admission_id]) h
                   where h.item_id = p_item_id and h.due_at = p_due_at) then
      raise exception 'This time is not on the chart any more' using errcode = '23514';
    end if;
    if p_due_at > now() + interval '1 hour' then
      raise exception 'It is too early for this dose' using errcode = '23514';
    end if;
  end if;
  insert into {{schema}}.medicine_doses (id, admission_id, item_id, due_at, given, reason)
  values (p_id, p_admission_id, p_item_id, p_due_at, p_given, v_reason);
end;
$$;
grant execute on function {{schema}}.tick_dose(uuid, uuid, uuid, boolean, timestamptz, text) to authenticated;

create function {{schema}}.correct_dose(
  p_id uuid, p_dose_id uuid, p_given boolean, p_why text, p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dose {{schema}}.medicine_doses%rowtype;
  v_reason text := nullif(left(trim(p_reason), 300), '');
  v_why text := nullif(left(trim(p_why), 300), '');
begin
  if not {{schema}}.is_clinical() then
    raise exception 'Only doctors and nurses can do this' using errcode = '42501';
  end if;
  select * into v_dose from {{schema}}.medicine_doses where id = p_dose_id;
  if not found then
    raise exception 'Dose not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.ward_stay(v_dose.admission_id);
  perform 1 from {{schema}}.prescription_items where id = v_dose.item_id for update;
  if exists (select 1 from {{schema}}.medicine_doses c where c.id = p_id and c.corrects = p_dose_id) then
    return;
  end if;
  if exists (select 1 from {{schema}}.medicine_doses c where c.corrects = p_dose_id) then
    raise exception 'This tick was corrected already. Look at the chart again.' using errcode = '23505';
  end if;
  if v_why is null then
    raise exception 'Write what was wrong' using errcode = '23514';
  end if;
  if p_given is null then
    raise exception 'Choose given or not given' using errcode = '23514';
  end if;
  if not p_given and v_reason is null then
    raise exception 'Write why it was not given' using errcode = '23514';
  end if;
  insert into {{schema}}.medicine_doses
    (id, admission_id, item_id, due_at, given, reason, corrects, correction_reason)
  values (p_id, v_dose.admission_id, v_dose.item_id, v_dose.due_at, p_given,
          case when not p_given then v_reason end, p_dose_id, v_why);
end;
$$;
grant execute on function {{schema}}.correct_dose(uuid, uuid, boolean, text, text) to authenticated;

-- What the doctor asked for ----------------------------------------------------------------------

alter table {{schema}}.admission_details
  -- Hours between two checks of the vital signs; empty: no fixed times.
  add column vitals_every integer default 6 check (vitals_every in (1, 2, 4, 6, 8, 12, 24));

create function {{schema}}.set_vitals_every(p_admission_id uuid, p_hours integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor decides how often' using errcode = '42501';
  end if;
  perform {{schema}}.ward_stay(p_admission_id);
  if p_hours not in (1, 2, 4, 6, 8, 12, 24) then
    raise exception 'Choose how often' using errcode = '23514';
  end if;
  update {{schema}}.admission_details set vitals_every = p_hours where id = p_admission_id;
end;
$$;
grant execute on function {{schema}}.set_vitals_every(uuid, integer) to authenticated;

create table {{schema}}.ward_orders (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references {{schema}}.admissions (id),
  body text not null check (length(trim(body)) between 1 and 300),
  asked_by uuid not null default auth.uid() references auth.users (id),
  asked_at timestamptz not null default clock_timestamp(),
  done_at timestamptz,
  done_by uuid,
  check ((done_at is null) = (done_by is null))
);
create index ward_orders_admission_idx on {{schema}}.ward_orders (admission_id, asked_at);
create trigger ward_orders_never_delete before delete on {{schema}}.ward_orders
  for each row execute function {{schema}}.never_delete();

create function {{schema}}.ask_ward(p_admission_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can ask for this' using errcode = '42501';
  end if;
  perform {{schema}}.ward_stay(p_admission_id);
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write what the ward should do' using errcode = '23514';
  end if;
  insert into {{schema}}.ward_orders (admission_id, body)
  values (p_admission_id, left(trim(p_body), 300))
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function {{schema}}.ask_ward(uuid, text) to authenticated;

create function {{schema}}.set_ward_order_done(p_order_id uuid, p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order {{schema}}.ward_orders%rowtype;
begin
  if not {{schema}}.is_clinical() then
    raise exception 'Only doctors and nurses can do this' using errcode = '42501';
  end if;
  select * into v_order from {{schema}}.ward_orders where id = p_order_id for update;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.ward_stay(v_order.admission_id);
  -- The first press counts: the name stays that of who did it.
  if (v_order.done_at is not null) = coalesce(p_done, false) then
    return;
  end if;
  update {{schema}}.ward_orders
  set done_at = case when p_done then now() end,
      done_by = case when p_done then (select auth.uid()) end
  where id = p_order_id;
end;
$$;
grant execute on function {{schema}}.set_ward_order_done(uuid, boolean) to authenticated;

-- Another doctor looks after the patient from now on.
create function {{schema}}.set_stay_doctor(p_admission_id uuid, p_doctor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can hand a patient to another doctor' using errcode = '42501';
  end if;
  if not {{schema}}.is_active_doctor(p_doctor_id) then
    raise exception 'Choose a doctor' using errcode = '23514';
  end if;
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_admission.status not in ('waiting', 'in') then
    raise exception 'This stay is over' using errcode = '23514';
  end if;
  update {{schema}}.admissions set doctor_id = p_doctor_id where id = p_admission_id;
  -- The visit follows, so new results reach the right doctor.
  update {{schema}}.encounters set clinician_id = p_doctor_id
  where id = v_admission.encounter_id and status = 'open';
end;
$$;
grant execute on function {{schema}}.set_stay_doctor(uuid, uuid) to authenticated;

-- Notes and handing over -------------------------------------------------------------------------

create table {{schema}}.ward_notes (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references {{schema}}.admissions (id),
  -- A note for the next shift waits until somebody of that shift has read it.
  handover boolean not null default false,
  body text not null check (length(trim(body)) between 1 and 1000),
  written_by uuid not null default auth.uid() references auth.users (id),
  written_at timestamptz not null default clock_timestamp(),
  read_at timestamptz,
  read_by uuid,
  check ((read_at is null) = (read_by is null)),
  check (handover or read_at is null)
);
create index ward_notes_admission_idx on {{schema}}.ward_notes (admission_id, written_at desc);
create trigger ward_notes_never_delete before delete on {{schema}}.ward_notes
  for each row execute function {{schema}}.never_delete();

create function {{schema}}.write_ward_note(p_admission_id uuid, p_body text, p_handover boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform {{schema}}.ward_stay(p_admission_id);
  if length(trim(coalesce(p_body, ''))) = 0 then
    raise exception 'Write the note' using errcode = '23514';
  end if;
  insert into {{schema}}.ward_notes (admission_id, body, handover)
  values (p_admission_id, left(trim(p_body), 1000), coalesce(p_handover, false))
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function {{schema}}.write_ward_note(uuid, text, boolean) to authenticated;

create function {{schema}}.read_handover(p_note_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note {{schema}}.ward_notes%rowtype;
begin
  if not {{schema}}.is_clinical() then
    raise exception 'Only doctors and nurses can do this' using errcode = '42501';
  end if;
  select * into v_note from {{schema}}.ward_notes where id = p_note_id and handover for update;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if v_note.read_at is not null then
    return;
  end if;
  if v_note.written_by = (select auth.uid()) then
    raise exception 'Somebody of the next shift reads this' using errcode = '23514';
  end if;
  update {{schema}}.ward_notes set read_at = now(), read_by = (select auth.uid()) where id = p_note_id;
end;
$$;
grant execute on function {{schema}}.read_handover(uuid) to authenticated;

-- The names under notes and orders, also of people who no longer work here.
create function {{schema}}.ward_names()
returns table (user_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (m.user_id) m.user_id, m.display_name
  from {{schema}}.memberships m
  where m.role in ('clinician', 'nurse') and {{schema}}.is_clinical()
  order by m.user_id, m.role, m.created_at;
$$;
grant execute on function {{schema}}.ward_names() to authenticated;

-- What is due in the wards, one row for each patient in a bed. Empty for reception.
create function {{schema}}.ward_due()
returns table (
  admission_id uuid, doses_due integer, first_due_at timestamptz, next_dose_at timestamptz,
  no_times integer, vitals_due_at timestamptz, handover boolean, orders_open integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with beds as (
    select a.id, a.patient_id, a.encounter_id, a.admitted_at from {{schema}}.admissions a
    where a.status = 'in' and {{schema}}.is_clinical()
  ),
  hours as (
    select h.admission_id, h.due_at
    from {{schema}}.chart_hours(array(select b.id from beds b)) h
    where not exists (select 1 from {{schema}}.medicine_doses d
                      where d.item_id = h.item_id and d.due_at = h.due_at)
  )
  select b.id,
    (select count(*) from hours h where h.admission_id = b.id and h.due_at <= now())::integer,
    (select min(h.due_at) from hours h where h.admission_id = b.id and h.due_at <= now()),
    (select min(h.due_at) from hours h where h.admission_id = b.id and h.due_at > now()),
    (select count(*) from {{schema}}.prescription_items x
     where x.encounter_id = b.encounter_id and not x.for_home and x.stopped_at is null
       and not exists (select 1 from {{schema}}.medicine_times m where m.item_id = x.id))::integer,
    coalesce((select max(v.recorded_at) from {{schema}}.vitals v
              where v.patient_id = b.patient_id and v.recorded_at >= b.admitted_at), b.admitted_at)
      + d.vitals_every * interval '1 hour',
    exists (select 1 from {{schema}}.ward_notes n
            where n.admission_id = b.id and n.handover and n.read_at is null),
    (select count(*) from {{schema}}.ward_orders o
     where o.admission_id = b.id and o.done_at is null)::integer
  from beds b left join {{schema}}.admission_details d on d.id = b.id;
$$;
grant execute on function {{schema}}.ward_due() to authenticated;

-- Going home -------------------------------------------------------------------------------------

-- What the patient takes along. A draft until the doctor signs; after that a correction is a new
-- version, like the notes (CLN-03).
create table {{schema}}.stay_summaries (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references {{schema}}.admissions (id),
  version integer not null default 1,
  what_it_was text check (length(what_it_was) <= 1000),
  what_was_done text check (length(what_was_done) <= 2000),
  at_home text check (length(at_home) <= 2000),
  come_back_on date,
  come_back_to uuid references auth.users (id),
  correction_reason text check (length(trim(correction_reason)) between 1 and 300),
  written_by uuid not null default auth.uid() references auth.users (id),
  written_at timestamptz not null default clock_timestamp(),
  signed_at timestamptz,
  unique (admission_id, version),
  check (signed_at is null or (what_it_was is not null and what_was_done is not null)),
  check (version = 1 or correction_reason is not null)
);
create unique index stay_summaries_one_draft on {{schema}}.stay_summaries (admission_id)
  where signed_at is null;

create function {{schema}}.stay_summaries_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or old.signed_at is not null then
    raise exception 'A signed summary is kept as it is. Write a correction.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.stay_summaries_guard() from authenticated;
create trigger stay_summaries_guard before update or delete on {{schema}}.stay_summaries
  for each row execute function {{schema}}.stay_summaries_guard();

create function {{schema}}.save_summary(
  p_admission_id uuid, p_what_it_was text, p_what_was_done text, p_at_home text, p_sign boolean,
  p_come_back_on date default null, p_come_back_to uuid default null, p_why text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
  v_last {{schema}}.stay_summaries%rowtype;
  v_was text := nullif(trim(p_what_it_was), '');
  v_done text := nullif(trim(p_what_was_done), '');
  v_why text := nullif(trim(p_why), '');
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can write the summary' using errcode = '42501';
  end if;
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_admission.status not in ('in', 'left') then
    raise exception 'This patient is not in a bed' using errcode = '23514';
  end if;
  if coalesce(p_sign, false) and (v_was is null or v_done is null) then
    raise exception 'Write what it was and what was done before you sign' using errcode = '23514';
  end if;
  if p_come_back_to is not null and not {{schema}}.is_active_doctor(p_come_back_to) then
    raise exception 'Choose a doctor' using errcode = '23514';
  end if;
  select * into v_last from {{schema}}.stay_summaries
  where admission_id = p_admission_id order by version desc limit 1;
  -- A correction may keep a day that has passed since.
  if p_come_back_on < {{schema}}.local_today()
    and p_come_back_on is distinct from v_last.come_back_on then
    raise exception 'Choose a day that is still to come' using errcode = '23514';
  end if;
  if v_last.id is not null and v_last.signed_at is null then
    update {{schema}}.stay_summaries
    set what_it_was = v_was, what_was_done = v_done, at_home = nullif(trim(p_at_home), ''),
        come_back_on = p_come_back_on, come_back_to = p_come_back_to,
        written_by = (select auth.uid()), written_at = clock_timestamp(),
        correction_reason = case when version > 1 then coalesce(v_why, correction_reason) end,
        signed_at = case when p_sign then now() end
    where id = v_last.id;
    return v_last.id;
  end if;
  if v_last.id is not null and v_why is null then
    raise exception 'Write what was wrong in the signed summary' using errcode = '23514';
  end if;
  insert into {{schema}}.stay_summaries
    (admission_id, version, what_it_was, what_was_done, at_home, come_back_on, come_back_to,
     correction_reason, signed_at)
  values (p_admission_id, coalesce(v_last.version, 0) + 1, v_was, v_done, nullif(trim(p_at_home), ''),
          p_come_back_on, p_come_back_to, case when v_last.id is not null then v_why end,
          case when p_sign then now() end)
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function {{schema}}.save_summary(uuid, text, text, text, boolean, date, uuid, text)
  to authenticated;

-- When somebody has died --------------------------------------------------------------------------

alter table {{schema}}.patients add column died_on date;

-- Nobody types this date in the patient form: it comes with the end of the stay, or from a doctor.
create function {{schema}}.patients_died_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
    and coalesce(current_setting('{{schema}}.died', true), '') <> 'on' then
    raise exception 'Only a doctor can write that a patient has died' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.patients_died_guard() from authenticated;
create trigger patients_died_guard before update of died_on on {{schema}}.patients
  for each row when (new.died_on is distinct from old.died_on)
  execute function {{schema}}.patients_died_guard();
create trigger patients_died_insert before insert on {{schema}}.patients
  for each row when (new.died_on is not null)
  execute function {{schema}}.patients_died_guard();

create function {{schema}}.mark_died(p_patient_id uuid, p_on date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('{{schema}}.died', 'on', true);
  update {{schema}}.patients set died_on = p_on where id = p_patient_id;
  perform set_config('{{schema}}.died', '', true);
  if p_on is not null then
    -- So the family gets no reminder and nobody waits for them.
    update {{schema}}.appointments
    set status = 'cancelled', cancel_reason = 'The patient has died'
    where patient_id = p_patient_id and status = 'booked' and starts_at > now();
  end if;
end;
$$;
revoke execute on function {{schema}}.mark_died(uuid, date) from authenticated;

-- Outside the ward, or to put a mistake right.
create function {{schema}}.set_died(p_patient_id uuid, p_on date default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can write that a patient has died' using errcode = '42501';
  end if;
  perform 1 from {{schema}}.patients where id = p_patient_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if p_on > {{schema}}.local_today() then
    raise exception 'This day has not come yet' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.admissions a
             where a.patient_id = p_patient_id and a.status in ('waiting', 'in')) then
    raise exception 'This patient is in a ward. Write it on the page of the stay.' using errcode = '23514';
  end if;
  perform {{schema}}.mark_died(p_patient_id, p_on);
end;
$$;
grant execute on function {{schema}}.set_died(uuid, date) to authenticated;

create function {{schema}}.admissions_died()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.mark_died(new.patient_id,
    (new.leaving_at at time zone (select s.timezone from {{schema}}.settings s))::date);
  return new;
end;
$$;
revoke execute on function {{schema}}.admissions_died() from authenticated;
create trigger admissions_died after update of status on {{schema}}.admissions
  for each row when (new.status = 'left' and old.status = 'in' and new.leaving = 'died')
  execute function {{schema}}.admissions_died();

-- No new appointment and no place in the queue.
create function {{schema}}.not_after_death()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from {{schema}}.patients p where p.id = new.patient_id and p.died_on is not null) then
    raise exception 'This patient has died. If that is a mistake, a doctor can take it back on the patient record.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.not_after_death() from authenticated;
create trigger appointments_not_after_death before insert or update of patient_id on {{schema}}.appointments
  for each row execute function {{schema}}.not_after_death();
create trigger queue_not_after_death before insert on {{schema}}.queue_entries
  for each row execute function {{schema}}.not_after_death();

-- Access -----------------------------------------------------------------------------------------

alter table {{schema}}.medicine_times enable row level security;
alter table {{schema}}.medicine_doses enable row level security;
alter table {{schema}}.ward_orders enable row level security;
alter table {{schema}}.ward_notes enable row level security;
alter table {{schema}}.stay_summaries enable row level security;

revoke insert, update, delete on {{schema}}.medicine_times, {{schema}}.medicine_doses,
  {{schema}}.ward_orders, {{schema}}.ward_notes, {{schema}}.stay_summaries from authenticated;

-- A stay a doctor may always read, and a nurse while the patient is in the bed.
create function {{schema}}.stays_to_read()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from {{schema}}.admissions a
  where {{schema}}.is_clinician() or ({{schema}}.is_nurse() and a.status = 'in');
$$;
grant execute on function {{schema}}.stays_to_read() to authenticated;

create policy medicine_times_read on {{schema}}.medicine_times
  for select to authenticated
  using (exists (select 1 from {{schema}}.prescription_items x where x.id = item_id));
create policy medicine_doses_read on {{schema}}.medicine_doses
  for select to authenticated using (admission_id in (select {{schema}}.stays_to_read()));
create policy ward_orders_read on {{schema}}.ward_orders
  for select to authenticated using (admission_id in (select {{schema}}.stays_to_read()));
create policy ward_notes_read on {{schema}}.ward_notes
  for select to authenticated using (admission_id in (select {{schema}}.stays_to_read()));
-- The nurse prints the signed summary for the patient; a draft is the doctor's.
create policy stay_summaries_read on {{schema}}.stay_summaries
  for select to authenticated
  using ((select {{schema}}.is_clinician())
    or (signed_at is not null and admission_id in (select {{schema}}.stays_to_read())));

create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals', 'lab_requests', 'lab_results',
                              'prescription_items', 'admission_details', 'medicine_times',
                              'medicine_doses', 'ward_orders', 'ward_notes', 'stay_summaries')
    or {{schema}}.has_role(array['clinician']);
$$;

select {{schema}}.enable_audit('{{schema}}.medicine_times');
select {{schema}}.enable_audit('{{schema}}.medicine_doses');
select {{schema}}.enable_audit('{{schema}}.ward_orders');
select {{schema}}.enable_audit('{{schema}}.ward_notes');
select {{schema}}.enable_audit('{{schema}}.stay_summaries');
