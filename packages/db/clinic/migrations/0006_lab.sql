-- Lab (docs/clinic-plan.md, H4): the tests with their normal values, asking for a test in a
-- visit, results that are corrected and never changed (CLN-17), and who sees them (CLN-18).

alter table {{schema}}.services
  drop constraint services_kind_check,
  add constraint services_kind_check check (kind in ('service', 'product', 'lab'));

create function {{schema}}.is_lab()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['lab']);
$$;

grant execute on function {{schema}}.is_lab() to authenticated, service_role;

-- Results: the lab and the doctors, nobody else (CLN-18). The nurse in a ward joins them
-- with the wards.
create function {{schema}}.sees_results()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['lab', 'clinician']);
$$;

grant execute on function {{schema}}.sees_results() to authenticated, service_role;

-- Tables -------------------------------------------------------------------------------

-- What a test measures. A test without any has one box for words. `low` and `high` are the
-- normal values of adults, or of men when women have their own; children only have the
-- ones written for them.
create table {{schema}}.lab_fields (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references {{schema}}.services (id),
  position integer not null check (position between 1 and 40),
  name text not null check (length(trim(name)) between 1 and 80),
  unit text check (length(trim(unit)) between 1 and 20),
  kind text not null check (kind in ('number', 'text', 'choice')),
  low numeric,
  high numeric,
  female_low numeric,
  female_high numeric,
  child_low numeric,
  child_high numeric,
  choices text[],
  normal_choice text,
  unique (service_id, position),
  check (kind = 'number' or num_nonnulls(low, high, female_low, female_high, child_low, child_high) = 0),
  check ((kind = 'choice') = (coalesce(cardinality(choices), 0) between 2 and 12)),
  check (kind = 'choice' or (choices is null and normal_choice is null)),
  check (normal_choice is null or normal_choice = any (choices)),
  check (low <= high),
  check (female_low <= female_high),
  check (child_low <= child_high)
);

-- One test for one patient. What is owed for it, and whether it was taken off, is its charge.
create table {{schema}}.lab_requests (
  id uuid primary key default gen_random_uuid(),
  charge_id uuid not null unique references {{schema}}.charges (id),
  encounter_id uuid not null references {{schema}}.encounters (id),
  patient_id uuid not null references {{schema}}.patients (id),
  service_id uuid not null references {{schema}}.services (id),
  test_name text not null,
  urgent boolean not null default false,
  -- For the lab, so it holds only what the lab needs to know.
  note text check (length(note) <= 500),
  asked_by uuid default auth.uid(),
  asked_at timestamptz not null default now(),
  sample_at timestamptz,
  sample_by uuid,
  -- The first result.
  sent_at timestamptz
);

create index lab_requests_open_idx on {{schema}}.lab_requests (asked_at) where sent_at is null;
create index lab_requests_asked_idx on {{schema}}.lab_requests (asked_at desc);
create index lab_requests_encounter_idx on {{schema}}.lab_requests (encounter_id);
create index lab_requests_patient_idx on {{schema}}.lab_requests (patient_id, asked_at desc);

-- A result as it was sent, with the normal values of that day. A correction is a new version
-- next to the old one (CLN-17).
create table {{schema}}.lab_results (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references {{schema}}.lab_requests (id),
  version integer not null check (version >= 1),
  findings jsonb not null check (jsonb_typeof(findings) = 'array'),
  abnormal boolean not null,
  note text check (length(note) <= 2000),
  correction_reason text check (length(trim(correction_reason)) between 1 and 500),
  sent_by uuid default auth.uid(),
  sent_at timestamptz not null default now(),
  -- The doctor of the visit has seen it.
  read_by uuid,
  read_at timestamptz,
  unique (request_id, version),
  check ((version = 1) = (correction_reason is null)),
  check (read_at is not null or read_by is null)
);

create index lab_results_sent_idx on {{schema}}.lab_results (sent_at desc);
create index lab_results_unread_idx on {{schema}}.lab_results (request_id) where read_at is null;

create trigger lab_requests_never_delete before delete on {{schema}}.lab_requests
  for each row execute function {{schema}}.never_delete();
create trigger lab_results_never_delete before delete on {{schema}}.lab_results
  for each row execute function {{schema}}.never_delete();

create function {{schema}}.lab_results_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['read_by', 'read_at']) is distinct from (to_jsonb(old) - array['read_by', 'read_at'])
     or (old.read_at is not null and (new.read_at, new.read_by) is distinct from (old.read_at, old.read_by)) then
    raise exception 'A result that was sent is never changed. Send a correction.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.lab_results_guard() from authenticated;

create trigger lab_results_guard before update on {{schema}}.lab_results
  for each row execute function {{schema}}.lab_results_guard();

-- The list of tests -----------------------------------------------------------------------

-- Everything a test measures, replaced at once. Results that were sent keep their own copy.
create function {{schema}}.set_lab_fields(p_service_id uuid, p_fields jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.has_role(array['admin', 'lab']) then
    raise exception 'Only the Admin or the Lab can change what a test measures' using errcode = '42501';
  end if;
  perform 1 from {{schema}}.services s where s.id = p_service_id and s.kind = 'lab' for update;
  if not found then
    raise exception 'Choose a lab test from the price list' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_fields) is distinct from 'array' or jsonb_array_length(p_fields) > 40 then
    raise exception 'A test measures at most 40 things' using errcode = '23514';
  end if;
  delete from {{schema}}.lab_fields f where f.service_id = p_service_id;
  insert into {{schema}}.lab_fields
    (service_id, position, name, unit, kind, low, high, female_low, female_high, child_low,
     child_high, choices, normal_choice)
  select p_service_id, x.ordinality, trim(x.value ->> 'name'), nullif(trim(x.value ->> 'unit'), ''),
    x.value ->> 'kind', (x.value ->> 'low')::numeric, (x.value ->> 'high')::numeric,
    (x.value ->> 'female_low')::numeric, (x.value ->> 'female_high')::numeric,
    (x.value ->> 'child_low')::numeric, (x.value ->> 'child_high')::numeric,
    case when jsonb_typeof(x.value -> 'choices') = 'array'
      then array(select jsonb_array_elements_text(x.value -> 'choices')) end,
    nullif(x.value ->> 'normal_choice', '')
  from jsonb_array_elements(p_fields) with ordinality x;
end;
$$;

grant execute on function {{schema}}.set_lab_fields(uuid, jsonb) to authenticated;

-- Asking ------------------------------------------------------------------------------------

create function {{schema}}.ask_lab_test(
  p_encounter_id uuid, p_service_id uuid, p_urgent boolean default false, p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_visit {{schema}}.encounters%rowtype;
  v_service {{schema}}.services%rowtype;
  v_charge uuid;
  v_id uuid;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_clinical() then
    raise exception 'Only a doctor or nurse can ask for a test' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('lab_tests') then
    raise exception 'Lab tests are switched off' using errcode = '23514';
  end if;
  -- Locked, so two clicks at the same second do not ask twice.
  select * into v_visit from {{schema}}.encounters where id = p_encounter_id for update;
  if not found then
    raise exception 'Visit not found' using errcode = 'P0002';
  end if;
  if v_visit.status <> 'open' then
    raise exception 'This visit is closed' using errcode = '23514';
  end if;
  select * into v_service from {{schema}}.services where id = p_service_id and active and kind = 'lab';
  if not found then
    raise exception 'Choose a test from the list' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.lab_requests r join {{schema}}.charges c on c.id = r.charge_id
    where r.encounter_id = p_encounter_id and r.service_id = p_service_id and r.sent_at is null
      and c.cancelled_at is null
      and not exists (select 1 from {{schema}}.refunds f
                      where f.invoice_line_id = c.invoice_line_id and f.status = 'approved')
  ) then
    raise exception 'This test is already asked for in this visit' using errcode = '23514';
  end if;
  insert into {{schema}}.charges
    (patient_id, service_id, description, unit_price_minor, currency, source, encounter_id)
  values (v_visit.patient_id, v_service.id, v_service.name || ' (' || v_service.code || ')',
          v_service.price_minor, v_service.currency, 'order', p_encounter_id)
  returning id into v_charge;
  insert into {{schema}}.lab_requests
    (charge_id, encounter_id, patient_id, service_id, test_name, urgent, note)
  values (v_charge, p_encounter_id, v_visit.patient_id, v_service.id, v_service.name,
          coalesce(p_urgent, false) or exists (
            select 1 from {{schema}}.queue_entries q
            where q.encounter_id = p_encounter_id and q.emergency_at is not null),
          nullif(trim(p_note), ''))
  returning id into v_id;
  return v_id;
end;
$$;

grant execute on function {{schema}}.ask_lab_test(uuid, uuid, boolean, text) to authenticated;

-- As in 0005; a test goes to the lab while the center uses that.
create or replace function {{schema}}.order_service(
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
  if v_service.kind = 'lab' and {{schema}}.feature_on('lab_tests') then
    raise exception 'Ask for this under Lab tests' using errcode = '23514';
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

-- As in 0005; a test in the lab is done when its result is sent.
create or replace function {{schema}}.set_charge_done(p_charge_id uuid, p_done boolean)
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
  if exists (select 1 from {{schema}}.lab_requests r where r.charge_id = p_charge_id) then
    raise exception 'This test is done when the lab sends the result' using errcode = '23514';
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

-- In the lab ------------------------------------------------------------------------------------

create function {{schema}}.set_sample_taken(p_request_id uuid, p_taken boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request {{schema}}.lab_requests%rowtype;
begin
  if (select auth.uid()) is not null and not ({{schema}}.is_lab() or {{schema}}.is_clinical()) then
    raise exception 'Only the Lab, a doctor or a nurse can do this' using errcode = '42501';
  end if;
  select * into v_request from {{schema}}.lab_requests where id = p_request_id for update;
  if not found then
    raise exception 'Test not found' using errcode = 'P0002';
  end if;
  if v_request.sent_at is not null then
    raise exception 'The result was already sent' using errcode = '23514';
  end if;
  if p_taken = (v_request.sample_at is not null) then
    return;
  end if;
  update {{schema}}.lab_requests
  set sample_at = case when p_taken then now() end,
      sample_by = case when p_taken then (select auth.uid()) end
  where id = p_request_id;
end;
$$;

grant execute on function {{schema}}.set_sample_taken(uuid, boolean) to authenticated;

-- Sends a result, or a correction of the version the lab was looking at. `p_values` holds
-- what was typed by the id of each field ("result" for a test without fields). The normal
-- values and what is outside them are worked out here and kept with the result.
create function {{schema}}.send_lab_result(
  p_request_id uuid, p_values jsonb, p_after_version integer default 0,
  p_note text default null, p_correction_reason text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request {{schema}}.lab_requests%rowtype;
  v_charge {{schema}}.charges%rowtype;
  v_patient {{schema}}.patients%rowtype;
  v_field {{schema}}.lab_fields%rowtype;
  v_version integer;
  v_value text;
  v_low numeric;
  v_high numeric;
  v_flag text;
  v_child boolean;
  v_known integer := 0;
  v_findings jsonb := '[]'::jsonb;
  v_abnormal boolean := false;
  v_id uuid;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_lab() then
    raise exception 'Only the Lab can send a result' using errcode = '42501';
  end if;
  if not {{schema}}.feature_on('lab_tests') then
    raise exception 'Lab tests are switched off' using errcode = '23514';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' then
    raise exception 'Enter the result' using errcode = '23514';
  end if;
  select * into v_request from {{schema}}.lab_requests where id = p_request_id for update;
  if not found then
    raise exception 'Test not found' using errcode = 'P0002';
  end if;
  select coalesce(max(r.version), 0) into v_version
  from {{schema}}.lab_results r where r.request_id = p_request_id;
  if v_version <> coalesce(p_after_version, 0) then
    raise exception 'A result was sent in the meantime. Open the page again.' using errcode = '23514';
  end if;
  if v_version > 0 and length(trim(coalesce(p_correction_reason, ''))) = 0 then
    raise exception 'Write what was wrong' using errcode = '23514';
  end if;
  select * into v_charge from {{schema}}.charges where id = v_request.charge_id for update;
  if v_version = 0 then
    if v_charge.cancelled_at is not null then
      raise exception 'The doctor took this test off' using errcode = '23514';
    end if;
    if exists (select 1 from {{schema}}.refunds f
               where f.invoice_line_id = v_charge.invoice_line_id
                 and f.status in ('waiting', 'approved')) then
      raise exception 'The money for this is being given back' using errcode = '23514';
    end if;
  end if;

  select * into v_patient from {{schema}}.patients where id = v_request.patient_id;
  v_child := v_patient.date_of_birth is not null
    and v_patient.date_of_birth > (v_request.asked_at::date - interval '13 years');
  for v_field in
    select * from {{schema}}.lab_fields f where f.service_id = v_request.service_id order by f.position
  loop
    if p_values ? v_field.id::text then
      v_known := v_known + 1;
    end if;
    v_value := nullif(trim(p_values ->> v_field.id::text), '');
    continue when v_value is null;
    v_low := null;
    v_high := null;
    v_flag := null;
    if v_field.kind = 'number' then
      if v_value !~ '^-?[0-9]{1,8}(\.[0-9]{1,4})?$' then
        raise exception 'Enter a number for %', v_field.name using errcode = '23514';
      end if;
      if v_child then
        v_low := v_field.child_low;
        v_high := v_field.child_high;
      elsif num_nonnulls(v_field.female_low, v_field.female_high) = 0 then
        v_low := v_field.low;
        v_high := v_field.high;
      elsif v_patient.sex = 'female' then
        v_low := v_field.female_low;
        v_high := v_field.female_high;
      elsif v_patient.sex = 'male' then
        v_low := v_field.low;
        v_high := v_field.high;
      end if;
      v_flag := case
        when v_value::numeric < v_low then 'low'
        when v_value::numeric > v_high then 'high'
        when v_low is not null or v_high is not null then 'normal'
      end;
    elsif v_field.kind = 'choice' then
      if not v_value = any (v_field.choices) then
        raise exception 'Choose from the list for %', v_field.name using errcode = '23514';
      end if;
      v_flag := case
        when v_field.normal_choice is null then null
        when v_value = v_field.normal_choice then 'normal'
        else 'abnormal'
      end;
    elsif length(v_value) > 1000 then
      raise exception 'Use at most 1000 characters for %', v_field.name using errcode = '23514';
    end if;
    v_abnormal := v_abnormal or coalesce(v_flag in ('low', 'high', 'abnormal'), false);
    v_findings := v_findings || jsonb_build_object(
      'field', v_field.id, 'name', v_field.name, 'unit', v_field.unit, 'value', v_value,
      'low', v_low, 'high', v_high, 'normal', v_field.normal_choice, 'flag', v_flag);
  end loop;
  if not exists (select 1 from {{schema}}.lab_fields f where f.service_id = v_request.service_id) then
    if p_values ? 'result' then
      v_known := v_known + 1;
    end if;
    v_value := nullif(trim(p_values ->> 'result'), '');
    if length(v_value) > 1000 then
      raise exception 'Use at most 1000 characters' using errcode = '23514';
    end if;
    if v_value is not null then
      v_findings := jsonb_build_array(jsonb_build_object('name', 'Result', 'value', v_value));
    end if;
  end if;
  -- Something was typed for a field that is gone: the list of what the test measures changed.
  if v_known <> (select count(*) from jsonb_object_keys(p_values)) then
    raise exception 'What this test measures was changed. Open the page again.' using errcode = '23514';
  end if;
  if jsonb_array_length(v_findings) = 0 then
    raise exception 'Enter the result' using errcode = '23514';
  end if;

  insert into {{schema}}.lab_results (request_id, version, findings, abnormal, note, correction_reason)
  values (p_request_id, v_version + 1, v_findings, v_abnormal, nullif(trim(p_note), ''),
          case when v_version > 0 then left(trim(p_correction_reason), 500) end)
  returning id into v_id;
  if v_version = 0 then
    update {{schema}}.lab_requests
    set sent_at = now(), sample_at = coalesce(sample_at, now()),
        sample_by = coalesce(sample_by, (select auth.uid()))
    where id = p_request_id;
    update {{schema}}.charges set done_at = now(), done_by = (select auth.uid())
    where id = v_charge.id and done_at is null;
  end if;
  return v_id;
end;
$$;

grant execute on function {{schema}}.send_lab_result(uuid, jsonb, integer, text, text) to authenticated;

-- The doctor of the visit has seen the result. When that doctor has left, a colleague can.
create function {{schema}}.mark_result_read(p_result_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doctor uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can mark a result as read' using errcode = '42501';
  end if;
  select e.clinician_id into v_doctor
  from {{schema}}.lab_results x
  join {{schema}}.lab_requests r on r.id = x.request_id
  join {{schema}}.encounters e on e.id = r.encounter_id
  where x.id = p_result_id;
  if not found then
    raise exception 'Result not found' using errcode = 'P0002';
  end if;
  if v_doctor <> (select auth.uid()) and {{schema}}.is_active_doctor(v_doctor) then
    raise exception 'Only the doctor of this visit marks the result as read' using errcode = '42501';
  end if;
  update {{schema}}.lab_results set read_by = (select auth.uid()), read_at = now()
  where id = p_result_id and read_at is null;
end;
$$;

grant execute on function {{schema}}.mark_result_read(uuid) to authenticated;

-- Reading ------------------------------------------------------------------------------------------

-- The tests with what the lab may know about the patient: name, number, age and sex. The lab
-- has no way to the patient list, the visit or the notes. Lists: `todo`, `sent` (since a
-- moment), `new` (a doctor's results that were not read) and `all`. A nurse gets the tests
-- of one visit, without what was found (CLN-18).
create function {{schema}}.lab_list(
  p_list text default 'all', p_search text default null, p_since timestamptz default null,
  p_encounter_id uuid default null, p_patient_id uuid default null, p_request_id uuid default null,
  p_offset integer default 0, p_limit integer default 50
)
returns table (
  id uuid, charge_id uuid, encounter_id uuid, service_id uuid, test_name text, urgent boolean,
  note text, asked_at timestamptz, sample_at timestamptz, first_name text, middle_name text,
  last_name text, patient_number text, sex text, date_of_birth date, doctor_id uuid,
  doctor_name text, state text, paid boolean, version integer, abnormal boolean,
  result_at timestamptz, unread boolean, total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select r.*, c.cancelled_at, c.invoice_id, c.invoice_line_id, e.clinician_id,
      p.first_name, p.middle_name, p.last_name, p.patient_number, p.sex, p.date_of_birth,
      x.version, x.abnormal, x.sent_at as result_at, x.read_at,
      (c.cancelled_at is not null or (r.sent_at is null and exists (
        select 1 from {{schema}}.refunds f
        where f.invoice_line_id = c.invoice_line_id and f.status = 'approved'))) as stopped
    from {{schema}}.lab_requests r
    join {{schema}}.charges c on c.id = r.charge_id
    join {{schema}}.encounters e on e.id = r.encounter_id
    join {{schema}}.patients p on p.id = r.patient_id
    left join lateral (
      select l.* from {{schema}}.lab_results l where l.request_id = r.id order by l.version desc limit 1
    ) x on true
    where ({{schema}}.sees_results() or (p_encounter_id is not null and {{schema}}.is_clinical()))
      and (p_encounter_id is null or r.encounter_id = p_encounter_id)
      and (p_patient_id is null or r.patient_id = p_patient_id)
      and (p_request_id is null or r.id = p_request_id)
      and (p_search is null
        or position(lower(p_search) in lower(concat_ws(' ', p.first_name, p.middle_name, p.last_name))) > 0
        or position(lower(p_search) in lower(concat_ws(' ', p.first_name, p.last_name))) > 0
        or position(lower(p_search) in lower(p.patient_number)) > 0
        or position(lower(p_search) in lower(r.test_name)) > 0)
      and case p_list
        when 'todo' then r.sent_at is null
        when 'sent' then x.sent_at >= p_since
        when 'new' then x.sent_at is not null and x.read_at is null
          and (e.clinician_id = (select auth.uid()) or not {{schema}}.is_active_doctor(e.clinician_id))
        when 'all' then true
        else false
      end
  )
  select m.id, m.charge_id, m.encounter_id, m.service_id, m.test_name, m.urgent, m.note, m.asked_at,
    m.sample_at, m.first_name, m.middle_name, m.last_name, m.patient_number, m.sex, m.date_of_birth,
    m.clinician_id,
    (select d.display_name from {{schema}}.memberships d
     where d.user_id = m.clinician_id order by d.role = 'clinician' desc, d.created_at limit 1),
    case when m.sent_at is not null then 'sent' when m.stopped then 'stopped'
         when m.sample_at is not null then 'in_lab' else 'waiting' end,
    m.invoice_id is not null and {{schema}}.bill_settled(m.invoice_id),
    m.version, case when {{schema}}.sees_results() then m.abnormal end, m.result_at,
    m.result_at is not null and m.read_at is null,
    count(*) over ()
  from mine m
  where p_list <> 'todo' or not m.stopped
  order by case when p_list = 'todo' then m.urgent end desc,
    case when p_list = 'todo' then m.asked_at end,
    coalesce(m.result_at, m.asked_at) desc, m.id
  offset greatest(0, coalesce(p_offset, 0)) limit least(200, greatest(1, coalesce(p_limit, 50)));
$$;

grant execute on function {{schema}}.lab_list(text, text, timestamptz, uuid, uuid, uuid, integer, integer)
  to authenticated;

-- Every version of these results, newest first, with the names of who sent and who read them.
create function {{schema}}.lab_results_of(p_request_ids uuid[])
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
  where x.request_id = any (p_request_ids) and {{schema}}.sees_results()
  order by x.request_id, x.version desc;
$$;

grant execute on function {{schema}}.lab_results_of(uuid[]) to authenticated;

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
  end;
$$;

-- Access -----------------------------------------------------------------------------------------------

alter table {{schema}}.lab_fields enable row level security;
alter table {{schema}}.lab_requests enable row level security;
alter table {{schema}}.lab_results enable row level security;

revoke insert, update, delete on {{schema}}.lab_fields from authenticated;
revoke insert, update, delete on {{schema}}.lab_requests from authenticated;
revoke insert, update, delete on {{schema}}.lab_results from authenticated;

create policy lab_fields_read on {{schema}}.lab_fields
  for select to authenticated using ((select {{schema}}.is_member()));
create policy lab_requests_read on {{schema}}.lab_requests
  for select to authenticated using ((select {{schema}}.is_lab()) or (select {{schema}}.is_clinical()));
create policy lab_results_read on {{schema}}.lab_results
  for select to authenticated using ((select {{schema}}.sees_results()));

-- A photo or PDF that belongs to a result, with the same rule.
create policy files_lab_only on {{schema}}.files
  as restrictive for select to authenticated
  using (owner_table <> 'lab_results' or (select {{schema}}.sees_results()));
create policy files_lab_read on {{schema}}.files
  for select to authenticated
  using (owner_table = 'lab_results' and (select {{schema}}.sees_results()));
create policy files_lab_insert on {{schema}}.files
  for insert to authenticated
  with check (owner_table = 'lab_results' and (select {{schema}}.is_lab())
    and exists (select 1 from {{schema}}.lab_results x where x.id = owner_id));

-- Also for an Admin, who may add other files.
create policy files_lab_insert_only on {{schema}}.files
  as restrictive for insert to authenticated
  with check (owner_table <> 'lab_results' or (select {{schema}}.is_lab()));

create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals', 'lab_requests', 'lab_results')
    or {{schema}}.has_role(array['clinician']);
$$;

select {{schema}}.enable_audit('{{schema}}.lab_fields');
select {{schema}}.enable_audit('{{schema}}.lab_requests');
select {{schema}}.enable_audit('{{schema}}.lab_results');
