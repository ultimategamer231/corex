-- Corex Finance, paying suppliers and salaries (docs/finance-plan.md, block F14; FIN-47 to 50).
-- Corex never moves money: a run says whom to pay and how much, a second person approves exactly that,
-- the client pays with a file or a list at the bank, and only what was marked as paid is booked.

alter table {{schema}}.business
  -- The Owner lets accountants approve payment runs that somebody else prepared.
  add column accountant_approves boolean not null default false;

create function {{schema}}.set_accountant_approves(p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_owner();
  update {{schema}}.business set accountant_approves = p_on where id;
end;
$$;

create or replace function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null), ('paying', 'business', null);
$$;
select {{schema}}.fill_features();

alter table {{schema}}.password_checks drop constraint password_checks_action_check;
alter table {{schema}}.password_checks add constraint password_checks_action_check
  check (action in ('open_month', 'close_year', 'approve_run'));

-- Where a supplier or an employee gets the money (FIN-49) ------------------------------------------------

create table {{schema}}.payee_details (
  id uuid primary key,
  contact_id uuid references {{schema}}.counterparties (id),
  employee_id uuid references {{schema}}.employees (id),
  kind text not null check (kind in ('bank', 'mobile_money')),
  -- The bank or the company, and its branch or code.
  company text not null check (length(trim(company)) between 1 and 80),
  branch text check (length(trim(branch)) between 1 and 60),
  holder text not null check (length(trim(holder)) between 1 and 120),
  number text not null check (length(trim(number)) between 1 and 60),
  state text not null default 'waiting' check (state in ('waiting', 'confirmed', 'replaced', 'removed')),
  replaces_id uuid references {{schema}}.payee_details (id),
  confirmed_at timestamptz,
  confirmed_by uuid,
  -- There was no second person (business.one_person).
  confirmed_alone boolean not null default false,
  created_by uuid default auth.uid(),
  created_name text default {{schema}}.my_name(),
  created_at timestamptz not null default {{schema}}.clock(),
  check (num_nonnulls(contact_id, employee_id) = 1),
  check (state <> 'confirmed' or confirmed_at is not null)
);
create unique index payee_details_contact_key on {{schema}}.payee_details (contact_id, state)
  where contact_id is not null and state in ('waiting', 'confirmed');
create unique index payee_details_employee_key on {{schema}}.payee_details (employee_id, state)
  where employee_id is not null and state in ('waiting', 'confirmed');
create index payee_details_number_idx on {{schema}}.payee_details (upper(regexp_replace(number, '[^0-9A-Za-z]', '', 'g')))
  where state = 'confirmed';
create trigger payee_details_fixed before update on {{schema}}.payee_details
  for each row execute function {{schema}}.pay_detail_fixed();
create trigger payee_details_kept before delete on {{schema}}.payee_details
  for each row execute function {{schema}}.never_delete();

-- Internal: one change at a time for each person who gets money.
create function {{schema}}.hold_payee(p_contact_id uuid, p_employee_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_contact_id is not null then
    perform 1 from {{schema}}.counterparties where id = p_contact_id for no key update;
  else
    perform 1 from {{schema}}.employees where id = p_employee_id for no key update;
  end if;
  if not found then
    raise exception 'Choose who gets the money' using errcode = '23514';
  end if;
end;
$$;

create function {{schema}}.add_payee_detail(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_contact uuid := (p ->> 'contact')::uuid;
  v_employee uuid := (p ->> 'employee')::uuid;
  v_number text := trim(coalesce(p ->> 'number', ''));
  v_holder text := trim(coalesce(p ->> 'holder', ''));
  o {{schema}}.payee_details;
begin
  perform {{schema}}.require_office();
  -- The number of an employee stands on the payslip too, so payroll alone is enough for it.
  if v_employee is null or not {{schema}}.feature_on('payroll') then
    perform {{schema}}.require_feature('paying');
  end if;
  if exists (select 1 from {{schema}}.payee_details where id = p_id) then
    return p_id;
  end if;
  if num_nonnulls(v_contact, v_employee) <> 1 then
    raise exception 'Choose who gets the money' using errcode = '23514';
  end if;
  perform {{schema}}.hold_payee(v_contact, v_employee);
  -- These go into a file that a bank reads: plain signs only, and nothing a spreadsheet takes for a formula.
  if v_number !~ '^[+0-9A-Za-z][0-9A-Za-z ./-]{2,59}$' then
    raise exception 'Write the number with digits and letters only.' using errcode = '23514';
  end if;
  if v_holder ~ '^[=+@-]' or trim(coalesce(p ->> 'company', '')) ~ '^[=+@-]' or trim(coalesce(p ->> 'branch', '')) ~ '^[=+@-]' then
    raise exception 'A name cannot begin with this sign.' using errcode = '23514';
  end if;
  select * into o from {{schema}}.payee_details d
  where d.state = 'confirmed' and (d.contact_id = v_contact or d.employee_id = v_employee);
  if o.id is not null and o.kind = p ->> 'kind' and lower(o.company) = lower(trim(p ->> 'company')) and o.number = v_number
    and lower(o.holder) = lower(v_holder) and o.branch is not distinct from nullif(trim(coalesce(p ->> 'branch', '')), '') then
    raise exception 'These details are in use already.' using errcode = '23514';
  end if;
  -- Only the newest ones wait.
  update {{schema}}.payee_details d set state = 'removed'
  where d.state = 'waiting' and (d.contact_id = v_contact or d.employee_id = v_employee);
  insert into {{schema}}.payee_details (id, contact_id, employee_id, kind, company, branch, holder, number, replaces_id)
  values (p_id, v_contact, v_employee, p ->> 'kind', trim(p ->> 'company'), nullif(trim(coalesce(p ->> 'branch', '')), ''),
    v_holder, v_number, o.id);
  return p_id;
end;
$$;

-- Internal: what the payslip prints. Nobody writes it by hand any more.
create function {{schema}}.show_payee_number(p_employee_id uuid, p_kind text, p_number text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('corex.payee', 'on', true);
  update {{schema}}.employees set bank_or_wallet_ref = p_number, payment_method = coalesce(p_kind, payment_method)
  where id = p_employee_id;
  perform set_config('corex.payee', '', true);
end;
$$;
create function {{schema}}.payee_number_kept()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null and coalesce(current_setting('corex.payee', true), '') <> 'on'
    and new.bank_or_wallet_ref is distinct from (case when tg_op = 'UPDATE' then old.bank_or_wallet_ref end) then
    raise exception 'Add the new details. A second person has to confirm them.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger employees_number_kept before insert or update on {{schema}}.employees
  for each row execute function {{schema}}.payee_number_kept();

create function {{schema}}.confirm_payee_detail(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.payee_details;
  v_mine boolean;
begin
  perform {{schema}}.require_office();
  select * into d from {{schema}}.payee_details where id = p_id;
  if not found then
    raise exception 'Payment details not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_payee(d.contact_id, d.employee_id);
  select * into d from {{schema}}.payee_details where id = p_id for update;
  if d.state = 'confirmed' then
    return;
  end if;
  if d.state <> 'waiting' then
    raise exception 'These payment details are not in use any more.' using errcode = '23514';
  end if;
  v_mine := d.created_by is not distinct from (select auth.uid());
  if v_mine and not (select one_person from {{schema}}.business) then
    raise exception 'A second person has to confirm this.' using errcode = '42501', detail = 'second_person';
  end if;
  update {{schema}}.payee_details x set state = 'replaced'
  where x.state = 'confirmed' and (x.contact_id = d.contact_id or x.employee_id = d.employee_id);
  update {{schema}}.payee_details set state = 'confirmed', confirmed_at = {{schema}}.clock(), confirmed_by = auth.uid(),
    confirmed_alone = v_mine
  where id = p_id;
  if d.employee_id is not null then
    perform {{schema}}.show_payee_number(d.employee_id, d.kind, d.number);
  end if;
end;
$$;

-- Taking details away needs nobody else: no money can go to a wrong place that way.
create function {{schema}}.remove_payee_detail(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.payee_details;
begin
  perform {{schema}}.require_office();
  select * into d from {{schema}}.payee_details where id = p_id;
  if not found then
    raise exception 'Payment details not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_payee(d.contact_id, d.employee_id);
  select * into d from {{schema}}.payee_details where id = p_id for update;
  if d.state not in ('waiting', 'confirmed') then
    return;
  end if;
  update {{schema}}.payee_details set state = 'removed' where id = p_id;
  if d.state = 'confirmed' and d.employee_id is not null then
    perform {{schema}}.show_payee_number(d.employee_id, null, null);
  end if;
end;
$$;

-- What was written on the page of an employee until now waits for one person to look at it.
insert into {{schema}}.payee_details (id, employee_id, kind, company, holder, number, created_by, created_name)
select gen_random_uuid(), e.id, e.payment_method, case e.payment_method when 'bank' then 'Bank' else 'Mobile money' end,
  left(trim(e.first_name || ' ' || e.last_name), 120), left(trim(e.bank_or_wallet_ref), 60), null, null
from {{schema}}.employees e
where e.payment_method in ('bank', 'mobile_money') and length(trim(coalesce(e.bank_or_wallet_ref, ''))) > 0;

-- Payment runs ----------------------------------------------------------------------------------------------

create table {{schema}}.payment_runs (
  id uuid primary key,
  number bigint not null unique,
  account_id uuid not null references {{schema}}.accounts (id),
  -- A run pays in the currency of its account.
  currency text not null references {{schema}}.currencies (code),
  pay_on date not null,
  note text check (length(note) <= 300),
  -- Where the salaries in it are booked.
  category_id uuid references {{schema}}.chart_accounts (id),
  -- waiting: for approval; returned: the approver wants something changed.
  state text not null default 'waiting' check (state in ('waiting', 'returned', 'approved', 'done', 'stopped')),
  -- Every change is a new version, and an approval is for one of them (FIN-47).
  revision int not null default 1 check (revision > 0),
  total_minor bigint not null check (total_minor between 1 and 9007199254740991),
  people int not null check (people > 0),
  approved_revision int,
  approved_at timestamptz,
  approved_by uuid,
  approved_alone boolean not null default false,
  request text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default {{schema}}.clock(),
  check (state <> 'approved' or approved_revision = revision)
);
create index payment_runs_state_idx on {{schema}}.payment_runs (state) where state in ('waiting', 'returned', 'approved');

-- Who did what with it, version by version.
create table {{schema}}.payment_run_steps (
  id bigint generated always as identity primary key,
  run_id uuid not null references {{schema}}.payment_runs (id),
  revision int not null,
  step text not null check (step in ('prepared', 'changed', 'approved', 'returned', 'file', 'sent', 'marked', 'stopped')),
  person_id uuid default auth.uid(),
  person text default {{schema}}.my_name(),
  note text check (length(note) <= 300),
  at timestamptz not null default {{schema}}.clock()
);
create index payment_run_steps_run_idx on {{schema}}.payment_run_steps (run_id);

-- One transfer: everything one supplier or employee gets.
create table {{schema}}.payment_run_items (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references {{schema}}.payment_runs (id),
  revision int not null,
  line_no int not null,
  contact_id uuid references {{schema}}.counterparties (id),
  employee_id uuid references {{schema}}.employees (id),
  -- Empty when it is paid in cash.
  details_id uuid references {{schema}}.payee_details (id),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  -- dropped: not in the newest version, or the run was stopped. cancelled: was paid, and taken back.
  state text not null default 'open' check (state in ('open', 'sent', 'paid', 'failed', 'dropped', 'cancelled')),
  paid_minor bigint,
  settled_on date,
  reference text check (length(reference) <= 80),
  reason text check (length(reason) <= 300),
  entry_id uuid references {{schema}}.money_entries (id),
  -- What the payment company said about a transfer it was sent: {paid, reference, reason}.
  answer jsonb,
  unique (run_id, revision, line_no),
  check (num_nonnulls(contact_id, employee_id) = 1),
  check (state not in ('paid', 'cancelled') or (entry_id is not null and settled_on is not null and paid_minor between 1 and amount_minor)),
  check (state <> 'failed' or length(trim(coalesce(reason, ''))) > 0)
);
create index payment_run_items_entry_idx on {{schema}}.payment_run_items (entry_id) where entry_id is not null;
create index payment_run_items_details_idx on {{schema}}.payment_run_items (details_id) where details_id is not null;
create index payment_run_items_contact_idx on {{schema}}.payment_run_items (contact_id) where contact_id is not null;

create table {{schema}}.payment_run_lines (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references {{schema}}.payment_run_items (id),
  run_id uuid not null references {{schema}}.payment_runs (id),
  line_no int not null,
  bill_id uuid references {{schema}}.bills (id),
  payslip_id uuid references {{schema}}.payslips (id),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  state text not null default 'held' check (state in ('held', 'paid', 'free')),
  unique (item_id, line_no),
  check (num_nonnulls(bill_id, payslip_id) = 1)
);
-- A bill is in one open run only, and a salary is paid once, also with two people at the same moment (FIN-48).
create unique index payment_run_lines_bill_key on {{schema}}.payment_run_lines (bill_id) where state = 'held';
create unique index payment_run_lines_payslip_key on {{schema}}.payment_run_lines (payslip_id) where state in ('held', 'paid');
create index payment_run_lines_bill_idx on {{schema}}.payment_run_lines (bill_id) where bill_id is not null;

-- What a person approved cannot be changed behind their back, by nobody and no function.
create function {{schema}}.run_part_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['state', 'paid_minor', 'settled_on', 'reference', 'reason', 'entry_id', 'answer'];
begin
  if tg_op = 'DELETE' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'A payment run is changed as a new version.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger payment_run_items_fixed before update or delete on {{schema}}.payment_run_items
  for each row execute function {{schema}}.run_part_fixed();
create trigger payment_run_lines_fixed before update or delete on {{schema}}.payment_run_lines
  for each row execute function {{schema}}.run_part_fixed();
create trigger payment_run_steps_fixed before update or delete on {{schema}}.payment_run_steps
  for each row execute function {{schema}}.never_change();
create trigger payment_runs_kept before delete on {{schema}}.payment_runs
  for each row execute function {{schema}}.never_delete();

-- A bill in a run is paid there and nowhere else: not by hand, not from a bank line, not from a device.
create function {{schema}}.bill_waits_in_run()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_run bigint;
begin
  if (new.paid_minor, new.credited_minor, new.status) is distinct from (old.paid_minor, old.credited_minor, old.status) then
    select r.number into v_run from {{schema}}.payment_run_lines l join {{schema}}.payment_runs r on r.id = l.run_id
    where l.bill_id = new.id and l.state = 'held';
    if found then
      raise exception 'This bill is in payment run %. Mark it as paid there, or take it out of the run first.', v_run
        using errcode = '23514', detail = 'in_run';
    end if;
  end if;
  return new;
end;
$$;
create trigger bill_waits_in_run before update on {{schema}}.bills
  for each row execute function {{schema}}.bill_waits_in_run();

-- The same for a payroll that is marked as paid as a whole.
create function {{schema}}.payroll_waits_in_run()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'paid' and old.status = 'approved' and exists (
      select 1 from {{schema}}.payment_run_lines l join {{schema}}.payslips p on p.id = l.payslip_id
      where p.payroll_run_id = new.id and l.state in ('held', 'paid'))
    and exists (
      select 1 from {{schema}}.payslips p where p.payroll_run_id = new.id and p.net_minor > 0 and not exists (
        select 1 from {{schema}}.payment_run_lines l where l.payslip_id = p.id and l.state = 'paid')) then
    raise exception 'Salaries of this payroll are in a payment run. Pay the rest there too.' using errcode = '23514', detail = 'in_run';
  end if;
  return new;
end;
$$;
create trigger payroll_waits_in_run before update of status on {{schema}}.payroll_runs
  for each row execute function {{schema}}.payroll_waits_in_run();

-- Internal: the run, held until the end of the step, in the version the person saw.
create function {{schema}}.hold_run(p_id uuid, p_revision int default null)
returns {{schema}}.payment_runs language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
begin
  select * into r from {{schema}}.payment_runs where id = p_id for update;
  if not found then
    raise exception 'Payment run not found' using errcode = 'P0002';
  end if;
  if p_revision is not null and r.revision <> p_revision then
    raise exception 'Somebody changed this payment run. Look at it again.' using errcode = '23514', detail = 'changed';
  end if;
  return r;
end;
$$;

create function {{schema}}.run_step(p_run {{schema}}.payment_runs, p_step text, p_note text default null)
returns void language sql security definer set search_path = '' as $$
  insert into {{schema}}.payment_run_steps (run_id, revision, step, note)
  values (p_run.id, p_run.revision, p_step, nullif(left(trim(coalesce(p_note, '')), 300), ''));
$$;

-- Internal: what is not paid goes back to open.
create function {{schema}}.let_go(p_run_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.payment_run_lines l set state = 'free'
  where l.run_id = p_run_id and l.state = 'held';
  update {{schema}}.payment_run_items i set state = 'dropped' where i.run_id = p_run_id and i.state = 'open';
end;
$$;

-- Internal: the transfers of a run, one for each supplier and employee, to details that are confirmed.
create function {{schema}}.fill_run(p_run {{schema}}.payment_runs, p_uses jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a {{schema}}.accounts;
  b {{schema}}.bills;
  u record;
  g record;
  v_item uuid;
  v_details uuid;
  v_name text;
  v_n int := 0;
begin
  a := {{schema}}.open_account(p_run.account_id);
  for u in
    select x.bill, x.amount, r.number as run
    from jsonb_to_recordset(p_uses) as x (bill uuid, amount bigint)
    left join {{schema}}.payment_run_lines l on l.bill_id = x.bill and l.state = 'held'
    left join {{schema}}.payment_runs r on r.id = l.run_id
    where x.bill is not null order by x.bill
  loop
    select * into b from {{schema}}.bills where id = u.bill;
    if u.run is not null then
      raise exception 'The bill % is in payment run % already.', {{schema}}.bill_name(b), u.run using errcode = '23514', detail = 'in_run';
    end if;
    perform {{schema}}.check_payable(b, b.contact_id, u.amount, p_run.pay_on);
    if b.currency <> a.currency then
      raise exception 'The bill % is in %, and this account is in %.', {{schema}}.bill_name(b), b.currency, a.currency using errcode = '23514';
    end if;
  end loop;
  for u in
    select x.payslip, p.currency, p.net_minor, w.status, trim(e.first_name || ' ' || e.last_name) as name, r.number as run
    from jsonb_to_recordset(p_uses) as x (payslip uuid)
    left join {{schema}}.payslips p on p.id = x.payslip
    left join {{schema}}.payroll_runs w on w.id = p.payroll_run_id
    left join {{schema}}.employees e on e.id = p.employee_id
    left join {{schema}}.payment_run_lines l on l.payslip_id = p.id and l.state in ('held', 'paid')
    left join {{schema}}.payment_runs r on r.id = l.run_id
    where x.payslip is not null
  loop
    if u.status is distinct from 'approved' then
      raise exception 'Only salaries of an approved payroll can be paid.' using errcode = '23514';
    end if;
    if u.run is not null then
      raise exception 'The salary of % is in payment run % already.', u.name, u.run using errcode = '23514', detail = 'in_run';
    end if;
    if u.currency <> a.currency or u.net_minor <= 0 then
      raise exception 'The salary of % is not paid from this account.', u.name using errcode = '23514';
    end if;
  end loop;
  for g in
    select y.contact_id, y.employee_id, sum(y.amount)::bigint as amount,
      jsonb_agg(jsonb_build_object('bill', y.bill, 'payslip', y.payslip, 'amount', y.amount) order by y.n) as parts
    from (
      select x.n, b2.contact_id, p.employee_id, b2.id as bill, p.id as payslip,
        case when b2.id is null then p.net_minor else (x.u ->> 'amount')::bigint end as amount
      from jsonb_array_elements(p_uses) with ordinality as x (u, n)
      left join {{schema}}.bills b2 on b2.id = (x.u ->> 'bill')::uuid
      left join {{schema}}.payslips p on p.id = (x.u ->> 'payslip')::uuid
    ) y group by y.contact_id, y.employee_id order by min(y.n)
  loop
    v_n := v_n + 1;
    v_details := null;
    if a.type <> 'cash' then
      select d.id into v_details from {{schema}}.payee_details d
      where d.state = 'confirmed' and (d.contact_id = g.contact_id or d.employee_id = g.employee_id);
      if not found then
        select coalesce((select c.name from {{schema}}.counterparties c where c.id = g.contact_id),
          (select trim(e.first_name || ' ' || e.last_name) from {{schema}}.employees e where e.id = g.employee_id)) into v_name;
        raise exception 'There are no confirmed payment details for %.', v_name using errcode = '23514', detail = 'no_details';
      end if;
    end if;
    insert into {{schema}}.payment_run_items (run_id, revision, line_no, contact_id, employee_id, details_id, amount_minor)
    values (p_run.id, p_run.revision, v_n, g.contact_id, g.employee_id, v_details, g.amount) returning id into v_item;
    insert into {{schema}}.payment_run_lines (item_id, run_id, line_no, bill_id, payslip_id, amount_minor)
    select v_item, p_run.id, z.n, (z.v ->> 'bill')::uuid, (z.v ->> 'payslip')::uuid, (z.v ->> 'amount')::bigint
    from jsonb_array_elements(g.parts) with ordinality as z (v, n);
  end loop;
end;
$$;

-- A new run, or with `p_revision` a new version of one. `p`: {account, day, note, category,
-- uses: [{bill, amount} | {payslip}]}. The same id with the same content twice is saved once.
create function {{schema}}.prepare_payment_run(p_id uuid, p jsonb, p_revision int default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uses jsonb := coalesce(p -> 'uses', '[]');
  v_request text := md5(p::text);
  v_account uuid := (p ->> 'account')::uuid;
  v_day date := (p ->> 'day')::date;
  v_category uuid;
  v_total bigint;
  v_people int;
  r {{schema}}.payment_runs;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('paying');
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  if jsonb_array_length(v_uses) = 0 then
    raise exception 'Choose what to pay' using errcode = '23514';
  end if;
  if jsonb_array_length(v_uses) > 500 then
    raise exception 'A payment run holds at most 500 bills and salaries. Make two.' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_uses) x where num_nonnulls(x ->> 'bill', x ->> 'payslip') <> 1) then
    raise exception 'Choose what to pay' using errcode = '23514';
  end if;
  if (select count(*) <> count(distinct coalesce(x ->> 'bill', x ->> 'payslip')) from jsonb_array_elements(v_uses) x) then
    raise exception 'The same bill is in the list twice' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(v_uses) x where x ? 'payslip') then
    v_category := (p ->> 'category')::uuid;
    if not exists (select 1 from {{schema}}.chart_accounts where id = v_category and type = 'cost' and active) then
      raise exception 'Choose a cost category' using errcode = '23514';
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.run:' || p_id));
  if p_revision is null then
    select * into r from {{schema}}.payment_runs where id = p_id;
    if found then
      if r.request <> v_request then
        raise exception 'This payment run was already saved with other details.' using errcode = '23505';
      end if;
      return p_id;
    end if;
  else
    r := {{schema}}.hold_run(p_id, p_revision);
    if r.state not in ('waiting', 'returned', 'approved') or exists (
      select 1 from {{schema}}.payment_run_items i where i.run_id = p_id and i.state in ('sent', 'paid', 'failed', 'cancelled')) then
      raise exception 'Money of this run is on its way already. Make a new run for the rest.' using errcode = '23514', detail = 'started';
    end if;
    perform {{schema}}.let_go(p_id);
  end if;
  -- Held in the same order by everybody.
  perform 1 from {{schema}}.bills b where b.id in
    (select (x ->> 'bill')::uuid from jsonb_array_elements(v_uses) x) order by b.id for update;
  perform 1 from {{schema}}.payroll_runs w where w.id in
    (select p2.payroll_run_id from {{schema}}.payslips p2 where p2.id in
      (select (x ->> 'payslip')::uuid from jsonb_array_elements(v_uses) x)) order by w.id for update;
  select coalesce(sum(case when x ? 'bill' then (x ->> 'amount')::bigint else p2.net_minor end), 0)::bigint,
    count(distinct coalesce(b.contact_id, p2.employee_id))::int
  into v_total, v_people
  from jsonb_array_elements(v_uses) x
  left join {{schema}}.bills b on b.id = (x ->> 'bill')::uuid
  left join {{schema}}.payslips p2 on p2.id = (x ->> 'payslip')::uuid;
  if v_total <= 0 or v_people = 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if p_revision is null then
    insert into {{schema}}.payment_runs (id, number, account_id, currency, pay_on, note, category_id, total_minor, people, request)
    values (p_id, {{schema}}.next_number('payment_run'), v_account, ({{schema}}.open_account(v_account)).currency, v_day,
      nullif(trim(coalesce(p ->> 'note', '')), ''), v_category, v_total, v_people, v_request)
    returning * into r;
  else
    update {{schema}}.payment_runs set account_id = v_account, currency = ({{schema}}.open_account(v_account)).currency,
      pay_on = v_day, note = nullif(trim(coalesce(p ->> 'note', '')), ''), category_id = v_category, total_minor = v_total,
      people = v_people, request = v_request, revision = revision + 1, state = 'waiting',
      approved_revision = null, approved_at = null, approved_by = null, approved_alone = false
    where id = p_id returning * into r;
  end if;
  perform {{schema}}.fill_run(r, v_uses);
  perform {{schema}}.run_step(r, case when p_revision is null then 'prepared' else 'changed' end);
  return p_id;
end;
$$;

-- Internal: who may approve at all.
create function {{schema}}.may_approve()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.has_role(array['owner', 'admin'])
    or ({{schema}}.has_role(array['accountant']) and (select accountant_approves from {{schema}}.business));
$$;

-- Internal: somebody's payment details changed after the run was made.
create function {{schema}}.check_details(p_run_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  perform 1 from {{schema}}.payee_details d where d.id in
    (select i.details_id from {{schema}}.payment_run_items i where i.run_id = p_run_id and i.state = 'open') order by d.id for share;
  select coalesce(c.name, trim(e.first_name || ' ' || e.last_name)) into v_name
  from {{schema}}.payment_run_items i
  join {{schema}}.payee_details d on d.id = i.details_id and d.state <> 'confirmed'
  left join {{schema}}.counterparties c on c.id = i.contact_id
  left join {{schema}}.employees e on e.id = i.employee_id
  where i.run_id = p_run_id and i.state = 'open' order by i.line_no limit 1;
  if found then
    raise exception 'The payment details of % changed after this run was made. Change the run, so that it takes the new ones.', v_name
      using errcode = '23514', detail = 'details_changed';
  end if;
end;
$$;

-- The approval counts for exactly the version that was seen, and never comes from somebody who made one of
-- its versions. `p_key` says that the password was right a moment ago.
create function {{schema}}.approve_payment_run(p_id uuid, p_revision int, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
  v_mine boolean;
begin
  if not {{schema}}.may_approve() then
    raise exception 'You cannot approve payments.' using errcode = '42501';
  end if;
  perform {{schema}}.require_feature('paying');
  r := {{schema}}.hold_run(p_id, coalesce(p_revision, 0));
  if r.state = 'approved' then
    raise exception 'This payment run is approved already.' using errcode = '23514', detail = 'approved';
  end if;
  if r.state <> 'waiting' then
    raise exception 'This payment run does not wait for approval.' using errcode = '23514';
  end if;
  select exists (select 1 from {{schema}}.payment_run_steps s where s.run_id = p_id and s.step in ('prepared', 'changed')
    and s.person_id is not distinct from (select auth.uid())) into v_mine;
  if v_mine and not (select one_person from {{schema}}.business) then
    raise exception 'You prepared this payment run. Somebody else has to approve it.' using errcode = '42501', detail = 'second_person';
  end if;
  perform {{schema}}.check_details(p_id);
  perform {{schema}}.use_password(p_key, 'approve_run', p_id::text || ':' || p_revision);
  update {{schema}}.payment_runs set state = 'approved', approved_revision = revision, approved_at = {{schema}}.clock(),
    approved_by = auth.uid(), approved_alone = v_mine
  where id = p_id returning * into r;
  perform {{schema}}.run_step(r, 'approved');
end;
$$;

-- The approver wants something changed, also after the approval as long as no money is on its way.
create function {{schema}}.return_payment_run(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
begin
  if not {{schema}}.may_approve() then
    raise exception 'You cannot approve payments.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  r := {{schema}}.hold_run(p_id);
  if r.state not in ('waiting', 'approved') or exists (
    select 1 from {{schema}}.payment_run_items i where i.run_id = p_id and i.state in ('sent', 'paid', 'failed', 'cancelled')) then
    raise exception 'This payment run cannot be sent back any more.' using errcode = '23514';
  end if;
  update {{schema}}.payment_runs set state = 'returned', approved_revision = null, approved_at = null, approved_by = null,
    approved_alone = false
  where id = p_id;
  perform {{schema}}.run_step(r, 'returned', p_reason);
end;
$$;

-- What was not paid yet will not be paid with this run. Bills and salaries are open again.
create function {{schema}}.stop_payment_run(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  r := {{schema}}.hold_run(p_id);
  if r.state not in ('waiting', 'returned', 'approved') then
    raise exception 'This payment run is finished already.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.payment_run_items i where i.run_id = p_id and i.state = 'sent') then
    raise exception 'Payments are on their way. Wait for the answer of the payment company.' using errcode = '23514';
  end if;
  perform {{schema}}.let_go(p_id);
  update {{schema}}.payment_runs set state = case when exists (select 1 from {{schema}}.payment_run_items i
    where i.run_id = p_id and i.state in ('paid', 'cancelled')) then 'done' else 'stopped' end
  where id = p_id;
  perform {{schema}}.run_step(r, 'stopped', p_reason);
end;
$$;

-- Internal: the transfers that are still to be made, with where the money goes.
create function {{schema}}.run_transfers(p_id uuid)
returns table (item_id uuid, line_no int, name text, kind text, company text, branch text, holder text, number text,
  amount_minor bigint, currency text, reference text)
language sql stable security definer set search_path = '' as $$
  select i.id, i.line_no, coalesce(c.name, trim(e.first_name || ' ' || e.last_name)), coalesce(d.kind, 'cash'), d.company, d.branch,
    d.holder, d.number, i.amount_minor, r.currency, 'RUN-' || r.number || '-' || i.line_no
  from {{schema}}.payment_run_items i join {{schema}}.payment_runs r on r.id = i.run_id
  left join {{schema}}.payee_details d on d.id = i.details_id
  left join {{schema}}.counterparties c on c.id = i.contact_id
  left join {{schema}}.employees e on e.id = i.employee_id
  where i.run_id = p_id and i.state in ('open', 'sent') order by i.line_no;
$$;

-- The file or list for the bank. Only of an approved run, and only to details that are still the confirmed ones.
create function {{schema}}.payment_file(p_id uuid)
returns table (item_id uuid, line_no int, name text, kind text, company text, branch text, holder text, number text,
  amount_minor bigint, currency text, reference text)
language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
begin
  perform {{schema}}.require_office();
  r := {{schema}}.hold_run(p_id);
  if r.state <> 'approved' then
    raise exception 'The file is there when the run is approved.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.payment_run_items i where i.run_id = p_id and i.state = 'sent') then
    raise exception 'Payments are on their way. Wait for the answer of the payment company.' using errcode = '23514';
  end if;
  perform {{schema}}.check_details(p_id);
  perform {{schema}}.run_step(r, 'file');
  return query select * from {{schema}}.run_transfers(p_id);
end;
$$;

-- What happened at the bank (FIN-50). `p_items`: [{id, paid, amount, reference, reason}]. Only what was paid is
-- booked; what failed is open again. Saying the same thing twice changes nothing.
create function {{schema}}.settle_payment_run(
  p_id uuid, p_items jsonb, p_date date, p_rate numeric default null, p_rate_divides boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
  a {{schema}}.accounts;
  i {{schema}}.payment_run_items;
  u record;
  l record;
  g record;
  v_uses jsonb;
  v_left bigint;
  v_rate record;
  v_entry uuid;
  v_paid int := 0;
  v_failed int := 0;
  v_salaries uuid[] := '{}';
begin
  perform {{schema}}.require_office();
  r := {{schema}}.hold_run(p_id);
  if r.state not in ('approved', 'done') then
    raise exception 'Only an approved payment run can be paid.' using errcode = '23514';
  end if;
  if p_date is null or p_date > {{schema}}.business_today() then
    raise exception 'Choose the day it was paid. It cannot be in the future.' using errcode = '23514';
  end if;
  if (select count(*) <> count(distinct x ->> 'id') from jsonb_array_elements(p_items) x) then
    raise exception 'The same payment is in the list twice' using errcode = '23514';
  end if;
  a := {{schema}}.open_account(r.account_id);
  perform {{schema}}.hold_month(p_date);
  for u in
    select x.id, coalesce(x.paid, false) as paid, x.amount, nullif(left(trim(coalesce(x.reference, '')), 80), '') as reference,
      nullif(left(trim(coalesce(x.reason, '')), 300), '') as reason
    from jsonb_to_recordset(p_items) as x (id uuid, paid boolean, amount bigint, reference text, reason text)
    join {{schema}}.payment_run_items o on o.id = x.id order by o.line_no
  loop
    select * into i from {{schema}}.payment_run_items where id = u.id and run_id = p_id for update;
    if not found then
      raise exception 'Payment not found' using errcode = 'P0002';
    end if;
    -- The answer came before.
    if (u.paid and i.state = 'paid' and i.reference is not distinct from u.reference and i.settled_on = p_date)
      or (not u.paid and i.state = 'failed') then
      continue;
    end if;
    if i.state not in ('open', 'sent') then
      raise exception 'This payment was marked already. Look at the run again.' using errcode = '23514', detail = 'changed';
    end if;
    -- Marked as failed by hand while the company still sends it, the bill could be paid twice (FIN-48).
    if i.state = 'sent' then
      if exists (select 1 from {{schema}}.payment_connections c where c.account_id = r.account_id and c.state = 'on') then
        if i.answer is null or (i.answer ->> 'paid')::boolean <> u.paid or u.amount is not null then
          raise exception 'Payments are on their way. Wait for the answer of the payment company.' using errcode = '23514', detail = 'sent';
        end if;
        u.reference := coalesce(i.answer ->> 'reference', u.reference);
        u.reason := coalesce(i.answer ->> 'reason', u.reason);
      else
        perform {{schema}}.require_manager();
      end if;
    end if;
    if not u.paid then
      if u.reason is null then
        raise exception 'Write down why it failed' using errcode = '23514';
      end if;
      update {{schema}}.payment_run_lines set state = 'free' where item_id = i.id;
      update {{schema}}.payment_run_items set state = 'failed', reason = u.reason, settled_on = p_date, reference = u.reference
      where id = i.id;
      v_failed := v_failed + 1;
      continue;
    end if;
    if u.reference is null and a.type <> 'cash' then
      raise exception 'Enter the reference of the bank' using errcode = '23514';
    end if;
    v_left := coalesce(u.amount, i.amount_minor);
    if v_left <= 0 or v_left > i.amount_minor then
      raise exception 'This is more than the run allowed.' using errcode = '23514', detail = 'more_than_run';
    end if;
    v_paid := v_paid + 1;
    if i.employee_id is not null then
      if v_left <> i.amount_minor then
        raise exception 'A salary is paid as a whole.' using errcode = '23514';
      end if;
      update {{schema}}.payment_run_lines set state = 'paid' where item_id = i.id;
      update {{schema}}.payment_run_items set reference = u.reference where id = i.id;
      v_salaries := v_salaries || i.id;
      continue;
    end if;
    v_uses := '[]';
    for l in select x.* from {{schema}}.payment_run_lines x where x.item_id = i.id order by x.line_no loop
      if v_left > 0 then
        v_uses := v_uses || jsonb_build_object('bill', l.bill_id, 'amount', least(v_left, l.amount_minor));
      end if;
      update {{schema}}.payment_run_lines set state = case when v_left > 0 then 'paid' else 'free' end where id = l.id;
      v_left := greatest(v_left - l.amount_minor, 0);
    end loop;
    perform {{schema}}.pay_supplier(i.id, i.contact_id, coalesce(u.amount, i.amount_minor), a.type, a.id, p_date, v_uses,
      u.reference, p_rate, p_rate_divides);
    update {{schema}}.payment_run_items set state = 'paid', paid_minor = coalesce(u.amount, i.amount_minor), settled_on = p_date,
      reference = u.reference, entry_id = i.id
    where id = i.id;
  end loop;

  -- Salaries of one step are one line in the books, without names.
  if cardinality(v_salaries) > 0 then
    v_rate := {{schema}}.rate_on(r.currency, p_date, p_rate, p_rate_divides);
    for g in
      select p.payroll_run_id, w.period_month, sum(p.net_minor)::bigint as net, count(*) as people, array_agg(x.item_id) as items
      from {{schema}}.payment_run_lines x
      join {{schema}}.payslips p on p.id = x.payslip_id
      join {{schema}}.payroll_runs w on w.id = p.payroll_run_id
      where x.item_id = any (v_salaries)
      group by p.payroll_run_id, w.period_month order by w.period_month
    loop
      v_entry := gen_random_uuid();
      insert into {{schema}}.money_entries (
        id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor, payroll_run_id, memo
      ) values (
        v_entry, 'out', 'payroll', p_date, a.id, g.net, r.currency, v_rate.rate, v_rate.divides,
        {{schema}}.convert_minor(g.net, r.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides), g.payroll_run_id,
        'Payroll ' || to_char(g.period_month, 'FMMonth YYYY') || ' (' || g.people
          || case when g.people = 1 then ' payslip' else ' payslips' end || ', payment run ' || r.number || ')'
      );
      insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
      select v_entry, 1, r.category_id, e.amount_minor, e.base_minor from {{schema}}.money_entries e where e.id = v_entry;
      perform {{schema}}.book_money(v_entry);
      update {{schema}}.payment_run_items x set state = 'paid', paid_minor = x.amount_minor, settled_on = p_date, entry_id = v_entry
      where x.id = any (g.items);
      perform 1 from {{schema}}.payroll_runs where id = g.payroll_run_id for update;
      if not exists (
        select 1 from {{schema}}.payslips p where p.payroll_run_id = g.payroll_run_id and p.net_minor > 0 and not exists (
          select 1 from {{schema}}.payment_run_lines x where x.payslip_id = p.id and x.state = 'paid')) then
        perform set_config('corex.payroll_workflow', 'on', true);
        update {{schema}}.payroll_runs set status = 'paid', paid_at = {{schema}}.clock() where id = g.payroll_run_id;
        perform set_config('corex.payroll_workflow', '', true);
      end if;
    end loop;
  end if;
  if v_paid + v_failed > 0 then
    perform {{schema}}.run_step(r, 'marked', v_paid || '/' || v_failed);
  end if;
  if not exists (select 1 from {{schema}}.payment_run_items x where x.run_id = p_id and x.state in ('open', 'sent')) then
    update {{schema}}.payment_runs set state = 'done' where id = p_id and state <> 'done';
  end if;
end;
$$;

-- A payment of a run that is cancelled later: its bills are open again, and so are its salaries.
create function {{schema}}.run_payment_cancelled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.payment_run_items set state = 'cancelled', reason = left(new.void_reason, 300)
  where entry_id = new.id and state = 'paid';
  if found then
    update {{schema}}.payment_run_lines l set state = 'free' from {{schema}}.payment_run_items i
    where i.id = l.item_id and i.entry_id = new.id and l.state = 'paid';
    if new.payroll_run_id is not null then
      perform set_config('corex.payroll_workflow', 'on', true);
      update {{schema}}.payroll_runs set status = 'approved', paid_at = null where id = new.payroll_run_id and status = 'paid';
      perform set_config('corex.payroll_workflow', '', true);
    end if;
  end if;
  return new;
end;
$$;
create trigger run_payment_cancelled after update of status on {{schema}}.money_entries
  for each row when (new.status = 'void' and old.status <> 'void') execute function {{schema}}.run_payment_cancelled();

-- What the approver should look at twice.
create function {{schema}}.run_warnings(p_id uuid)
returns table (line_no int, warning text, other text) language sql stable security definer set search_path = '' as $$
  with items as (
    select i.line_no, d.*, upper(regexp_replace(d.number, '[^0-9A-Za-z]', '', 'g')) as plain
    from {{schema}}.payment_run_items i join {{schema}}.payment_runs r on r.id = i.run_id and r.revision = i.revision
    join {{schema}}.payee_details d on d.id = i.details_id
    where i.run_id = p_id and (select {{schema}}.is_finance_manager())
  )
  select i.line_no, 'changed', null from items i where i.state <> 'confirmed'
  union all
  select i.line_no, case when i.replaces_id is null then 'first' else 'new' end, null from items i
  where i.state = 'confirmed' and not exists (
    select 1 from {{schema}}.payment_run_items x where x.details_id = i.id and x.state = 'paid')
  union all
  select i.line_no, 'alone', null from items i where i.confirmed_alone
  union all
  select i.line_no, 'shared', coalesce(c.name, trim(e.first_name || ' ' || e.last_name))
  from items i join {{schema}}.payee_details o on o.state = 'confirmed' and o.id <> i.id
    and upper(regexp_replace(o.number, '[^0-9A-Za-z]', '', 'g')) = i.plain
  left join {{schema}}.counterparties c on c.id = o.contact_id
  left join {{schema}}.employees e on e.id = o.employee_id
  order by 1, 2;
$$;

-- The figures of runs for the lists: a reader who may not see single salaries still sees how many and how much.
create function {{schema}}.run_figures(p_ids uuid[])
returns table (run_id uuid, kind text, state text, people int, amount_minor bigint, paid_minor bigint)
language sql stable security definer set search_path = '' as $$
  select i.run_id, case when i.employee_id is null then 'bills' else 'salaries' end, i.state, count(*)::int, sum(i.amount_minor)::bigint,
    coalesce(sum(i.paid_minor), 0)::bigint
  from {{schema}}.payment_run_items i join {{schema}}.payment_runs r on r.id = i.run_id and r.revision = i.revision
  where i.run_id = any (p_ids) and (select {{schema}}.can_read_books())
  group by 1, 2, 3 order by 1, 2, 3;
$$;

-- What can be paid from an account: open bills and approved salaries that are in no run.
create view {{schema}}.payable_bills with (security_invoker = true) as
select b.id, b.contact_id, c.name as contact, b.number, b.bill_date, b.due_date, b.booked_on, b.currency,
  b.total_minor - b.paid_minor - b.credited_minor as open_minor,
  exists (select 1 from {{schema}}.payee_details d where d.contact_id = b.contact_id and d.state = 'confirmed') as has_details,
  exists (select 1 from {{schema}}.payee_details d where d.contact_id = b.contact_id and d.state = 'waiting') as details_wait
from {{schema}}.bills b join {{schema}}.counterparties c on c.id = b.contact_id
where b.status in ('booked', 'partially_paid') and b.total_minor > b.paid_minor + b.credited_minor
  and not exists (select 1 from {{schema}}.payment_run_lines l where l.bill_id = b.id and l.state = 'held');
create view {{schema}}.payable_salaries with (security_invoker = true) as
select p.id, p.payroll_run_id, w.period_month, p.employee_id, trim(e.first_name || ' ' || e.last_name) as name, p.currency, p.net_minor,
  exists (select 1 from {{schema}}.payee_details d where d.employee_id = p.employee_id and d.state = 'confirmed') as has_details,
  exists (select 1 from {{schema}}.payee_details d where d.employee_id = p.employee_id and d.state = 'waiting') as details_wait
from {{schema}}.payslips p join {{schema}}.payroll_runs w on w.id = p.payroll_run_id
join {{schema}}.employees e on e.id = p.employee_id
where w.status = 'approved' and p.net_minor > 0
  and not exists (select 1 from {{schema}}.payment_run_lines l where l.payslip_id = p.id and l.state in ('held', 'paid'));

-- The file a bank or a mobile money company takes: the client chooses its columns.
create table {{schema}}.payment_formats (
  account_id uuid primary key references {{schema}}.accounts (id),
  kind text not null check (kind in ('csv', 'xlsx')),
  separator text not null default ',' check (separator in (',', ';', 'tab')),
  with_titles boolean not null default true,
  -- [{field, title, text}] in the order of the file.
  columns jsonb not null check (jsonb_typeof(columns) = 'array' and jsonb_array_length(columns) between 1 and 30),
  updated_at timestamptz not null default now()
);
create function {{schema}}.save_payment_format(p_account_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.open_account(p_account_id);
  if exists (select 1 from jsonb_array_elements(p -> 'columns') c
    where c ->> 'field' is null or c ->> 'field' not in ('holder', 'name', 'company', 'branch', 'number', 'amount', 'currency', 'reference',
      'day', 'line', 'text') or length(coalesce(c ->> 'title', '')) > 60 or length(coalesce(c ->> 'text', '')) > 60
      or coalesce(c ->> 'title', '') ~ '^[=+@-]' or coalesce(c ->> 'text', '') ~ '^[=+@-]')
    or not exists (select 1 from jsonb_array_elements(p -> 'columns') c where c ->> 'field' = 'amount')
    or not exists (select 1 from jsonb_array_elements(p -> 'columns') c where c ->> 'field' = 'number') then
    raise exception 'The file needs at least the number and the amount.' using errcode = '23514';
  end if;
  insert into {{schema}}.payment_formats as f (account_id, kind, separator, with_titles, columns)
  values (p_account_id, p ->> 'kind', p ->> 'separator', (p ->> 'with_titles')::boolean, p -> 'columns')
  on conflict (account_id) do update set kind = excluded.kind, separator = excluded.separator, with_titles = excluded.with_titles,
    columns = excluded.columns, updated_at = now();
end;
$$;

-- The place for a payment company --------------------------------------------------------------------------
-- No real one is connected. The key is sealed by the server and read by nobody.

create table {{schema}}.payment_connections (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references {{schema}}.accounts (id),
  company text not null check (company ~ '^[a-z][a-z0-9_-]{1,30}$'),
  state text not null default 'on' check (state in ('on', 'off')),
  problem text check (length(problem) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table {{schema}}.payment_connection_keys (
  connection_id uuid primary key references {{schema}}.payment_connections (id),
  cipher text not null
);
create function {{schema}}.save_payment_connection(p_account_id uuid, p_company text, p_cipher text, p_actor uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  perform {{schema}}.hold_account(p_account_id);
  insert into {{schema}}.payment_connections as c (account_id, company, created_by) values (p_account_id, p_company, p_actor)
  on conflict (account_id) do update set company = excluded.company, state = 'on', problem = null
  returning c.id into v;
  insert into {{schema}}.payment_connection_keys as k (connection_id, cipher) values (v, p_cipher)
  on conflict (connection_id) do update set cipher = excluded.cipher;
  return v;
end;
$$;
create function {{schema}}.end_payment_connection(p_account_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  delete from {{schema}}.payment_connection_keys k using {{schema}}.payment_connections c
  where c.id = k.connection_id and c.account_id = p_account_id;
  update {{schema}}.payment_connections set state = 'off', problem = null where account_id = p_account_id;
end;
$$;
-- For the server alone, after a person pressed the button (send_payment_run).
create function {{schema}}.payment_connection_of(p_run_id uuid)
returns table (company text, cipher text) language sql stable security definer set search_path = '' as $$
  select c.company, k.cipher from {{schema}}.payment_runs r
  join {{schema}}.payment_connections c on c.account_id = r.account_id and c.state = 'on'
  join {{schema}}.payment_connection_keys k on k.connection_id = c.id
  where r.id = p_run_id;
$$;
-- The server writes down what the company said. A person books it in the next step (settle_payment_run).
create function {{schema}}.company_answered(p_run_id uuid, p_answers jsonb)
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.payment_run_items i
  set answer = jsonb_strip_nulls(jsonb_build_object('paid', x.paid, 'reference', nullif(left(trim(x.reference), 80), ''),
    'reason', nullif(left(trim(x.reason), 300), '')))
  from jsonb_to_recordset(p_answers) as x (id uuid, paid boolean, reference text, reason text)
  where i.id = x.id and i.run_id = p_run_id and i.state = 'sent' and x.paid is not null;
$$;
-- From here on only the answer of the company says what happened. Each transfer goes out with its own id, so
-- asking twice never pays twice.
create function {{schema}}.send_payment_run(p_id uuid)
returns table (item_id uuid, line_no int, name text, kind text, company text, branch text, holder text, number text,
  amount_minor bigint, currency text, reference text)
language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payment_runs;
begin
  perform {{schema}}.require_office();
  r := {{schema}}.hold_run(p_id);
  if r.state <> 'approved' then
    raise exception 'Only an approved payment run can be paid.' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.payment_connections c where c.account_id = r.account_id and c.state = 'on') then
    raise exception 'No payment company is connected to this account.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.payment_run_steps s where s.run_id = p_id and s.revision = r.revision and s.step = 'file') then
    raise exception 'A file was made for this run. Pay it with the file, or make a new run.' using errcode = '23514', detail = 'file';
  end if;
  if exists (select 1 from {{schema}}.payment_run_items i where i.run_id = p_id and i.state = 'open') then
    perform {{schema}}.check_details(p_id);
    update {{schema}}.payment_run_items i set state = 'sent' where i.run_id = p_id and i.state = 'open';
    perform {{schema}}.run_step(r, 'sent');
  end if;
  return query select * from {{schema}}.run_transfers(p_id);
end;
$$;

-- The signs in the menu, the package, the history ----------------------------------------------------------

create or replace function {{schema}}.waiting_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'late', (select jsonb_build_object('count', count(*), 'base', coalesce(sum(o.open_base), 0))
      from {{schema}}.open_invoices o where o.due_date < {{schema}}.business_today()),
    'drafts', (select count(*) from {{schema}}.sales_invoices where status = 'draft'),
    'bills', (select jsonb_build_object(
        'late', count(*) filter (where o.due_date < t.today),
        'late_base', coalesce(sum(o.open_base) filter (where o.due_date < t.today), 0),
        'soon', count(*) filter (where o.due_date between t.today and t.today + 7),
        'soon_base', coalesce(sum(o.open_base) filter (where o.due_date between t.today and t.today + 7), 0))
      from {{schema}}.open_bills o cross join (select {{schema}}.business_today() as today) t),
    'bill_drafts', (select count(*) from {{schema}}.bills where status = 'draft'),
    -- Whom to remind now, emails that did not go out, and what could not be made by itself.
    'reminders', (select count(*) from {{schema}}.due_reminders()),
    'failed', (select count(*) from {{schema}}.messages where state = 'failed'),
    'stuck', (select count(*) from {{schema}}.repeating where state = 'running' and problem is not null),
    -- Customers who wrote "I have paid", and payment details a second person has to confirm.
    'messages', (select count(*) from {{schema}}.paid_messages where done_at is null),
    'pay_details', (select count(*) from {{schema}}.pay_details where state = 'waiting'),
    -- The same for suppliers and employees.
    'payees', (select count(*) from {{schema}}.payee_details where state = 'waiting'),
    -- Payment runs: to approve, sent back, and approved but not marked as paid.
    'runs', (select jsonb_build_object('waiting', count(*) filter (where r.state = 'waiting'),
        'returned', count(*) filter (where r.state = 'returned'), 'approved', count(*) filter (where r.state = 'approved'))
      from {{schema}}.payment_runs r),
    'payrolls', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'month', r.period_month, 'status', r.status,
        'people', (select count(*) from {{schema}}.payslips p where p.payroll_run_id = r.id))
        order by r.period_month)
      from {{schema}}.payroll_runs r where r.status in ('draft', 'approved')), '[]'),
    'values', coalesce((select jsonb_agg(v.month order by v.month) from {{schema}}.months_to_value() v), '[]'),
    'staff', (select jsonb_build_object('people', count(distinct coalesce(b.holder_id::text, lower(b.holder_name))),
        'base', coalesce(sum(b.base), 0), 'since', min(b.since))
      from (
        select a.holder_id, a.holder_name, sum(l.base_debit_minor - l.base_credit_minor) as base,
          max(l.entry_date) as since
        from {{schema}}.accounts a join {{schema}}.journal_lines l on l.account_id = a.id
        where a.type = 'staff' group by a.id having sum(l.debit_minor - l.credit_minor) <> 0
      ) b)
  );
$$;

create or replace function {{schema}}.set_feature(p_id text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  f {{schema}}.features;
begin
  perform {{schema}}.require_manager();
  perform {{schema}}.not_in_demo();
  select * into f from {{schema}}.features where id = p_id for update;
  if not found or p_on is null then
    raise exception 'Choose a part' using errcode = '23514';
  end if;
  if not f.bought then
    raise exception 'This part is not in your package. Ask Corex about it.' using errcode = '23514';
  end if;
  if not p_on and p_id = 'payroll' and exists (select 1 from {{schema}}.payroll_runs where status = 'approved') then
    raise exception 'A payroll is approved and not paid yet. Pay it first.' using errcode = '23514';
  end if;
  if not p_on and p_id = 'paying' and exists (select 1 from {{schema}}.payment_runs where state in ('waiting', 'returned', 'approved')) then
    raise exception 'A payment run is not finished yet. Finish or stop it first.' using errcode = '23514';
  end if;
  update {{schema}}.features set enabled = p_on where id = p_id and enabled <> p_on;
end;
$$;

create or replace function {{schema}}.history_area(p_table text, p_action text)
returns text language sql immutable set search_path = '' as $$
  select case
    when p_action = 'login' then 'logins'
    when p_action = 'view' then null
    -- Preparing a payroll makes every payslip; only a change of one is a step of its own.
    when p_table = 'payslips' then case when p_action = 'create' then null else 'payroll' end
    when p_table in ('money_entries', 'hand_entries', 'starting_balances', 'cash_counts', 'accounts', 'statements',
      'bank_reports', 'bank_matches', 'bank_rules', 'bank_starts', 'day_totals', 'files', 'categories',
      'chart_accounts', 'exchange_rates') then 'money'
    when p_table in ('sales_invoices', 'credit_notes', 'quotes', 'sales_payments', 'refunds', 'items', 'document_links',
      'messages') then 'sales'
    when p_table in ('bills', 'supplier_notes', 'supplier_payments', 'supplier_refunds', 'payment_runs', 'payee_details') then 'bills'
    when p_table in ('counterparties', 'repeating') then 'contacts'
    when p_table in ('tax_returns', 'tax_payments', 'taxes', 'tax_rates', 'tax_setup', 'tax_due_rules', 'tax_office_marks') then 'taxes'
    when p_table in ('employees', 'employee_components', 'pay_components', 'payroll_runs') then 'payroll'
    when p_table in ('months', 'business_years', 'month_requests', 'month_openings') then 'closing'
    when p_table = 'exports' then 'files'
    when p_table in ('settings', 'business', 'memberships', 'staff_rights', 'readers', 'package', 'features',
      'document_look', 'pay_details', 'reminder_steps', 'device_rules', 'devices', 'day_shops', 'day_accounts',
      'currencies', 'connections', 'payment_connections', 'payment_formats') then 'settings'
  end;
$$;

drop policy audit_events_reader_read on {{schema}}.audit_events;
create policy audit_events_reader_read on {{schema}}.audit_events for select to authenticated
  using ((select {{schema}}.is_reader())
    and table_name not in ('devices', 'device_entries', 'document_links', 'connections', 'payment_connections')
    and ((table_name not in ('employees', 'employee_components', 'payslips', 'payslip_lines')
        and (table_name <> 'payee_details' or coalesce(after, before) ->> 'employee_id' is null))
      or (select {{schema}}.may_read_pay())));

-- Access ----------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['payee_details', 'payment_runs', 'payment_run_steps', 'payment_run_items', 'payment_run_lines',
    'payment_formats', 'payment_connections'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  foreach t in array array['payment_runs', 'payment_run_steps', 'payment_formats', 'payment_connections'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  foreach t in array array['payable_bills', 'payable_salaries'] loop
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  execute 'alter table {{schema}}.payment_connection_keys enable row level security';
  execute 'revoke all on {{schema}}.payment_connection_keys from authenticated, service_role';
  foreach t in array array['payee_details', 'payment_runs', 'payment_formats', 'payment_connections'] loop
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
  end loop;
  foreach f in array array['set_accountant_approves(boolean)', 'add_payee_detail(uuid, jsonb)', 'confirm_payee_detail(uuid)',
    'remove_payee_detail(uuid)', 'prepare_payment_run(uuid, jsonb, int)', 'may_approve()', 'approve_payment_run(uuid, int, text)',
    'return_payment_run(uuid, text)', 'stop_payment_run(uuid, text)', 'payment_file(uuid)',
    'settle_payment_run(uuid, jsonb, date, numeric, boolean)', 'run_warnings(uuid)', 'run_figures(uuid[])',
    'save_payment_format(uuid, jsonb)', 'end_payment_connection(uuid)', 'send_payment_run(uuid)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['save_payment_connection(uuid, text, text, uuid)', 'payment_connection_of(uuid)',
    'company_answered(uuid, jsonb)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to service_role';
  end loop;
end;
$$;
-- What single people earn, and where they get it, is seen by those who see the payslips.
create policy payee_details_read on {{schema}}.payee_details for select to authenticated
  using ((select {{schema}}.can_read_books()) and (employee_id is null or (select {{schema}}.may_read_pay())));
create policy payment_run_items_read on {{schema}}.payment_run_items for select to authenticated
  using ((select {{schema}}.can_read_books()) and (employee_id is null or (select {{schema}}.may_read_pay())));
create policy payment_run_lines_read on {{schema}}.payment_run_lines for select to authenticated
  using ((select {{schema}}.can_read_books()) and (payslip_id is null or (select {{schema}}.may_read_pay())));
