-- Hospital & Clinic Management, foundation (docs/clinic-plan.md, H1): the features a client
-- can choose (CLN-09), what the new Lab and Pharmacist roles may not see, and correcting a
-- signed note after the visit (CLN-16).

-- Features ------------------------------------------------------------------------

-- Every feature that can be chosen, what it needs, and whether it starts switched on once
-- it is bought. The table below is filled from here, also when a demo is rebuilt.
create function {{schema}}.feature_list()
returns table (id text, needs text, starts_on boolean)
language sql
immutable
set search_path = ''
as $$
  values
    ('online_booking', null::text, true),
    ('booking_deposit', 'online_booking', true),
    ('patient_cards', null, true),
    ('whatsapp_reminders', null, true),
    ('sms_messages', null, true),
    ('lab_tests', null, true),
    ('treatment_plans', null, true),
    ('wards', null, true),
    ('pharmacy', null, true),
    ('product_sales', null, true),
    -- Changes how patients are received, so the center decides when it starts.
    ('consultation_fee_first', null, false);
$$;

-- `bought` is what the client ordered: only Corex changes it, with the service role or a
-- script. `enabled` is the client's own switch.
create table {{schema}}.features (
  id text primary key,
  bought boolean not null default false,
  enabled boolean not null default true,
  needs text references {{schema}}.features (id)
);

insert into {{schema}}.features (id, enabled, needs)
select l.id, l.starts_on, l.needs from {{schema}}.feature_list() l;

-- True when a feature can be used now: bought, switched on, and so is the one it needs.
-- An unknown name is an error, so a spelling mistake never opens or closes something quietly.
create function {{schema}}.feature_on(p_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_feature {{schema}}.features%rowtype;
begin
  select * into v_feature from {{schema}}.features f where f.id = p_id;
  if not found then
    raise exception 'Unknown feature %', p_id using errcode = '22023';
  end if;
  return v_feature.bought and v_feature.enabled
    and (v_feature.needs is null or {{schema}}.feature_on(v_feature.needs));
end;
$$;

grant execute on function {{schema}}.feature_on(text) to authenticated, service_role;

-- What is still open in a feature, in words for the Admin, or null. The parts that have
-- open work replace this function as they are added.
create function {{schema}}.feature_open_work(p_id text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select null::text;
$$;

revoke execute on function {{schema}}.feature_open_work(text) from authenticated;

-- The Admin's switch. Off hides a feature for everyone and refuses it; nothing is deleted.
create function {{schema}}.set_feature(p_id text, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_feature {{schema}}.features%rowtype;
  v_open text;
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
  if not p_on then
    v_open := {{schema}}.feature_open_work(p_id);
    if v_open is not null then
      raise exception '%', v_open using errcode = '23514';
    end if;
  end if;
  update {{schema}}.features f set enabled = p_on where f.id = p_id;
end;
$$;

grant execute on function {{schema}}.set_feature(text, boolean) to authenticated;

alter table {{schema}}.features enable row level security;
revoke insert, update, delete on {{schema}}.features from authenticated;
create policy features_read on {{schema}}.features
  for select to authenticated using ((select {{schema}}.is_member()));

select {{schema}}.enable_audit('{{schema}}.features');

-- Lab and Pharmacist --------------------------------------------------------------

-- These two roles see the tests and prescriptions given to them, not the patient list with
-- addresses and families, the reasons for appointments or the queue. Everyone else keeps
-- what they had.
create function {{schema}}.sees_patient_list()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['admin', 'clinician', 'nurse', 'receptionist', 'cashier']);
$$;

grant execute on function {{schema}}.sees_patient_list() to authenticated, service_role;

alter policy patients_read on {{schema}}.patients
  using ((select {{schema}}.sees_patient_list()));
alter policy appointments_read on {{schema}}.appointments
  using ((select {{schema}}.sees_patient_list()));
alter policy encounters_read on {{schema}}.encounters
  using ((select {{schema}}.sees_patient_list()));
alter policy queue_read on {{schema}}.queue_entries
  using ((select {{schema}}.sees_patient_list()));

-- Correcting a signed note, also after the visit (CLN-16) ---------------------------

-- As before, and clear when a colleague was first: one note has one correction.
create or replace function {{schema}}.amend_note(p_note_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note {{schema}}.clinical_notes%rowtype;
  v_next {{schema}}.clinical_notes%rowtype;
  v_id uuid;
begin
  if not {{schema}}.is_clinician() then
    raise exception 'Only a doctor can correct notes' using errcode = '42501';
  end if;
  select * into v_note from {{schema}}.clinical_notes where id = p_note_id for update;
  if not found then
    raise exception 'Note not found' using errcode = 'P0002';
  end if;
  if v_note.signed_at is null then
    raise exception 'Edit the draft instead; only signed notes are corrected' using errcode = '23514';
  end if;
  select * into v_next from {{schema}}.clinical_notes where supersedes_id = p_note_id;
  if found then
    if v_next.signed_at is not null then
      raise exception 'This note was already corrected. Correct the newest version.'
        using errcode = '23514';
    end if;
    if v_next.author_id <> (select auth.uid()) then
      raise exception 'Another doctor is already correcting this note.' using errcode = '23514';
    end if;
    return v_next.id;
  end if;
  insert into {{schema}}.clinical_notes (
    encounter_id, complaints, history, examination, assessment, plan, prescriptions_text,
    author_id, version, supersedes_id
  ) values (
    v_note.encounter_id, v_note.complaints, v_note.history, v_note.examination, v_note.assessment,
    v_note.plan, v_note.prescriptions_text, (select auth.uid()), v_note.version + 1, v_note.id
  ) returning id into v_id;
  return v_id;
end;
$$;

-- A finished visit takes corrections only: a new note there would look as if it had been
-- written during the visit. The screens never offered it; now the database refuses it too.
create function {{schema}}.clinical_notes_open_visit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.supersedes_id is null and (select auth.uid()) is not null and exists (
    select 1 from {{schema}}.encounters e where e.id = new.encounter_id and e.status = 'closed'
  ) then
    raise exception 'This visit is finished. Correct its signed note instead.' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.clinical_notes_open_visit() from authenticated;

create trigger clinical_notes_open_visit before insert on {{schema}}.clinical_notes
  for each row execute function {{schema}}.clinical_notes_open_visit();

-- Words ----------------------------------------------------------------------------

-- People see "Doctor"; the stored role stays `clinician`. Only the messages change here.
create or replace function {{schema}}.appointments_no_overlap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clash record;
  v_tz text;
begin
  if new.status not in ('booked', 'checked_in') then
    return new;
  end if;
  if not exists (
    select 1 from {{schema}}.memberships m
    where m.user_id = new.clinician_id and m.role = 'clinician' and m.status = 'active'
  ) then
    raise exception 'Choose a doctor for the appointment' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.appointments.' || new.clinician_id::text));
  select a.starts_at, a.duration_minutes into v_clash
  from {{schema}}.appointments a
  where a.clinician_id = new.clinician_id
    and a.id <> new.id
    and a.status in ('booked', 'checked_in')
    and tstzrange(a.starts_at, a.starts_at + make_interval(mins => a.duration_minutes))
        && tstzrange(new.starts_at, new.starts_at + make_interval(mins => new.duration_minutes))
  limit 1;
  if found then
    select timezone into v_tz from {{schema}}.settings;
    raise exception 'This doctor already has an appointment from % to %. Choose another time.',
      to_char(v_clash.starts_at at time zone coalesce(v_tz, 'Africa/Monrovia'), 'HH24:MI'),
      to_char((v_clash.starts_at + make_interval(mins => v_clash.duration_minutes)) at time zone coalesce(v_tz, 'Africa/Monrovia'), 'HH24:MI')
      using errcode = '23P01';
  end if;
  return new;
end;
$$;
