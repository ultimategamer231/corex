-- Hospital & Clinic Management, wards and beds (docs/clinic-plan.md, H7): the doctor asks for a
-- bed, the front desk gives one. One bed holds one patient (CLN-21); every move stays in the
-- history and a bed waits until somebody says it is clean (CLN-23); each night is charged once,
-- at the price of the ward the patient slept in (CLN-24); an open bill never keeps a patient
-- (CLN-25).

-- Prices -----------------------------------------------------------------------------------------

-- A night is a line on the price list, so one price can belong to several wards.
alter table {{schema}}.services
  drop constraint services_kind_check,
  add constraint services_kind_check check (kind in ('service', 'product', 'lab', 'night'));

alter table {{schema}}.clinic_rules
  -- Somebody who leaves before the first midnight pays one night.
  add column day_stay_night boolean not null default true;

-- Wards and beds ---------------------------------------------------------------------------------

create table {{schema}}.wards (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 60),
  -- What one night costs. Null: staying here costs nothing.
  night_service_id uuid references {{schema}}.services (id),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create trigger wards_never_delete before delete on {{schema}}.wards
  for each row execute function {{schema}}.never_delete();

create table {{schema}}.beds (
  id uuid primary key default gen_random_uuid(),
  ward_id uuid not null references {{schema}}.wards (id),
  name text not null unique check (length(trim(name)) between 1 and 12),
  active boolean not null default true,
  -- Set when a patient leaves the bed; empty again when somebody says it is clean (CLN-23).
  cleaning_since timestamptz,
  created_at timestamptz not null default now()
);
create index beds_ward_idx on {{schema}}.beds (ward_id);
create trigger beds_never_delete before delete on {{schema}}.beds
  for each row execute function {{schema}}.never_delete();

-- A stay, from the doctor's wish to the day the patient leaves. Names, beds and times only: why
-- somebody is here stands in `admission_details`.
create table {{schema}}.admissions (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references {{schema}}.patients (id),
  encounter_id uuid not null references {{schema}}.encounters (id),
  doctor_id uuid not null references auth.users (id),
  -- The ward the doctor asked for. The bed can be in another one when it is full.
  ward_id uuid not null references {{schema}}.wards (id),
  status text not null default 'waiting' check (status in ('waiting', 'in', 'left', 'cancelled')),
  asked_at timestamptz not null default now(),
  admitted_at timestamptz,
  -- Every night before this day is on the list of charges, or was free.
  nights_counted_to date,
  -- The doctor's word that the patient may leave, and how.
  leaving text check (leaving in ('home', 'other_hospital', 'against_advice', 'died')),
  leaving_at timestamptz,
  leaving_by uuid,
  left_at timestamptz,
  left_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text check (length(cancel_reason) <= 300),
  check ((admitted_at is null) = (status in ('waiting', 'cancelled'))),
  check ((nights_counted_to is null) = (admitted_at is null)),
  check ((leaving is null) = (leaving_at is null)),
  check (leaving is null or status in ('in', 'left')),
  check ((status = 'left') = (left_at is not null)),
  check (status <> 'left' or leaving is not null),
  check ((status = 'cancelled') = (cancelled_at is not null)),
  check ((cancelled_at is null) = (cancel_reason is null))
);
create unique index admissions_one_open on {{schema}}.admissions (patient_id)
  where status in ('waiting', 'in');
create index admissions_encounter_idx on {{schema}}.admissions (encounter_id);
create index admissions_patient_idx on {{schema}}.admissions (patient_id, asked_at desc);
create index admissions_left_idx on {{schema}}.admissions (left_at desc) where status = 'left';
create trigger admissions_never_delete before delete on {{schema}}.admissions
  for each row execute function {{schema}}.never_delete();

-- Why the patient stays: for the doctors and nurses only.
create table {{schema}}.admission_details (
  id uuid primary key references {{schema}}.admissions (id),
  reason text not null check (length(trim(reason)) between 1 and 500)
);

-- Where the patient slept. The two indexes are CLN-21, also when two people press together.
create table {{schema}}.bed_stays (
  id uuid primary key default gen_random_uuid(),
  admission_id uuid not null references {{schema}}.admissions (id),
  bed_id uuid not null references {{schema}}.beds (id),
  from_at timestamptz not null default now(),
  until_at timestamptz,
  -- Read by reception too, so nothing medical belongs here.
  move_reason text check (length(move_reason) <= 200),
  given_by uuid default auth.uid(),
  check (until_at >= from_at)
);
create unique index bed_stays_one_patient on {{schema}}.bed_stays (bed_id) where until_at is null;
create unique index bed_stays_one_bed on {{schema}}.bed_stays (admission_id) where until_at is null;
create index bed_stays_admission_idx on {{schema}}.bed_stays (admission_id, from_at);
create index bed_stays_bed_idx on {{schema}}.bed_stays (bed_id, from_at desc);
create trigger bed_stays_never_delete before delete on {{schema}}.bed_stays
  for each row execute function {{schema}}.never_delete();

-- The nights -------------------------------------------------------------------------------------

alter table {{schema}}.charges
  add column admission_id uuid references {{schema}}.admissions (id),
  add column night date,
  drop constraint charges_source_check,
  add constraint charges_source_check
    check (source in ('consultation', 'order', 'product', 'plan', 'plan_part', 'night')),
  add constraint charges_night_check
    check ((source = 'night') = (night is not null) and (night is null or admission_id is not null));
create index charges_admission_idx on {{schema}}.charges (admission_id) where admission_id is not null;
create unique index charges_night_once on {{schema}}.charges (admission_id, night)
  where source = 'night' and cancelled_at is null;

-- A night is counted by the system and never ordered by hand.
create function {{schema}}.charges_no_nights_by_hand()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.source <> 'night' and exists (
    select 1 from {{schema}}.services s where s.id = new.service_id and s.kind = 'night'
  ) then
    raise exception 'Nights in a ward are counted by themselves' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.charges_no_nights_by_hand() from authenticated;
create trigger charges_no_nights_by_hand before insert on {{schema}}.charges
  for each row when (new.service_id is not null)
  execute function {{schema}}.charges_no_nights_by_hand();

create function {{schema}}.charge_night(p_admission {{schema}}.admissions, p_ward uuid, p_night date)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into {{schema}}.charges
    (patient_id, service_id, description, unit_price_minor, currency, source, admission_id, night,
     done_at)
  select p_admission.patient_id, s.id,
         w.name || ', night of ' || to_char(p_night, 'FMDD FMMonth YYYY'),
         s.price_minor, s.currency, 'night', p_admission.id, p_night, now()
  from {{schema}}.wards w join {{schema}}.services s on s.id = w.night_service_id
  where w.id = p_ward
  on conflict (admission_id, night) where source = 'night' and cancelled_at is null do nothing;
$$;
revoke execute on function {{schema}}.charge_night({{schema}}.admissions, uuid, date) from authenticated;

create function {{schema}}.local_today()
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (now() at time zone s.timezone)::date from {{schema}}.settings s;
$$;
revoke execute on function {{schema}}.local_today() from authenticated;

-- Puts the nights that are missing on the list: the ward at midnight is the one that counts.
-- It can run any number of times (CLN-24).
create function {{schema}}.count_nights(p_admission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
  v_today date := {{schema}}.local_today();
  v record;
begin
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for update;
  if v_admission.status is distinct from 'in' or v_admission.nights_counted_to >= v_today then
    return;
  end if;
  for v in
    select n.night::date as night, b.ward_id
    from generate_series(v_admission.nights_counted_to::timestamp, (v_today - 1)::timestamp,
                         interval '1 day') n(night)
    cross join {{schema}}.settings s
    join {{schema}}.bed_stays t on t.admission_id = p_admission_id
      and t.from_at < (n.night + interval '1 day') at time zone s.timezone
      and (t.until_at is null or t.until_at >= (n.night + interval '1 day') at time zone s.timezone)
    join {{schema}}.beds b on b.id = t.bed_id
  loop
    perform {{schema}}.charge_night(v_admission, v.ward_id, v.night);
  end loop;
  update {{schema}}.admissions set nights_counted_to = v_today where id = p_admission_id;
end;
$$;
revoke execute on function {{schema}}.count_nights(uuid) from authenticated;

create function {{schema}}.count_all_nights()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    select a.id from {{schema}}.admissions a
    where a.status = 'in' and a.nights_counted_to < {{schema}}.local_today()
    order by a.id
  loop
    perform {{schema}}.count_nights(v_id);
  end loop;
end;
$$;
revoke execute on function {{schema}}.count_all_nights() from authenticated;

-- Runs when somebody opens the bed board or the bills, so no timer is needed.
create function {{schema}}.refresh_nights()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.sees_patient_list() then
    raise exception 'Only the front desk and the cashier can do this' using errcode = '42501';
  end if;
  perform {{schema}}.count_all_nights();
end;
$$;
grant execute on function {{schema}}.refresh_nights() to authenticated;

-- A new price starts tonight: the nights before are counted at the old one first.
create function {{schema}}.nights_before_price()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.count_all_nights();
  return new;
end;
$$;
revoke execute on function {{schema}}.nights_before_price() from authenticated;
create trigger nights_before_price before update of price_minor, currency on {{schema}}.services
  for each row when (old.kind = 'night'
                     and (new.price_minor, new.currency) is distinct from (old.price_minor, old.currency))
  execute function {{schema}}.nights_before_price();

-- As in 0004, and the price of a ward stays on the price list, as a night.
create or replace function {{schema}}.services_in_use()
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
  if (not new.active or new.kind <> 'night') and exists (
    select 1 from {{schema}}.wards w where w.night_service_id = new.id and w.active
  ) then
    raise exception 'A ward uses this price. Choose another price for the ward first.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger services_kind_in_use before update of kind on {{schema}}.services
  for each row execute function {{schema}}.services_in_use();

-- Setting up -------------------------------------------------------------------------------------

create function {{schema}}.require_ward_setup()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_admin() then
    raise exception 'Only the Admin can change the wards' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('wards') then
    raise exception 'Wards and beds are switched off' using errcode = '23514';
  end if;
end;
$$;
revoke execute on function {{schema}}.require_ward_setup() from authenticated;

create function {{schema}}.set_ward(
  p_id uuid, p_name text, p_active boolean default true, p_night_service_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform {{schema}}.require_ward_setup();
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Enter the name of the ward' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.wards w
             where lower(w.name) = lower(trim(p_name)) and w.id is distinct from p_id) then
    raise exception 'There is a ward with this name already' using errcode = '23505';
  end if;
  if p_night_service_id is not null and not exists (
    select 1 from {{schema}}.services s
    where s.id = p_night_service_id and s.kind = 'night' and s.active
  ) then
    raise exception 'Choose the price of a night from the price list' using errcode = '23514';
  end if;
  if p_id is null then
    insert into {{schema}}.wards (name, night_service_id) values (trim(p_name), p_night_service_id)
    returning id into v_id;
    return v_id;
  end if;
  -- Nobody gets a bed here while the ward closes.
  perform 1 from {{schema}}.wards w where w.id = p_id for update;
  if not found then
    raise exception 'Ward not found' using errcode = 'P0002';
  end if;
  if not coalesce(p_active, true) and (
    exists (select 1 from {{schema}}.bed_stays t join {{schema}}.beds b on b.id = t.bed_id
            where b.ward_id = p_id and t.until_at is null)
    or exists (select 1 from {{schema}}.admissions a where a.ward_id = p_id and a.status = 'waiting')
  ) then
    raise exception 'Somebody is in this ward or waits for a bed there' using errcode = '23514';
  end if;
  -- The nights until today keep the old price.
  perform {{schema}}.count_all_nights();
  update {{schema}}.wards
  set name = trim(p_name), night_service_id = p_night_service_id, active = coalesce(p_active, true)
  where id = p_id;
  return p_id;
end;
$$;
grant execute on function {{schema}}.set_ward(uuid, text, boolean, uuid) to authenticated;

-- "W" and 8 makes W1 to W8, or the next eight after the last W.
create function {{schema}}.add_beds(p_ward_id uuid, p_letters text, p_count integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_letters text := upper(trim(coalesce(p_letters, '')));
  v_last integer;
begin
  perform {{schema}}.require_ward_setup();
  if v_letters !~ '^[A-Z]{1,4}$' then
    raise exception 'Use one to four letters before the number, for example W' using errcode = '23514';
  end if;
  if p_count is null or p_count not between 1 and 50 then
    raise exception 'Add 1 to 50 beds at a time' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.wards w where w.id = p_ward_id and w.active for update;
  if not found then
    raise exception 'Ward not found' using errcode = 'P0002';
  end if;
  select coalesce(max(substr(b.name, length(v_letters) + 1)::integer), 0) into v_last
  from {{schema}}.beds b where b.name ~ ('^' || v_letters || '[0-9]{1,4}$');
  insert into {{schema}}.beds (ward_id, name)
  select p_ward_id, v_letters || n from generate_series(v_last + 1, v_last + p_count) n;
  return p_count;
end;
$$;
grant execute on function {{schema}}.add_beds(uuid, text, integer) to authenticated;

create function {{schema}}.set_bed(p_bed_id uuid, p_name text, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_ward_setup();
  if length(trim(coalesce(p_name, ''))) not between 1 and 12 then
    raise exception 'Enter a short name for the bed' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.beds b where b.id = p_bed_id for update;
  if not found then
    raise exception 'Bed not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from {{schema}}.beds b where b.name = trim(p_name) and b.id <> p_bed_id) then
    raise exception 'There is a bed with this name already' using errcode = '23505';
  end if;
  if not coalesce(p_active, true) and exists (
    select 1 from {{schema}}.bed_stays t where t.bed_id = p_bed_id and t.until_at is null
  ) then
    raise exception 'A patient is in this bed' using errcode = '23514';
  end if;
  update {{schema}}.beds set name = trim(p_name), active = coalesce(p_active, true) where id = p_bed_id;
end;
$$;
grant execute on function {{schema}}.set_bed(uuid, text, boolean) to authenticated;

create function {{schema}}.set_day_stay(p_night boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_ward_setup();
  update {{schema}}.clinic_rules set day_stay_night = coalesce(p_night, true) where id = 'rules';
end;
$$;
grant execute on function {{schema}}.set_day_stay(boolean) to authenticated;

-- Into a bed -------------------------------------------------------------------------------------

create function {{schema}}.ask_admission(p_encounter_id uuid, p_ward_id uuid, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit {{schema}}.encounters%rowtype;
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can ask for a bed' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('wards') then
    raise exception 'Wards and beds are switched off' using errcode = '23514';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why the patient stays' using errcode = '23514';
  end if;
  select * into v_visit from {{schema}}.encounters where id = p_encounter_id for update;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v_visit.status <> 'open' then
    raise exception 'This visit is closed' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.wards w where w.id = p_ward_id and w.active for share;
  if not found then
    raise exception 'Choose the ward' using errcode = '23514';
  end if;
  begin
    insert into {{schema}}.admissions (patient_id, encounter_id, doctor_id, ward_id)
    values (v_visit.patient_id, v_visit.id, (select auth.uid()), p_ward_id)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'This patient has a bed or waits for one already' using errcode = '23505';
  end;
  insert into {{schema}}.admission_details (id, reason) values (v_id, left(trim(p_reason), 500));
  -- The patient is no longer in the waiting room; the visit stays open until the end of the stay.
  update {{schema}}.queue_entries set status = 'done'
  where encounter_id = p_encounter_id and status <> 'done';
  return v_id;
end;
$$;
grant execute on function {{schema}}.ask_admission(uuid, uuid, text) to authenticated;

create function {{schema}}.cancel_admission(p_admission_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  if not {{schema}}.is_clinical() then
    raise exception 'Only a doctor or nurse can take back this wish for a bed' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write why' using errcode = '23514';
  end if;
  select a.status into v_status from {{schema}}.admissions a where a.id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_status <> 'waiting' then
    raise exception 'This patient is not waiting for a bed any more' using errcode = '23514';
  end if;
  update {{schema}}.admissions
  set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()),
      cancel_reason = left(trim(p_reason), 300)
  where id = p_admission_id;
end;
$$;
grant execute on function {{schema}}.cancel_admission(uuid, text) to authenticated;

-- Locks a bed and checks that a patient can go in.
create function {{schema}}.take_bed(p_admission_id uuid, p_bed_id uuid, p_move_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bed {{schema}}.beds%rowtype;
begin
  select * into v_bed from {{schema}}.beds where id = p_bed_id for update;
  if not found or not v_bed.active or not exists (
    select 1 from {{schema}}.wards w where w.id = v_bed.ward_id and w.active
  ) then
    raise exception 'Choose a bed' using errcode = 'P0002';
  end if;
  if v_bed.cleaning_since is not null then
    raise exception 'Bed % is still being cleaned', v_bed.name using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.bed_stays t where t.bed_id = p_bed_id and t.until_at is null) then
    raise exception 'Bed % was just given to somebody else. Choose another one.', v_bed.name
      using errcode = '23505';
  end if;
  insert into {{schema}}.bed_stays (admission_id, bed_id, move_reason)
  values (p_admission_id, p_bed_id, nullif(left(trim(p_move_reason), 200), ''));
end;
$$;
revoke execute on function {{schema}}.take_bed(uuid, uuid, text) from authenticated;

create function {{schema}}.free_bed(p_admission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_bed uuid;
begin
  update {{schema}}.bed_stays set until_at = now()
  where admission_id = p_admission_id and until_at is null returning bed_id into v_bed;
  update {{schema}}.beds set cleaning_since = now() where id = v_bed;
end;
$$;
revoke execute on function {{schema}}.free_bed(uuid) from authenticated;

create function {{schema}}.require_front_desk()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.is_front_desk() then
    raise exception 'Only the front desk, a nurse or a doctor can do this' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function {{schema}}.require_front_desk() from authenticated;

create function {{schema}}.give_bed(p_admission_id uuid, p_bed_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  perform {{schema}}.require_front_desk();
  select a.status into v_status from {{schema}}.admissions a where a.id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_status <> 'waiting' then
    raise exception 'This patient is not waiting for a bed any more' using errcode = '23514';
  end if;
  perform {{schema}}.take_bed(p_admission_id, p_bed_id, null);
  update {{schema}}.admissions
  set status = 'in', admitted_at = now(), nights_counted_to = {{schema}}.local_today()
  where id = p_admission_id;
end;
$$;
grant execute on function {{schema}}.give_bed(uuid, uuid) to authenticated;

create function {{schema}}.move_patient(p_admission_id uuid, p_bed_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
begin
  perform {{schema}}.require_front_desk();
  select a.status into v_status from {{schema}}.admissions a where a.id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_status <> 'in' then
    raise exception 'This patient is not in a bed' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.bed_stays t
             where t.admission_id = p_admission_id and t.bed_id = p_bed_id and t.until_at is null) then
    raise exception 'The patient is in this bed already' using errcode = '23514';
  end if;
  perform {{schema}}.count_nights(p_admission_id);
  perform {{schema}}.free_bed(p_admission_id);
  perform {{schema}}.take_bed(p_admission_id, p_bed_id, p_reason);
end;
$$;
grant execute on function {{schema}}.move_patient(uuid, uuid, text) to authenticated;

create function {{schema}}.set_bed_clean(p_bed_id uuid, p_clean boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_front_desk();
  perform 1 from {{schema}}.beds b where b.id = p_bed_id for update;
  if not found then
    raise exception 'Bed not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from {{schema}}.bed_stays t where t.bed_id = p_bed_id and t.until_at is null) then
    raise exception 'A patient is in this bed' using errcode = '23514';
  end if;
  update {{schema}}.beds
  set cleaning_since = case when p_clean then null else coalesce(cleaning_since, now()) end
  where id = p_bed_id;
end;
$$;
grant execute on function {{schema}}.set_bed_clean(uuid, boolean) to authenticated;

-- Leaving ----------------------------------------------------------------------------------------

-- The doctor's word. Null takes it back while the patient is still in the bed. Somebody who
-- walks out at night does not wait for a doctor, so a nurse can write that down.
create function {{schema}}.let_go(p_admission_id uuid, p_how text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
begin
  if not ({{schema}}.is_clinician() or ({{schema}}.is_clinical() and coalesce(p_how = 'against_advice', false))) then
    raise exception 'Only a doctor can say that the patient may leave' using errcode = '42501';
  end if;
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_admission.status <> 'in' then
    raise exception 'This patient is not in a bed' using errcode = '23514';
  end if;
  if p_how not in ('home', 'other_hospital', 'against_advice', 'died') then
    raise exception 'Choose how the patient leaves' using errcode = '23514';
  end if;
  update {{schema}}.admissions
  set leaving = p_how,
      leaving_at = case when p_how is not null then now() end,
      leaving_by = case when p_how is not null then (select auth.uid()) end
  where id = p_admission_id;
end;
$$;
grant execute on function {{schema}}.let_go(uuid, text) to authenticated;

-- The bed is empty. Nothing here looks at the bill (CLN-25).
create function {{schema}}.leave_bed(p_admission_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
  v_ward uuid;
begin
  perform {{schema}}.require_front_desk();
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for update;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  if v_admission.status = 'left' then
    return;
  end if;
  if v_admission.status <> 'in' then
    raise exception 'This patient is not in a bed' using errcode = '23514';
  end if;
  if v_admission.leaving is null then
    raise exception 'A doctor has to say first that the patient may leave' using errcode = '23514';
  end if;
  perform {{schema}}.count_nights(p_admission_id);
  if exists (
    select 1 from {{schema}}.settings s cross join {{schema}}.clinic_rules r
    where r.day_stay_night
      and (v_admission.admitted_at at time zone s.timezone)::date = (now() at time zone s.timezone)::date
  ) then
    select b.ward_id into v_ward
    from {{schema}}.bed_stays t join {{schema}}.beds b on b.id = t.bed_id
    where t.admission_id = p_admission_id and t.until_at is null;
    perform {{schema}}.charge_night(v_admission, v_ward, {{schema}}.local_today());
  end if;
  perform {{schema}}.free_bed(p_admission_id);
  update {{schema}}.admissions
  set status = 'left', left_at = now(), left_by = (select auth.uid())
  where id = p_admission_id;
end;
$$;
grant execute on function {{schema}}.leave_bed(uuid) to authenticated;

-- The visit belongs to the stay: it closes after the patient has left.
create function {{schema}}.encounters_ward_open()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from {{schema}}.admissions a
             where a.encounter_id = new.id and a.status in ('waiting', 'in')) then
    raise exception 'This patient is in a ward or waits for a bed. The visit closes after that.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.encounters_ward_open() from authenticated;
create trigger encounters_ward_open before update of status on {{schema}}.encounters
  for each row when (new.status = 'closed' and old.status <> 'closed')
  execute function {{schema}}.encounters_ward_open();

-- Who of these patients still has something to pay: yes or no, never how much (CLN-25).
create function {{schema}}.open_bills(p_patient_ids uuid[])
returns table (patient_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not {{schema}}.sees_patient_list() then
    raise exception 'Only the front desk and the cashier can do this' using errcode = '42501';
  end if;
  return query
    select p.id from unnest(p_patient_ids) p(id)
    where exists (select 1 from {{schema}}.charges c
                  where c.patient_id = p.id and c.invoice_id is null and c.cancelled_at is null
                    and c.unit_price_minor > 0 and (c.due_on is null or c.due_on <= current_date))
       or exists (select 1 from {{schema}}.invoices i
                  where i.party_type = 'patient' and i.party_id = p.id and i.payer_type = 'self'
                    and i.status in ('issued', 'partially_paid'));
end;
$$;
grant execute on function {{schema}}.open_bills(uuid[]) to authenticated;

-- Money paid when admitted -----------------------------------------------------------------------

alter table {{schema}}.deposits
  add column admission_id uuid references {{schema}}.admissions (id),
  -- On the slip the patient takes away.
  add column number bigint generated by default as identity (start with 1001) unique;
create index deposits_admission_idx on {{schema}}.deposits (admission_id)
  where admission_id is not null;

-- The cashier has the money in hand or on the phone, so it counts at once. `p_id` is made by the
-- page, so a second press gives the same deposit.
create function {{schema}}.take_deposit(
  p_id uuid, p_admission_id uuid, p_amount_minor bigint, p_currency text, p_method text,
  p_reference text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admission {{schema}}.admissions%rowtype;
  v_reference text := nullif(left(trim(p_reference), 60), '');
  v_number bigint;
begin
  perform {{schema}}.require_billing_role();
  select * into v_admission from {{schema}}.admissions where id = p_admission_id for share;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;
  select d.number into v_number from {{schema}}.deposits d
  where d.id = p_id and d.admission_id = p_admission_id;
  if found then
    return v_number;
  end if;
  if v_admission.status not in ('waiting', 'in') then
    raise exception 'This patient has left. Take the money on the bill instead.' using errcode = '23514';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Enter the amount you received' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.settings s where p_currency = any (s.enabled_currencies)) then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  if p_method is null or p_method not in ('cash', 'mobile_money', 'bank', 'other') then
    raise exception 'Choose how the patient paid' using errcode = '23514';
  end if;
  if p_method <> 'cash' then
    if {{schema}}.plain_reference(v_reference) = '' then
      raise exception 'Type the reference of the payment' using errcode = '23514';
    end if;
    -- Each reference counts once (CLN-31), with the same lock as `check_deposit`.
    perform pg_advisory_xact_lock(
      hashtext('{{schema}}.reference.' || {{schema}}.plain_reference(v_reference)));
    if exists (
      select 1 from {{schema}}.deposits d
      where d.status = 'confirmed' and d.reference is not null
        and {{schema}}.plain_reference(d.reference) = {{schema}}.plain_reference(v_reference)
    ) or exists (
      select 1 from {{schema}}.payments p
      where p.status = 'posted' and p.method <> 'cash'
        and {{schema}}.plain_reference(p.reference) = {{schema}}.plain_reference(v_reference)
    ) then
      raise exception 'This reference was already used for another payment' using errcode = '23505';
    end if;
  end if;
  insert into {{schema}}.deposits
    (id, admission_id, patient_id, amount_minor, currency, method, reference, status, checked_by,
     checked_at)
  values (p_id, p_admission_id, v_admission.patient_id, p_amount_minor, p_currency, p_method,
          case when p_method <> 'cash' then v_reference end, 'confirmed', (select auth.uid()), now())
  returning number into v_number;
  return v_number;
end;
$$;
grant execute on function {{schema}}.take_deposit(uuid, uuid, bigint, text, text, text) to authenticated;

-- As in 0008, with the stay and the number.
create or replace view {{schema}}.deposit_balances with (security_invoker = true) as
  select d.id, d.booking_id, d.patient_id, d.amount_minor, d.currency, d.method, d.reference,
         d.status, d.created_at, d.checked_at, d.returned_minor, d.returned_at, d.return_reason,
         -- Null for the front desk, which cannot read payments.
         case when not {{schema}}.has_role(array['admin', 'cashier']) then null
           when d.status = 'confirmed'
           then d.amount_minor - coalesce(d.returned_minor, 0) - coalesce((
             select sum(p.amount_minor) from {{schema}}.deposit_uses u
             join {{schema}}.payments p on p.id = u.payment_id
             where u.deposit_id = d.id and p.status = 'posted'), 0)
           else 0 end::bigint as left_minor,
         d.admission_id, d.number
  from {{schema}}.deposits d;

-- The switch -------------------------------------------------------------------------------------

-- As in 0008, with the wards.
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
  end;
$$;

-- Access -----------------------------------------------------------------------------------------

alter table {{schema}}.wards enable row level security;
alter table {{schema}}.beds enable row level security;
alter table {{schema}}.admissions enable row level security;
alter table {{schema}}.admission_details enable row level security;
alter table {{schema}}.bed_stays enable row level security;

revoke insert, update, delete on {{schema}}.wards, {{schema}}.beds, {{schema}}.admissions,
  {{schema}}.admission_details, {{schema}}.bed_stays from authenticated;

create policy wards_read on {{schema}}.wards
  for select to authenticated using ((select {{schema}}.is_member()));
create policy beds_read on {{schema}}.beds
  for select to authenticated using ((select {{schema}}.is_member()));
create policy admissions_read on {{schema}}.admissions
  for select to authenticated using ((select {{schema}}.sees_patient_list()));
create policy bed_stays_read on {{schema}}.bed_stays
  for select to authenticated using ((select {{schema}}.sees_patient_list()));
-- Reception, the cashier and the Admin see names and beds, not why (CLN-01).
create policy admission_details_read on {{schema}}.admission_details
  for select to authenticated using ((select {{schema}}.is_clinical()));

create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals', 'lab_requests', 'lab_results',
                              'prescription_items', 'admission_details')
    or {{schema}}.has_role(array['clinician']);
$$;

select {{schema}}.enable_audit('{{schema}}.wards');
select {{schema}}.enable_audit('{{schema}}.beds');
select {{schema}}.enable_audit('{{schema}}.admissions');
select {{schema}}.enable_audit('{{schema}}.admission_details');
select {{schema}}.enable_audit('{{schema}}.bed_stays');
