-- School upgrade (docs/school-upgrade-plan.md, sections 5 and 6): the Principal, three
-- optional rules, payments that wait for a check, calendar, timetable, admissions that
-- can be finished later, papers received and report card remarks.
--
-- This file reaches College and High School schemas. It changes nothing until a school
-- switches a rule on in settings.config (true or absent):
--   principal_approves_grades  Only the Principal approves, sends back or reopens grades,
--                              and approval publishes them at once.
--   finance_admin_only         Only the Finance Admin (role `bursar`) changes fees,
--                              invoices and payments; the Admin and the Principal look.
--   payments_wait              Everything except cash waits for a check before it counts.

-- Rules and roles --------------------------------------------------------------------

create function {{schema}}.school_rule(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.config -> p_name = 'true'::jsonb from {{schema}}.settings s), false);
$$;

grant execute on function {{schema}}.school_rule(text) to authenticated, service_role;

create function {{schema}}.is_principal()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['principal']);
$$;

grant execute on function {{schema}}.is_principal() to authenticated, service_role;

-- Staff who may look up any student. Reading only: writes ask for the Registrar.
create or replace function {{schema}}.is_school_office()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['super_admin', 'registrar', 'bursar', 'principal']);
$$;

-- Fees, invoices and payments: with finance_admin_only the administrators lose write
-- access and keep the read policies below.
create or replace function {{schema}}.billing_roles()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when {{schema}}.school_rule('finance_admin_only') then array['bursar']
    else array['super_admin', 'admin', 'owner', 'bursar']
  end;
$$;

-- May look at fees, invoices and payments, without necessarily changing them.
create function {{schema}}.can_see_money()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['super_admin', 'bursar', 'principal']);
$$;

grant execute on function {{schema}}.can_see_money() to authenticated, service_role;

create policy invoices_principal_read on {{schema}}.invoices
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy invoice_lines_principal_read on {{schema}}.invoice_lines
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy payments_principal_read on {{schema}}.payments
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy receipts_principal_read on {{schema}}.receipts
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy term_invoices_money_read on {{schema}}.term_invoices
  for select to authenticated using ((select {{schema}}.can_see_money()));

-- With finance_admin_only the Registrar no longer sees the fee list either.
drop policy fee_structures_read on {{schema}}.fee_structures;
create policy fee_structures_read on {{schema}}.fee_structures
  for select to authenticated
  using (
    (select {{schema}}.can_see_money())
    or ((select {{schema}}.is_school_office()) and not (select {{schema}}.school_rule('finance_admin_only')))
  );

create policy attendance_principal_read on {{schema}}.attendance
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy period_scores_principal_read on {{schema}}.period_scores
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy promotions_principal_read on {{schema}}.promotions
  for select to authenticated using ((select {{schema}}.is_principal()));

create policy announcements_principal_read on {{schema}}.announcements
  for select to authenticated using ((select {{schema}}.is_principal()));
create policy announcements_principal_insert on {{schema}}.announcements
  for insert to authenticated with check ((select {{schema}}.is_principal()));
create policy announcements_principal_update on {{schema}}.announcements
  for update to authenticated
  using ((select {{schema}}.is_principal())) with check ((select {{schema}}.is_principal()));

-- Grades: approve, send back, reopen ---------------------------------------------------

-- Why a sheet came back to the teacher; cleared when it is submitted again. Teachers
-- have no write access to it (they may only update `score`).
alter table {{schema}}.period_scores
  add column sent_back_reason text,
  add column sent_back_at timestamptz;

-- Who decides about submitted grades. Internal.
create function {{schema}}.require_grade_approver()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if {{schema}}.school_rule('principal_approves_grades') then
    if not {{schema}}.is_principal() then
      raise exception 'Only the Principal can approve, send back or reopen grades' using errcode = '42501';
    end if;
  elsif not {{schema}}.is_registrar() then
    raise exception 'Only the Registrar can approve or reopen scores' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function {{schema}}.require_grade_approver() from authenticated;

create or replace function {{schema}}.submit_period_scores(p_section_subject_id uuid, p_marking_period_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing integer;
  v_count integer;
begin
  if not ({{schema}}.teaches_section_subject(p_section_subject_id)
    or ({{schema}}.is_registrar() and not {{schema}}.school_rule('principal_approves_grades'))) then
    raise exception 'Only the assigned teacher can submit these scores' using errcode = '42501';
  end if;
  select count(*) into v_missing
  from {{schema}}.section_subjects ss
  join {{schema}}.student_placements p on p.section_id = ss.section_id
  join {{schema}}.marking_periods mp on mp.id = p_marking_period_id
  join {{schema}}.terms t on t.id = mp.term_id and t.academic_year_id = p.academic_year_id
  left join {{schema}}.period_scores ps
    on ps.student_id = p.student_id and ps.section_subject_id = ss.id and ps.marking_period_id = mp.id
  where ss.id = p_section_subject_id and ps.id is null;
  if v_missing > 0 then
    raise exception '% scores are still missing', v_missing using errcode = '23514';
  end if;
  perform set_config('corex.grade_workflow', 'on', true);
  update {{schema}}.period_scores
  set status = 'submitted', submitted_at = now(), sent_back_reason = null, sent_back_at = null
  where section_subject_id = p_section_subject_id and marking_period_id = p_marking_period_id and status = 'draft';
  get diagnostics v_count = row_count;
  perform set_config('corex.grade_workflow', '', true);
  if v_count = 0 then
    raise exception 'There are no draft scores to submit' using errcode = '23514';
  end if;
  return v_count;
end;
$$;

-- Approves submitted scores. With principal_approves_grades they are locked in the same
-- step, so families see them at once; otherwise the Registrar locks them afterwards.
create or replace function {{schema}}.approve_period_scores(p_section_subject_id uuid, p_marking_period_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_publish boolean := {{schema}}.school_rule('principal_approves_grades');
  v_count integer;
begin
  perform {{schema}}.require_grade_approver();
  if exists (select 1 from {{schema}}.section_subjects where id = p_section_subject_id and teacher_id = (select auth.uid())) then
    raise exception 'You cannot approve scores for a subject you teach' using errcode = '42501';
  end if;
  perform set_config('corex.grade_workflow', 'on', true);
  update {{schema}}.period_scores
  set status = case when v_publish then 'locked' else 'approved' end,
      approved_by = (select auth.uid()),
      approved_at = now(),
      locked_at = case when v_publish then now() end
  where section_subject_id = p_section_subject_id and marking_period_id = p_marking_period_id and status = 'submitted';
  get diagnostics v_count = row_count;
  perform set_config('corex.grade_workflow', '', true);
  if v_count = 0 then
    raise exception 'There are no submitted scores to approve' using errcode = '23514';
  end if;
  return v_count;
end;
$$;

-- With principal_approves_grades only scores approved before the rule was switched on
-- are left to lock, and only the Principal can.
create or replace function {{schema}}.lock_period_scores(p_section_subject_id uuid, p_marking_period_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform {{schema}}.require_grade_approver();
  perform set_config('corex.grade_workflow', 'on', true);
  update {{schema}}.period_scores set status = 'locked', locked_at = now()
  where section_subject_id = p_section_subject_id and marking_period_id = p_marking_period_id and status = 'approved';
  get diagnostics v_count = row_count;
  perform set_config('corex.grade_workflow', '', true);
  if v_count = 0 then
    raise exception 'There are no approved scores to lock' using errcode = '23514';
  end if;
  return v_count;
end;
$$;

-- Sends submitted scores back, or reopens approved and published ones, always with a
-- reason: the teacher reads it on the sheet and the audit log keeps it (SCH-03).
create or replace function {{schema}}.reopen_period_scores(
  p_section_subject_id uuid,
  p_marking_period_id uuid,
  p_reason text,
  p_student_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_count integer;
begin
  perform {{schema}}.require_grade_approver();
  if v_reason = '' then
    raise exception 'A reason is required to reopen scores' using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', v_reason, true);
  perform set_config('corex.grade_workflow', 'on', true);
  update {{schema}}.period_scores
  set status = 'draft', submitted_at = null, approved_by = null, approved_at = null, locked_at = null,
      sent_back_reason = v_reason, sent_back_at = now()
  where section_subject_id = p_section_subject_id and marking_period_id = p_marking_period_id
    and status <> 'draft' and (p_student_id is null or student_id = p_student_id);
  get diagnostics v_count = row_count;
  perform set_config('corex.grade_workflow', '', true);
  if v_count = 0 then
    raise exception 'There are no scores to reopen' using errcode = '23514';
  end if;
  return v_count;
end;
$$;

-- The rank may also be asked by the Principal; the calculation is unchanged.
create or replace function {{schema}}.student_rank(p_student_id uuid, p_term_id uuid)
returns table (rank integer, out_of integer)
language sql
stable
security definer
set search_path = ''
as $$
  with placement as (
    select p.section_id
    from {{schema}}.student_placements p
    join {{schema}}.terms t on t.academic_year_id = p.academic_year_id
    where p.student_id = p_student_id and t.id = p_term_id
  ),
  subject_avg as (
    select ps.student_id, round(sum(ps.score * mp.weight) / sum(mp.weight), 2) as average
    from {{schema}}.period_scores ps
    join {{schema}}.marking_periods mp on mp.id = ps.marking_period_id
    join {{schema}}.section_subjects ss on ss.id = ps.section_subject_id
    where mp.term_id = p_term_id and ps.status = 'locked'
      and ss.section_id = (select section_id from placement)
    group by ps.student_id, ps.section_subject_id
  ),
  overall as (
    select student_id, round(avg(average), 2) as average from subject_avg group by student_id
  ),
  ranked as (
    select student_id, rank() over (order by average desc) as r, count(*) over () as n from overall
  )
  select r::integer, n::integer from ranked
  where student_id = p_student_id
    and (p_student_id in (select {{schema}}.my_student_ids())
      or {{schema}}.is_registrar() or {{schema}}.is_principal());
$$;

-- Payments that wait for a check -------------------------------------------------------

-- Compares payment references: letters and digits only, in capitals.
create function {{schema}}.plain_reference(p_reference text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_reference, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

grant execute on function {{schema}}.plain_reference(text) to authenticated, service_role;

create table {{schema}}.payment_checks (
  -- Generated by the device, and the id of the payment once confirmed: one check can
  -- never become two payments.
  id uuid primary key,
  invoice_id uuid not null references {{schema}}.invoices (id),
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('USD', 'LRD')),
  method text not null check (method in ('mobile_money', 'bank', 'other')),
  reference text not null check ({{schema}}.plain_reference(reference) <> ''),
  received_at timestamptz not null default now(),
  status text not null default 'waiting' check (status in ('waiting', 'confirmed', 'rejected')),
  submitted_by uuid default auth.uid(),
  submitted_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  reject_reason text,
  check ((status = 'waiting') = (decided_at is null)),
  check ((status = 'rejected') = (length(trim(coalesce(reject_reason, ''))) > 0))
);
create index payment_checks_invoice_idx on {{schema}}.payment_checks (invoice_id);
create index payment_checks_status_idx on {{schema}}.payment_checks (status, submitted_at);
create unique index payment_checks_one_waiting_reference
  on {{schema}}.payment_checks ({{schema}}.plain_reference(reference)) where status = 'waiting';

create index payments_plain_reference_idx
  on {{schema}}.payments ({{schema}}.plain_reference(reference))
  where status = 'posted' and method <> 'cash';

-- Refuses a reference that already belongs to a payment that counts. A voided or
-- rejected payment frees its reference, so a mistake can be entered again correctly.
create function {{schema}}.require_new_reference(p_reference text, p_check_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from {{schema}}.payments p
    where p.status = 'posted' and p.method <> 'cash' and p.id <> p_check_id
      and {{schema}}.plain_reference(p.reference) = {{schema}}.plain_reference(p_reference)
  ) or exists (
    select 1 from {{schema}}.payment_checks c
    where c.status = 'waiting' and c.id <> p_check_id
      and {{schema}}.plain_reference(c.reference) = {{schema}}.plain_reference(p_reference)
  ) then
    raise exception 'This reference was already used for another payment' using errcode = '23505';
  end if;
end;
$$;

revoke execute on function {{schema}}.require_new_reference(text, uuid) from authenticated;

-- Records a payment that waits. The invoice balance does not change. Idempotent
-- (CORE-06): retrying with the same id and details returns the same check.
create function {{schema}}.submit_payment_check(
  p_id uuid,
  p_invoice_id uuid,
  p_amount_minor bigint,
  p_currency text,
  p_method text,
  p_reference text,
  p_received_at timestamptz default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice {{schema}}.invoices%rowtype;
  v_existing {{schema}}.payment_checks%rowtype;
  v_left bigint;
begin
  perform {{schema}}.require_billing_role();
  -- Locks the invoice first, like record_payment, so amounts are compared one at a time.
  select * into v_invoice from {{schema}}.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  select * into v_existing from {{schema}}.payment_checks where id = p_id;
  if found then
    if (v_existing.invoice_id, v_existing.amount_minor, v_existing.currency, v_existing.method,
        {{schema}}.plain_reference(v_existing.reference))
      is distinct from (p_invoice_id, p_amount_minor, p_currency, p_method, {{schema}}.plain_reference(p_reference)) then
      raise exception 'Payment id already used for a different payment' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if exists (select 1 from {{schema}}.payments where id = p_id) then
    raise exception 'Payment id already used for a different payment' using errcode = '23505';
  end if;
  if v_invoice.status not in ('issued', 'partially_paid') then
    raise exception 'Payments can only be recorded on an issued, unpaid invoice' using errcode = '23514';
  end if;
  if p_currency is distinct from v_invoice.currency then
    raise exception 'Payment currency % does not match invoice currency %', p_currency, v_invoice.currency
      using errcode = '23514';
  end if;
  if p_method is null or p_method not in ('mobile_money', 'bank', 'other') then
    raise exception 'Cash does not need a check' using errcode = '23514';
  end if;
  if p_amount_minor is null or p_amount_minor <= 0 then
    raise exception 'Payment amount must be greater than zero' using errcode = '23514';
  end if;
  if {{schema}}.plain_reference(p_reference) = '' then
    raise exception 'Enter the reference of the payment' using errcode = '23514';
  end if;
  select b.total_minor - b.paid_minor - coalesce((
    select sum(c.amount_minor) from {{schema}}.payment_checks c
    where c.invoice_id = p_invoice_id and c.status = 'waiting'
  ), 0) into v_left
  from {{schema}}.invoice_balances b where b.invoice_id = p_invoice_id;
  if p_amount_minor > v_left then
    raise exception 'Payment is more than the balance due, counting payments that wait for a check'
      using errcode = '23514';
  end if;
  perform {{schema}}.require_new_reference(p_reference, p_id);
  insert into {{schema}}.payment_checks
    (id, invoice_id, amount_minor, currency, method, reference, received_at, submitted_by)
  values
    (p_id, p_invoice_id, p_amount_minor, p_currency, p_method, trim(p_reference),
     coalesce(p_received_at, now()), (select auth.uid()));
  return p_id;
exception
  when unique_violation then
    -- Two people entering the same reference at once: the index stops the second one.
    if sqlerrm like '%payment_checks_one_waiting_reference%' then
      raise exception 'This reference was already used for another payment' using errcode = '23505';
    end if;
    raise;
end;
$$;

-- Confirms a waiting payment: it now counts and its receipt is issued. The check is
-- locked first, so two people confirming at once get the same single receipt.
create function {{schema}}.confirm_payment_check(p_id uuid)
returns table (payment_id uuid, receipt_id uuid, receipt_number bigint, invoice_status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_check {{schema}}.payment_checks%rowtype;
begin
  perform {{schema}}.require_billing_role();
  select * into v_check from {{schema}}.payment_checks where id = p_id for update;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if v_check.status = 'rejected' then
    raise exception 'This payment was rejected and cannot be confirmed' using errcode = '23514';
  end if;
  if v_check.status = 'waiting' then
    perform {{schema}}.require_new_reference(v_check.reference, p_id);
    update {{schema}}.payment_checks
    set status = 'confirmed', decided_by = (select auth.uid()), decided_at = now()
    where id = p_id;
  end if;
  -- Idempotent: the payment has the check's id.
  return query select r.payment_id, r.receipt_id, r.receipt_number, r.invoice_status
  from {{schema}}.record_payment(
    p_id, v_check.invoice_id, v_check.amount_minor, v_check.currency, v_check.method,
    v_check.reference, v_check.received_at
  ) r;
end;
$$;

create function {{schema}}.reject_payment_check(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  perform {{schema}}.require_billing_role();
  if v_reason = '' then
    raise exception 'A reason is required to reject a payment' using errcode = '23514';
  end if;
  select status into v_status from {{schema}}.payment_checks where id = p_id for update;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if v_status <> 'waiting' then
    raise exception 'This payment was already %', v_status using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', v_reason, true);
  update {{schema}}.payment_checks
  set status = 'rejected', decided_by = (select auth.uid()), decided_at = now(), reject_reason = v_reason
  where id = p_id;
end;
$$;

grant execute on function {{schema}}.submit_payment_check(uuid, uuid, bigint, text, text, text, timestamptz) to authenticated;
grant execute on function {{schema}}.confirm_payment_check(uuid) to authenticated;
grant execute on function {{schema}}.reject_payment_check(uuid, text) to authenticated;

-- With payments_wait, only a confirmed check can become a payment that is not cash,
-- also when record_payment is called directly. Scripts without a signed-in user (the
-- sample data, a data import) are not held up.
create function {{schema}}.payments_need_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.method <> 'cash' and (select auth.uid()) is not null
    and {{schema}}.school_rule('payments_wait')
    and not exists (
      select 1 from {{schema}}.payment_checks c
      where c.id = new.id and c.status = 'confirmed' and c.invoice_id = new.invoice_id
        and c.amount_minor = new.amount_minor and c.currency = new.currency and c.method = new.method
    ) then
    raise exception 'Mobile money and bank payments wait for a check before they count' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.payments_need_check() from authenticated;

create trigger payments_need_check before insert on {{schema}}.payments
  for each row execute function {{schema}}.payments_need_check();

alter table {{schema}}.payment_checks enable row level security;
revoke insert, update, delete on {{schema}}.payment_checks from authenticated;

create policy payment_checks_money_read on {{schema}}.payment_checks
  for select to authenticated using ((select {{schema}}.can_see_money()));
-- Families see that their payment is being checked, and why one was rejected.
create policy payment_checks_own_read on {{schema}}.payment_checks
  for select to authenticated
  using (invoice_id in (
    select i.id from {{schema}}.invoices i
    where i.party_type = 'student' and i.party_id in (select {{schema}}.my_student_ids())
  ));

-- Students, guardians and admissions -----------------------------------------------------

alter table {{schema}}.students
  add column nationality text,
  add column previous_school text,
  add column previous_grade text,
  add column emergency_name text,
  add column emergency_relationship text,
  add column emergency_phone text;

alter table {{schema}}.guardians add column whatsapp text;

-- An admission that was started and not finished; deleted when it is.
create table {{schema}}.admission_drafts (
  id uuid primary key default gen_random_uuid(),
  data jsonb not null default '{}'::jsonb
    check (jsonb_typeof(data) = 'object' and length(data::text) <= 20000),
  -- The step to open again, from 1.
  step integer not null default 1 check (step between 1 and 9),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Papers the school has received for a student. A row means received; no files yet.
create table {{schema}}.student_papers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references {{schema}}.students (id),
  paper text not null
    check (paper in ('birth_certificate', 'last_report_card', 'transfer_letter', 'health_record', 'photos')),
  received_on date not null default current_date,
  received_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (student_id, paper)
);

alter table {{schema}}.admission_drafts enable row level security;
alter table {{schema}}.student_papers enable row level security;

create policy admission_drafts_registrar on {{schema}}.admission_drafts
  for all to authenticated
  using ((select {{schema}}.is_registrar())) with check ((select {{schema}}.is_registrar()));
create policy student_papers_registrar on {{schema}}.student_papers
  for all to authenticated
  using ((select {{schema}}.is_registrar())) with check ((select {{schema}}.is_registrar()));
create policy student_papers_principal_read on {{schema}}.student_papers
  for select to authenticated using ((select {{schema}}.is_principal()));

-- Admits a High School student with any number of guardians, new or already known (a
-- brother or sister at the school), and the papers received; finishes the draft. Runs as
-- the signed-in member like admit_student: any error undoes everything. Sending the same
-- student id twice admits once.
create function {{schema}}.admit_with_guardians(
  p_student jsonb,
  p_section_id uuid,
  p_guardians jsonb default '[]'::jsonb,
  p_papers text[] default '{}',
  p_draft_id uuid default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_student uuid := coalesce((p_student ->> 'id')::uuid, gen_random_uuid());
  v_guardian uuid;
  v_item jsonb;
  v_index integer := 0;
  v_primary integer;
begin
  if not {{schema}}.is_registrar() then
    raise exception 'Only the Registrar can admit students' using errcode = '42501';
  end if;
  if exists (select 1 from {{schema}}.students where id = v_student) then
    return v_student;
  end if;
  if jsonb_typeof(p_guardians) is distinct from 'array' or jsonb_array_length(p_guardians) > 6 then
    raise exception 'Enter up to six guardians' using errcode = '23514';
  end if;

  -- The number is generated by the students_number trigger (SCH-01).
  insert into {{schema}}.students
    (id, student_number, first_name, middle_name, last_name, sex, date_of_birth, phone, email, address,
     nationality, previous_school, previous_grade, emergency_name, emergency_relationship, emergency_phone)
  select v_student, '', trim(s.first_name), nullif(trim(s.middle_name), ''), trim(s.last_name), nullif(s.sex, ''),
         s.date_of_birth, nullif(trim(s.phone), ''), nullif(trim(s.email), ''), nullif(trim(s.address), ''),
         nullif(trim(s.nationality), ''), nullif(trim(s.previous_school), ''), nullif(trim(s.previous_grade), ''),
         nullif(trim(s.emergency_name), ''), nullif(trim(s.emergency_relationship), ''),
         nullif(trim(s.emergency_phone), '')
  from jsonb_to_record(p_student) as s (
    first_name text, middle_name text, last_name text, sex text, date_of_birth date, phone text, email text,
    address text, nationality text, previous_school text, previous_grade text, emergency_name text,
    emergency_relationship text, emergency_phone text
  );

  -- The placement's year is set from the section by its trigger.
  insert into {{schema}}.student_placements (student_id, section_id, academic_year_id)
  select v_student, s.id, s.academic_year_id from {{schema}}.sections s where s.id = p_section_id;
  if not found then
    raise exception 'Choose a class' using errcode = '23514';
  end if;

  -- The first guardian marked as the main contact, or else the first one.
  select coalesce(min(g.n) filter (where g.item -> 'is_primary' = 'true'::jsonb), 1) into v_primary
  from jsonb_array_elements(p_guardians) with ordinality as g (item, n);
  for v_item in select g.item from jsonb_array_elements(p_guardians) as g (item) loop
    v_index := v_index + 1;
    v_guardian := (v_item ->> 'id')::uuid;
    if v_guardian is null then
      v_guardian := gen_random_uuid();
      insert into {{schema}}.guardians (id, first_name, last_name, relationship, phone, whatsapp, email)
      values (
        v_guardian, trim(v_item ->> 'first_name'), trim(v_item ->> 'last_name'),
        nullif(trim(v_item ->> 'relationship'), ''), nullif(trim(v_item ->> 'phone'), ''),
        nullif(trim(v_item ->> 'whatsapp'), ''), nullif(trim(v_item ->> 'email'), '')
      );
    end if;
    insert into {{schema}}.student_guardians (student_id, guardian_id, is_primary)
    values (v_student, v_guardian, v_index = v_primary);
  end loop;

  insert into {{schema}}.student_papers (student_id, paper)
  select v_student, x from (select distinct unnest(p_papers) as x) papers;

  if p_draft_id is not null then
    delete from {{schema}}.admission_drafts where id = p_draft_id;
  end if;
  return v_student;
end;
$$;

grant execute on function {{schema}}.admit_with_guardians(jsonb, uuid, jsonb, text[], uuid) to authenticated;

-- Calendar -------------------------------------------------------------------------------

create table {{schema}}.calendar_events (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 120),
  kind text not null default 'event' check (kind in ('event', 'exam', 'meeting', 'holiday', 'deadline')),
  starts_on date not null,
  ends_on date not null,
  -- Null: all day.
  starts_at time,
  note text check (length(note) <= 500),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index calendar_events_dates_idx on {{schema}}.calendar_events (starts_on, ends_on);

alter table {{schema}}.calendar_events enable row level security;

create policy calendar_events_read on {{schema}}.calendar_events
  for select to authenticated using ((select {{schema}}.is_member()));
create policy calendar_events_write on {{schema}}.calendar_events
  for all to authenticated
  using ((select {{schema}}.is_registrar()) or (select {{schema}}.is_principal()))
  with check ((select {{schema}}.is_registrar()) or (select {{schema}}.is_principal()));

-- Timetable ------------------------------------------------------------------------------

-- The lesson times of a school day, the same every day.
create table {{schema}}.school_periods (
  id uuid primary key default gen_random_uuid(),
  sort_order integer not null unique check (sort_order >= 1),
  name text not null check (length(trim(name)) > 0),
  starts_at time not null,
  ends_at time not null,
  is_break boolean not null default false,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

-- What a class has on a weekday (1 Monday to 6 Saturday) in a period. The class, year and
-- teacher are copied from the class subject by the triggers below, so that the two unique
-- indexes can keep a class and a teacher to one lesson at a time.
create table {{schema}}.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  section_subject_id uuid not null references {{schema}}.section_subjects (id) on delete cascade,
  weekday integer not null check (weekday between 1 and 6),
  school_period_id uuid not null references {{schema}}.school_periods (id),
  room text check (length(room) <= 40),
  section_id uuid not null references {{schema}}.sections (id),
  academic_year_id uuid not null references {{schema}}.academic_years (id),
  teacher_id uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint timetable_slots_one_per_class unique (section_id, weekday, school_period_id),
  constraint timetable_slots_one_per_teacher unique (teacher_id, academic_year_id, weekday, school_period_id)
);
create index timetable_slots_subject_idx on {{schema}}.timetable_slots (section_subject_id);

create function {{schema}}.timetable_slots_fill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_where text;
  v_teacher text;
begin
  select ss.section_id, ss.teacher_id, s.academic_year_id
    into new.section_id, new.teacher_id, new.academic_year_id
  from {{schema}}.section_subjects ss
  join {{schema}}.sections s on s.id = ss.section_id
  where ss.id = new.section_subject_id;
  if exists (select 1 from {{schema}}.school_periods p where p.id = new.school_period_id and p.is_break) then
    raise exception 'There are no lessons during a break' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.timetable_slots t
    where t.section_id = new.section_id and t.weekday = new.weekday
      and t.school_period_id = new.school_period_id and t.id <> new.id
  ) then
    raise exception 'This class already has a lesson at this time' using errcode = '23505';
  end if;
  select gl.name || ' ' || s.name, m.display_name into v_where, v_teacher
  from {{schema}}.timetable_slots t
  join {{schema}}.sections s on s.id = t.section_id
  join {{schema}}.grade_levels gl on gl.id = s.grade_level_id
  left join {{schema}}.memberships m on m.user_id = t.teacher_id and m.role = 'teacher'
  where t.teacher_id = new.teacher_id and t.academic_year_id = new.academic_year_id
    and t.weekday = new.weekday and t.school_period_id = new.school_period_id and t.id <> new.id
  limit 1;
  if found then
    raise exception '% already teaches % at this time', coalesce(v_teacher, 'This teacher'), v_where
      using errcode = '23505';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.timetable_slots_fill() from authenticated;

create trigger timetable_slots_fill before insert or update on {{schema}}.timetable_slots
  for each row execute function {{schema}}.timetable_slots_fill();

-- A new teacher for a class subject takes over its lessons, unless they are busy then.
create function {{schema}}.section_subjects_timetable()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.timetable_slots set teacher_id = new.teacher_id where section_subject_id = new.id;
  return null;
end;
$$;

revoke execute on function {{schema}}.section_subjects_timetable() from authenticated;

create trigger section_subjects_timetable after update of teacher_id, section_id on {{schema}}.section_subjects
  for each row
  when (old.teacher_id is distinct from new.teacher_id or old.section_id is distinct from new.section_id)
  execute function {{schema}}.section_subjects_timetable();

alter table {{schema}}.school_periods enable row level security;
alter table {{schema}}.timetable_slots enable row level security;

create policy school_periods_read on {{schema}}.school_periods
  for select to authenticated using ((select {{schema}}.is_member()));
create policy school_periods_write on {{schema}}.school_periods
  for all to authenticated
  using ((select {{schema}}.is_registrar())) with check ((select {{schema}}.is_registrar()));
create policy timetable_slots_read on {{schema}}.timetable_slots
  for select to authenticated using ((select {{schema}}.is_member()));
create policy timetable_slots_write on {{schema}}.timetable_slots
  for all to authenticated
  using ((select {{schema}}.is_registrar())) with check ((select {{schema}}.is_registrar()));

-- Report card remarks --------------------------------------------------------------------

create table {{schema}}.report_remarks (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references {{schema}}.students (id),
  term_id uuid not null references {{schema}}.terms (id),
  author text not null check (author in ('class_teacher', 'principal')),
  remark text not null check (length(trim(remark)) between 1 and 500),
  written_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (student_id, term_id, author)
);

-- True when the signed-in Teacher is the homeroom teacher of the student in that term.
create function {{schema}}.is_class_teacher_of(p_student_id uuid, p_term_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.has_role(array['teacher']) and exists (
    select 1
    from {{schema}}.terms t
    join {{schema}}.student_placements p on p.academic_year_id = t.academic_year_id
    join {{schema}}.sections s on s.id = p.section_id
    where t.id = p_term_id and p.student_id = p_student_id and s.homeroom_teacher_id = (select auth.uid())
  );
$$;

-- True once the student has published grades for the term: remarks show with them.
create function {{schema}}.has_published_scores(p_student_id uuid, p_term_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from {{schema}}.period_scores ps
    join {{schema}}.marking_periods mp on mp.id = ps.marking_period_id
    where ps.student_id = p_student_id and mp.term_id = p_term_id and ps.status = 'locked'
  );
$$;

grant execute on function {{schema}}.is_class_teacher_of(uuid, uuid) to authenticated, service_role;
revoke execute on function {{schema}}.has_published_scores(uuid, uuid) from authenticated;

-- Terms with published grades for the signed-in student or parent.
create function {{schema}}.my_published_terms()
returns table (student_id uuid, term_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, t.id
  from {{schema}}.my_student_ids() as s (id)
  cross join {{schema}}.terms t
  where {{schema}}.has_published_scores(s.id, t.id);
$$;

grant execute on function {{schema}}.my_published_terms() to authenticated, service_role;

alter table {{schema}}.report_remarks enable row level security;

create policy report_remarks_office_read on {{schema}}.report_remarks
  for select to authenticated
  using ((select {{schema}}.is_registrar()) or (select {{schema}}.is_principal()));
create policy report_remarks_teacher_read on {{schema}}.report_remarks
  for select to authenticated using ({{schema}}.is_class_teacher_of(student_id, term_id));
create policy report_remarks_own_read on {{schema}}.report_remarks
  for select to authenticated
  using ((student_id, term_id) in (select p.student_id, p.term_id from {{schema}}.my_published_terms() p));
create policy report_remarks_insert on {{schema}}.report_remarks
  for insert to authenticated
  with check (
    written_by = (select auth.uid())
    and case author
      when 'principal' then (select {{schema}}.is_principal())
      else {{schema}}.is_class_teacher_of(student_id, term_id)
    end
  );
create policy report_remarks_update on {{schema}}.report_remarks
  for update to authenticated
  using (
    case author
      when 'principal' then (select {{schema}}.is_principal())
      else {{schema}}.is_class_teacher_of(student_id, term_id)
    end
  )
  with check (
    written_by = (select auth.uid())
    and case author
      when 'principal' then (select {{schema}}.is_principal())
      else {{schema}}.is_class_teacher_of(student_id, term_id)
    end
  );

select {{schema}}.enable_audit('{{schema}}.payment_checks');
select {{schema}}.enable_audit('{{schema}}.admission_drafts');
select {{schema}}.enable_audit('{{schema}}.student_papers');
select {{schema}}.enable_audit('{{schema}}.calendar_events');
select {{schema}}.enable_audit('{{schema}}.school_periods');
select {{schema}}.enable_audit('{{schema}}.timetable_slots');
select {{schema}}.enable_audit('{{schema}}.report_remarks');
