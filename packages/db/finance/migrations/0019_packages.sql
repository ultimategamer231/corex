-- Corex Finance, packages and readers: which parts a client bought, an outside accountant who only
-- reads until a day, and what everybody took out as a file (docs/finance-plan.md, "The packages" and
-- "Who can do what"). FIN-44, FIN-46.

-- Packages ----------------------------------------------------------------------------------------------

-- Only Corex sets it (`pnpm finance:package`). Until then a client has what they have today.
create table {{schema}}.package (
  id boolean primary key default true check (id),
  name text not null default 'business' check (name in ('basic', 'business', 'ngo'))
);
insert into {{schema}}.package default values;

create table {{schema}}.features (
  id text primary key,
  bought boolean not null default false,
  -- The client's Admin hides a part they do not use.
  enabled boolean not null default true
);

-- Every part that is not in all packages: the smallest package that has it, and the part it needs.
-- A later migration adds a part by replacing this function and calling fill_features().
create function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null);
$$;

create function {{schema}}.fill_features()
returns void language sql security definer set search_path = '' as $$
  insert into {{schema}}.features as f (id, bought)
  select l.id, array_position(array['basic', 'business', 'ngo'], l.package)
    <= array_position(array['basic', 'business', 'ngo'], (select name from {{schema}}.package))
  from {{schema}}.feature_list() l
  on conflict (id) do update set bought = excluded.bought where f.bought is distinct from excluded.bought;
$$;
select {{schema}}.fill_features();

create function {{schema}}.feature_on(p_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  f {{schema}}.features;
  v_needs text;
begin
  select * into f from {{schema}}.features where id = p_id;
  if not found then
    raise exception 'Unknown part %', p_id using errcode = '22023';
  end if;
  select l.needs into v_needs from {{schema}}.feature_list() l where l.id = p_id;
  return f.bought and f.enabled and (v_needs is null or {{schema}}.feature_on(v_needs));
end;
$$;

create function {{schema}}.require_feature(p_id text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.feature_on(p_id) then
    raise exception 'This part is not in your package, or it is switched off in Settings.' using errcode = '42501';
  end if;
end;
$$;

-- Moving to another package: at once, and without touching any record. What belongs to a larger
-- package can still be read and exported (FIN-46).
create function {{schema}}.set_package(p_name text, p_devices int default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'Only Corex changes the package.' using errcode = '42501';
  end if;
  if p_name is null or p_name not in ('basic', 'business', 'ngo') then
    raise exception 'Choose basic, business or ngo' using errcode = '23514';
  end if;
  insert into {{schema}}.package as p (id, name) values (true, p_name)
  on conflict (id) do update set name = excluded.name where p.name <> excluded.name;
  perform {{schema}}.fill_features();
  update {{schema}}.device_rules set most = coalesce(p_devices, case when p_name = 'basic' then 3 else 10 end)
  where id and most <> coalesce(p_devices, case when p_name = 'basic' then 3 else 10 end);
end;
$$;

-- What a visitor of a demo switches off would be gone for everybody else.
create function {{schema}}.not_in_demo()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and {{schema}}.is_demo() then
    raise exception 'This cannot be changed in the demo.' using errcode = '42501';
  end if;
end;
$$;

create function {{schema}}.set_feature(p_id text, p_on boolean)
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
  update {{schema}}.features set enabled = p_on where id = p_id and enabled <> p_on;
end;
$$;

-- Readers -----------------------------------------------------------------------------------------------

-- An outside accountant or auditor reads the books until a day, and changes nothing.
create table {{schema}}.readers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  until date not null,
  -- What single people earn, only if the Owner shows it.
  sees_pay boolean not null default false
);

create function {{schema}}.may_still_read(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from {{schema}}.readers r
    where r.user_id = p_user_id and r.until >= {{schema}}.business_today());
$$;

-- The two questions every rule of this schema asks, now also with the last day of a reader. After it
-- they are nobody here, on every screen, in every function and in every table.
create or replace function {{schema}}.has_role(roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from {{schema}}.memberships m
    where m.user_id = (select auth.uid()) and m.status = 'active' and m.role = any (roles)
      and (m.role <> 'auditor' or {{schema}}.may_still_read(m.user_id))
  );
$$;
create or replace function {{schema}}.is_member()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from {{schema}}.memberships m
    where m.user_id = (select auth.uid()) and m.status = 'active'
      and (m.role <> 'auditor' or {{schema}}.may_still_read(m.user_id))
  );
$$;

create function {{schema}}.is_reader()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.has_role(array['auditor']);
$$;

-- Somebody who reads does nothing else here: with a second role they could change what they check.
create function {{schema}}.reader_reads_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('{{schema}}.reader ' || new.user_id));
  if new.status = 'active' and exists (select 1 from {{schema}}.memberships m
      where m.user_id = new.user_id and m.status = 'active' and m.role <> new.role
        and (m.role = 'auditor' or new.role = 'auditor')) then
    raise exception 'An outside accountant only reads. Stop their other role first.' using errcode = '23514';
  end if;
  if new.role = 'auditor' then
    insert into {{schema}}.readers (user_id, until) values (new.user_id, {{schema}}.business_today() + 30)
    on conflict (user_id) do nothing;
  end if;
  return new;
end;
$$;
create trigger memberships_reader_reads_only before insert or update on {{schema}}.memberships
  for each row execute function {{schema}}.reader_reads_only();

-- The last day, and whether they see what single people earn. Only the Owner shows that.
create function {{schema}}.set_reader(p_user_id uuid, p_until date, p_sees_pay boolean default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.readers;
begin
  perform {{schema}}.require_manager();
  perform {{schema}}.not_in_demo();
  select * into r from {{schema}}.readers where user_id = p_user_id for update;
  if not found then
    raise exception 'Choose an outside accountant' using errcode = '23514';
  end if;
  if p_until is null or p_until < {{schema}}.business_today() or p_until > {{schema}}.business_today() + 731 then
    raise exception 'Choose a last day in the next two years.' using errcode = '23514';
  end if;
  if coalesce(p_sees_pay, r.sees_pay) <> r.sees_pay then
    perform {{schema}}.require_role(array['owner']);
  end if;
  update {{schema}}.readers set until = p_until, sees_pay = coalesce(p_sees_pay, sees_pay) where user_id = p_user_id;
end;
$$;

-- Salaries ----------------------------------------------------------------------------------------------

create function {{schema}}.may_read_pay()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.is_finance_manager() or ({{schema}}.is_reader() and exists (
    select 1 from {{schema}}.readers r where r.user_id = (select auth.uid()) and r.sees_pay));
$$;

-- Reading stays when payroll is not in the package any more; writing stops.
drop policy employees_manager on {{schema}}.employees;
drop policy pay_components_manager on {{schema}}.pay_components;
drop policy employee_components_manager on {{schema}}.employee_components;
drop policy payroll_runs_manager_read on {{schema}}.payroll_runs;
drop policy payslips_manager_read on {{schema}}.payslips;
drop policy payslip_lines_manager_read on {{schema}}.payslip_lines;
do $$
declare
  t text;
begin
  foreach t in array array['employees', 'employee_components', 'payslips', 'payslip_lines'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.may_read_pay()))',
      t || '_read', t);
  end loop;
  foreach t in array array['pay_components', 'payroll_runs'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))',
      t || '_read', t);
  end loop;
  foreach t in array array['employees', 'pay_components', 'employee_components'] loop
    execute format('create policy %I on {{schema}}.%I for all to authenticated
      using ((select {{schema}}.is_finance_manager()) and (select {{schema}}.feature_on(''payroll'')))
      with check ((select {{schema}}.is_finance_manager()) and (select {{schema}}.feature_on(''payroll'')))', t || '_write', t);
  end loop;
end;
$$;

-- A month as a whole, for everybody who reads the books. A payroll that was approved is still paid
-- after a change to a smaller package: the money is owed.
create function {{schema}}.payroll_totals(p_from date, p_to date)
returns table (run_id uuid, period_month date, status text, currency text, people int, gross_minor bigint,
  deductions_minor bigint, net_minor bigint)
language sql stable security definer set search_path = '' as $$
  select r.id, r.period_month, r.status, p.currency, count(p.id)::int, sum(p.gross_minor)::bigint,
    sum(p.total_deductions_minor)::bigint, sum(p.net_minor)::bigint
  from {{schema}}.payroll_runs r join {{schema}}.payslips p on p.payroll_run_id = r.id
  where r.period_month between p_from and p_to and (select {{schema}}.can_read_books())
  group by r.id, r.period_month, r.status, p.currency
  order by r.period_month, p.currency;
$$;

create function {{schema}}.payroll_is_open()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The server fills a demo and moves old records; a person needs the part.
  if (select auth.uid()) is not null and (tg_op = 'INSERT' or to_jsonb(new) ->> 'status' = 'approved') then
    perform {{schema}}.require_feature('payroll');
  end if;
  return new;
end;
$$;
create trigger payroll_is_open before insert or update of status on {{schema}}.payroll_runs
  for each row execute function {{schema}}.payroll_is_open();
create trigger payroll_is_open before insert on {{schema}}.payslips
  for each row execute function {{schema}}.payroll_is_open();

-- Files that leave the system ----------------------------------------------------------------------------

create table {{schema}}.exports (
  id uuid primary key default gen_random_uuid(),
  what text not null check (length(what) between 1 and 160),
  format text not null check (format in ('pdf', 'xlsx', 'csv', 'zip')),
  from_date date,
  to_date date,
  by_id uuid not null default auth.uid(),
  by_name text not null,
  made_at timestamptz not null default now()
);
create index exports_made_at_idx on {{schema}}.exports (made_at desc);

create function {{schema}}.note_export(p_what text, p_format text, p_from date default null, p_to date default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not {{schema}}.is_member() then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  insert into {{schema}}.exports (what, format, from_date, to_date, by_name, made_at)
  values (left(trim(coalesce(p_what, '')), 160), p_format, p_from, p_to, {{schema}}.my_name(), {{schema}}.clock());
end;
$$;

-- Access ------------------------------------------------------------------------------------------------

-- A reader wrote customers until now: everybody who signs in could.
drop policy counterparties_insert on {{schema}}.counterparties;
create policy counterparties_insert on {{schema}}.counterparties for insert to authenticated
  with check ((select {{schema}}.has_role(array['owner', 'admin', 'accountant', 'staff'])));

-- These two only show figures.
revoke insert, update, delete on {{schema}}.account_balances, {{schema}}.invoice_balances from authenticated, service_role;

-- The activity log: a reader sees it without what single people earn, and without what belongs to
-- the locks of the system.
create policy audit_events_reader_read on {{schema}}.audit_events for select to authenticated
  using ((select {{schema}}.is_reader())
    and table_name not in ('devices', 'device_entries', 'document_links', 'connections')
    and (table_name not in ('employees', 'employee_components', 'payslips', 'payslip_lines')
      or (select {{schema}}.may_read_pay())));

-- Who works here: a reader sees names in the history.
create policy memberships_reader_read on {{schema}}.memberships for select to authenticated
  using ((select {{schema}}.is_reader()));

-- What the activity log is about, for the page that shows it. A payment also touches its invoice, its
-- balance and its place in a list; those steps follow from the payment and are left out.
create function {{schema}}.history_area(p_table text, p_action text)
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
    when p_table in ('bills', 'supplier_notes', 'supplier_payments', 'supplier_refunds') then 'bills'
    when p_table in ('counterparties', 'repeating') then 'contacts'
    when p_table in ('tax_returns', 'tax_payments', 'taxes', 'tax_rates', 'tax_setup', 'tax_due_rules', 'tax_office_marks') then 'taxes'
    when p_table in ('employees', 'employee_components', 'pay_components', 'payroll_runs') then 'payroll'
    when p_table in ('months', 'business_years', 'month_requests', 'month_openings') then 'closing'
    when p_table = 'exports' then 'files'
    when p_table in ('settings', 'business', 'memberships', 'staff_rights', 'readers', 'package', 'features',
      'document_look', 'pay_details', 'reminder_steps', 'device_rules', 'devices', 'day_shops', 'day_accounts',
      'currencies', 'connections') then 'settings'
  end;
$$;
create function {{schema}}.history_part(p_table text, p_row jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select (p_row - array['is_seed', 'revision', 'request', 'status', 'paid_minor', 'credited_minor', 'used_minor',
      'used_base', 'settled_minor', 'settled_base', 'left_minor', 'left_base', 'used_in', 'invoice_id', 'paper',
      'valued_at', 'changed_at', 'seen_at', 'heard_at', 'last_seq', 'last_invoice', 'next_n', 'next_on', 'problem',
      'closed_by', 'closed_at', 'used', 'series', 'seen', 'first_seen_at', 'last_seen_at', 'last_at', 'tries',
      'claimed_at', 'sent_at'])
    || jsonb_build_object('status', case
      when p_table in ('sales_invoices', 'bills') and p_row ->> 'status' not in ('draft', 'void') then 'open'
      else p_row ->> 'status' end);
$$;
create view {{schema}}.history with (security_invoker = true) as
select a.id, a.created_at, a.actor_id, a.action, a.table_name, a.record_id, a.before, a.after, a.reason,
  {{schema}}.history_area(a.table_name, a.action) as area
from {{schema}}.audit_events a
where {{schema}}.history_area(a.table_name, a.action) is not null
  -- The months come by themselves; closing and opening them is somebody's work.
  and (a.action <> 'create' or a.table_name not in ('months', 'business_years', 'readers', 'package', 'features'))
  -- Reading a statement matches most lines by itself; the statement says that already.
  and (a.table_name <> 'bank_matches' or a.action <> 'create' or a.after ->> 'how' <> 'suggested')
  and (a.action <> 'update'
    or {{schema}}.history_part(a.table_name, a.before) is distinct from {{schema}}.history_part(a.table_name, a.after));
revoke all on {{schema}}.history from authenticated, service_role;
grant select on {{schema}}.history to authenticated, service_role;

select {{schema}}.enable_audit('{{schema}}.package');
select {{schema}}.enable_audit('{{schema}}.features');
select {{schema}}.enable_audit('{{schema}}.readers');
select {{schema}}.enable_audit('{{schema}}.exports');
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['package', 'features', 'readers', 'exports'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  foreach f in array array['feature_on(text)', 'set_feature(text, boolean)', 'set_reader(uuid, date, boolean)',
    'may_read_pay()', 'is_reader()', 'feature_list()', 'history_area(text, text)', 'history_part(text, jsonb)', 'payroll_totals(date, date)', 'note_export(text, text, date, date)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
grant execute on function {{schema}}.set_package(text, int) to service_role;
create policy package_read on {{schema}}.package for select to authenticated using ((select {{schema}}.is_member()));
create policy features_read on {{schema}}.features for select to authenticated using ((select {{schema}}.is_member()));
create policy readers_read on {{schema}}.readers for select to authenticated
  using (user_id = (select auth.uid()) or (select {{schema}}.is_admin()));
create policy exports_read on {{schema}}.exports for select to authenticated
  using ((select {{schema}}.is_admin()) or (select {{schema}}.is_reader()));

-- The menu counts on every page whom to remind. Only invoices whose day is near one of the steps are
-- looked at; the rest of the function is the one of 0008_regular.sql.
create or replace function {{schema}}.due_reminders()
returns table (
  invoice_id uuid, step_id uuid, contact_id uuid, contact_name text, email text, phone text, due_date date,
  days int, subject text, words text
)
language sql stable security definer set search_path = '' as $$
  with t as materialized (
    select {{schema}}.business_today() as today, {{schema}}.clock() as moment, b.reminders,
      (select min(x.days) from {{schema}}.reminder_steps x where x.active) as first_step,
      (select max(x.days) from {{schema}}.reminder_steps x where x.active) as last_step
    from {{schema}}.business b
  )
  select i.id, s.id, c.id, c.name, nullif(trim(coalesce(c.email, '')), ''), nullif(trim(coalesce(c.phone, '')), ''),
    i.due_date, s.days, s.subject, s.words
  from t
  join {{schema}}.sales_invoices i on i.due_date between t.today - t.last_step - 6 and t.today - t.first_step
  join {{schema}}.counterparties c on c.id = i.contact_id and c.remind and c.active
  join lateral (
    select x.* from {{schema}}.reminder_steps x where x.active and i.due_date + x.days <= t.today
    order by x.days desc limit 1
  ) s on t.today - (i.due_date + s.days) <= 6
  where ((select auth.uid()) is null or (select {{schema}}.may_read_sales()))
    and i.status in ('issued', 'partially_paid') and t.reminders <> 'off'
    -- An invoice that was sent today is not reminded about today.
    and i.issue_date < t.today
    and not exists (select 1 from {{schema}}.messages m where m.document_id = i.id and m.step_id = s.id)
    -- Somebody has just written by hand.
    and not exists (select 1 from {{schema}}.messages m where m.document_id = i.id and m.reminder
      and m.state in ('sent', 'opened', 'sending', 'waiting') and m.created_at > t.moment - interval '2 days')
  order by i.due_date, i.id;
$$;
