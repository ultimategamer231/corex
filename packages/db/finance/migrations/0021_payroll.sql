-- Corex Finance, payroll (docs/finance-plan.md, block F15; FIN-51, 97, 98).
-- Tax with steps, parts paid by the employee and the employer, advances, and what is owed to staff and to the
-- authorities from the day a payroll is approved. No rate is built in: each one is a setting with a first month.

alter table {{schema}}.employees
  add column end_date date,
  -- What the authorities know them by.
  add column tax_number text check (length(trim(tax_number)) between 1 and 40),
  add column social_number text check (length(trim(social_number)) between 1 and 40),
  add constraint employees_end_check check (end_date is null or end_date >= start_date);

alter table {{schema}}.pay_components
  -- An allowance that counts for tax, and for parts such as social security. A deduction such as a pension
  -- can come off before the tax is worked out.
  add column taxable boolean not null default true,
  add column in_shares boolean not null default true,
  add column before_tax boolean not null default false,
  -- A deduction that is handed over to somebody. Otherwise the business keeps it and salaries cost less.
  add column handed_over boolean not null default true;

-- What the law asks for ------------------------------------------------------------------------------------

create table {{schema}}.pay_rules (
  id uuid primary key,
  name text not null unique check (length(trim(name)) between 1 and 80),
  -- Who gets it.
  authority text check (length(trim(authority)) between 1 and 80),
  -- `steps`: a tax with steps, kept back from the pay. `share`: a percentage, from the employee, the employer or both.
  kind text not null check (kind in ('steps', 'share')),
  -- The account it is owed on.
  owed_key text not null default 'staff_tax_due' check (owed_key in ('staff_tax_due', 'social_security_due', 'other_deductions_due')),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table {{schema}}.pay_rule_versions (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references {{schema}}.pay_rules (id),
  -- The first month it counts for.
  valid_from date not null check (extract(day from valid_from) = 1),
  -- Of the steps, or of the highest pay that counts.
  currency text not null references {{schema}}.currencies (code),
  -- [{from, percent}] in the smallest unit; the first step starts at zero.
  steps jsonb,
  period text not null default 'year' check (period in ('year', 'month')),
  -- FIN-98. `month`: each month alone. `so_far`: the year so far, less what was kept back before.
  way text not null default 'month' check (way in ('month', 'so_far')),
  year_first_month int not null default 1 check (year_first_month between 1 and 12),
  -- Whether the last payslip of somebody settles the whole year.
  settle_last boolean not null default false,
  employee_percent numeric(7, 4) not null default 0 check (employee_percent between 0 and 100),
  employer_percent numeric(7, 4) not null default 0 check (employer_percent between 0 and 100),
  -- The highest pay of a month that counts.
  ceiling_minor bigint check (ceiling_minor between 1 and 9007199254740991),
  counts_on text not null default 'all' check (counts_on in ('all', 'basic')),
  -- The employee's part comes off before the tax is worked out.
  lowers_tax boolean not null default false,
  -- The day of the next month by which it is handed over.
  due_day int check (due_day between 1 and 31),
  source text check (length(source) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (rule_id, valid_from),
  check (way = 'month' or period = 'year')
);
-- Somebody it does not count for.
create table {{schema}}.pay_rule_exceptions (
  rule_id uuid not null references {{schema}}.pay_rules (id),
  employee_id uuid not null references {{schema}}.employees (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (rule_id, employee_id)
);
-- What somebody earned and paid this year before their first payslip here (FIN-98).
create table {{schema}}.pay_openings (
  rule_id uuid not null references {{schema}}.pay_rules (id),
  employee_id uuid not null references {{schema}}.employees (id),
  -- The first day of the tax year.
  year_start date not null check (extract(day from year_start) = 1),
  -- In the currency of the steps.
  pay_minor bigint not null check (pay_minor between 0 and 9007199254740991),
  tax_minor bigint not null check (tax_minor between 0 and 9007199254740991),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (rule_id, employee_id, year_start)
);

-- One month that is not like the others: a bonus, days without pay, a deduction.
create table {{schema}}.pay_changes (
  id uuid primary key,
  employee_id uuid not null references {{schema}}.employees (id),
  month date not null check (extract(day from month) = 1),
  -- `base` takes the place of the salary in this month.
  kind text not null check (kind in ('base', 'bonus', 'deduction')),
  name text not null check (length(trim(name)) between 1 and 80),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  taxable boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (kind = 'base' or amount_minor > 0)
);
create unique index pay_changes_base_key on {{schema}}.pay_changes (employee_id, month) where kind = 'base';
create index pay_changes_month_idx on {{schema}}.pay_changes (month, employee_id);

-- Advances and loans ---------------------------------------------------------------------------------------

create table {{schema}}.staff_loans (
  id uuid primary key,
  employee_id uuid not null references {{schema}}.employees (id),
  kind text not null check (kind in ('advance', 'loan')),
  given_on date not null,
  currency text not null references {{schema}}.currencies (code),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  base_minor bigint not null,
  rate numeric(20, 10) not null default 1,
  rate_divides boolean not null default false,
  -- How much each payslip takes, and from which month on.
  monthly_minor bigint not null check (monthly_minor > 0),
  first_month date not null check (extract(day from first_month) = 1),
  -- What came back. Never more than what was given (FIN-51).
  back_minor bigint not null default 0,
  back_base bigint not null default 0,
  status text not null default 'open' check (status in ('open', 'done', 'void')),
  note text check (length(note) <= 300),
  request text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (back_minor between 0 and amount_minor),
  check (monthly_minor <= amount_minor),
  check ((status = 'done') = (back_minor = amount_minor))
);
create index staff_loans_employee_idx on {{schema}}.staff_loans (employee_id) where status = 'open';
create table {{schema}}.staff_loan_steps (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references {{schema}}.staff_loans (id),
  -- Taken from a payslip of this payroll, or brought back as money.
  run_id uuid references {{schema}}.payroll_runs (id),
  entry_id uuid references {{schema}}.money_entries (id),
  day date not null,
  amount_minor bigint not null check (amount_minor > 0),
  base_minor bigint not null,
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_at timestamptz not null default now(),
  check (num_nonnulls(run_id, entry_id) = 1)
);
create index staff_loan_steps_loan_idx on {{schema}}.staff_loan_steps (loan_id);
create index staff_loan_steps_run_idx on {{schema}}.staff_loan_steps (run_id) where run_id is not null;
create index staff_loan_steps_entry_idx on {{schema}}.staff_loan_steps (entry_id) where entry_id is not null;

-- The payslip and the payroll --------------------------------------------------------------------------------

alter table {{schema}}.payroll_runs
  -- {"LRD": {rate, divides, day, source}}: `list` for a saved rate, `hand` for one that was entered (FIN-97).
  add column rates jsonb not null default '{}',
  -- The day the cost was booked. Empty for a payroll from before this was done.
  add column booked_on date,
  add column booked_times int not null default 0;
alter table {{schema}}.payslips
  add column employer_minor bigint not null default 0,
  add column rates jsonb not null default '{}',
  -- The last payslip of somebody who leaves, and what the year came to: [{rule, currency, pay, due, kept, settled}].
  add column is_last boolean not null default false,
  add column year_note jsonb;
alter table {{schema}}.payslip_lines drop constraint payslip_lines_kind_check;
alter table {{schema}}.payslip_lines drop constraint payslip_lines_amount_minor_check;
alter table {{schema}}.payslip_lines
  add constraint payslip_lines_kind_check
    check (kind in ('base', 'allowance', 'bonus', 'deduction', 'tax', 'share', 'employer', 'loan')),
  -- Only a tax can come back.
  add constraint payslip_lines_amount_minor_check check (amount_minor >= 0 or kind = 'tax'),
  add column line_no int not null default 0,
  add column component_id uuid references {{schema}}.pay_components (id),
  add column rule_id uuid references {{schema}}.pay_rules (id),
  add column version_id uuid references {{schema}}.pay_rule_versions (id),
  add column loan_id uuid references {{schema}}.staff_loans (id),
  -- Of a deduction: somebody else gets it.
  add column handed_over boolean not null default false,
  -- The pay a part was worked out on.
  add column counted_minor bigint,
  -- A tax in the currency of its steps: the pay of the month, what came on top, and the tax.
  add column table_currency text,
  add column table_pay_minor bigint,
  add column table_extra_minor bigint,
  add column table_tax_minor bigint;
create index payslip_lines_payslip_idx on {{schema}}.payslip_lines (payslip_id);
create index payslip_lines_rule_idx on {{schema}}.payslip_lines (rule_id) where rule_id is not null;

-- What an approved payroll owes: to staff, and to everybody who gets a part of it. Each one is a document of
-- the ledger, so foreign money gets its value at the end of a month like an open bill.
create table {{schema}}.payroll_dues (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references {{schema}}.payroll_runs (id),
  kind text not null check (kind in ('net', 'rule', 'component')),
  rule_id uuid references {{schema}}.pay_rules (id),
  component_id uuid references {{schema}}.pay_components (id),
  name text not null,
  authority text,
  account_id uuid not null references {{schema}}.chart_accounts (id),
  currency text not null references {{schema}}.currencies (code),
  rate numeric(20, 10) not null,
  rate_divides boolean not null,
  people int not null,
  employee_minor bigint not null default 0,
  employer_minor bigint not null default 0,
  -- Both together. Below zero when more tax goes back to staff than was kept back.
  amount_minor bigint not null check (amount_minor <> 0),
  base_minor bigint not null default 0,
  paid_minor bigint not null default 0,
  paid_base bigint not null default 0,
  due_on date,
  entry_id uuid references {{schema}}.journal_entries (id),
  status text not null default 'open' check (status in ('open', 'void')),
  created_at timestamptz not null default now(),
  check (amount_minor = employee_minor + employer_minor),
  check (paid_minor between least(amount_minor, 0) and greatest(amount_minor, 0))
);
create unique index payroll_dues_net_key on {{schema}}.payroll_dues (run_id, currency) where kind = 'net' and status = 'open';
create index payroll_dues_run_idx on {{schema}}.payroll_dues (run_id);
create index payroll_dues_open_idx on {{schema}}.payroll_dues (due_on) where status = 'open' and paid_minor <> amount_minor;
create table {{schema}}.payroll_due_payments (
  entry_id uuid not null references {{schema}}.money_entries (id),
  due_id uuid not null references {{schema}}.payroll_dues (id),
  amount_minor bigint not null check (amount_minor <> 0),
  base_minor bigint not null,
  status text not null default 'posted' check (status in ('posted', 'void')),
  primary key (entry_id, due_id)
);
create index payroll_due_payments_due_idx on {{schema}}.payroll_due_payments (due_id);

alter table {{schema}}.money_entries drop constraint money_entries_for_kind_check;
alter table {{schema}}.money_entries add constraint money_entries_for_kind_check check (for_kind in
  ('direct', 'sales_payment', 'refund', 'supplier_payment', 'supplier_refund', 'payroll', 'payroll_due', 'staff_loan', 'tax'));

-- Saving the rules -----------------------------------------------------------------------------------------

-- A rule with one version of it. `p`: {name, authority, kind, owed, active, from, currency, steps, period, way,
-- first_month, settle, employee, employer, ceiling, counts_on, lowers_tax, due_day, source}. A version that
-- salaries were worked out with stays as it is (FIN-51).
create function {{schema}}.save_pay_rule(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_from date := date_trunc('month', (p ->> 'from')::date)::date;
  v_kind text := p ->> 'kind';
  v_steps jsonb;
  v_old uuid;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('payroll');
  if v_from is null then
    raise exception 'Choose the first month' using errcode = '23514';
  end if;
  if v_kind = 'steps' then
    select jsonb_agg(jsonb_build_object('from', s.f, 'percent', s.pc) order by s.f) into v_steps
    from (select (x ->> 'from')::bigint as f, (x ->> 'percent')::numeric(7, 4) as pc from jsonb_array_elements(p -> 'steps') x) s;
    if v_steps is null or jsonb_array_length(v_steps) > 20 or (v_steps -> 0 ->> 'from')::bigint <> 0
      or exists (select 1 from jsonb_array_elements(v_steps) x where x ->> 'percent' is null or (x ->> 'percent')::numeric not between 0 and 100)
      or (select count(*) <> count(distinct x ->> 'from') from jsonb_array_elements(v_steps) x) then
      raise exception 'The steps start at zero, and each one is higher than the one before.' using errcode = '23514', detail = 'steps';
    end if;
  elsif coalesce((p ->> 'employee')::numeric, 0) + coalesce((p ->> 'employer')::numeric, 0) <= 0 then
    raise exception 'Enter a percentage' using errcode = '23514', detail = 'percent';
  end if;
  insert into {{schema}}.pay_rules as r (id, name, authority, kind, owed_key, active)
  values (p_id, trim(p ->> 'name'), nullif(trim(coalesce(p ->> 'authority', '')), ''), v_kind, p ->> 'owed', coalesce((p ->> 'active')::boolean, true))
  on conflict (id) do update set name = excluded.name, authority = excluded.authority, owed_key = excluded.owed_key, active = excluded.active
  where r.kind = excluded.kind;
  if not found then
    raise exception 'A tax with steps cannot become a percentage. Add a new one.' using errcode = '23514';
  end if;
  select id into v_old from {{schema}}.pay_rule_versions where rule_id = p_id and valid_from = v_from for update;
  if v_old is not null then
    if exists (select 1 from {{schema}}.payslip_lines l join {{schema}}.payslips s on s.id = l.payslip_id
      join {{schema}}.payroll_runs w on w.id = s.payroll_run_id where l.version_id = v_old and w.status <> 'draft') then
      if exists (select 1 from {{schema}}.pay_rule_versions v where v.id = v_old
        and (v.currency, v.steps, v.period, v.way, v.year_first_month, v.settle_last, v.employee_percent, v.employer_percent,
          v.ceiling_minor, v.counts_on, v.lowers_tax) is not distinct from (p ->> 'currency', v_steps, coalesce(p ->> 'period', 'year'),
          coalesce(p ->> 'way', 'month'), coalesce((p ->> 'first_month')::int, 1), coalesce((p ->> 'settle')::boolean, false),
          coalesce((p ->> 'employee')::numeric(7, 4), 0), coalesce((p ->> 'employer')::numeric(7, 4), 0), (p ->> 'ceiling')::bigint,
          coalesce(p ->> 'counts_on', 'all'), coalesce((p ->> 'lowers_tax')::boolean, false))) then
        update {{schema}}.pay_rule_versions set due_day = (p ->> 'due_day')::int, source = nullif(trim(coalesce(p ->> 'source', '')), '')
        where id = v_old;
        return p_id;
      end if;
      raise exception 'Salaries were worked out with this already. Choose a later month for the new rate.' using errcode = '23514', detail = 'used';
    end if;
    -- Drafts are worked out again; nothing else points to it.
    perform set_config('corex.payroll_workflow', 'on', true);
    update {{schema}}.payslip_lines set version_id = null where version_id = v_old;
    perform set_config('corex.payroll_workflow', '', true);
    delete from {{schema}}.pay_rule_versions where id = v_old;
  end if;
  insert into {{schema}}.pay_rule_versions (rule_id, valid_from, currency, steps, period, way, year_first_month, settle_last,
    employee_percent, employer_percent, ceiling_minor, counts_on, lowers_tax, due_day, source)
  values (p_id, v_from, p ->> 'currency', v_steps, coalesce(p ->> 'period', 'year'), coalesce(p ->> 'way', 'month'),
    coalesce((p ->> 'first_month')::int, 1), coalesce((p ->> 'settle')::boolean, false), coalesce((p ->> 'employee')::numeric, 0),
    coalesce((p ->> 'employer')::numeric, 0), (p ->> 'ceiling')::bigint, coalesce(p ->> 'counts_on', 'all'),
    coalesce((p ->> 'lowers_tax')::boolean, false), (p ->> 'due_day')::int, nullif(trim(coalesce(p ->> 'source', '')), ''));
  return p_id;
end;
$$;

create function {{schema}}.set_pay_rule_for(p_rule_id uuid, p_employee_id uuid, p_counts boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('payroll');
  if p_counts then
    delete from {{schema}}.pay_rule_exceptions where rule_id = p_rule_id and employee_id = p_employee_id;
  else
    insert into {{schema}}.pay_rule_exceptions (rule_id, employee_id) values (p_rule_id, p_employee_id) on conflict do nothing;
  end if;
end;
$$;

-- What somebody earned and paid before their first payslip here, in the tax year of `p_year_start`.
create function {{schema}}.save_pay_opening(p_rule_id uuid, p_employee_id uuid, p_year_start date, p_pay bigint, p_tax bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('payroll');
  if exists (select 1 from {{schema}}.payslip_lines l join {{schema}}.payslips s on s.id = l.payslip_id
    join {{schema}}.payroll_runs w on w.id = s.payroll_run_id
    where l.rule_id = p_rule_id and s.employee_id = p_employee_id and w.status <> 'draft'
      and w.period_month >= p_year_start and w.period_month < p_year_start + interval '1 year') then
    raise exception 'A payslip of this year is approved already, so this cannot change any more.' using errcode = '23514';
  end if;
  insert into {{schema}}.pay_openings as o (rule_id, employee_id, year_start, pay_minor, tax_minor)
  values (p_rule_id, p_employee_id, p_year_start, coalesce(p_pay, 0), coalesce(p_tax, 0))
  on conflict (rule_id, employee_id, year_start) do update set pay_minor = excluded.pay_minor, tax_minor = excluded.tax_minor;
end;
$$;

-- Internal: a month whose payroll can still change.
create function {{schema}}.hold_pay_month(p_month date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('payroll');
  perform 1 from {{schema}}.payroll_runs where period_month = p_month and status <> 'draft' for update;
  if found then
    raise exception 'Payroll for this month is already approved' using errcode = '23514';
  end if;
end;
$$;
-- `p`: {employee, month, kind, name, amount, taxable}. The same id twice is saved once.
create function {{schema}}.save_pay_change(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', (p ->> 'month')::date)::date;
begin
  perform {{schema}}.hold_pay_month(v_month);
  if p ->> 'kind' = 'base' then
    update {{schema}}.pay_changes set name = trim(p ->> 'name'), amount_minor = (p ->> 'amount')::bigint
    where employee_id = (p ->> 'employee')::uuid and month = v_month and kind = 'base' and id <> p_id;
    if found then
      return p_id;
    end if;
  end if;
  insert into {{schema}}.pay_changes (id, employee_id, month, kind, name, amount_minor, taxable)
  values (p_id, (p ->> 'employee')::uuid, v_month, p ->> 'kind', trim(p ->> 'name'), (p ->> 'amount')::bigint,
    coalesce((p ->> 'taxable')::boolean, true))
  on conflict (id) do nothing;
  return p_id;
end;
$$;
create function {{schema}}.drop_pay_change(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_month date;
begin
  select month into v_month from {{schema}}.pay_changes where id = p_id;
  perform {{schema}}.hold_pay_month(v_month);
  delete from {{schema}}.pay_changes where id = p_id;
end;
$$;

-- Working it out -------------------------------------------------------------------------------------------

-- Internal: the tax on a pay, step by step. The steps and the pay are of the same period.
create function {{schema}}.steps_tax(p_steps jsonb, p_pay numeric)
returns numeric language sql immutable set search_path = '' as $$
  select coalesce(sum((least(p_pay, coalesce(s.next, p_pay)) - s.f) * s.pc / 100), 0)
  from (select (x ->> 'from')::numeric as f, (x ->> 'percent')::numeric as pc,
      lead((x ->> 'from')::numeric) over (order by (x ->> 'from')::numeric) as next
    from jsonb_array_elements(p_steps) x) s
  where p_pay > s.f;
$$;

-- Internal: an amount in another currency at the rates of a payroll, rounded once. Both go through the main currency.
create function {{schema}}.pay_change_money(p_minor bigint, p_from text, p_to text, p_rates jsonb)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  v_main text := {{schema}}.main_currency();
  v_up numeric;
  v_down numeric;
  c text;
begin
  if p_from = p_to or p_minor = 0 then
    return p_minor;
  end if;
  foreach c in array array[p_from, p_to] loop
    if c <> v_main and p_rates -> c is null then
      raise exception 'Enter the exchange rate from % to %', c, v_main using errcode = 'P0001', detail = 'rate_missing';
    end if;
  end loop;
  v_up := abs(p_minor) * 10::numeric ^ {{schema}}.decimals_of(p_to);
  v_down := 10::numeric ^ {{schema}}.decimals_of(p_from);
  if p_from <> v_main then
    if (p_rates -> p_from ->> 'divides')::boolean then
      v_down := v_down * (p_rates -> p_from ->> 'rate')::numeric;
    else
      v_up := v_up * (p_rates -> p_from ->> 'rate')::numeric;
    end if;
  end if;
  if p_to <> v_main then
    if (p_rates -> p_to ->> 'divides')::boolean then
      v_up := v_up * (p_rates -> p_to ->> 'rate')::numeric;
    else
      v_down := v_down * (p_rates -> p_to ->> 'rate')::numeric;
    end if;
  end if;
  return sign(p_minor) * {{schema}}.check_minor({{schema}}.divide_rounded(v_up, v_down));
end;
$$;

-- Internal: the day of a payroll: the last day of its month, or today when that is still to come.
create function {{schema}}.payroll_day(p_month date)
returns date language sql stable security definer set search_path = '' as $$
  select least((p_month + interval '1 month')::date - 1, {{schema}}.business_today());
$$;

-- Internal: the rates of a payroll. What was entered by hand stays; the rest is the latest saved rate of its day.
create function {{schema}}.fill_payroll_rates(p_run_id uuid, p_new jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payroll_runs;
  v_main text := {{schema}}.main_currency();
  v_day date;
  v jsonb := '{}';
  c text;
  x record;
begin
  select * into r from {{schema}}.payroll_runs where id = p_run_id;
  v_day := {{schema}}.payroll_day(r.period_month);
  for c in
    select e.currency from {{schema}}.employees e where e.status = 'active'
    union select y.currency from {{schema}}.pay_rule_versions y join {{schema}}.pay_rules u on u.id = y.rule_id and u.active
    order by 1
  loop
    continue when c = v_main;
    if p_new -> c ->> 'rate' is not null then
      if (p_new -> c ->> 'rate')::numeric <= 0 then
        raise exception 'The exchange rate must be greater than zero' using errcode = '23514';
      end if;
      v := v || jsonb_build_object(c, jsonb_build_object('rate', (p_new -> c ->> 'rate')::numeric,
        'divides', coalesce((p_new -> c ->> 'divides')::boolean, false), 'day', v_day, 'source', 'hand'));
    elsif r.rates -> c ->> 'source' = 'hand' then
      v := v || jsonb_build_object(c, r.rates -> c);
    else
      select t.rate, t.from_currency = v_main as divides, t.date into x from {{schema}}.exchange_rates t
      where t.date <= v_day and ((t.from_currency = c and t.to_currency = v_main) or (t.from_currency = v_main and t.to_currency = c))
      order by t.date desc, t.created_at desc, t.id limit 1;
      if found then
        v := v || jsonb_build_object(c, jsonb_build_object('rate', x.rate, 'divides', x.divides, 'day', x.date, 'source', 'list'));
      end if;
    end if;
  end loop;
  perform set_config('corex.payroll_workflow', 'on', true);
  update {{schema}}.payroll_runs set rates = v where id = p_run_id;
  perform set_config('corex.payroll_workflow', '', true);
end;
$$;

-- Internal: one more line of a payslip.
create function {{schema}}.pay_line(p_slip uuid, p_kind text, p_name text, p_amount bigint, p_more jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into {{schema}}.payslip_lines (payslip_id, line_no, kind, name, amount_minor, component_id, rule_id, version_id, loan_id,
    handed_over, counted_minor, table_currency, table_pay_minor, table_extra_minor, table_tax_minor)
  select p_slip, (select count(*) + 1 from {{schema}}.payslip_lines l where l.payslip_id = p_slip), p_kind, p_name, p_amount,
    (p_more ->> 'component')::uuid, (p_more ->> 'rule')::uuid, (p_more ->> 'version')::uuid, (p_more ->> 'loan')::uuid,
    coalesce((p_more ->> 'handed_over')::boolean, false), (p_more ->> 'counted')::bigint, p_more ->> 'currency',
    (p_more ->> 'pay')::bigint, (p_more ->> 'extra')::bigint, (p_more ->> 'tax')::bigint;
$$;

-- Internal: (re)calculates the payslips of a draft from the salaries, rules and changes of that month. Whoever
-- worked in the month gets one. What was worked out on each line stays readable on it.
create or replace function {{schema}}.calculate_payslips(p_run_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payroll_runs;
  e {{schema}}.employees;
  c record;
  v record;
  o record;
  l {{schema}}.staff_loans;
  v_end date;
  v_slip uuid;
  v_slips uuid[] := '{}';
  v_amount bigint;
  v_base bigint;
  v_plus bigint;
  v_minus bigint;
  v_employer bigint;
  -- What counts for tax and for parts: of the month, and on top of it.
  v_tax_pay bigint;
  v_tax_extra bigint;
  v_part_pay bigint;
  v_part_extra bigint;
  v_top bigint;
  v_year date;
  v_months int;
  v_pay numeric;
  v_extra numeric;
  v_due numeric;
  v_tax bigint;
  v_note jsonb;
  v_last boolean;
begin
  select * into r from {{schema}}.payroll_runs where id = p_run_id;
  v_end := (r.period_month + interval '1 month')::date - 1;
  perform set_config('corex.payroll_workflow', 'on', true);
  delete from {{schema}}.payslip_lines x using {{schema}}.payslips s where s.id = x.payslip_id and s.payroll_run_id = p_run_id;
  for e in
    select * from {{schema}}.employees x
    where x.status = 'active' and x.start_date <= v_end and (x.end_date is null or x.end_date >= r.period_month)
    order by x.employee_number
  loop
    v_last := e.end_date is not null and e.end_date <= v_end;
    insert into {{schema}}.payslips as s (payroll_run_id, employee_id, gross_minor, total_allowances_minor, total_deductions_minor,
      net_minor, currency)
    values (p_run_id, e.id, 0, 0, 0, 0, e.currency)
    on conflict (payroll_run_id, employee_id) do update set currency = excluded.currency returning s.id into v_slip;
    v_slips := v_slips || v_slip;
    select x.name, x.amount_minor into c from {{schema}}.pay_changes x
    where x.employee_id = e.id and x.month = r.period_month and x.kind = 'base';
    v_base := case when found then c.amount_minor else e.base_salary_minor end;
    perform {{schema}}.pay_line(v_slip, 'base', case when found then c.name else 'Base salary' end, v_base);
    v_plus := 0;
    v_minus := 0;
    v_employer := 0;
    v_note := null;
    v_tax_pay := v_base;
    v_part_pay := v_base;
    v_tax_extra := 0;
    v_part_extra := 0;
    for c in
      select x.id, x.name, x.kind, x.taxable, x.in_shares, x.before_tax,
        case when x.calc = 'fixed' then round(coalesce(y.value, x.default_value))
          else round(v_base * coalesce(y.value, x.default_value) / 100) end::bigint as amount
      from {{schema}}.employee_components y join {{schema}}.pay_components x on x.id = y.pay_component_id
      where y.employee_id = e.id and x.active order by x.kind, x.name
    loop
      if c.kind = 'allowance' then
        perform {{schema}}.pay_line(v_slip, 'allowance', c.name, c.amount, jsonb_build_object('component', c.id));
        v_plus := v_plus + c.amount;
        v_tax_pay := v_tax_pay + case when c.taxable then c.amount else 0 end;
        v_part_pay := v_part_pay + case when c.in_shares then c.amount else 0 end;
      elsif c.before_tax then
        v_tax_pay := v_tax_pay - c.amount;
      end if;
    end loop;
    for c in
      select * from {{schema}}.pay_changes x where x.employee_id = e.id and x.month = r.period_month and x.kind = 'bonus'
      order by x.created_at, x.id
    loop
      perform {{schema}}.pay_line(v_slip, 'bonus', c.name, c.amount_minor);
      v_plus := v_plus + c.amount_minor;
      if c.taxable then
        v_tax_extra := v_tax_extra + c.amount_minor;
        v_part_extra := v_part_extra + c.amount_minor;
      end if;
    end loop;

    for v in
      select u.name, y.* from {{schema}}.pay_rules u
      join lateral (select * from {{schema}}.pay_rule_versions z where z.rule_id = u.id and z.valid_from <= r.period_month
        order by z.valid_from desc limit 1) y on true
      where u.active and not exists (select 1 from {{schema}}.pay_rule_exceptions n where n.rule_id = u.id and n.employee_id = e.id)
      -- Parts first: some of them come off before the tax.
      order by u.kind, u.name
    loop
      if v.steps is null then
        v_top := case when v.ceiling_minor is null then null
          else {{schema}}.pay_change_money(v.ceiling_minor, v.currency, e.currency, r.rates) end;
        v_pay := least(case when v.counts_on = 'basic' then v_base else v_part_pay end, v_top);
        v_extra := least(case when v.counts_on = 'basic' then v_base else v_part_pay + v_part_extra end, v_top);
        v_amount := round(v_extra * v.employee_percent / 100);
        if v_amount > 0 then
          perform {{schema}}.pay_line(v_slip, 'share', v.name, v_amount,
            jsonb_build_object('rule', v.rule_id, 'version', v.id, 'counted', v_extra::bigint));
          v_minus := v_minus + v_amount;
          if v.lowers_tax then
            v_tax_pay := v_tax_pay - round(v_pay * v.employee_percent / 100);
            v_tax_extra := v_tax_extra - (v_amount - round(v_pay * v.employee_percent / 100));
          end if;
        end if;
        v_amount := round(v_extra * v.employer_percent / 100);
        if v_amount > 0 then
          perform {{schema}}.pay_line(v_slip, 'employer', v.name, v_amount,
            jsonb_build_object('rule', v.rule_id, 'version', v.id, 'counted', v_extra::bigint));
          v_employer := v_employer + v_amount;
        end if;
        continue;
      end if;

      -- A tax with steps, in the currency of the steps (FIN-97).
      v_pay := {{schema}}.pay_change_money(greatest(v_tax_pay, 0), e.currency, v.currency, r.rates);
      v_extra := {{schema}}.pay_change_money(greatest(v_tax_extra, 0), e.currency, v.currency, r.rates);
      if v.period = 'month' then
        v_tax := round({{schema}}.steps_tax(v.steps, v_pay + v_extra));
      else
        v_year := make_date(extract(year from r.period_month)::int
          - case when extract(month from r.period_month) < v.year_first_month then 1 else 0 end, v.year_first_month, 1);
        v_months := ((extract(year from r.period_month) - extract(year from v_year)) * 12
          + extract(month from r.period_month) - extract(month from v_year))::int + 1;
        select coalesce(sum(x.table_pay_minor), 0) + coalesce(max(n.pay_minor), 0) as pay, coalesce(sum(x.table_extra_minor), 0) as extra,
          coalesce(sum(x.table_tax_minor), 0) + coalesce(max(n.tax_minor), 0) as tax into o
        from (select 1) z
        left join {{schema}}.pay_openings n on n.rule_id = v.rule_id and n.employee_id = e.id and n.year_start = v_year
        left join (
          select y.table_pay_minor, y.table_extra_minor, y.table_tax_minor
          from {{schema}}.payslip_lines y join {{schema}}.payslips s on s.id = y.payslip_id
          join {{schema}}.payroll_runs w on w.id = s.payroll_run_id
          where y.rule_id = v.rule_id and y.kind = 'tax' and y.table_currency = v.currency and s.employee_id = e.id
            and w.status <> 'draft' and w.period_month >= v_year and w.period_month < r.period_month
        ) x on true;
        if v.way = 'month' then
          -- A bonus is the tax on a year with it, less the tax on a year without it.
          v_tax := round({{schema}}.steps_tax(v.steps, v_pay * 12) / 12
            + {{schema}}.steps_tax(v.steps, v_pay * 12 + v_extra) - {{schema}}.steps_tax(v.steps, v_pay * 12));
        else
          v_due := (o.pay + v_pay) * 12 / v_months;
          v_tax := round({{schema}}.steps_tax(v.steps, v_due) * v_months / 12
            + {{schema}}.steps_tax(v.steps, v_due + o.extra + v_extra) - {{schema}}.steps_tax(v.steps, v_due)) - o.tax;
        end if;
        if v_last then
          v_due := round({{schema}}.steps_tax(v.steps, o.pay + o.extra + v_pay + v_extra));
          if v.settle_last then
            v_tax := v_due - o.tax;
          end if;
          v_note := coalesce(v_note, '[]') || jsonb_build_object('rule', v.name, 'currency', v.currency,
            'pay', (o.pay + o.extra + v_pay + v_extra)::bigint, 'due', v_due::bigint, 'kept', (o.tax + v_tax)::bigint, 'settled', v.settle_last);
        end if;
      end if;
      v_amount := {{schema}}.pay_change_money(v_tax, v.currency, e.currency, r.rates);
      perform {{schema}}.pay_line(v_slip, 'tax', v.name, v_amount, jsonb_build_object('rule', v.rule_id, 'version', v.id,
        'counted', greatest(v_tax_pay, 0) + greatest(v_tax_extra, 0), 'currency', v.currency, 'pay', v_pay::bigint,
        'extra', v_extra::bigint, 'tax', v_tax));
      v_minus := v_minus + v_amount;
    end loop;

    for c in
      select x.id as component, x.name, x.handed_over, 1 as n, now() as at,
        case when x.calc = 'fixed' then round(coalesce(y.value, x.default_value))
          else round(v_base * coalesce(y.value, x.default_value) / 100) end::bigint as amount
      from {{schema}}.employee_components y join {{schema}}.pay_components x on x.id = y.pay_component_id
      where y.employee_id = e.id and x.active and x.kind = 'deduction'
      union all
      select null, x.name, false, 2, x.created_at, x.amount_minor from {{schema}}.pay_changes x
      where x.employee_id = e.id and x.month = r.period_month and x.kind = 'deduction'
      order by 4, 5, 2
    loop
      perform {{schema}}.pay_line(v_slip, 'deduction', c.name, c.amount,
        jsonb_build_object('component', c.component, 'handed_over', c.handed_over));
      v_minus := v_minus + c.amount;
    end loop;
    if v_base + v_plus - v_minus < 0 then
      raise exception 'Deductions for % % are more than their pay', e.first_name, e.last_name using errcode = '23514';
    end if;
    -- Advances come last, and never take more than what is left of the pay or of the advance.
    for l in
      select * from {{schema}}.staff_loans x where x.employee_id = e.id and x.status = 'open' and x.currency = e.currency
        and x.first_month <= r.period_month order by x.given_on, x.created_at, x.id
    loop
      v_amount := least(l.monthly_minor, l.amount_minor - l.back_minor, v_base + v_plus - v_minus);
      continue when v_amount <= 0;
      perform {{schema}}.pay_line(v_slip, 'loan', case l.kind when 'advance' then 'Advance paid back' else 'Loan paid back' end, v_amount,
        jsonb_build_object('loan', l.id));
      v_minus := v_minus + v_amount;
    end loop;
    update {{schema}}.payslips set gross_minor = v_base + v_plus, total_allowances_minor = v_plus, total_deductions_minor = v_minus,
      net_minor = v_base + v_plus - v_minus, employer_minor = v_employer, is_last = v_last, year_note = v_note,
      rates = coalesce((select jsonb_object_agg(x.key, x.value) from jsonb_each(r.rates) x where x.key = e.currency
        or x.key in (select y.table_currency from {{schema}}.payslip_lines y where y.payslip_id = v_slip and y.table_currency <> e.currency)), '{}')
    where id = v_slip;
  end loop;
  -- Who is not in this month any more. A payslip that a stopped payment run named stays, with nothing on it.
  update {{schema}}.payslips s set gross_minor = 0, total_allowances_minor = 0, total_deductions_minor = 0, net_minor = 0, employer_minor = 0,
    is_last = false, year_note = null, rates = '{}'
  where s.payroll_run_id = p_run_id and s.id <> all (v_slips);
  delete from {{schema}}.payslips s where s.payroll_run_id = p_run_id and s.id <> all (v_slips)
    and not exists (select 1 from {{schema}}.payment_run_lines x where x.payslip_id = s.id);
  perform set_config('corex.payroll_workflow', '', true);
  return cardinality(v_slips);
end;
$$;

-- What the page showed, in one short text: the approval counts for exactly that.
create function {{schema}}.payroll_print(p_run_id uuid)
returns text language sql stable security invoker set search_path = '' as $$
  select md5(coalesce(string_agg(s.employee_id || ':' || s.currency || ':' || l.kind || ':' || l.name || ':' || l.amount_minor, '|'
    order by s.employee_id, l.line_no), ''))
  from {{schema}}.payslips s join {{schema}}.payslip_lines l on l.payslip_id = s.id where s.payroll_run_id = p_run_id;
$$;

-- Creates or recalculates the draft for a month. `p_rates`: {"LRD": {"rate": 190, "divides": true}}, of the payroll day.
drop function {{schema}}.prepare_payroll_run(date);
create function {{schema}}.prepare_payroll_run(p_month date, p_rates jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  r {{schema}}.payroll_runs;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() then
    raise exception 'Only the Owner or Accountant can prepare payroll' using errcode = '42501';
  end if;
  insert into {{schema}}.payroll_runs (period_month) values (v_month) on conflict (period_month) do nothing;
  select * into r from {{schema}}.payroll_runs where period_month = v_month for update;
  if r.status <> 'draft' then
    raise exception 'Payroll for this month is already approved' using errcode = '23514';
  end if;
  perform {{schema}}.fill_payroll_rates(r.id, coalesce(p_rates, '{}'));
  perform {{schema}}.calculate_payslips(r.id);
  return r.id;
end;
$$;

-- Approving: the cost and the debts go into the books --------------------------------------------------------

-- Internal: a line of the ledger; an amount below zero stands on the other side, and nothing for zero.
create function {{schema}}.pay_side(p_line jsonb, p_side text, p_minor bigint)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_minor = 0 then '[]'::jsonb else jsonb_build_array(p_line || jsonb_build_object(
    case when (p_minor > 0) = (p_side = 'debit') then 'debit' else 'credit' end, abs(p_minor))) end;
$$;

-- Internal: the rate of a currency in a payroll.
create function {{schema}}.pay_rate(p_rates jsonb, p_currency text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if p_currency = {{schema}}.main_currency() then
    return '{"rate": 1, "divides": false}';
  end if;
  if p_rates -> p_currency is null then
    raise exception 'Enter the exchange rate from % to %', p_currency, {{schema}}.main_currency() using errcode = 'P0001', detail = 'rate_missing';
  end if;
  return jsonb_build_object('rate', p_rates -> p_currency -> 'rate', 'divides', p_rates -> p_currency -> 'divides');
end;
$$;

-- Internal: what this payroll owes, and its entry in the books.
create function {{schema}}.book_payroll(p_run {{schema}}.payroll_runs, p_day date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c record;
  l record;
  v_rate jsonb;
  v_lines jsonb := '[]';
  v_worth bigint;
  v_loans bigint;
  v_base bigint;
  v_entry uuid;
begin
  insert into {{schema}}.payroll_dues (run_id, kind, name, account_id, currency, rate, rate_divides, people, employee_minor, amount_minor)
  select p_run.id, 'net', 'Salaries', {{schema}}.account_for('salaries_due'), s.currency, (r.v ->> 'rate')::numeric, (r.v ->> 'divides')::boolean,
    count(*), sum(s.net_minor), sum(s.net_minor)
  from {{schema}}.payslips s cross join lateral (select {{schema}}.pay_rate(p_run.rates, s.currency) as v) r
  where s.payroll_run_id = p_run.id and s.net_minor > 0 group by s.currency, r.v;
  insert into {{schema}}.payroll_dues (run_id, kind, rule_id, name, authority, account_id, currency, rate, rate_divides, people,
    employee_minor, employer_minor, amount_minor, due_on)
  select p_run.id, 'rule', u.id, u.name, u.authority, {{schema}}.account_for(u.owed_key), s.currency, (r.v ->> 'rate')::numeric,
    (r.v ->> 'divides')::boolean, count(distinct s.id), sum(x.amount_minor) filter (where x.kind <> 'employer'),
    coalesce(sum(x.amount_minor) filter (where x.kind = 'employer'), 0), sum(x.amount_minor),
    -- "least" passes over an empty day, so a rule without one is asked for first.
    case when max(v.due_day) is not null then
      least((p_run.period_month + interval '1 month')::date + max(v.due_day) - 1, (p_run.period_month + interval '2 months')::date - 1) end
  from (select y.payslip_id, y.rule_id, y.version_id, y.kind, y.amount_minor from {{schema}}.payslip_lines y where y.rule_id is not null
    -- So that both sides are never empty.
    union all select y.payslip_id, y.rule_id, y.version_id, 'share', 0 from {{schema}}.payslip_lines y where y.rule_id is not null) x
  join {{schema}}.payslips s on s.id = x.payslip_id
  join {{schema}}.pay_rules u on u.id = x.rule_id
  join {{schema}}.pay_rule_versions v on v.id = x.version_id
  cross join lateral (select {{schema}}.pay_rate(p_run.rates, s.currency) as v) r
  where s.payroll_run_id = p_run.id group by u.id, s.currency, r.v having sum(x.amount_minor) <> 0;
  insert into {{schema}}.payroll_dues (run_id, kind, component_id, name, account_id, currency, rate, rate_divides, people, employee_minor, amount_minor)
  select p_run.id, 'component', x.component_id, max(x.name), {{schema}}.account_for('other_deductions_due'), s.currency, (r.v ->> 'rate')::numeric,
    (r.v ->> 'divides')::boolean, count(*), sum(x.amount_minor), sum(x.amount_minor)
  from {{schema}}.payslip_lines x join {{schema}}.payslips s on s.id = x.payslip_id
  cross join lateral (select {{schema}}.pay_rate(p_run.rates, s.currency) as v) r
  where s.payroll_run_id = p_run.id and x.kind = 'deduction' and x.handed_over and x.amount_minor > 0
  group by x.component_id, s.currency, r.v;

  for c in
    select s.currency, coalesce(sum(s.gross_minor), 0)::bigint as gross, coalesce(sum(s.employer_minor), 0)::bigint as employer,
      coalesce(sum((select sum(x.amount_minor) from {{schema}}.payslip_lines x where x.payslip_id = s.id and x.kind = 'loan')), 0)::bigint as loans,
      -- What the business keeps makes salaries cost less.
      coalesce(sum((select sum(x.amount_minor) from {{schema}}.payslip_lines x
        where x.payslip_id = s.id and x.kind = 'deduction' and not x.handed_over)), 0)::bigint as kept
    from {{schema}}.payslips s where s.payroll_run_id = p_run.id group by s.currency order by s.currency
  loop
    v_rate := {{schema}}.pay_rate(p_run.rates, c.currency) || jsonb_build_object('currency', c.currency);
    v_lines := v_lines
      || {{schema}}.pay_side(v_rate || '{"key": "salaries", "only_billed": true}', 'debit', c.gross - c.kept - c.loans)
      || {{schema}}.pay_side(v_rate || '{"key": "employer_social", "only_billed": true}', 'debit', c.employer);
    -- The money of an advance went out before, so on paid basis it counts now.
    if c.loans > 0 then
      v_loans := {{schema}}.convert_minor(c.loans, c.currency, {{schema}}.main_currency(), (v_rate ->> 'rate')::numeric, (v_rate ->> 'divides')::boolean);
      v_lines := v_lines || {{schema}}.pay_side(v_rate || jsonb_build_object('key', 'salaries', 'base', v_loans), 'debit', c.loans);
      v_worth := 0;
      for l in
        select o.*, sum(x.amount_minor)::bigint as taken from {{schema}}.payslip_lines x
        join {{schema}}.payslips s on s.id = x.payslip_id join {{schema}}.staff_loans o on o.id = x.loan_id
        where s.payroll_run_id = p_run.id and x.kind = 'loan' and o.currency = c.currency group by o.id order by o.id
      loop
        v_base := {{schema}}.part_value(l.base_minor - l.back_base, l.taken, l.amount_minor - l.back_minor);
        v_worth := v_worth + v_base;
        insert into {{schema}}.staff_loan_steps (loan_id, run_id, day, amount_minor, base_minor) values (l.id, p_run.id, p_day, l.taken, v_base);
        update {{schema}}.staff_loans set back_minor = back_minor + l.taken, back_base = back_base + v_base,
          status = case when back_minor + l.taken = amount_minor then 'done' else 'open' end where id = l.id;
        v_lines := v_lines || {{schema}}.pay_side(jsonb_build_object('key', 'staff_loans', 'currency', c.currency, 'rate', l.rate,
          'divides', l.rate_divides, 'base', v_base, 'document', l.id), 'credit', l.taken);
      end loop;
      v_lines := v_lines || {{schema}}.pay_side('{"key": "exchange"}', 'credit', v_loans - v_worth);
    end if;
  end loop;
  select v_lines || coalesce(jsonb_agg(y.v), '[]') into v_lines
  from {{schema}}.payroll_dues d
  cross join lateral jsonb_array_elements({{schema}}.pay_side(jsonb_build_object('account', d.account_id, 'currency', d.currency, 'rate', d.rate,
    'divides', d.rate_divides, 'document', d.id), 'credit', d.amount_minor)) y (v)
  where d.run_id = p_run.id and d.status = 'open';
  if jsonb_array_length(v_lines) = 0 then
    return;
  end if;
  v_entry := {{schema}}.book(p_day, 'payroll', p_run.id, v_lines, 'Payroll ' || to_char(p_run.period_month, 'FMMonth YYYY'), 'normal',
    case p_run.booked_times when 0 then 'booking' else 'booking:' || p_run.booked_times + 1 end);
  update {{schema}}.payroll_dues d set entry_id = v_entry, base_minor = coalesce((select sum(j.base_credit_minor - j.base_debit_minor)
    from {{schema}}.journal_lines j where j.entry_id = v_entry and j.document_id = d.id), 0)
  where d.run_id = p_run.id and d.status = 'open';
end;
$$;

-- `p_print` is what the person saw (payroll_print). With other figures now, nothing is approved.
drop function {{schema}}.approve_payroll_run(uuid);
create function {{schema}}.approve_payroll_run(p_run_id uuid, p_print text default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payroll_runs;
  v_day date;
  v_count integer;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_owner() then
    raise exception 'Only the Owner can approve payroll' using errcode = '42501';
  end if;
  -- One after the other: a month counts on the months before it.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.payroll'));
  select * into r from {{schema}}.payroll_runs where id = p_run_id;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if r.period_month > {{schema}}.business_today() then
    raise exception 'This month has not started yet.' using errcode = '23514';
  end if;
  v_day := {{schema}}.payroll_day(r.period_month);
  if not {{schema}}.month_is_open(v_day) then
    v_day := {{schema}}.business_today();
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into r from {{schema}}.payroll_runs where id = p_run_id for update;
  if r.status <> 'draft' then
    raise exception 'This payroll run is already approved' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.staff_loans l where l.status = 'open' order by l.id for update;
  perform {{schema}}.fill_payroll_rates(p_run_id, '{}');
  v_count := {{schema}}.calculate_payslips(p_run_id);
  if v_count = 0 then
    raise exception 'There are no active employees to pay' using errcode = '23514';
  end if;
  if p_print is not null and p_print is distinct from {{schema}}.payroll_print(p_run_id) then
    raise exception 'Something changed since you opened this payroll. Look at it again.' using errcode = '23514', detail = 'changed';
  end if;
  select * into r from {{schema}}.payroll_runs where id = p_run_id;
  perform {{schema}}.book_payroll(r, v_day);
  perform set_config('corex.payroll_workflow', 'on', true);
  update {{schema}}.payroll_runs set status = 'approved', approved_by = (select auth.uid()), approved_at = {{schema}}.clock(),
    booked_on = v_day, booked_times = booked_times + 1
  where id = p_run_id;
  perform set_config('corex.payroll_workflow', '', true);
  -- Nobody gets anything, so nothing waits to be paid.
  perform {{schema}}.finish_payroll(p_run_id);
  return v_count;
end;
$$;

-- Internal: a payroll is paid when nothing is owed to staff any more.
create function {{schema}}.finish_payroll(p_run_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.payroll_runs r where r.id = p_run_id and r.status = 'approved' and r.booked_on is not null)
    and not exists (select 1 from {{schema}}.payroll_dues d where d.run_id = p_run_id and d.kind = 'net' and d.status = 'open'
      and d.paid_minor < d.amount_minor) then
    perform set_config('corex.payroll_workflow', 'on', true);
    update {{schema}}.payroll_runs set status = 'paid', paid_at = {{schema}}.clock() where id = p_run_id;
    perform set_config('corex.payroll_workflow', '', true);
  end if;
end;
$$;

-- Takes an approved payroll back, to correct it. What was booked is booked back; nothing of it may be paid.
create function {{schema}}.reopen_payroll_run(p_run_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.payroll_runs;
  v_entry uuid;
begin
  perform {{schema}}.require_manager();
  perform {{schema}}.require_feature('payroll');
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.payroll'));
  select * into r from {{schema}}.payroll_runs where id = p_run_id;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if r.booked_on is not null then
    perform {{schema}}.hold_month(case when {{schema}}.month_is_open(r.booked_on) then r.booked_on else {{schema}}.business_today() end);
  end if;
  select * into r from {{schema}}.payroll_runs where id = p_run_id for update;
  perform 1 from {{schema}}.payroll_dues d where d.run_id = p_run_id and d.status = 'open' order by d.id for update;
  if r.status <> 'approved' or exists (select 1 from {{schema}}.payroll_dues d where d.run_id = p_run_id and d.status = 'open' and d.paid_minor <> 0)
    or exists (select 1 from {{schema}}.money_entries m where m.payroll_run_id = p_run_id and m.status = 'posted') then
    raise exception 'Something of this payroll is paid already. Cancel that payment first.' using errcode = '23514', detail = 'paid';
  end if;
  if exists (select 1 from {{schema}}.payment_run_lines l join {{schema}}.payslips s on s.id = l.payslip_id
    where s.payroll_run_id = p_run_id and l.state in ('held', 'paid')) then
    raise exception 'Salaries of this payroll are in a payment run. Stop that run first.' using errcode = '23514', detail = 'in_run';
  end if;
  perform set_config('corex.audit_reason', trim(p_reason), true);
  select d.entry_id into v_entry from {{schema}}.payroll_dues d where d.run_id = p_run_id and d.status = 'open' and d.entry_id is not null limit 1;
  if v_entry is null then
    select j.id into v_entry from {{schema}}.journal_entries j where j.source_kind = 'payroll' and j.source_id = p_run_id
      and j.purpose = case r.booked_times when 1 then 'booking' else 'booking:' || r.booked_times end;
  end if;
  if r.booked_on is not null and v_entry is not null then
    perform {{schema}}.book_reversal(v_entry, trim(p_reason));
  end if;
  update {{schema}}.staff_loans l set back_minor = l.back_minor - s.amount, back_base = l.back_base - s.base, status = 'open'
  from (select x.loan_id, sum(x.amount_minor)::bigint as amount, sum(x.base_minor)::bigint as base from {{schema}}.staff_loan_steps x
    where x.run_id = p_run_id and x.status = 'posted' group by x.loan_id) s where s.loan_id = l.id;
  update {{schema}}.staff_loan_steps set status = 'void' where run_id = p_run_id and status = 'posted';
  update {{schema}}.payroll_dues set status = 'void' where run_id = p_run_id and status = 'open';
  perform set_config('corex.payroll_workflow', 'on', true);
  update {{schema}}.payroll_runs set status = 'draft', approved_by = null, approved_at = null, booked_on = null where id = p_run_id;
  perform set_config('corex.payroll_workflow', '', true);
  perform set_config('corex.audit_reason', '', true);
end;
$$;

-- Paying staff ---------------------------------------------------------------------------------------------

-- Internal: books money that settles what a payroll owes: the debt goes down by the value it had, and the difference
-- to the money is a gain or a loss, as with a bill (FIN-17). `p_uses`: [{due, amount}].
create function {{schema}}.settle_dues(p_entry_id uuid, p_uses jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.money_entries;
  d {{schema}}.payroll_dues;
  u record;
  v_total numeric;
  v_open bigint;
  v_value bigint;
  v_share bigint;
  v_part bigint;
  v_gain bigint;
  v_lines jsonb := '[]';
  v_paid jsonb := '[]';
  v_entry uuid;
begin
  select * into e from {{schema}}.money_entries where id = p_entry_id;
  select sum(x.amount) into v_total from jsonb_to_recordset(p_uses) as x (due uuid, amount bigint);
  v_share := e.base_minor;
  v_gain := -e.base_minor;
  for u in
    select x.due, x.amount, row_number() over (order by x.due desc) as rest from jsonb_to_recordset(p_uses) as x (due uuid, amount bigint) order by x.due
  loop
    select * into d from {{schema}}.payroll_dues where id = u.due for update;
    v_open := d.amount_minor - d.paid_minor;
    -- More tax goes back to staff than was kept back: that comes off as a whole.
    if d.id is null or d.status <> 'open' or u.amount = 0 or (d.amount_minor < 0 and u.amount <> v_open) then
      raise exception 'This was changed. Look at the list again.' using errcode = '23514', detail = 'changed';
    end if;
    if d.amount_minor > 0 and (u.amount < 0 or u.amount > v_open) then
      raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
    end if;
    v_value := case when u.amount = v_open then d.base_minor - d.paid_base
      else round((d.base_minor - d.paid_base)::numeric * u.amount / v_open)::bigint end;
    -- The value of the money, shared out; the last one takes the rest.
    v_part := case when u.rest = 1 then v_share else round(e.base_minor::numeric * u.amount / v_total)::bigint end;
    v_share := v_share - v_part;
    v_gain := v_gain + v_value;
    v_lines := v_lines || {{schema}}.pay_side(jsonb_build_object('account', d.account_id, 'currency', d.currency, 'rate', d.rate,
      'divides', d.rate_divides, 'base', abs(v_value), 'document', d.id), 'debit', u.amount);
    v_paid := v_paid || jsonb_build_object('due', d.id, 'amount', u.amount, 'base', v_part, 'employee', d.employee_minor, 'whole', d.amount_minor);
    insert into {{schema}}.payroll_due_payments (entry_id, due_id, amount_minor, base_minor) values (p_entry_id, d.id, u.amount, v_value);
    update {{schema}}.payroll_dues set paid_minor = paid_minor + u.amount, paid_base = paid_base + v_value where id = d.id;
  end loop;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  select p_entry_id, 1, x.account_id, e.amount_minor, e.base_minor
  from {{schema}}.payroll_dues x join jsonb_to_recordset(p_uses) as y (due uuid, amount bigint) on y.due = x.id order by y.amount desc limit 1;
  v_lines := v_lines || jsonb_build_object('account', e.account_id, 'currency', e.currency, 'credit', e.amount_minor, 'rate', e.rate,
    'divides', e.rate_divides, 'base', e.base_minor) || {{schema}}.pay_side('{"key": "exchange", "only_billed": true}', 'credit', v_gain);
  v_entry := {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, 'normal', 'booking', e.happened_at, null, null, e.device_id, e.created_by);
  -- On paid basis the cost counts now: the part of the employees as salaries, the part of the employer as its own cost.
  insert into {{schema}}.paid_lines (entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor, base_credit_minor)
  select v_entry, row_number() over (order by x.due, x.key desc), e.entry_date, {{schema}}.account_for(x.key), x.due, x.amount,
    greatest(x.base, 0), greatest(-x.base, 0)
  from (
    select p.due, k.key, case k.key when 'salaries' then p.amount - w.employer else w.employer end as amount,
      case k.key when 'salaries' then p.base - w.employer_base else w.employer_base end as base
    from jsonb_to_recordset(v_paid) as p (due uuid, amount bigint, base bigint, employee bigint, whole bigint)
    cross join lateral (select round(p.amount::numeric * (p.whole - p.employee) / p.whole)::bigint as employer,
      round(p.base::numeric * (p.whole - p.employee) / p.whole)::bigint as employer_base) w
    cross join (values ('salaries'), ('employer_social')) k (key)
  ) x where x.amount <> 0 or x.base <> 0;
end;
$$;

-- Internal: money that went out for salaries of a payroll. One from before 0021 owes nothing yet, so the money is the cost.
create function {{schema}}.book_net_pay(p_entry_id uuid, p_category_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.money_entries;
  v_due uuid;
begin
  select * into e from {{schema}}.money_entries where id = p_entry_id;
  if (select r.booked_on is null from {{schema}}.payroll_runs r where r.id = e.payroll_run_id) then
    insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
    values (p_entry_id, 1, p_category_id, e.amount_minor, e.base_minor);
    perform {{schema}}.book_money(p_entry_id);
    return;
  end if;
  select d.id into v_due from {{schema}}.payroll_dues d
  where d.run_id = e.payroll_run_id and d.kind = 'net' and d.currency = e.currency and d.status = 'open';
  if v_due is null then
    raise exception 'This was changed. Look at the list again.' using errcode = '23514', detail = 'changed';
  end if;
  perform {{schema}}.settle_dues(p_entry_id, jsonb_build_array(jsonb_build_object('due', v_due, 'amount', e.amount_minor)));
end;
$$;

-- Pays what is still owed to staff, one payment for each currency, without names. `p_category_id` is only asked for
-- a payroll from before 0021, whose cost is booked when it is paid.
create or replace function {{schema}}.pay_payroll_run(
  p_run_id uuid, p_date date, p_category_id uuid, p_accounts jsonb, p_rates jsonb default '{}'::jsonb
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_run {{schema}}.payroll_runs%rowtype;
  v_total record;
  v_account {{schema}}.accounts;
  v_rate record;
  v_id uuid;
  v_count integer := 0;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_owner() then
    raise exception 'Only the Owner can mark payroll paid' using errcode = '42501';
  end if;
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(p_date);
  select * into v_run from {{schema}}.payroll_runs where id = p_run_id for update;
  if not found then
    raise exception 'Payroll run not found' using errcode = 'P0002';
  end if;
  if v_run.status <> 'approved' then
    raise exception 'Only an approved payroll run can be paid' using errcode = '23514';
  end if;
  if v_run.booked_on is null and not exists (select 1 from {{schema}}.chart_accounts where id = p_category_id and type = 'cost' and active) then
    raise exception 'Choose a cost category' using errcode = '23514';
  end if;
  for v_total in
    select s.currency, sum(s.net_minor)::bigint - coalesce((select sum(m.amount_minor) from {{schema}}.money_entries m
        where m.payroll_run_id = p_run_id and m.currency = s.currency and m.status = 'posted'), 0)::bigint as net,
      count(*) filter (where s.net_minor > 0) as people,
      bool_or(exists (select 1 from {{schema}}.payment_run_lines l where l.payslip_id = s.id and l.state in ('held', 'paid'))) as in_run
    from {{schema}}.payslips s where s.payroll_run_id = p_run_id group by s.currency order by s.currency
  loop
    if v_total.net <= 0 then
      continue;
    end if;
    if v_total.in_run then
      raise exception 'Salaries of this payroll are in a payment run. Pay the rest there too.' using errcode = '23514', detail = 'in_run';
    end if;
    select * into v_account from {{schema}}.accounts a
    where a.id = nullif(p_accounts ->> v_total.currency, '')::uuid and a.currency = v_total.currency;
    if not found then
      raise exception 'Choose a % account to pay from', v_total.currency using errcode = '23514';
    end if;
    v_account := {{schema}}.open_account(v_account.id);
    v_rate := {{schema}}.rate_on(v_total.currency, p_date,
      (p_rates -> v_total.currency ->> 'rate')::numeric, (p_rates -> v_total.currency ->> 'divides')::boolean);
    insert into {{schema}}.money_entries (
      id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
      base_minor, payroll_run_id, memo
    ) values (
      gen_random_uuid(), 'out', 'payroll', p_date, v_account.id, v_total.net, v_total.currency, v_rate.rate, v_rate.divides,
      {{schema}}.convert_minor(v_total.net, v_total.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides), p_run_id,
      'Payroll ' || to_char(v_run.period_month, 'FMMonth YYYY') || ' (' || v_total.people
        || case when v_total.people = 1 then ' payslip)' else ' payslips)' end
    ) returning id into v_id;
    perform {{schema}}.book_net_pay(v_id, p_category_id);
    v_count := v_count + 1;
  end loop;
  if v_run.booked_on is null then
    perform set_config('corex.payroll_workflow', 'on', true);
    update {{schema}}.payroll_runs set status = 'paid', paid_at = {{schema}}.clock() where id = p_run_id;
    perform set_config('corex.payroll_workflow', '', true);
  else
    perform {{schema}}.finish_payroll(p_run_id);
  end if;
  return v_count;
end;
$$;

-- Handing over to the tax office, social security and others ----------------------------------------------------

-- One payment for what one or more months owe. `p_uses`: [{due, amount}] in the currency of the debts; from an account
-- in another currency `p_amount_minor` says how much money went out. The same id twice is saved once.
create function {{schema}}.pay_payroll_dues(
  p_id uuid, p_uses jsonb, p_account_id uuid, p_amount_minor bigint, p_date date, p_reference text default null,
  p_rate numeric default null, p_rate_divides boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_uses, p_account_id, p_amount_minor, p_date)::text);
  v_old {{schema}}.money_entries;
  a {{schema}}.accounts;
  s record;
  v_rate record;
begin
  perform {{schema}}.require_office();
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(p_date);
  perform 1 from {{schema}}.payroll_dues d where d.id in (select (x ->> 'due')::uuid from jsonb_array_elements(p_uses) x) order by d.id for update;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if (select count(*) <> count(distinct x ->> 'due') from jsonb_array_elements(p_uses) x) then
    raise exception 'The same line is in the list twice' using errcode = '23514';
  end if;
  select count(*)::int as n, count(distinct d.currency)::int as currencies, min(d.currency) as currency, sum(x.amount)::bigint as total,
    bool_or(d.kind = 'net') as net, count(distinct d.name)::int as names, min(d.name) as name,
    string_agg(distinct to_char(r.period_month, 'YYYY-MM'), ', ') as months, min(r.period_month) as month
  into s
  from jsonb_to_recordset(p_uses) as x (due uuid, amount bigint)
  join {{schema}}.payroll_dues d on d.id = x.due join {{schema}}.payroll_runs r on r.id = d.run_id;
  if s.n = 0 or s.n <> jsonb_array_length(p_uses) or s.net then
    raise exception 'Choose what to pay' using errcode = '23514';
  end if;
  if s.currencies > 1 then
    raise exception 'Pay each currency on its own.' using errcode = '23514';
  end if;
  a := {{schema}}.open_account(p_account_id);
  if coalesce(p_amount_minor, 0) <= 0 or coalesce(s.total, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if a.currency = s.currency and p_amount_minor <> s.total then
    raise exception 'The parts do not make the whole amount.' using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(a.currency, p_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor, memo, reference, request
  ) values (
    p_id, 'out', 'payroll_due', p_date, p_account_id, p_amount_minor, a.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, a.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    left(case when s.names = 1 then s.name else 'Payroll deductions' end || ', '
      || case when position(',' in s.months) = 0 then to_char(s.month, 'FMMonth YYYY') else s.months end, 500),
    nullif(trim(coalesce(p_reference, '')), ''), v_request
  );
  perform {{schema}}.settle_dues(p_id, p_uses);
  return p_id;
end;
$$;

-- Advances and loans to staff --------------------------------------------------------------------------------

-- Gives an advance or a loan in the currency of the salary. `p`: {employee, kind, amount, account, day, monthly,
-- first_month, note, rate, divides}. The money list says no name.
create function {{schema}}.give_staff_loan(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(p::text);
  v_old text;
  e {{schema}}.employees;
  a {{schema}}.accounts;
  v_day date := (p ->> 'day')::date;
  v_amount bigint := (p ->> 'amount')::bigint;
  v_rate record;
  v_base bigint;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('payroll');
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(v_day);
  perform pg_advisory_xact_lock(hashtext('{{schema}}.loan:' || p_id));
  select request into v_old from {{schema}}.staff_loans where id = p_id;
  if found then
    if v_old <> v_request then
      raise exception 'This entry was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  select * into e from {{schema}}.employees where id = (p ->> 'employee')::uuid;
  if not found or e.status <> 'active' then
    raise exception 'Choose the employee' using errcode = '23514';
  end if;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if coalesce((p ->> 'monthly')::bigint, 0) not between 1 and v_amount then
    raise exception 'Enter how much each payslip takes, up to the whole amount.' using errcode = '23514', detail = 'monthly';
  end if;
  a := {{schema}}.open_account((p ->> 'account')::uuid);
  if a.currency <> e.currency then
    raise exception 'Choose a % account, the currency of the salary.', e.currency using errcode = '23514', detail = 'account';
  end if;
  v_rate := {{schema}}.rate_on(a.currency, v_day, (p ->> 'rate')::numeric, (p ->> 'divides')::boolean);
  v_base := {{schema}}.convert_minor(v_amount, a.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides);
  insert into {{schema}}.staff_loans (id, employee_id, kind, given_on, currency, amount_minor, base_minor, rate, rate_divides, monthly_minor, first_month, note, request)
  values (p_id, e.id, p ->> 'kind', v_day, a.currency, v_amount, v_base, v_rate.rate, v_rate.divides, (p ->> 'monthly')::bigint,
    date_trunc('month', coalesce((p ->> 'first_month')::date, v_day))::date, nullif(trim(coalesce(p ->> 'note', '')), ''), v_request);
  perform {{schema}}.loan_money(p_id, p_id, 'out', a, v_amount, v_base, v_day, v_rate.rate, v_rate.divides, v_base, p ->> 'kind');
  return p_id;
end;
$$;

-- Internal: the money of a loan, given or brought back. `p_worth` is what that part of the loan is worth in the books.
create function {{schema}}.loan_money(p_id uuid, p_loan_id uuid, p_kind text, p_account {{schema}}.accounts, p_amount bigint, p_base bigint, p_day date,
  p_rate numeric, p_divides boolean, p_worth bigint, p_what text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_memo text := case p_what when 'advance' then 'Salary advance' else 'Loan to staff' end || case p_kind when 'in' then ', paid back' else '' end;
  v_money text := case p_kind when 'in' then 'debit' else 'credit' end;
  e {{schema}}.money_entries;
begin
  insert into {{schema}}.money_entries (id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor, memo, request)
  values (p_id, p_kind, 'staff_loan', p_day, p_account.id, p_amount, p_account.currency, p_rate, p_divides, p_base, v_memo, 'loan:' || p_loan_id || ':' || p_amount)
  returning * into e;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  values (p_id, 1, {{schema}}.account_for('staff_loans'), p_amount, p_base);
  perform {{schema}}.book(p_day, 'money', p_id,
    {{schema}}.pay_side(jsonb_build_object('account', p_account.id, 'currency', p_account.currency, 'rate', p_rate, 'divides', p_divides, 'base', p_base), v_money, p_amount)
    || {{schema}}.pay_side(jsonb_build_object('key', 'staff_loans', 'currency', p_account.currency, 'rate', p_rate, 'divides', p_divides, 'base', p_worth,
      'document', p_loan_id), v_money, -p_amount)
    || {{schema}}.pay_side('{"key": "exchange"}', v_money, p_worth - p_base),
    v_memo, 'normal', 'booking', e.happened_at, null, null, e.device_id, e.created_by);
end;
$$;

-- Somebody brings money back themselves.
create function {{schema}}.take_loan_back(p_id uuid, p_loan_id uuid, p_amount_minor bigint, p_account_id uuid, p_date date,
  p_rate numeric default null, p_rate_divides boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.staff_loans;
  v_old text;
  a {{schema}}.accounts;
  v_rate record;
  v_worth bigint;
begin
  perform {{schema}}.require_office();
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(p_date);
  select * into l from {{schema}}.staff_loans where id = p_loan_id for update;
  if not found then
    raise exception 'Advance not found' using errcode = 'P0002';
  end if;
  select request into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old is distinct from 'loan:' || p_loan_id || ':' || p_amount_minor then
      raise exception 'This entry was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if l.status <> 'open' or p_amount_minor > l.amount_minor - l.back_minor then
    raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
  end if;
  a := {{schema}}.open_account(p_account_id, true);
  if a.currency <> l.currency then
    raise exception 'Choose a % account.', l.currency using errcode = '23514', detail = 'account';
  end if;
  v_rate := {{schema}}.rate_on(a.currency, p_date, p_rate, p_rate_divides);
  v_worth := {{schema}}.part_value(l.base_minor - l.back_base, p_amount_minor, l.amount_minor - l.back_minor);
  perform {{schema}}.loan_money(p_id, l.id, 'in', a, p_amount_minor,
    {{schema}}.convert_minor(p_amount_minor, a.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides), p_date, v_rate.rate, v_rate.divides, v_worth, l.kind);
  insert into {{schema}}.staff_loan_steps (loan_id, entry_id, day, amount_minor, base_minor) values (l.id, p_id, p_date, p_amount_minor, v_worth);
  update {{schema}}.staff_loans set back_minor = back_minor + p_amount_minor, back_base = back_base + v_worth,
    status = case when back_minor + p_amount_minor = amount_minor then 'done' else 'open' end where id = l.id;
  return p_id;
end;
$$;

create function {{schema}}.change_staff_loan(p_id uuid, p_monthly bigint, p_first_month date)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('payroll');
  if coalesce(p_monthly, 0) <= 0 or exists (select 1 from {{schema}}.staff_loans where id = p_id and p_monthly > amount_minor) then
    raise exception 'Enter how much each payslip takes, up to the whole amount.' using errcode = '23514', detail = 'monthly';
  end if;
  update {{schema}}.staff_loans set monthly_minor = p_monthly, first_month = date_trunc('month', p_first_month)::date where id = p_id and status = 'open';
  if not found then
    raise exception 'Nothing is open on this advance any more.' using errcode = '23514';
  end if;
end;
$$;

-- A payment that is cancelled: what it settled is open again.
create function {{schema}}.payroll_money_cancelled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.for_kind = 'staff_loan' and new.kind = 'out' then
    update {{schema}}.staff_loans set status = 'void' where id = new.id and back_minor = 0;
    if not found then
      raise exception 'Some of it was paid back already, so it cannot be cancelled.' using errcode = '23514';
    end if;
  elsif new.for_kind = 'staff_loan' then
    update {{schema}}.staff_loans l set back_minor = l.back_minor - s.amount_minor, back_base = l.back_base - s.base_minor, status = 'open'
    from {{schema}}.staff_loan_steps s where s.entry_id = new.id and s.status = 'posted' and l.id = s.loan_id;
    update {{schema}}.staff_loan_steps set status = 'void' where entry_id = new.id;
  else
    update {{schema}}.payroll_dues d set paid_minor = d.paid_minor - p.amount_minor, paid_base = d.paid_base - p.base_minor
    from {{schema}}.payroll_due_payments p where p.entry_id = new.id and p.status = 'posted' and d.id = p.due_id;
    update {{schema}}.payroll_due_payments set status = 'void' where entry_id = new.id;
    if new.payroll_run_id is not null then
      perform set_config('corex.payroll_workflow', 'on', true);
      update {{schema}}.payroll_runs set status = 'approved', paid_at = null where id = new.payroll_run_id and status = 'paid';
      perform set_config('corex.payroll_workflow', '', true);
    end if;
  end if;
  return new;
end;
$$;
create trigger payroll_money_cancelled after update of status on {{schema}}.money_entries
  for each row when (new.status = 'void' and old.status <> 'void' and new.for_kind in ('payroll', 'payroll_due', 'staff_loan'))
  execute function {{schema}}.payroll_money_cancelled();

create or replace function {{schema}}.payroll_waits_in_run()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- A payroll in the books is paid when nothing is owed to staff any more (finish_payroll).
  if new.status = 'paid' and old.status = 'approved' and new.booked_on is null and exists (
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

-- Salaries whose currency was paid by hand are not offered to a payment run.
create or replace view {{schema}}.payable_salaries with (security_invoker = true) as
select p.id, p.payroll_run_id, w.period_month, p.employee_id, trim(e.first_name || ' ' || e.last_name) as name, p.currency, p.net_minor,
  exists (select 1 from {{schema}}.payee_details d where d.employee_id = p.employee_id and d.state = 'confirmed') as has_details,
  exists (select 1 from {{schema}}.payee_details d where d.employee_id = p.employee_id and d.state = 'waiting') as details_wait
from {{schema}}.payslips p join {{schema}}.payroll_runs w on w.id = p.payroll_run_id
join {{schema}}.employees e on e.id = p.employee_id
where w.status = 'approved' and p.net_minor > 0
  and (w.booked_on is null or exists (select 1 from {{schema}}.payroll_dues d where d.run_id = w.id and d.kind = 'net' and d.status = 'open'
    and d.currency = p.currency and d.amount_minor - d.paid_minor >= p.net_minor))
  and not exists (select 1 from {{schema}}.payment_run_lines l where l.payslip_id = p.id and l.state in ('held', 'paid'));

-- Reports ---------------------------------------------------------------------------------------------------

drop function {{schema}}.basis_difference(date, date);
create function {{schema}}.basis_difference(p_from date, p_to date)
returns table (
  billed bigint, paid bigint, invoices_billed bigint, invoices_paid bigint, bills_billed bigint, bills_paid bigint,
  rates bigint, salaries_billed bigint, salaries_paid bigint
)
language sql stable security invoker set search_path = '' as $$
  with only_billed as (
    select case when e.source_kind in ('sales_invoice', 'credit_note') then 'invoice'
        when e.source_kind in ('bill', 'supplier_note') then 'bill' when e.source_kind = 'payroll' then 'salary' else 'rates' end as what,
      sum(l.base_credit_minor - l.base_debit_minor)::bigint as amount
    from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
    join {{schema}}.journal_entries e on e.id = l.entry_id
    where l.only_billed and l.entry_date between p_from and p_to group by 1
  ),
  paid as (
    select case when exists (select 1 from {{schema}}.sales_lines s where s.id = p.source_line_id) then 'invoice'
        when exists (select 1 from {{schema}}.payroll_dues d where d.id = p.source_line_id) then 'salary' else 'bill' end as what,
      sum(p.base_credit_minor - p.base_debit_minor)::bigint as amount
    from {{schema}}.paid_lines p
    join {{schema}}.chart_accounts c on c.id = p.account_id and c.type in ('income', 'cost')
    where p.entry_date between p_from and p_to group by 1
  ),
  profit as (
    select b.basis, coalesce(sum(case c.type when 'income' then x.amount else -x.amount end), 0)::bigint as amount
    from (values ('billed'), ('paid')) b (basis)
    left join lateral {{schema}}.profit_and_loss(p_from, p_to, b.basis) x on true
    left join {{schema}}.chart_accounts c on c.id = x.account_id
    group by b.basis
  )
  select (select p.amount from profit p where p.basis = 'billed'), (select p.amount from profit p where p.basis = 'paid'),
    coalesce((select o.amount from only_billed o where o.what = 'invoice'), 0),
    coalesce((select p.amount from paid p where p.what = 'invoice'), 0),
    coalesce((select -o.amount from only_billed o where o.what = 'bill'), 0),
    coalesce((select -p.amount from paid p where p.what = 'bill'), 0),
    coalesce((select o.amount from only_billed o where o.what = 'rates'), 0),
    coalesce((select -o.amount from only_billed o where o.what = 'salary'), 0),
    coalesce((select -p.amount from paid p where p.what = 'salary'), 0);
$$;

-- Payment runs: a payroll that is in the books asks for no category.
create or replace function {{schema}}.prepare_payment_run(p_id uuid, p jsonb, p_revision int default null)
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
  -- A payroll in the books has its cost already; an older one gets it when it is paid.
  if exists (select 1 from jsonb_array_elements(v_uses) x join {{schema}}.payslips s on s.id = (x ->> 'payslip')::uuid
    join {{schema}}.payroll_runs w on w.id = s.payroll_run_id where w.booked_on is null) then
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

create or replace function {{schema}}.fill_run(p_run {{schema}}.payment_runs, p_uses jsonb)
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
    select x.payslip, p.currency, p.net_minor, w.status, trim(e.first_name || ' ' || e.last_name) as name, r.number as run,
      w.booked_on is not null as booked, (select d.amount_minor - d.paid_minor from {{schema}}.payroll_dues d
        where d.run_id = w.id and d.kind = 'net' and d.status = 'open' and d.currency = p.currency) as owed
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
    if u.booked and coalesce(u.owed, 0) < u.net_minor then
      raise exception 'The salary of % is paid already.', u.name using errcode = '23514';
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

create or replace function {{schema}}.settle_payment_run(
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
      perform 1 from {{schema}}.payroll_runs where id = g.payroll_run_id for update;
      v_entry := gen_random_uuid();
      insert into {{schema}}.money_entries (
        id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor, payroll_run_id, memo
      ) values (
        v_entry, 'out', 'payroll', p_date, a.id, g.net, r.currency, v_rate.rate, v_rate.divides,
        {{schema}}.convert_minor(g.net, r.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides), g.payroll_run_id,
        'Payroll ' || to_char(g.period_month, 'FMMonth YYYY') || ' (' || g.people
          || case when g.people = 1 then ' payslip' else ' payslips' end || ', payment run ' || r.number || ')'
      );
      perform {{schema}}.book_net_pay(v_entry, r.category_id);
      update {{schema}}.payment_run_items x set state = 'paid', paid_minor = x.amount_minor, settled_on = p_date, entry_id = v_entry
      where x.id = any (g.items);
      perform {{schema}}.finish_payroll(g.payroll_run_id);
      if (select w.booked_on is null from {{schema}}.payroll_runs w where w.id = g.payroll_run_id) and not exists (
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

-- A device without internet has the books too: 1 is an invoice, 2 a payroll, 0 a bill.
create or replace function {{schema}}.books_since(p_secret text, p_after bigint, p_limit int default 5000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  v jsonb;
  v_ids uuid[];
  v_from date;
  v_to date;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  d := {{schema}}.device_with(p_secret);
  update {{schema}}.devices set seen_at = {{schema}}.clock() where id = d.id;
  select array_agg(x.id), min(x.entry_date), max(x.entry_date) into v_ids, v_from, v_to from (
    select e.id, e.entry_date from {{schema}}.journal_entries e where e.entry_no > p_after
    order by e.entry_no limit least(greatest(p_limit, 1), 10000)
  ) x;
  with accounts as (
    select c.*, row_number() over (order by c.code, c.id) - 1 as n from {{schema}}.chart_accounts c
  ),
  rates as (
    select r.id, r.percent, coalesce((select n.name from {{schema}}.tax_rates n where n.tax_id = r.tax_id
        and n.valid_from <= r.valid_from and n.name is not null order by n.valid_from desc limit 1), t.name) as name,
      row_number() over (order by r.id) - 1 as n
    from {{schema}}.tax_rates r join {{schema}}.taxes t on t.id = r.tax_id
  ),
  lines as (
    select l.entry_id, jsonb_agg(
      jsonb_build_array(a.n, l.base_debit_minor - l.base_credit_minor, case when l.only_billed then 1 else 0 end)
        || case when l.currency <> b.main_currency or l.contact_id is not null or l.document_id is not null or l.memo is not null
          then jsonb_build_array(case when l.currency <> b.main_currency then l.debit_minor - l.credit_minor end,
            nullif(l.currency, b.main_currency)) else '[]' end
        || case when l.contact_id is not null or l.document_id is not null or l.memo is not null
          then jsonb_build_array(l.document_id, l.contact_id) else '[]' end
        || case when l.memo is not null then jsonb_build_array(l.memo) else '[]' end
      order by l.line_no) as list
    from {{schema}}.journal_lines l
    join accounts a on a.id = l.account_id
    cross join {{schema}}.business b
    where l.entry_id = any (v_ids)
    group by l.entry_id
  ),
  paid as (
    select l.entry_id, jsonb_agg(jsonb_build_array(a.n, l.base_debit_minor - l.base_credit_minor,
      case when s.id is not null then 1 when exists (select 1 from {{schema}}.payroll_dues q where q.id = l.source_line_id) then 2
        else 0 end) order by l.line_no) as list
    from {{schema}}.paid_lines l
    join accounts a on a.id = l.account_id
    left join {{schema}}.sales_lines s on s.id = l.source_line_id
    where l.entry_id = any (v_ids)
    group by l.entry_id
  ),
  cash as (
    select l.entry_id, jsonb_agg(jsonb_build_array(l.part, a.n, l.amount) order by l.part, a.n, l.amount) as list
    from {{schema}}.cash_lines(v_from, v_to) l join accounts a on a.id = l.account_id
    where l.entry_id = any (v_ids) group by l.entry_id
  ),
  sold as (
    select l.entry_id, b.basis, jsonb_agg(jsonb_build_array(l.contact_id, l.item_id, l.quantity, l.amount)
      order by l.contact_id, l.item_id, l.amount) as list
    from (values ('billed'), ('paid')) b (basis)
    cross join lateral {{schema}}.sales_parts(v_from, v_to, b.basis) l
    where l.entry_id = any (v_ids) group by l.entry_id, b.basis
  ),
  tax as (
    select l.entry_id, jsonb_agg(jsonb_build_array(l.side, r.n, case when l.source = 'other' then 1 else 0 end,
      l.net_minor, l.tax_minor, l.cost_tax_minor) order by l.id) as list
    from {{schema}}.tax_lines l left join rates r on r.id = l.tax_rate_id
    where l.entry_id = any (v_ids) group by l.entry_id
  ),
  known as (
    select distinct l.document_id as id from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.key in ('customers', 'suppliers')
    where l.entry_id = any (v_ids) and l.document_id is not null
  ),
  docs as (
    select i.id, 'invoice' as kind, {{schema}}.invoice_number(i) as number, i.contact_id, null::text as name, i.issue_date,
      i.due_date, i.currency, i.total_minor, i.status
    from known k join {{schema}}.sales_invoices i on i.id = k.id
    union all
    select x.id, 'bill', {{schema}}.bill_name(x), x.contact_id, null, x.bill_date, x.due_date, x.currency, x.total_minor, x.status
    from known k join {{schema}}.bills x on x.id = k.id
    union all
    select s.id, 'shop', null, null, s.name, null, null, null, null, null from known k join {{schema}}.day_shops s on s.id = k.id
  )
  select jsonb_build_object(
    'last', (select coalesce(max(entry_no), 0) from {{schema}}.journal_entries),
    'business', (select jsonb_build_object('currency', b.main_currency, 'kind', b.kind, 'first_month', b.year_first_month,
      'basis', b.report_basis, 'start', b.books_start) from {{schema}}.business b),
    'accounts', (select jsonb_agg(jsonb_build_array(a.id, a.code, a.name, a.type, a.section, a.key, a.currency) order by a.n) from accounts a),
    'rates', coalesce((select jsonb_agg(jsonb_build_array(r.id, r.name, r.percent) order by r.n) from rates r), '[]'),
    'docs', coalesce((select jsonb_agg(jsonb_build_array(x.id, x.kind, x.number, x.contact_id, x.name, x.issue_date, x.due_date,
      x.currency, x.total_minor, x.status)) from docs x), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_array(e.entry_no, e.entry_date, e.kind, e.source_kind, e.memo, l.list)
        || case when m.more = '{}' then '[]' else jsonb_build_array(m.more) end order by e.entry_no)
      from {{schema}}.journal_entries e
      join lines l on l.entry_id = e.id
      left join paid p on p.entry_id = e.id
      left join cash c on c.entry_id = e.id
      left join sold s on s.entry_id = e.id and s.basis = 'billed'
      left join sold q on q.entry_id = e.id and q.basis = 'paid'
      left join tax t on t.entry_id = e.id
      left join {{schema}}.journal_entries o on o.id = e.corrects_id
      cross join lateral (select jsonb_strip_nulls(jsonb_build_object('p', p.list, 'c', c.list, 't', t.list, 'k', o.entry_no))
        -- Not stripped: a customer or a product that is not known is a null in the list.
        || case when s.list is null then '{}' else jsonb_build_object('s', s.list) end
        || case when q.list is not distinct from s.list then '{}' else jsonb_build_object('q', coalesce(q.list, '[]')) end as more) m
      where e.id = any (v_ids)), '[]')
  ) into v;
  return v;
end;
$$;

-- The signs in the menu, the package, the history --------------------------------------------------------------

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
    -- What was kept back and has to be handed over: late, and due within a week.
    'payroll_dues', (select jsonb_build_object('late', count(*) filter (where d.due_on < t.today),
        'late_base', coalesce(sum(d.base_minor - d.paid_base) filter (where d.due_on < t.today), 0),
        'soon', count(*) filter (where d.due_on between t.today and t.today + 7),
        'soon_base', coalesce(sum(d.base_minor - d.paid_base) filter (where d.due_on between t.today and t.today + 7), 0))
      from {{schema}}.payroll_dues d cross join (select {{schema}}.business_today() as today) t
      where d.status = 'open' and d.kind <> 'net' and d.paid_minor <> d.amount_minor),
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
  if not p_on and p_id = 'payroll' and exists (
    select 1 from {{schema}}.payroll_dues where status = 'open' and kind <> 'net' and paid_minor <> amount_minor) then
    raise exception 'Something was kept back from salaries and not handed over yet. Pay it first.' using errcode = '23514';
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
    when p_table in ('employees', 'employee_components', 'pay_components', 'payroll_runs', 'pay_rules', 'pay_rule_versions',
      'pay_rule_exceptions', 'pay_openings', 'pay_changes', 'staff_loans') then 'payroll'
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
    and ((table_name not in ('employees', 'employee_components', 'payslips', 'payslip_lines', 'pay_rule_exceptions', 'pay_openings',
          'pay_changes', 'staff_loans')
        and (table_name <> 'payee_details' or coalesce(after, before) ->> 'employee_id' is null))
      or (select {{schema}}.may_read_pay())));

-- Access ----------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['pay_rules', 'pay_rule_versions', 'pay_rule_exceptions', 'pay_openings', 'pay_changes', 'staff_loans',
    'staff_loan_steps', 'payroll_dues', 'payroll_due_payments'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    -- What belongs to one person is seen by those who see the payslips.
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.%I()))', t || '_read', t,
      case when t in ('pay_rules', 'pay_rule_versions', 'payroll_dues', 'payroll_due_payments') then 'can_read_books' else 'may_read_pay' end);
  end loop;
  foreach t in array array['staff_loans', 'staff_loan_steps', 'payroll_dues', 'payroll_due_payments', 'pay_rules'] loop
    execute format('create trigger %I before delete on {{schema}}.%I for each row execute function {{schema}}.never_delete()', t || '_kept', t);
  end loop;
  foreach f in array array['save_pay_rule(uuid, jsonb)', 'set_pay_rule_for(uuid, uuid, boolean)', 'save_pay_opening(uuid, uuid, date, bigint, bigint)',
    'save_pay_change(uuid, jsonb)', 'drop_pay_change(uuid)', 'prepare_payroll_run(date, jsonb)', 'payroll_print(uuid)',
    'approve_payroll_run(uuid, text)', 'reopen_payroll_run(uuid, text)',
    'pay_payroll_dues(uuid, jsonb, uuid, bigint, date, text, numeric, boolean)', 'give_staff_loan(uuid, jsonb)',
    'take_loan_back(uuid, uuid, bigint, uuid, date, numeric, boolean)', 'change_staff_loan(uuid, bigint, date)',
    'basis_difference(date, date)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
