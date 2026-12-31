-- Corex Finance, projects, branches and hours (docs/finance-plan.md, block F17; FIN-53, 57, 102 to 104).
-- Every line of income and cost can say which project and which branch or department it is for. It is a label:
-- the total is the same whatever is chosen, and it can be chosen again later while the months are open.
-- Hours are written down once, paid once and billed once.

-- What a line is for ----------------------------------------------------------------------------------------

-- A department can be a part of a branch. The figures of a branch hold those of its departments.
create table {{schema}}.branches (
  id uuid primary key,
  kind text not null check (kind in ('branch', 'department')),
  name text not null check (length(trim(name)) between 1 and 80),
  parent_id uuid references {{schema}}.branches (id),
  note text check (length(note) <= 500),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (parent_id is null or (kind = 'department' and parent_id <> id))
);
create unique index branches_name_idx on {{schema}}.branches (lower(trim(name)));
create index branches_parent_idx on {{schema}}.branches (parent_id) where parent_id is not null;

create table {{schema}}.projects (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  code text check (length(trim(code)) between 1 and 40),
  contact_id uuid references {{schema}}.counterparties (id),
  branch_id uuid references {{schema}}.branches (id),
  starts_on date,
  ends_on date,
  note text check (length(note) <= 1000),
  state text not null default 'open' check (state in ('open', 'done')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);
create unique index projects_name_idx on {{schema}}.projects (lower(trim(name)));
create unique index projects_code_idx on {{schema}}.projects (lower(trim(code))) where code is not null;
create index projects_contact_idx on {{schema}}.projects (contact_id) where contact_id is not null;
create index projects_branch_idx on {{schema}}.projects (branch_id) where branch_id is not null;
create index projects_state_idx on {{schema}}.projects (state, name);

-- The money side of a project. Staff choose a project from a list and do not see this.
create table {{schema}}.project_plans (
  project_id uuid primary key references {{schema}}.projects (id),
  -- What is expected, in the main currency.
  income_minor bigint check (income_minor between 0 and 9007199254740991),
  cost_minor bigint check (cost_minor between 0 and 9007199254740991),
  -- What the customer pays for an hour.
  hour_currency text references {{schema}}.currencies (code),
  hour_price_minor bigint check (hour_price_minor between 1 and 9007199254740991),
  check ((hour_currency is null) = (hour_price_minor is null))
);

-- A label that was chosen again: who, when, and what it was.
create table {{schema}}.place_changes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invoice', 'bill', 'money')),
  document_id uuid not null,
  project_id uuid references {{schema}}.projects (id),
  branch_id uuid references {{schema}}.branches (id),
  -- [{project, branch}]
  was jsonb not null,
  made_by uuid default auth.uid(),
  made_name text,
  made_at timestamptz not null default now()
);
create index place_changes_document_idx on {{schema}}.place_changes (document_id, made_at);

alter table {{schema}}.sales_lines
  add column project_id uuid references {{schema}}.projects (id),
  add column branch_id uuid references {{schema}}.branches (id);
alter table {{schema}}.bill_lines
  add column project_id uuid references {{schema}}.projects (id),
  add column branch_id uuid references {{schema}}.branches (id);
alter table {{schema}}.money_entry_parts
  add column project_id uuid references {{schema}}.projects (id),
  add column branch_id uuid references {{schema}}.branches (id);
create index sales_lines_project_idx on {{schema}}.sales_lines (project_id) where project_id is not null;
create index bill_lines_project_idx on {{schema}}.bill_lines (project_id) where project_id is not null;
-- The ledger has had both columns from the start, and nothing in them.
alter table {{schema}}.journal_lines
  add foreign key (project_id) references {{schema}}.projects (id),
  add foreign key (branch_id) references {{schema}}.branches (id);
alter table {{schema}}.paid_lines
  add foreign key (project_id) references {{schema}}.projects (id),
  add foreign key (branch_id) references {{schema}}.branches (id);
create index journal_lines_project_idx on {{schema}}.journal_lines (project_id, entry_date) where project_id is not null;
create index journal_lines_branch_idx on {{schema}}.journal_lines (branch_id, entry_date) where branch_id is not null;
create index paid_lines_project_idx on {{schema}}.paid_lines (project_id, entry_date) where project_id is not null;
create index paid_lines_branch_idx on {{schema}}.paid_lines (branch_id, entry_date) where branch_id is not null;

-- A shop that sends its days can belong to a branch.
alter table {{schema}}.day_shops add column branch_id uuid references {{schema}}.branches (id);

-- Who works where, and how somebody is paid.
alter table {{schema}}.employees
  add column branch_id uuid references {{schema}}.branches (id),
  -- With `hour` the salary is the pay for one hour, and the hours that were approved are paid.
  add column pay_by text not null default 'month' check (pay_by in ('month', 'hour')),
  -- The first day whose hours are paid. The days before it belong to a monthly salary.
  add column hourly_from date,
  -- For a monthly salary: the hours of a normal month. With it, the salary is shared over the projects somebody
  -- worked on; without it, it stays with their branch.
  add column month_hours numeric(6, 2) check (month_hours between 1 and 744),
  -- The person who signs in and writes down their own hours.
  add column user_id uuid unique,
  add constraint employees_hourly_check check (pay_by = 'month' or hourly_from is not null);
alter table {{schema}}.payslips
  add column minutes int check (minutes >= 0),
  add column hour_minor bigint;

-- Hours -----------------------------------------------------------------------------------------------------

create table {{schema}}.hours (
  id uuid primary key,
  employee_id uuid not null references {{schema}}.employees (id),
  worked_on date not null,
  minutes int not null check (minutes between 1 and 1440),
  project_id uuid references {{schema}}.projects (id),
  -- The customer of the project pays for them.
  billable boolean not null default false,
  note text check (length(note) <= 500),
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'sent_back')),
  answer text check (length(answer) <= 500),
  answered_by uuid,
  answered_name text,
  answered_at timestamptz,
  -- FIN-57: one place for the payslip and one for the invoice, so neither can hold the same hours twice.
  payslip_id uuid references {{schema}}.payslips (id),
  invoice_id uuid references {{schema}}.sales_invoices (id),
  -- How they were typed: somebody who changes them has seen these.
  request text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (not billable or project_id is not null),
  check (payslip_id is null or state = 'approved'),
  check (invoice_id is null or (state = 'approved' and billable))
);
create index hours_employee_idx on {{schema}}.hours (employee_id, worked_on);
create index hours_day_idx on {{schema}}.hours (worked_on desc, id);
create index hours_project_idx on {{schema}}.hours (project_id, worked_on) where project_id is not null;
create index hours_waiting_idx on {{schema}}.hours (worked_on, id) where state = 'waiting';
create index hours_payslip_idx on {{schema}}.hours (payslip_id) where payslip_id is not null;
create index hours_invoice_idx on {{schema}}.hours (invoice_id) where invoice_id is not null;

alter table {{schema}}.device_entries drop constraint device_entries_kind_check;
alter table {{schema}}.device_entries add constraint device_entries_kind_check
  check (kind in ('money', 'count', 'contact', 'quote', 'invoice', 'payment', 'bill', 'hours'));

create or replace function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null), ('paying', 'business', null), ('approvals', 'business', null), ('kept_tax', 'business', null),
    ('budgets', 'business', null), ('forecast', 'business', null), ('spreading', 'business', null),
    ('projects', 'business', null), ('branches', 'business', null), ('hours', 'business', null);
$$;
select {{schema}}.fill_features();

-- The label on a line ---------------------------------------------------------------------------------------

-- A new line of a document. A part that is not in use leaves no label, so what repeats goes on after a change
-- of package; a project that is finished takes nothing new.
create function {{schema}}.new_place()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  if new.project_id is not null and not {{schema}}.feature_on('projects') then
    new.project_id := null;
  end if;
  if new.branch_id is not null and not {{schema}}.feature_on('branches') then
    new.branch_id := null;
  end if;
  if new.project_id is not null then
    select p.name into v_name from {{schema}}.projects p where p.id = new.project_id and p.state = 'done';
    if found then
      raise exception 'The project "%" is finished. Choose another one, or open it again.', v_name
        using errcode = '23514', detail = 'project_done';
    end if;
  end if;
  return new;
end;
$$;
create trigger new_place before insert on {{schema}}.sales_lines for each row execute function {{schema}}.new_place();
create trigger new_place before insert on {{schema}}.bill_lines for each row execute function {{schema}}.new_place();
create trigger new_place before insert on {{schema}}.money_entry_parts for each row execute function {{schema}}.new_place();

-- In the ledger only income and costs have a label, whoever writes the line.
create function {{schema}}.ledger_place()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.project_id is not null or new.branch_id is not null)
    and not exists (select 1 from {{schema}}.chart_accounts c where c.id = new.account_id and c.type in ('income', 'cost')) then
    new.project_id := null;
    new.branch_id := null;
  end if;
  return new;
end;
$$;
create trigger ledger_place before insert on {{schema}}.journal_lines for each row execute function {{schema}}.ledger_place();

-- What is paid has the label of the line of the invoice or bill it pays.
create function {{schema}}.paid_place()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source_line_id is not null and new.project_id is null and new.branch_id is null then
    select x.project_id, x.branch_id into new.project_id, new.branch_id from (
      select l.project_id, l.branch_id from {{schema}}.sales_lines l where l.id = new.source_line_id
      union all select l.project_id, l.branch_id from {{schema}}.bill_lines l where l.id = new.source_line_id) x;
  end if;
  if new.tax_rate_id is not null then
    new.project_id := null;
    new.branch_id := null;
  end if;
  return new;
end;
$$;
create trigger paid_place before insert on {{schema}}.paid_lines for each row execute function {{schema}}.paid_place();

-- FIN-10 stays as it is for amounts, accounts, days and everything else. Only set_place() changes the label.
create function {{schema}}.only_the_place()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_setting('corex.new_place', true) = 'on'
    and to_jsonb(new) - array['project_id', 'branch_id'] = to_jsonb(old) - array['project_id', 'branch_id'] then
    return new;
  end if;
  raise exception 'What is booked never changes. Correct it with a new entry.' using errcode = '23514';
end;
$$;
drop trigger journal_lines_fixed on {{schema}}.journal_lines;
create trigger journal_lines_fixed before update or delete on {{schema}}.journal_lines
  for each row execute function {{schema}}.only_the_place();
drop trigger paid_lines_fixed on {{schema}}.paid_lines;
create trigger paid_lines_fixed before update or delete on {{schema}}.paid_lines
  for each row execute function {{schema}}.only_the_place();
drop trigger money_entry_parts_fixed on {{schema}}.money_entry_parts;
create trigger money_entry_parts_fixed before update or delete on {{schema}}.money_entry_parts
  for each row execute function {{schema}}.only_the_place();
create or replace function {{schema}}.sales_line_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_setting('corex.new_place', true) = 'on'
    and to_jsonb(new) - array['project_id', 'branch_id'] = to_jsonb(old) - array['project_id', 'branch_id'] then
    return new;
  end if;
  if exists (select 1 from {{schema}}.sales_invoices i
    where i.id = case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end
      and i.status <> 'draft') then
    raise exception 'An invoice that was sent does not change.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create or replace function {{schema}}.bill_line_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and current_setting('corex.new_place', true) = 'on'
    and to_jsonb(new) - array['project_id', 'branch_id'] = to_jsonb(old) - array['project_id', 'branch_id'] then
    return new;
  end if;
  if exists (select 1 from {{schema}}.bills b
    where b.id = case when tg_op = 'DELETE' then old.bill_id else new.bill_id end and b.status <> 'draft') then
    raise exception 'A bill that is in the books does not change.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Lines keep their label when a draft is worked out again without one, as when it is sent.
create or replace function {{schema}}.fill_sales_lines(p_id uuid, p_lines jsonb, p_date date, p_included boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_was jsonb;
begin
  select jsonb_object_agg(l.line_no, jsonb_build_object('project', l.project_id, 'branch', l.branch_id)) into v_was
  from {{schema}}.sales_lines l where l.invoice_id = p_id;
  delete from {{schema}}.sales_lines where invoice_id = p_id;
  insert into {{schema}}.sales_lines (
    invoice_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id,
    tax_rate_id, tax_name, tax_percent, amount_minor, tax_minor, account_id,
    project_id, branch_id
  )
  select p_id, l.* from (
    select x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id,
      x.tax_rate_id, x.tax_name, x.tax_percent, x.amount_minor, x.tax_minor, x.account_id,
      (case when y.l ? 'project' then y.l ->> 'project' else v_was -> x.line_no::text ->> 'project' end)::uuid,
      (case when y.l ? 'branch' then y.l ->> 'branch' else v_was -> x.line_no::text ->> 'branch' end)::uuid
    from {{schema}}.price_lines(p_lines, p_date, p_included) x
    join jsonb_array_elements(p_lines) with ordinality as y (l, n) on y.n = x.line_no
  ) l;
  update {{schema}}.sales_invoices set
    total_minor = {{schema}}.check_minor(coalesce((
      select sum(l.amount_minor + l.tax_minor) from {{schema}}.sales_lines l where l.invoice_id = p_id), 0)),
    tax_minor = coalesce((select sum(l.tax_minor) from {{schema}}.sales_lines l where l.invoice_id = p_id), 0)
  where id = p_id;
end;
$$;

create or replace function {{schema}}.fill_bill_lines(p_id uuid, p_lines jsonb, p_date date, p_included boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_was jsonb;
begin
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]' end) l
    where coalesce((l ->> 'claim')::numeric, 100) not between 0 and 100) then
    raise exception 'The part of a tax you may claim back is between 0 and 100 percent' using errcode = '23514';
  end if;
  select jsonb_object_agg(l.line_no, jsonb_build_object('project', l.project_id, 'branch', l.branch_id)) into v_was
  from {{schema}}.bill_lines l where l.bill_id = p_id;
  delete from {{schema}}.bill_lines where bill_id = p_id;
  insert into {{schema}}.bill_lines (
    bill_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id, tax_rate_id,
    tax_name, tax_percent, amount_minor, tax_minor, tax_typed, claim_percent, cost_tax_minor, account_id,
    project_id, branch_id
  )
  select p_id, x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id,
    x.tax_rate_id, x.tax_name, x.tax_percent, x.amount_minor, x.tax_minor, (l ->> 'tax_amount') is not null, c.claim,
    x.tax_minor - {{schema}}.divide_rounded(x.tax_minor * c.claim, 100)::bigint, x.account_id,
    (case when l ? 'project' then l ->> 'project' else v_was -> x.line_no::text ->> 'project' end)::uuid,
    (case when l ? 'branch' then l ->> 'branch' else v_was -> x.line_no::text ->> 'branch' end)::uuid
  from {{schema}}.price_lines(p_lines, p_date, p_included, true) x
  join jsonb_array_elements(p_lines) with ordinality as y (l, n) on y.n = x.line_no
  left join {{schema}}.taxes t on t.id = x.tax_id
  cross join lateral (select round(coalesce((l ->> 'claim')::numeric, t.claim_percent, 100), 2) as claim) c;
  update {{schema}}.bills set
    total_minor = {{schema}}.check_minor(coalesce((
      select sum(l.amount_minor + l.tax_minor) from {{schema}}.bill_lines l where l.bill_id = p_id), 0)),
    tax_minor = coalesce((select sum(l.tax_minor) from {{schema}}.bill_lines l where l.bill_id = p_id), 0)
  where id = p_id;
end;
$$;

-- Internal: as before, and one line for each label. The tax has none.
create or replace function {{schema}}.sides_of_sale(
  p_rows jsonb, p_side text, p_base bigint, p_currency text, p_rate numeric, p_rate_divides boolean, p_contact uuid
)
returns jsonb language sql stable security definer set search_path = '' as $$
  with grouped as materialized (
    select row_number() over (order by (r ->> 'tax_rate') is not null, min((r ->> 'n')::int)) as n,
      r ->> 'account' as account, r ->> 'tax_rate' as tax_rate,
      case when r ->> 'tax_rate' is null then r ->> 'project' end as project,
      case when r ->> 'tax_rate' is null then r ->> 'branch' end as branch, sum((r ->> 'amount')::bigint)::bigint as amount
    from jsonb_array_elements(p_rows) r
    group by 2, 3, 4, 5 having sum((r ->> 'amount')::bigint) > 0
  )
  select jsonb_agg(jsonb_build_object('account', g.account, 'currency', p_currency, p_side, g.amount,
    'rate', p_rate, 'divides', p_rate_divides, 'base', b.base, 'tax_rate', g.tax_rate, 'contact', p_contact,
    'project', g.project, 'branch', g.branch,
    'only_billed', g.tax_rate is null) order by g.n)
  from grouped g
  join unnest({{schema}}.split_minor(p_base, (select array_agg(x.amount::numeric order by x.n) from grouped x)))
    with ordinality as b (base, n) on b.n = g.n;
$$;

create or replace function {{schema}}.book_sales_invoice(p_id uuid, p_kind text default 'normal')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_rows jsonb;
begin
  select * into i from {{schema}}.sales_invoices where id = p_id;
  -- An invoice for nothing has nothing to book.
  if i.total_minor = 0 then
    return null;
  end if;
  select jsonb_agg(x.r) into v_rows from (
    select jsonb_build_object('account', l.account_id, 'amount', l.amount_minor, 'n', l.line_no,
      'project', l.project_id, 'branch', l.branch_id) as r
    from {{schema}}.sales_lines l where l.invoice_id = p_id
    union all
    select jsonb_build_object('account', {{schema}}.tax_account(false, i.tax_when), 'tax_rate', l.tax_rate_id,
      'amount', l.tax_minor, 'n', l.line_no)
    from {{schema}}.sales_lines l where l.invoice_id = p_id and l.tax_minor > 0
  ) x;
  return {{schema}}.book(i.issue_date, 'sales_invoice', i.id,
    jsonb_build_array(jsonb_build_object('key', 'customers', 'currency', i.currency,
      'debit', i.total_minor, 'rate', i.rate, 'divides', i.rate_divides, 'base', i.base_minor,
      'contact', i.contact_id, 'document', i.id))
      || {{schema}}.sides_of_sale(v_rows, 'credit', i.base_minor, i.currency, i.rate, i.rate_divides, i.contact_id),
    'Invoice ' || {{schema}}.invoice_number(i), p_kind, 'booking', i.happened_at, null, null, i.device_id, i.created_by);
end;
$$;

create or replace function {{schema}}.book_bill(
  p_id uuid, p_sure boolean default false, p_rate numeric default null, p_rate_divides boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b {{schema}}.bills;
  v_date date;
  v_rate record;
  v_lines jsonb;
  v_rows jsonb;
  v_twin uuid;
begin
  perform {{schema}}.require_buying();
  select coalesce(bill_date, {{schema}}.business_today()) into v_date from {{schema}}.bills where id = p_id;
  if not found then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if not {{schema}}.month_is_open(date_trunc('month', v_date)::date) then
    v_date := {{schema}}.business_today();
  end if;
  perform {{schema}}.hold_month(v_date);
  select * into b from {{schema}}.bills where id = p_id for update;
  if b.status = 'void' then
    raise exception 'This bill is cancelled.' using errcode = '23514';
  end if;
  if b.status <> 'draft' then
    return;
  end if;
  select jsonb_agg(jsonb_build_object('item', l.item_id, 'description', l.description, 'note', l.note,
    'quantity', l.quantity, 'price', l.unit_price_minor, 'discount', l.discount_percent, 'tax', l.tax_id,
    'tax_amount', case when l.tax_typed then l.tax_minor end, 'claim', l.claim_percent, 'account', l.account_id)
    order by l.line_no) into v_lines
  from {{schema}}.bill_lines l where l.bill_id = p_id;
  if v_lines is null then
    raise exception 'A bill needs at least one line' using errcode = '23514';
  end if;
  b.bill_date := coalesce(b.bill_date, v_date);
  if b.due_date < b.bill_date then
    raise exception 'The last day to pay is before the day of the bill.' using errcode = '23514';
  end if;
  perform {{schema}}.check_bill_number(p_id, b.contact_id, b.number);
  update {{schema}}.bills set bill_date = b.bill_date where id = p_id;
  perform {{schema}}.fill_bill_lines(p_id, v_lines, b.bill_date, b.tax_included);
  select * into b from {{schema}}.bills where id = p_id;
  if b.total_minor = 0 then
    raise exception 'A bill needs an amount' using errcode = '23514';
  end if;
  if not coalesce(p_sure, false) then
    v_twin := {{schema}}.similar_bill(p_id);
    if v_twin is not null then
      raise exception 'There is another bill of this supplier with the same amount and nearly the same day.'
        using errcode = '23505', detail = jsonb_build_object('similar', v_twin)::text;
    end if;
  end if;
  v_rate := {{schema}}.rate_on(b.currency, b.bill_date, p_rate, p_rate_divides);
  update {{schema}}.bills set
    booked_on = v_date, rate = v_rate.rate, rate_divides = v_rate.divides, status = 'booked',
    base_minor = {{schema}}.convert_minor(b.total_minor, b.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides)
  where id = p_id returning * into b;
  -- What it cost, and the tax that may be claimed back.
  select jsonb_agg(x.r) into v_rows from (
    select jsonb_build_object('account', l.account_id, 'amount', l.amount_minor + l.cost_tax_minor, 'n', l.line_no,
      'project', l.project_id, 'branch', l.branch_id) as r
    from {{schema}}.bill_lines l where l.bill_id = p_id
    union all
    select jsonb_build_object('account', {{schema}}.tax_account(true, b.tax_when), 'tax_rate', l.tax_rate_id,
      'amount', l.tax_minor - l.cost_tax_minor, 'n', l.line_no)
    from {{schema}}.bill_lines l where l.bill_id = p_id and l.tax_minor > l.cost_tax_minor
  ) x;
  perform {{schema}}.book(v_date, 'bill', p_id,
    jsonb_build_array(jsonb_build_object('key', 'suppliers', 'currency', b.currency, 'credit', b.total_minor,
      'rate', b.rate, 'divides', b.rate_divides, 'base', b.base_minor, 'contact', b.contact_id, 'document', p_id))
      || {{schema}}.sides_of_sale(v_rows, 'debit', b.base_minor, b.currency, b.rate, b.rate_divides, b.contact_id),
    'Bill ' || {{schema}}.bill_name(b), 'normal', 'booking', b.happened_at, null, null, b.device_id, b.created_by);
end;
$$;

create or replace function {{schema}}.credit_invoice(p_id uuid, p_invoice_id uuid, p_date date, p_reason text, p_lines jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_invoice_id, p_date, p_reason, p_lines)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  i {{schema}}.sales_invoices;
  k {{schema}}.credit_notes;
  l record;
  v_number bigint;
  v_n int := 0;
  v_shown bigint;
  v_part bigint;
  v_part_tax bigint;
  v_rows jsonb := '[]';
  v_sides jsonb := '[]';
  v_total bigint := 0;
  v_tax bigint := 0;
  v_open bigint;
  v_off bigint;
  v_rest bigint;
  v_off_value bigint := 0;
  v_rest_value bigint := 0;
  v_earlier bigint;
  v_earlier_base bigint;
  v_lines jsonb;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(v_date);
  select * into i from {{schema}}.sales_invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  select * into k from {{schema}}.credit_notes where id = p_id;
  if found then
    if k.request <> v_request then
      raise exception 'This credit note was already saved with other details.' using errcode = '23505';
    end if;
    return k.number;
  end if;
  if i.status in ('draft', 'void') then
    raise exception '%', case i.status when 'draft' then 'A draft can still be changed.'
      else 'This invoice is cancelled.' end using errcode = '23514';
  end if;
  if v_date < i.issue_date then
    raise exception 'The credit note is before the day of the invoice.' using errcode = '23514';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0
    or (select count(*) <> count(distinct x ->> 'line') from jsonb_array_elements(p_lines) x)
    or exists (select 1 from jsonb_array_elements(p_lines) x where not exists (
      select 1 from {{schema}}.sales_lines s where s.id = (x ->> 'line')::uuid and s.invoice_id = p_invoice_id)) then
    raise exception 'Choose what is credited' using errcode = '23514';
  end if;

  for l in
    select s.*, (x ->> 'quantity')::numeric as back, (x ->> 'amount')::bigint as asked, w.net as gone, w.tax as gone_tax, w.back as gone_back
    from jsonb_array_elements(p_lines) x
    join {{schema}}.sales_lines s on s.id = (x ->> 'line')::uuid
    cross join lateral (
      select coalesce(sum(n.amount_minor), 0)::bigint as net, coalesce(sum(n.tax_minor), 0)::bigint as tax,
        case when bool_or(n.quantity is null) then null else coalesce(sum(n.quantity), 0) end as back
      from {{schema}}.credit_note_lines n join {{schema}}.credit_notes h on h.id = n.credit_note_id
      where n.sales_line_id = s.id and h.status = 'issued') w
    order by s.line_no
  loop
    -- What the invoice shows for this line, and what is left of it.
    v_shown := l.amount_minor + case when i.tax_included then l.tax_minor else 0 end;
    v_open := v_shown - l.gone - case when i.tax_included then l.gone_tax else 0 end;
    v_part := case
      when l.back is null then l.asked
      when l.back <= 0 then 0
      when l.back + l.gone_back = l.quantity then v_open
      else {{schema}}.check_minor({{schema}}.divide_rounded(v_shown * l.back, l.quantity)) end;
    if coalesce(v_part, 0) <= 0 then
      raise exception 'The amount must be greater than zero' using errcode = '23514';
    end if;
    if v_part > v_open then
      raise exception 'This is more than what is left of "%".', left(l.description, 80) using errcode = '23514', detail = 'more_than_left';
    end if;
    -- The last part of a line takes the rest of its tax.
    v_part_tax := case when v_part = v_open then l.tax_minor - l.gone_tax
      else least({{schema}}.divide_rounded(l.tax_minor::numeric * v_part, v_shown)::bigint, l.tax_minor - l.gone_tax) end;
    if i.tax_included then
      v_part := v_part - v_part_tax;
    end if;
    v_n := v_n + 1;
    v_rows := v_rows || jsonb_build_object('n', v_n, 'line', l.id, 'description', l.description, 'quantity', l.back,
      'amount', v_part, 'tax', v_part_tax, 'account', l.account_id, 'tax_rate', l.tax_rate_id,
      'tax_name', l.tax_name, 'tax_percent', l.tax_percent);
    v_sides := v_sides || jsonb_build_object('account', l.account_id, 'amount', v_part, 'n', v_n,
      'project', l.project_id, 'branch', l.branch_id);
    if v_part_tax > 0 then
      v_sides := v_sides || jsonb_build_object('account', {{schema}}.tax_account(false, i.tax_when),
        'tax_rate', l.tax_rate_id, 'amount', v_part_tax, 'n', v_n);
    end if;
    v_total := v_total + v_part + v_part_tax;
    v_tax := v_tax + v_part_tax;
  end loop;

  v_open := i.total_minor - i.paid_minor - i.credited_minor;
  v_off := least(v_total, v_open);
  v_rest := v_total - v_off;
  if v_off > 0 then
    v_off_value := {{schema}}.part_value({{schema}}.open_value(p_invoice_id), v_off, v_open);
  end if;
  if v_rest > 0 then
    select coalesce(sum(n.total_minor), 0), coalesce(sum(n.base_minor), 0) into v_earlier, v_earlier_base
    from {{schema}}.credit_notes n where n.invoice_id = p_invoice_id and n.status = 'issued';
    v_rest_value := case when v_earlier + v_total = i.total_minor
      then greatest(i.base_minor - v_earlier_base - v_off_value, 0)
      else {{schema}}.divide_rounded(i.base_minor::numeric * v_rest, i.total_minor)::bigint end;
  end if;
  v_number := {{schema}}.next_number('credit_note');
  insert into {{schema}}.credit_notes (
    id, number, prefix, invoice_id, contact_id, currency, issue_date, reason, total_minor, tax_minor, base_minor,
    credit_minor, paper, request
  ) values (
    p_id, v_number, ({{schema}}.look()).credit_note_prefix, p_invoice_id, i.contact_id, i.currency, v_date, trim(p_reason),
    v_total, v_tax, v_off_value + v_rest_value, v_rest, {{schema}}.paper_of(i.contact_id), v_request
  );
  insert into {{schema}}.credit_note_lines (
    credit_note_id, line_no, sales_line_id, description, quantity, amount_minor, tax_minor, tax_rate_id, tax_name,
    tax_percent, account_id
  )
  select p_id, (r ->> 'n')::int, (r ->> 'line')::uuid, r ->> 'description', (r ->> 'quantity')::numeric,
    (r ->> 'amount')::bigint, (r ->> 'tax')::bigint, (r ->> 'tax_rate')::uuid, r ->> 'tax_name',
    (r ->> 'tax_percent')::numeric, (r ->> 'account')::uuid
  from jsonb_array_elements(v_rows) r;
  v_lines := {{schema}}.sides_of_sale(v_sides, 'debit', v_off_value + v_rest_value, i.currency, i.rate, i.rate_divides, i.contact_id);
  if v_off > 0 then
    insert into {{schema}}.allocations (credit_note_id, invoice_id, allocated_on, amount_minor, base_minor)
    values (p_id, p_invoice_id, v_date, v_off, v_off_value);
    v_lines := v_lines || jsonb_build_object('key', 'customers', 'currency', i.currency, 'credit', v_off,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_off_value, 'contact', i.contact_id, 'document', p_invoice_id);
  end if;
  if v_rest > 0 then
    insert into {{schema}}.customer_credits (id, source, contact_id, since, currency, amount_minor, base_minor)
    values (p_id, 'credit_note', i.contact_id, v_date, i.currency, v_rest, v_rest_value);
    v_lines := v_lines || jsonb_build_object('key', 'customer_credit', 'currency', i.currency, 'credit', v_rest,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_rest_value, 'contact', i.contact_id, 'document', p_id);
  end if;
  v_entry := {{schema}}.book(v_date, 'credit_note', p_id, v_lines,
    'Credit note ' || {{schema}}.full_number(({{schema}}.look()).credit_note_prefix, v_number) || ' for ' || {{schema}}.invoice_number(i));
  perform {{schema}}.settle_state(p_invoice_id, 0, v_off);
  perform {{schema}}.spread_again(v_entry, v_date, p_invoice_id, v_rest, v_rest_value);
  return v_number;
end;
$$;

create or replace function {{schema}}.credit_bill(p_id uuid, p_bill_id uuid, p_date date, p_number text, p_reason text, p_lines jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_bill_id, p_date, p_number, p_reason, p_lines)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  b {{schema}}.bills;
  k {{schema}}.supplier_notes;
  l record;
  v_n int := 0;
  v_shown bigint;
  v_part bigint;
  v_part_tax bigint;
  v_part_cost bigint;
  v_rows jsonb := '[]';
  v_sides jsonb := '[]';
  v_total bigint := 0;
  v_tax bigint := 0;
  v_open bigint;
  v_off bigint;
  v_rest bigint;
  v_off_value bigint := 0;
  v_rest_value bigint := 0;
  v_earlier bigint;
  v_earlier_base bigint;
  v_lines jsonb;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(v_date);
  select * into b from {{schema}}.bills where id = p_bill_id for update;
  if not found then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  select * into k from {{schema}}.supplier_notes where id = p_id;
  if found then
    if k.request <> v_request then
      raise exception 'This credit was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  if b.status in ('draft', 'void') then
    raise exception '%', case b.status when 'draft' then 'A draft can still be changed.'
      else 'This bill is cancelled.' end using errcode = '23514';
  end if;
  if v_date < b.booked_on then
    raise exception 'The credit is before the day of the bill.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.supplier_notes n join {{schema}}.bills o on o.id = n.bill_id
    where n.contact_id = b.contact_id and n.status = 'issued' and {{schema}}.bill_key(n.number) = {{schema}}.bill_key(p_number)) then
    raise exception 'Credit with this number of the supplier is already here.' using errcode = '23505';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0
    or (select count(*) <> count(distinct x ->> 'line') from jsonb_array_elements(p_lines) x)
    or exists (select 1 from jsonb_array_elements(p_lines) x where not exists (
      select 1 from {{schema}}.bill_lines s where s.id = (x ->> 'line')::uuid and s.bill_id = p_bill_id)) then
    raise exception 'Choose what is credited' using errcode = '23514';
  end if;

  for l in
    select s.*, (x ->> 'amount')::bigint as asked, w.net as gone, w.tax as gone_tax, w.cost as gone_cost
    from jsonb_array_elements(p_lines) x
    join {{schema}}.bill_lines s on s.id = (x ->> 'line')::uuid
    cross join lateral (
      select coalesce(sum(n.amount_minor), 0)::bigint as net, coalesce(sum(n.tax_minor), 0)::bigint as tax,
        coalesce(sum(n.cost_tax_minor), 0)::bigint as cost
      from {{schema}}.supplier_note_lines n join {{schema}}.supplier_notes h on h.id = n.note_id
      where n.bill_line_id = s.id and h.status = 'issued') w
    order by s.line_no
  loop
    -- What the bill shows for this line, and what is left of it. A line that is only tax shows its tax.
    v_shown := l.amount_minor + case when b.tax_included or l.amount_minor = 0 then l.tax_minor else 0 end;
    v_open := v_shown - l.gone - case when b.tax_included or l.amount_minor = 0 then l.gone_tax else 0 end;
    v_part := l.asked;
    if coalesce(v_part, 0) <= 0 then
      raise exception 'The amount must be greater than zero' using errcode = '23514';
    end if;
    if v_part > v_open then
      raise exception 'This is more than what is left of "%".', left(l.description, 80) using errcode = '23514', detail = 'more_than_left';
    end if;
    v_part_tax := case when v_part = v_open then l.tax_minor - l.gone_tax
      else least({{schema}}.divide_rounded(l.tax_minor::numeric * v_part, v_shown)::bigint, l.tax_minor - l.gone_tax) end;
    v_part_cost := case when v_part = v_open then l.cost_tax_minor - l.gone_cost
      when l.tax_minor = 0 then 0
      else least({{schema}}.divide_rounded(l.cost_tax_minor::numeric * v_part_tax, l.tax_minor)::bigint,
        l.cost_tax_minor - l.gone_cost, v_part_tax) end;
    if b.tax_included or l.amount_minor = 0 then
      v_part := v_part - v_part_tax;
    end if;
    v_n := v_n + 1;
    v_rows := v_rows || jsonb_build_object('n', v_n, 'line', l.id, 'description', l.description,
      'amount', v_part, 'tax', v_part_tax, 'cost', v_part_cost, 'account', l.account_id, 'tax_rate', l.tax_rate_id);
    v_sides := v_sides || jsonb_build_object('account', l.account_id, 'amount', v_part + v_part_cost, 'n', v_n,
      'project', l.project_id, 'branch', l.branch_id);
    if v_part_tax > v_part_cost then
      v_sides := v_sides || jsonb_build_object('account', {{schema}}.tax_account(true, b.tax_when),
        'tax_rate', l.tax_rate_id, 'amount', v_part_tax - v_part_cost, 'n', v_n);
    end if;
    v_total := v_total + v_part + v_part_tax;
    v_tax := v_tax + v_part_tax;
  end loop;

  v_open := b.total_minor - b.paid_minor - b.credited_minor;
  v_off := least(v_total, v_open);
  v_rest := v_total - v_off;
  if v_off > 0 then
    v_off_value := {{schema}}.part_value({{schema}}.open_bill_value(p_bill_id), v_off, v_open);
  end if;
  if v_rest > 0 then
    select coalesce(sum(n.total_minor), 0), coalesce(sum(n.base_minor), 0) into v_earlier, v_earlier_base
    from {{schema}}.supplier_notes n where n.bill_id = p_bill_id and n.status = 'issued';
    v_rest_value := case when v_earlier + v_total = b.total_minor
      then greatest(b.base_minor - v_earlier_base - v_off_value, 0)
      else {{schema}}.divide_rounded(b.base_minor::numeric * v_rest, b.total_minor)::bigint end;
  end if;
  insert into {{schema}}.supplier_notes (
    id, number, bill_id, contact_id, currency, note_date, reason, total_minor, tax_minor, base_minor, credit_minor, request
  ) values (
    p_id, nullif(trim(coalesce(p_number, '')), ''), p_bill_id, b.contact_id, b.currency, v_date, trim(p_reason),
    v_total, v_tax, v_off_value + v_rest_value, v_rest, v_request
  );
  insert into {{schema}}.supplier_note_lines (
    note_id, line_no, bill_line_id, description, amount_minor, tax_minor, cost_tax_minor, tax_rate_id, account_id
  )
  select p_id, (r ->> 'n')::int, (r ->> 'line')::uuid, r ->> 'description', (r ->> 'amount')::bigint,
    (r ->> 'tax')::bigint, (r ->> 'cost')::bigint, (r ->> 'tax_rate')::uuid, (r ->> 'account')::uuid
  from jsonb_array_elements(v_rows) r;
  v_lines := {{schema}}.sides_of_sale(v_sides, 'credit', v_off_value + v_rest_value, b.currency, b.rate, b.rate_divides, b.contact_id);
  if v_off > 0 then
    insert into {{schema}}.bill_allocations (note_id, bill_id, allocated_on, amount_minor, base_minor)
    values (p_id, p_bill_id, v_date, v_off, v_off_value);
    v_lines := v_lines || jsonb_build_object('key', 'suppliers', 'currency', b.currency, 'debit', v_off,
      'rate', b.rate, 'divides', b.rate_divides, 'base', v_off_value, 'contact', b.contact_id, 'document', p_bill_id);
  end if;
  if v_rest > 0 then
    insert into {{schema}}.supplier_credits (id, source, contact_id, since, currency, amount_minor, base_minor)
    values (p_id, 'note', b.contact_id, v_date, b.currency, v_rest, v_rest_value);
    v_lines := v_lines || jsonb_build_object('key', 'supplier_deposits', 'currency', b.currency, 'debit', v_rest,
      'rate', b.rate, 'divides', b.rate_divides, 'base', v_rest_value, 'contact', b.contact_id, 'document', p_id);
  end if;
  v_entry := {{schema}}.book(v_date, 'supplier_note', p_id, v_lines,
    concat_ws(' ', 'Credit', nullif(trim(coalesce(p_number, '')), ''), 'for bill', {{schema}}.bill_name(b)));
  perform {{schema}}.settle_bill(p_bill_id, 0, v_off);
  perform {{schema}}.spread_again(v_entry, v_date, p_bill_id, v_rest, v_rest_value);
end;
$$;

create or replace function {{schema}}.record_money(
  p_id uuid, p_kind text, p_date date, p_account_id uuid, p_amount_minor bigint, p_parts jsonb,
  p_contact_id uuid default null, p_memo text default null, p_reference text default null,
  p_rate numeric default null, p_rate_divides boolean default false, p_file_ids uuid[] default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_kind, p_date, p_account_id, p_amount_minor, p_parts,
    p_contact_id, p_rate, p_rate_divides)::text);
  v_old {{schema}}.money_entries;
  v_account {{schema}}.accounts;
  v_rate record;
  v_base bigint;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  if p_kind not in ('in', 'out') or p_kind is null then
    raise exception 'Choose money in or money out' using errcode = '23514';
  end if;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This entry was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  v_account := {{schema}}.open_account(p_account_id, p_kind = 'out');
  if v_account.type = 'staff' and v_account.holder_id is distinct from (select auth.uid())
    and (select auth.uid()) is not null and not {{schema}}.is_finance_manager() then
    raise exception 'This money was given to somebody else' using errcode = '42501';
  end if;

  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) = 0
    or jsonb_array_length(p_parts) > 50
    or exists (select 1 from jsonb_array_elements(p_parts) p where p ->> 'account' is null) then
    raise exception 'Choose a category' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p_parts) p
    where coalesce((p ->> 'amount')::bigint, 0) <= 0) then
    raise exception 'Every part needs an amount greater than zero' using errcode = '23514';
  end if;
  if (select sum((p ->> 'amount')::bigint) from jsonb_array_elements(p_parts) p) <> p_amount_minor then
    raise exception 'The parts do not make the whole amount' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p_parts) p
    where ((p ->> 'tax') is not null and not exists (select 1 from {{schema}}.tax_rates r
        where r.tax_id = (p ->> 'tax')::uuid and r.valid_from <= p_date))
      or ((p ->> 'tax_amount') is not null and ((p ->> 'tax') is null or p_kind <> 'out'
        or (p ->> 'tax_amount')::bigint not between 0 and (p ->> 'amount')::bigint))
      or coalesce((p ->> 'claim')::numeric, 100) not between 0 and 100) then
    raise exception 'The tax of this entry is not right' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p_parts) p
    where not {{schema}}.fits_money((p ->> 'account')::uuid, p_kind)) then
    raise exception '%', case p_kind when 'in' then 'Choose an income category'
      else 'Choose a cost category' end using errcode = '23514';
  end if;

  -- The month first, so everybody waits in the same order.
  perform {{schema}}.hold_month(p_date);
  v_rate := {{schema}}.rate_on(v_account.currency, p_date, p_rate, p_rate_divides);
  v_base := {{schema}}.convert_minor(p_amount_minor, v_account.currency, {{schema}}.main_currency(),
    v_rate.rate, v_rate.divides);
  insert into {{schema}}.money_entries (
    id, kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor,
    contact_id, memo, reference, request
  ) values (
    p_id, p_kind, p_date, p_account_id, p_amount_minor, v_account.currency, v_rate.rate,
    v_rate.divides, v_base, p_contact_id, nullif(trim(coalesce(p_memo, '')), ''),
    nullif(trim(coalesce(p_reference, '')), ''), v_request
  )
  on conflict (id) do nothing;
  if not found then
    -- The same form arrived twice at the same moment; the other one has saved it.
    return {{schema}}.record_money(p_id, p_kind, p_date, p_account_id, p_amount_minor, p_parts,
      p_contact_id, p_memo, p_reference, p_rate, p_rate_divides, p_file_ids);
  end if;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor, memo,
    tax_id, tax_rate_id, tax_name, tax_percent, tax_minor, cost_tax_minor, project_id, branch_id)
  select p_id, x.n, (x.p ->> 'account')::uuid, (x.p ->> 'amount')::bigint, b.base,
    nullif(trim(coalesce(x.p ->> 'memo', '')), ''), (x.p ->> 'tax')::uuid, r.id, r.name, r.percent, coalesce(t.tax, 0),
    case when p_kind = 'out' then coalesce(t.tax - {{schema}}.divide_rounded(t.tax
      * round(coalesce((x.p ->> 'claim')::numeric, r.claim_percent), 2), 100), 0) else 0 end,
    (x.p ->> 'project')::uuid, (x.p ->> 'branch')::uuid
  from jsonb_array_elements(p_parts) with ordinality as x (p, n)
  join unnest({{schema}}.split_minor(v_base, (
      select array_agg((p ->> 'amount')::numeric order by n)
      from jsonb_array_elements(p_parts) with ordinality as y (p, n)
    ))) with ordinality as b (base, n) on b.n = x.n
  left join lateral {{schema}}.rate_of_tax((x.p ->> 'tax')::uuid, p_date) r on true
  left join lateral (select coalesce((x.p ->> 'tax_amount')::numeric,
    {{schema}}.divide_rounded((x.p ->> 'amount')::numeric * r.percent, 100 + r.percent)) as tax) t on true;
  if exists (select 1 from {{schema}}.money_files f where f.file_id = any (p_file_ids)
    and f.entry_id is distinct from nullif(current_setting('corex.replaces_id', true), '')::uuid) then
    raise exception 'This photo belongs to another entry' using errcode = '23514';
  end if;
  insert into {{schema}}.money_files (entry_id, file_id)
  select distinct p_id, f from unnest(p_file_ids) f where f is not null;
  perform {{schema}}.book_money(p_id);
  return p_id;
end;
$$;

create or replace function {{schema}}.book_money(p_id uuid, p_kind text default 'normal')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.money_entries;
  v_lines jsonb;
begin
  select * into e from {{schema}}.money_entries where id = p_id;
  if e.kind = 'transfer' then
    v_lines := jsonb_build_array(
      jsonb_build_object('account', e.to_account_id, 'currency', e.to_currency,
        'debit', e.to_amount_minor, 'base', e.base_minor,
        'rate', case when e.to_currency = e.currency then e.rate
          else {{schema}}.implied_rate(e.to_amount_minor, e.to_currency, e.base_minor) end,
        'divides', case when e.to_currency = e.currency then e.rate_divides else true end),
      jsonb_build_object('account', e.account_id, 'currency', e.currency,
        'credit', e.amount_minor, 'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor)
    );
    if e.fee_minor is not null then
      v_lines := v_lines || jsonb_build_array(
        jsonb_build_object('key', 'bank_fees', 'currency', e.currency, 'debit', e.fee_minor,
          'rate', e.rate, 'divides', e.rate_divides, 'base', e.fee_base_minor),
        jsonb_build_object('account', e.account_id, 'currency', e.currency, 'credit', e.fee_minor,
          'rate', e.rate, 'divides', e.rate_divides, 'base', e.fee_base_minor));
    end if;
  else
    select jsonb_agg(l order by n) into v_lines from (
      select 0 as n, jsonb_build_object('account', e.account_id, 'currency', e.currency,
        case e.kind when 'in' then 'debit' else 'credit' end, e.amount_minor,
        'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor) as l
      union all
      -- The tax inside a part stands on its own account, without what may not be claimed back.
      select p.line_no * 2 + x.is_tax::int, jsonb_build_object('account', x.account_id, 'currency', e.currency,
        case e.kind when 'in' then 'credit' else 'debit' end, x.amount,
        'rate', e.rate, 'divides', e.rate_divides, 'base', x.base,
        'contact', e.contact_id, 'memo', p.memo, 'tax_rate', x.tax_rate_id,
        'project', case when not x.is_tax then p.project_id end, 'branch', case when not x.is_tax then p.branch_id end)
      from {{schema}}.money_entry_parts p
      cross join lateral {{schema}}.split_minor(p.base_minor, array[p.amount_minor - p.tax_minor + p.cost_tax_minor,
        p.tax_minor - p.cost_tax_minor]::numeric[]) as b
      cross join lateral (values
        (false, p.account_id, p.amount_minor - p.tax_minor + p.cost_tax_minor, b[1], null::uuid),
        (true, {{schema}}.tax_account(e.kind = 'out'), p.tax_minor - p.cost_tax_minor, b[2], p.tax_rate_id)
      ) x (is_tax, account_id, amount, base, tax_rate_id)
      where p.entry_id = p_id and x.amount > 0
    ) x;
  end if;
  return {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, p_kind, 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);
end;
$$;

create or replace function {{schema}}.try_day(p_id uuid, p_date date default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.day_totals;
  s {{schema}}.day_shops;
  v_old {{schema}}.day_totals;
  v_date date;
  v_rate record;
  v_lines jsonb;
  v_waits text;
  v_till uuid;
  v_entry uuid;
begin
  select * into t from {{schema}}.day_totals where id = p_id for update;
  if t.status <> 'waiting' then
    return t.status;
  end if;
  select * into s from {{schema}}.day_shops where id = t.shop_id;
  v_date := coalesce(p_date, t.day);
  -- The day this one was sent instead of, when that one is in the books.
  select * into v_old from {{schema}}.day_totals o
  where o.shop_id = t.shop_id and o.day = t.day and o.revision < t.revision and o.entry_id is not null
    and not exists (select 1 from {{schema}}.journal_entries j where j.corrects_id = o.entry_id)
  order by o.revision desc limit 1;

  if exists (select 1 from {{schema}}.day_names(t.message) n where not exists (select 1 from {{schema}}.day_accounts a
      where a.shop_id = t.shop_id and a.kind = n.kind and a.code = n.code)) then
    v_waits := 'accounts';
  elsif not {{schema}}.month_is_open(v_date) then
    v_waits := 'month';
  else
    begin
      v_rate := {{schema}}.rate_on(s.currency, t.day);
    exception when sqlstate 'P0001' then
      v_waits := 'rate';
    end;
  end if;
  if v_waits is not null then
    update {{schema}}.day_totals set waits_for = v_waits where id = p_id and waits_for <> v_waits;
    return 'waiting';
  end if;

  perform {{schema}}.hold_month(v_date);
  if v_old.id is not null then
    perform {{schema}}.book_reversal(v_old.entry_id, 'The other system sent this day again with other figures', v_date);
  end if;
  select a.account_id into v_till from jsonb_array_elements(t.message -> 'received') with ordinality as x (r, n)
  join {{schema}}.day_accounts a on a.shop_id = t.shop_id and a.kind = 'way' and a.code = 'cash:' || trim(r ->> 'name')
  where r ->> 'way' = 'cash' order by x.n limit 1;
  -- Amounts of what goes in stand on the left; a negative one changes its side.
  with parts as (
    select 1 as part, x.n, a.account_id, null::text as key, (r ->> 'amount_minor')::bigint as amount, null::uuid as tax_rate,
      null::uuid as document, trim(r ->> 'name') as memo
    from jsonb_array_elements(t.message -> 'received') with ordinality as x (r, n)
    join {{schema}}.day_accounts a on a.shop_id = t.shop_id and a.kind = 'way' and a.code = (r ->> 'way') || ':' || trim(r ->> 'name')
    where r ->> 'way' <> 'credit'
    union all
    select 2, x.n, null, 'customers', (r ->> 'amount_minor')::bigint, null, t.shop_id, trim(r ->> 'name')
    from jsonb_array_elements(t.message -> 'received') with ordinality as x (r, n) where r ->> 'way' = 'credit'
    union all
    select 3, min(x.n), a.account_id, null, -sum((g ->> 'net_minor')::bigint)::bigint, z.id, null, min(trim(g ->> 'group'))
    from jsonb_array_elements(t.message -> 'sales') with ordinality as x (g, n)
    join {{schema}}.day_accounts a on a.shop_id = t.shop_id and a.kind = 'group' and a.code = trim(g ->> 'group')
    left join {{schema}}.day_accounts k on k.shop_id = t.shop_id and k.kind = 'tax' and k.code = g ->> 'tax_code'
    left join lateral {{schema}}.rate_of_tax(k.tax_id, greatest(t.day, (select min(f.valid_from) from {{schema}}.tax_rates f
      where f.tax_id = k.tax_id))) z on true
    group by a.account_id, z.id, trim(g ->> 'group')
    union all
    select 4, min(x.n), {{schema}}.tax_account(false), null, -sum(coalesce((g ->> 'tax_minor')::bigint, 0))::bigint, z.id, null, null
    from jsonb_array_elements(t.message -> 'sales') with ordinality as x (g, n)
    join {{schema}}.day_accounts k on k.shop_id = t.shop_id and k.kind = 'tax' and k.code = g ->> 'tax_code'
    left join lateral {{schema}}.rate_of_tax(k.tax_id, greatest(t.day, (select min(f.valid_from) from {{schema}}.tax_rates f
      where f.tax_id = k.tax_id))) z on true
    group by z.id
    union all
    select 5, 1, null, 'rounding', -(t.message ->> 'rounding_minor')::bigint, null, null, null
    union all
    select 6, 1, v_till, null, (t.message ->> 'cash_difference_minor')::bigint, null, null, 'Counted'
    union all
    select 6, 2, null, 'cash_difference', -(t.message ->> 'cash_difference_minor')::bigint, null, null, null
    union all
    select 7, 1, null, 'goods_sold', (t.message ->> 'cost_of_goods_minor')::bigint, null, null, null where s.book_goods
    union all
    select 7, 2, null, 'stock', -(t.message ->> 'cost_of_goods_minor')::bigint, null, null, null where s.book_goods
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('account', p.account_id, 'key', p.key, 'currency', s.currency,
      case when p.amount > 0 then 'debit' else 'credit' end, abs(p.amount), 'rate', v_rate.rate, 'divides', v_rate.divides,
      'tax_rate', p.tax_rate, 'document', p.document, 'memo', p.memo,
      'branch', case when {{schema}}.feature_on('branches') then s.branch_id end)) order by p.part, p.n), '[]')
    into v_lines
  from parts p where p.amount <> 0;
  if v_lines <> '[]' then
    v_entry := {{schema}}.book(v_date, 'day_total', p_id, v_lines, s.name || ', ' || to_char(t.day, 'FMDD FMMonth YYYY'));
  end if;
  update {{schema}}.day_totals set status = 'booked', waits_for = null, entry_id = v_entry where id = p_id;
  return 'booked';
end;
$$;

-- Projects and branches -------------------------------------------------------------------------------------

create function {{schema}}.save_branch(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_kind text := p ->> 'kind';
  v_parent uuid := (p ->> 'parent')::uuid;
  v_active boolean := coalesce((p ->> 'active')::boolean, true);
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('branches');
  -- One after the other: the tree is one level deep.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.branches'));
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if exists (select 1 from {{schema}}.branches b where lower(trim(b.name)) = lower(trim(p ->> 'name')) and b.id <> p_id) then
    raise exception 'There is one with this name already.' using errcode = '23505', detail = 'name';
  end if;
  if v_kind = 'branch' then
    v_parent := null;
  elsif v_parent is not null and not exists (select 1 from {{schema}}.branches b where b.id = v_parent and b.kind = 'branch') then
    raise exception 'A department belongs to a branch.' using errcode = '23514', detail = 'parent';
  end if;
  if v_kind = 'department' and exists (select 1 from {{schema}}.branches b where b.parent_id = p_id) then
    raise exception 'This branch has departments. Move them first.' using errcode = '23514', detail = 'kind';
  end if;
  insert into {{schema}}.branches as b (id, kind, name, parent_id, note, active)
  values (p_id, v_kind, trim(p ->> 'name'), v_parent, nullif(trim(coalesce(p ->> 'note', '')), ''), v_active)
  on conflict (id) do update set kind = excluded.kind, name = excluded.name, parent_id = excluded.parent_id, note = excluded.note,
    active = excluded.active;
end;
$$;

create function {{schema}}.save_project(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_contact uuid := (p ->> 'contact')::uuid;
  v_branch uuid := (p ->> 'branch')::uuid;
  v_price bigint := (p ->> 'hour_price')::bigint;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('projects');
  perform pg_advisory_xact_lock(hashtext('{{schema}}.projects'));
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if exists (select 1 from {{schema}}.projects x where lower(trim(x.name)) = lower(trim(p ->> 'name')) and x.id <> p_id) then
    raise exception 'There is a project with this name already.' using errcode = '23505', detail = 'name';
  end if;
  if nullif(trim(coalesce(p ->> 'code', '')), '') is not null
    and exists (select 1 from {{schema}}.projects x where lower(trim(x.code)) = lower(trim(p ->> 'code')) and x.id <> p_id) then
    raise exception 'There is a project with this code already.' using errcode = '23505', detail = 'code';
  end if;
  if v_contact is not null and not exists (select 1 from {{schema}}.counterparties c where c.id = v_contact and c.type in ('customer', 'both')) then
    raise exception 'Choose a customer' using errcode = '23514', detail = 'contact';
  end if;
  if v_branch is not null and not {{schema}}.feature_on('branches') then
    v_branch := null;
  end if;
  -- Hours that wait for an invoice need somebody to pay it.
  if v_contact is null and exists (select 1 from {{schema}}.hours h where h.project_id = p_id and h.billable and h.invoice_id is null) then
    raise exception 'This project has hours for a customer. Choose who pays for them.' using errcode = '23514', detail = 'contact';
  end if;
  if (p ->> 'ends_on')::date < (p ->> 'starts_on')::date then
    raise exception 'The last day is before the first day.' using errcode = '23514', detail = 'ends_on';
  end if;
  insert into {{schema}}.projects as x (id, name, code, contact_id, branch_id, starts_on, ends_on, note, state)
  values (p_id, trim(p ->> 'name'), nullif(trim(coalesce(p ->> 'code', '')), ''), v_contact, v_branch, (p ->> 'starts_on')::date,
    (p ->> 'ends_on')::date, nullif(trim(coalesce(p ->> 'note', '')), ''), coalesce(p ->> 'state', 'open'))
  on conflict (id) do update set name = excluded.name, code = excluded.code, contact_id = excluded.contact_id, branch_id = excluded.branch_id,
    starts_on = excluded.starts_on, ends_on = excluded.ends_on, note = excluded.note, state = coalesce(p ->> 'state', x.state);
  insert into {{schema}}.project_plans as y (project_id, income_minor, cost_minor, hour_currency, hour_price_minor)
  values (p_id, (p ->> 'income')::bigint, (p ->> 'cost')::bigint, case when v_price is not null then p ->> 'hour_currency' end, v_price)
  on conflict (project_id) do update set income_minor = excluded.income_minor, cost_minor = excluded.cost_minor,
    hour_currency = excluded.hour_currency, hour_price_minor = excluded.hour_price_minor;
end;
$$;

create function {{schema}}.finish_project(p_id uuid, p_done boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('projects');
  update {{schema}}.projects set state = case when p_done then 'done' else 'open' end where id = p_id;
  if not found then
    raise exception 'Project not found' using errcode = 'P0002';
  end if;
end;
$$;

create function {{schema}}.set_shop_branch(p_shop_id uuid, p_branch_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('branches');
  update {{schema}}.day_shops set branch_id = p_branch_id where id = p_shop_id;
  if not found then
    raise exception 'Shop not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Internal: the entries whose income and costs belong to one document, with those that follow from it.
create function {{schema}}.entries_of(p_kind text, p_id uuid)
returns table (entry_id uuid) language sql stable security definer set search_path = '' as $$
  select e.id from {{schema}}.journal_entries e
  where (p_kind = 'invoice' and ((e.source_kind = 'sales_invoice' and e.source_id = p_id)
      or (e.source_kind = 'credit_note' and e.source_id in (select n.id from {{schema}}.credit_notes n where n.invoice_id = p_id))))
    or (p_kind = 'bill' and ((e.source_kind = 'bill' and e.source_id = p_id)
      or (e.source_kind = 'supplier_note' and e.source_id in (select n.id from {{schema}}.supplier_notes n where n.bill_id = p_id))))
    or (p_kind = 'money' and e.source_kind = 'money' and e.source_id = p_id)
    or (p_kind in ('bill', 'money') and e.source_kind = 'spread'
      and e.source_id in (select s.id from {{schema}}.cost_spreads s where s.source_id = p_id));
$$;

-- Chooses the project and the branch of a whole document again, also when it is booked and paid. No amount changes.
-- Every month it touches has to be open.
create function {{schema}}.set_place(p_kind text, p_id uuid, p_project_id uuid, p_branch_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m date;
  v_state text;
  v_was jsonb;
  v_lines uuid[] := '{}';
begin
  perform {{schema}}.require_office();
  if not {{schema}}.feature_on('projects') and not {{schema}}.feature_on('branches') then
    perform {{schema}}.require_feature('projects');
  end if;
  if p_project_id is not null then
    perform {{schema}}.require_feature('projects');
  end if;
  if p_branch_id is not null then
    perform {{schema}}.require_feature('branches');
  end if;
  -- The months first, as everywhere; what is booked in between is found by the check below.
  for m in
    select distinct date_trunc('month', l.entry_date)::date from {{schema}}.entries_of(p_kind, p_id) e
    join {{schema}}.journal_lines l on l.entry_id = e.entry_id
    union
    select distinct date_trunc('month', d.entry_date)::date from {{schema}}.paid_lines d where d.source_line_id in (
      select l.id from {{schema}}.sales_lines l where p_kind = 'invoice' and l.invoice_id = p_id
      union all select l.id from {{schema}}.bill_lines l where p_kind = 'bill' and l.bill_id = p_id)
    order by 1
  loop
    perform {{schema}}.hold_month(m);
  end loop;
  if p_kind = 'invoice' then
    select i.status into v_state from {{schema}}.sales_invoices i where i.id = p_id for update;
    select array_agg(l.id) into v_lines from {{schema}}.sales_lines l where l.invoice_id = p_id;
    select jsonb_agg(distinct jsonb_build_object('project', l.project_id, 'branch', l.branch_id)) into v_was
    from {{schema}}.sales_lines l where l.invoice_id = p_id;
  elsif p_kind = 'bill' then
    select b.status into v_state from {{schema}}.bills b where b.id = p_id for update;
    select array_agg(l.id) into v_lines from {{schema}}.bill_lines l where l.bill_id = p_id;
    select jsonb_agg(distinct jsonb_build_object('project', l.project_id, 'branch', l.branch_id)) into v_was
    from {{schema}}.bill_lines l where l.bill_id = p_id;
  elsif p_kind = 'money' then
    select e.status into v_state from {{schema}}.money_entries e where e.id = p_id for update;
    -- Money that settles something else has the label of what it settles.
    select jsonb_agg(distinct jsonb_build_object('project', x.project_id, 'branch', x.branch_id)) into v_was
    from {{schema}}.money_entry_parts x join {{schema}}.chart_accounts c on c.id = x.account_id and c.type in ('income', 'cost')
    where x.entry_id = p_id and not exists (select 1 from {{schema}}.sales_payments s where s.id = p_id)
      and not exists (select 1 from {{schema}}.supplier_payments s where s.id = p_id);
  end if;
  if v_state is null or v_was is null then
    raise exception 'This has no project or branch of its own.' using errcode = '23514';
  end if;
  if v_state = 'void' then
    raise exception 'This is cancelled.' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.entries_of(p_kind, p_id) e join {{schema}}.journal_entries j on j.id = e.entry_id
      where not {{schema}}.month_is_open(j.entry_date)
    union all select 1 from {{schema}}.paid_lines d where d.source_line_id = any (v_lines) and not {{schema}}.month_is_open(d.entry_date)) then
    raise exception 'A part of this is in a closed month.' using errcode = 'P0001', detail = 'month_closed';
  end if;
  if v_was = jsonb_build_array(jsonb_build_object('project', p_project_id, 'branch', p_branch_id)) then
    return;
  end if;
  perform set_config('corex.new_place', 'on', true);
  update {{schema}}.sales_lines set project_id = p_project_id, branch_id = p_branch_id where p_kind = 'invoice' and invoice_id = p_id;
  update {{schema}}.bill_lines set project_id = p_project_id, branch_id = p_branch_id where p_kind = 'bill' and bill_id = p_id;
  update {{schema}}.money_entry_parts set project_id = p_project_id, branch_id = p_branch_id where p_kind = 'money' and entry_id = p_id;
  update {{schema}}.journal_lines l set project_id = p_project_id, branch_id = p_branch_id
  from {{schema}}.chart_accounts c
  where c.id = l.account_id and c.type in ('income', 'cost') and coalesce(c.key, '') not in ('exchange')
    and l.entry_id in (select e.entry_id from {{schema}}.entries_of(p_kind, p_id) e);
  update {{schema}}.paid_lines d set project_id = p_project_id, branch_id = p_branch_id
  where d.source_line_id = any (v_lines) and d.tax_rate_id is null;
  perform set_config('corex.new_place', '', true);
  insert into {{schema}}.place_changes (kind, document_id, project_id, branch_id, was, made_name)
  values (p_kind, p_id, p_project_id, p_branch_id, v_was, {{schema}}.my_name());
end;
$$;

-- A cost that is spread over months stays on its projects and branches: what leaves and what comes back are shared
-- in the same way, and the last part takes the rest of each.
create or replace function {{schema}}.book_spread(s {{schema}}.cost_spreads, p_date date, p_minor bigint, p_to_cost boolean, p_purpose text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_places jsonb;
  v_lines jsonb;
begin
  -- What is still away from each, or what each had of this cost.
  select jsonb_agg(jsonb_build_object('project', x.project_id, 'branch', x.branch_id, 'has', x.has) order by x.has desc, x.project_id, x.branch_id)
    into v_places
  from (
    select l.project_id, l.branch_id, sum(case when p_to_cost then l.base_credit_minor - l.base_debit_minor
      else l.base_debit_minor - l.base_credit_minor end) as has
    from {{schema}}.journal_lines l
    where l.account_id = s.account_id and l.entry_id in (
      select j.id from {{schema}}.journal_entries j where p_to_cost and j.source_kind = 'spread' and j.source_id = s.id
      union all
      select e.entry_id from {{schema}}.entries_of(s.source_kind, s.source_id) e where not p_to_cost)
    group by l.project_id, l.branch_id
  ) x where x.has > 0;
  select jsonb_agg(jsonb_build_object('account', s.account_id, case when p_to_cost then 'debit' else 'credit' end, y.part,
      'contact', s.contact_id, 'only_billed', true, 'project', w.v ->> 'project', 'branch', w.v ->> 'branch') order by y.n) into v_lines
  from unnest({{schema}}.split_minor(p_minor, (select array_agg((z ->> 'has')::numeric order by o)
    from jsonb_array_elements(v_places) with ordinality as q (z, o)))) with ordinality as y (part, n)
  join jsonb_array_elements(v_places) with ordinality as w (v, n) on w.n = y.n
  where y.part > 0;
  return {{schema}}.book(p_date, 'spread', s.id, coalesce(v_lines, jsonb_build_array(jsonb_build_object('account', s.account_id,
      case when p_to_cost then 'debit' else 'credit' end, p_minor, 'contact', s.contact_id, 'only_billed', true)))
    || jsonb_build_object('key', 'prepaid', case when p_to_cost then 'credit' else 'debit' end, p_minor, 'document', s.id),
    s.name, 'normal', p_purpose);
end;
$$;

-- Hours -----------------------------------------------------------------------------------------------------

-- Internal: hours are written down, approved, paid and billed one after the other.
create function {{schema}}.hold_hours()
returns void language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtext('{{schema}}.hours'));
$$;

-- The person who signed in, as somebody of the staff.
create function {{schema}}.my_employee()
returns uuid language sql stable security definer set search_path = '' as $$
  select e.id from {{schema}}.employees e where e.user_id = (select auth.uid()) and e.status = 'active' and (select {{schema}}.is_member());
$$;

-- Names only, for the lists of hours: a reader of the books may see who worked, and not what they earn. Staff see
-- themselves.
create function {{schema}}.hours_people()
returns table (id uuid, name text, active boolean, me boolean)
language sql stable security definer set search_path = '' as $$
  select e.id, trim(e.first_name || ' ' || e.last_name), e.status = 'active', e.user_id is not distinct from (select auth.uid())
  from {{schema}}.employees e
  where (select {{schema}}.can_read_books()) or (e.user_id = (select auth.uid()) and (select {{schema}}.is_member()))
  order by 2, 1;
$$;

-- Internal: whether the person who signed in may approve the hours of somebody. Nobody but the Owner approves their own.
create function {{schema}}.may_answer_hours(p_employee_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is null or {{schema}}.is_finance_owner() or ({{schema}}.is_finance_manager()
    and not exists (select 1 from {{schema}}.employees e where e.id = p_employee_id and e.user_id = (select auth.uid())));
$$;

-- `p`: {employee, date, minutes, project, billable, note, seen}. Staff write only their own. `seen` is what somebody who
-- changes hours had on the screen. The same hours sent twice are saved once.
create function {{schema}}.save_hours(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  h {{schema}}.hours;
  e {{schema}}.employees;
  v_employee uuid := coalesce((p ->> 'employee')::uuid, {{schema}}.my_employee());
  v_day date := (p ->> 'date')::date;
  v_minutes int := (p ->> 'minutes')::int;
  v_project uuid := (p ->> 'project')::uuid;
  v_billable boolean := coalesce((p ->> 'billable')::boolean, false);
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_request text := md5(jsonb_build_array(v_employee, v_day, v_minutes, v_project, v_billable, v_note)::text);
  v_answers boolean;
  v_x {{schema}}.projects;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  perform {{schema}}.require_feature('hours');
  select * into e from {{schema}}.employees where id = v_employee;
  if e.id is null then
    raise exception 'Choose who worked' using errcode = '23514', detail = 'employee';
  end if;
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() and e.id is distinct from {{schema}}.my_employee() then
    raise exception 'You can only write down your own hours.' using errcode = '42501';
  end if;
  perform {{schema}}.hold_hours();
  v_answers := {{schema}}.may_answer_hours(e.id);
  select * into h from {{schema}}.hours where id = p_id for update;
  if h.id is not null then
    if h.request = v_request and p ->> 'seen' is null then
      return;
    end if;
    if p ->> 'seen' is null then
      raise exception 'These hours were already saved with other details.' using errcode = '23505';
    end if;
    if h.request <> p ->> 'seen' then
      raise exception 'Somebody changed these hours in the meantime. Look at them again.' using errcode = '23514', detail = 'changed';
    end if;
    if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() and h.employee_id is distinct from {{schema}}.my_employee() then
      raise exception 'You can only write down your own hours.' using errcode = '42501';
    end if;
    if h.payslip_id is not null then
      raise exception 'These hours are paid already.' using errcode = '23514', detail = 'paid';
    end if;
    if h.invoice_id is not null then
      raise exception 'These hours are on an invoice already.' using errcode = '23514', detail = 'billed';
    end if;
    if h.state = 'approved' and not (v_answers and {{schema}}.may_answer_hours(h.employee_id)) then
      raise exception 'These hours are approved. Ask the office to change them.' using errcode = '23514', detail = 'approved';
    end if;
  end if;
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'date';
  end if;
  if v_day > {{schema}}.business_today() then
    raise exception 'This day has not come yet' using errcode = '23514', detail = 'date';
  end if;
  if v_day < e.start_date or v_day > e.end_date then
    raise exception 'They did not work here on this day.' using errcode = '23514', detail = 'date';
  end if;
  if v_minutes is null or v_minutes not between 1 and 1440 then
    raise exception 'Enter the hours of this day' using errcode = '23514', detail = 'minutes';
  end if;
  if v_minutes + coalesce((select sum(x.minutes) from {{schema}}.hours x where x.employee_id = e.id and x.worked_on = v_day and x.id <> p_id), 0) > 1440 then
    raise exception 'That makes more than 24 hours on this day.' using errcode = '23514', detail = 'minutes';
  end if;
  if v_project is not null and (h.id is null or h.project_id is distinct from v_project) then
    perform {{schema}}.require_feature('projects');
    select * into v_x from {{schema}}.projects where id = v_project;
    if v_x.id is null then
      raise exception 'Choose a project' using errcode = '23514', detail = 'project';
    end if;
    if v_x.state = 'done' then
      raise exception 'The project "%" is finished. Choose another one, or open it again.', v_x.name using errcode = '23514', detail = 'project';
    end if;
  end if;
  if v_billable and not exists (select 1 from {{schema}}.projects x where x.id = v_project and x.contact_id is not null) then
    raise exception 'Choose a project with a customer who pays for these hours.' using errcode = '23514', detail = 'project';
  end if;
  -- What the office writes down for somebody else needs no second look.
  insert into {{schema}}.hours as x (id, employee_id, worked_on, minutes, project_id, billable, note, state, answered_by, answered_name,
    answered_at, request)
  values (p_id, e.id, v_day, v_minutes, v_project, v_billable, v_note, case when v_answers then 'approved' else 'waiting' end,
    case when v_answers then auth.uid() end, case when v_answers then {{schema}}.my_name() end, case when v_answers then {{schema}}.clock() end,
    v_request)
  on conflict (id) do update set employee_id = excluded.employee_id, worked_on = excluded.worked_on, minutes = excluded.minutes,
    project_id = excluded.project_id, billable = excluded.billable, note = excluded.note, state = excluded.state, answer = null,
    answered_by = excluded.answered_by, answered_name = excluded.answered_name, answered_at = excluded.answered_at, request = excluded.request;
end;
$$;

-- Approves hours, or sends them back with a reason. All of them or none.
create function {{schema}}.answer_hours(p_ids uuid[], p_yes boolean, p_reason text default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  h record;
  v_done int := 0;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('hours');
  if not p_yes and length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  perform {{schema}}.hold_hours();
  for h in select x.* from {{schema}}.hours x where x.id = any (p_ids) order by x.id for update loop
    if not {{schema}}.may_answer_hours(h.employee_id) then
      raise exception 'Somebody else has to approve your own hours.' using errcode = '42501', detail = 'own';
    end if;
    if h.payslip_id is not null or h.invoice_id is not null then
      raise exception 'Some of these hours are paid or on an invoice already.' using errcode = '23514', detail = 'used';
    end if;
    continue when h.state = case when p_yes then 'approved' else 'sent_back' end;
    update {{schema}}.hours set state = case when p_yes then 'approved' else 'sent_back' end,
      answer = case when p_yes then null else left(trim(p_reason), 500) end,
      answered_by = auth.uid(), answered_name = {{schema}}.my_name(), answered_at = {{schema}}.clock() where id = h.id;
    v_done := v_done + 1;
  end loop;
  return v_done;
end;
$$;

-- Takes away hours that nobody approved. Approved hours are sent back first, so it stays in the history why.
create function {{schema}}.drop_hours(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  h {{schema}}.hours;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  perform {{schema}}.hold_hours();
  select * into h from {{schema}}.hours where id = p_id for update;
  if h.id is null then
    return;
  end if;
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() and h.employee_id is distinct from {{schema}}.my_employee() then
    raise exception 'You can only write down your own hours.' using errcode = '42501';
  end if;
  if h.state = 'approved' then
    raise exception 'These hours are approved. Ask the office to change them.' using errcode = '23514', detail = 'approved';
  end if;
  delete from {{schema}}.hours where id = p_id;
end;
$$;

-- Internal: the approved hours of somebody who is paid by the hour that no payslip holds yet.
create function {{schema}}.hours_to_pay(p_employee_id uuid, p_until date)
returns setof {{schema}}.hours language sql stable security definer set search_path = '' as $$
  select h.* from {{schema}}.hours h join {{schema}}.employees e on e.id = h.employee_id
  where h.employee_id = p_employee_id and e.pay_by = 'hour' and h.state = 'approved' and h.payslip_id is null
    and h.worked_on between e.hourly_from and p_until;
$$;

-- What is still owed for hours cannot be forgotten by a change of the way somebody is paid.
create function {{schema}}.way_of_pay()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.pay_by = 'hour' and new.hourly_from is null then
    new.hourly_from := greatest(new.start_date, date_trunc('month', {{schema}}.business_today())::date);
  end if;
  -- Who somebody is decides whose hours they may approve, so only the Owner says it.
  if new.user_id is not null and (tg_op = 'INSERT' or new.user_id is distinct from old.user_id) then
    if not exists (select 1 from {{schema}}.memberships m where m.user_id = new.user_id) then
      raise exception 'Choose somebody who works with this system' using errcode = '23514', detail = 'user';
    end if;
  end if;
  if (select auth.uid()) is not null and not {{schema}}.is_finance_owner()
    and new.user_id is distinct from (case when tg_op = 'UPDATE' then old.user_id end) then
    raise exception 'Only the Owner can choose who signs in for whom.' using errcode = '42501', detail = 'user';
  end if;
  if tg_op = 'UPDATE' and old.pay_by = 'hour' and (new.pay_by <> 'hour' or new.hourly_from > old.hourly_from)
    and exists (select 1 from {{schema}}.hours h where h.employee_id = new.id and h.state = 'approved' and h.payslip_id is null
      and h.worked_on >= old.hourly_from and (new.pay_by <> 'hour' or h.worked_on < new.hourly_from)) then
    raise exception 'Some approved hours are not paid yet. Pay them first.' using errcode = '23514', detail = 'hours_open';
  end if;
  return new;
end;
$$;
create trigger way_of_pay before insert or update on {{schema}}.employees for each row execute function {{schema}}.way_of_pay();

-- Internal: what each payslip costs, on the branch of the person and on the projects of their hours.
create function {{schema}}.pay_places(p_run_id uuid)
returns table (currency text, project_id uuid, branch_id uuid, pay bigint, employer bigint, loans bigint)
language sql stable security definer set search_path = '' as $$
  with slips as (
    select s.id, s.currency, s.employer_minor, s.minutes, w.period_month, e.id as employee_id, e.month_hours,
      case when {{schema}}.feature_on('branches') then e.branch_id end as branch_id,
      coalesce(l.loans, 0)::bigint as loans, (s.gross_minor - coalesce(l.kept, 0) - coalesce(l.loans, 0))::bigint as pay
    from {{schema}}.payslips s
    join {{schema}}.payroll_runs w on w.id = s.payroll_run_id
    join {{schema}}.employees e on e.id = s.employee_id
    left join lateral (
      select sum(x.amount_minor) filter (where x.kind = 'loan') as loans,
        -- What the business keeps makes salaries cost less.
        sum(x.amount_minor) filter (where x.kind = 'deduction' and not x.handed_over) as kept
      from {{schema}}.payslip_lines x where x.payslip_id = s.id) l on true
    where s.payroll_run_id = p_run_id
  ),
  worked as (
    select s.id, h.project_id, sum(h.minutes)::numeric as minutes
    from slips s join {{schema}}.hours h on h.employee_id = s.employee_id and case when s.minutes is not null then h.payslip_id = s.id
      else s.month_hours is not null and h.state = 'approved' and h.worked_on >= s.period_month
        and h.worked_on < (s.period_month + interval '1 month')::date end
    group by s.id, h.project_id
  ),
  shares as (
    select w.id, w.project_id, w.minutes from worked w where w.project_id is not null
    union all
    -- The rest of a normal month, and hours for no project. Somebody without hours has one share.
    select s.id, null, case when s.minutes is not null or s.month_hours is null
        then coalesce((select w.minutes from worked w where w.id = s.id and w.project_id is null),
          case when exists (select 1 from worked w where w.id = s.id) then 0 else 1 end)
      else greatest(s.month_hours * 60, (select coalesce(sum(w.minutes), 0) from worked w where w.id = s.id))
        - (select coalesce(sum(w.minutes), 0) from worked w where w.id = s.id and w.project_id is not null) end
    from slips s
  ),
  lists as (
    select x.id, array_agg(x.project_id order by x.minutes desc, x.project_id) as projects,
      array_agg(x.minutes order by x.minutes desc, x.project_id) as minutes
    from shares x where x.minutes > 0 group by x.id
  )
  select s.currency, u.project_id, s.branch_id, sum(sign(s.pay) * u.pay)::bigint, sum(u.employer)::bigint, sum(u.loans)::bigint
  from slips s join lists l on l.id = s.id
  cross join lateral unnest(l.projects, {{schema}}.split_minor(abs(s.pay), l.minutes), {{schema}}.split_minor(s.employer_minor, l.minutes),
    {{schema}}.split_minor(s.loans, l.minutes)) as u (project_id, pay, employer, loans)
  group by s.currency, u.project_id, s.branch_id;
$$;

-- Internal: the lines of the ledger for one part of the cost of a payroll in the currency of `p_line`. `p_base` is its value
-- when that is known already.
create function {{schema}}.pay_side_by_place(p_run_id uuid, p_part text, p_line jsonb, p_base bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
  with x as (
    select row_number() over (order by p.project_id nulls first, p.branch_id nulls first) as n, p.project_id, p.branch_id,
      case p_part when 'pay' then p.pay when 'employer' then p.employer else p.loans end as amount
    from {{schema}}.pay_places(p_run_id) p where p.currency = p_line ->> 'currency'
  )
  select coalesce(jsonb_agg(y.v order by x.n), '[]') from x
  left join unnest(case when p_base is not null then {{schema}}.split_minor(p_base, (select array_agg(z.amount::numeric order by z.n) from x z)) end)
    with ordinality as b (base, n) on b.n = x.n
  cross join lateral jsonb_array_elements({{schema}}.pay_side(p_line || jsonb_build_object('project', x.project_id, 'branch', x.branch_id)
    || case when p_base is not null then jsonb_build_object('base', b.base) else '{}' end, 'debit', x.amount)) y (v);
$$;

-- Internal: shares money that pays a debt of a payroll as the payroll shared its cost.
create function {{schema}}.places_of_due(p_due_id uuid, p_key text, p_amount bigint, p_base bigint)
returns table (n bigint, project_id uuid, branch_id uuid, amount bigint, base bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_projects uuid[];
  v_branches uuid[];
  v_weights numeric[];
begin
  select array_agg(x.project_id order by x.cost desc, x.project_id, x.branch_id), array_agg(x.branch_id order by x.cost desc, x.project_id, x.branch_id),
    array_agg(x.cost order by x.cost desc, x.project_id, x.branch_id) into v_projects, v_branches, v_weights
  from (
    select l.project_id, l.branch_id, sum(l.debit_minor - l.credit_minor)::numeric as cost
    from {{schema}}.payroll_dues d
    join {{schema}}.journal_lines l on l.entry_id = d.entry_id and l.currency = d.currency and l.account_id = {{schema}}.account_for(p_key)
    where d.id = p_due_id group by l.project_id, l.branch_id
  ) x where x.cost > 0;
  if v_weights is null then
    return query select 1::bigint, null::uuid, null::uuid, p_amount, p_base;
    return;
  end if;
  return query
  select u.n, u.project_id, u.branch_id, (sign(p_amount) * u.amount)::bigint, (sign(p_base) * u.base)::bigint
  from unnest(v_projects, v_branches, {{schema}}.split_minor(abs(p_amount), v_weights), {{schema}}.split_minor(abs(p_base), v_weights))
    with ordinality as u (project_id, branch_id, amount, base, n);
end;
$$;

-- Internal: as before, and with somebody who is paid by the hour: the approved hours that no payslip holds yet, also of
-- a month before.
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
  v_minutes int;
begin
  select * into r from {{schema}}.payroll_runs where id = p_run_id;
  v_end := (r.period_month + interval '1 month')::date - 1;
  perform set_config('corex.payroll_workflow', 'on', true);
  delete from {{schema}}.payslip_lines x using {{schema}}.payslips s where s.id = x.payslip_id and s.payroll_run_id = p_run_id;
  for e in
    select * from {{schema}}.employees x
    where x.status = 'active' and x.start_date <= v_end and (x.end_date is null or x.end_date >= r.period_month
      or (x.pay_by = 'hour' and exists (select 1 from {{schema}}.hours_to_pay(x.id, v_end))))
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
    v_minutes := null;
    if e.pay_by = 'hour' then
      select coalesce(sum(h.minutes), 0) into v_minutes from {{schema}}.hours_to_pay(e.id, v_end) h;
    end if;
    -- An amount entered for this month alone goes before both.
    v_base := case when c.amount_minor is not null then c.amount_minor
      when v_minutes is not null then {{schema}}.check_minor({{schema}}.divide_rounded(e.base_salary_minor::numeric * v_minutes, 60))
      else e.base_salary_minor end;
    perform {{schema}}.pay_line(v_slip, 'base', case when c.amount_minor is not null then c.name when v_minutes is not null then 'Hours worked'
      else 'Base salary' end, v_base);
    update {{schema}}.payslips set minutes = v_minutes, hour_minor = case when v_minutes is not null then e.base_salary_minor end
    where id = v_slip;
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

-- Internal: what this payroll owes, and its entry in the books. The cost stands on the branch of each person, and on
-- the projects they worked on.
create or replace function {{schema}}.book_payroll(p_run {{schema}}.payroll_runs, p_day date)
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
    select s.currency, coalesce(sum((select sum(x.amount_minor) from {{schema}}.payslip_lines x where x.payslip_id = s.id and x.kind = 'loan')), 0)::bigint as loans
    from {{schema}}.payslips s where s.payroll_run_id = p_run.id group by s.currency order by s.currency
  loop
    v_rate := {{schema}}.pay_rate(p_run.rates, c.currency) || jsonb_build_object('currency', c.currency);
    v_lines := v_lines
      || {{schema}}.pay_side_by_place(p_run.id, 'pay', v_rate || '{"key": "salaries", "only_billed": true}', null)
      || {{schema}}.pay_side_by_place(p_run.id, 'employer', v_rate || '{"key": "employer_social", "only_billed": true}', null);
    -- The money of an advance went out before, so on paid basis it counts now.
    if c.loans > 0 then
      v_loans := {{schema}}.convert_minor(c.loans, c.currency, {{schema}}.main_currency(), (v_rate ->> 'rate')::numeric, (v_rate ->> 'divides')::boolean);
      v_lines := v_lines || {{schema}}.pay_side_by_place(p_run.id, 'loans', v_rate || '{"key": "salaries"}', v_loans);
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

-- `p_print` is what the person saw (payroll_print). With other figures now, nothing is approved. The hours it pays are
-- marked in the same step (FIN-57).
create or replace function {{schema}}.approve_payroll_run(p_run_id uuid, p_print text default null)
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
  -- Nobody approves or changes hours until this is done.
  perform {{schema}}.hold_hours();
  perform {{schema}}.fill_payroll_rates(p_run_id, '{}');
  v_count := {{schema}}.calculate_payslips(p_run_id);
  if v_count = 0 then
    raise exception 'There are no active employees to pay' using errcode = '23514';
  end if;
  if p_print is not null and p_print is distinct from {{schema}}.payroll_print(p_run_id) then
    raise exception 'Something changed since you opened this payroll. Look at it again.' using errcode = '23514', detail = 'changed';
  end if;
  update {{schema}}.hours h set payslip_id = s.id
  from {{schema}}.payslips s where s.payroll_run_id = p_run_id and s.minutes is not null
    and h.id in (select x.id from {{schema}}.hours_to_pay(s.employee_id, (r.period_month + interval '1 month')::date - 1) x);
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

create or replace function {{schema}}.reopen_payroll_run(p_run_id uuid, p_reason text)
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
  perform {{schema}}.hold_hours();
  update {{schema}}.hours set payslip_id = null where payslip_id in (select s.id from {{schema}}.payslips s where s.payroll_run_id = p_run_id);
  perform set_config('corex.payroll_workflow', 'on', true);
  update {{schema}}.payroll_runs set status = 'draft', approved_by = null, approved_at = null, booked_on = null where id = p_run_id;
  perform set_config('corex.payroll_workflow', '', true);
  perform set_config('corex.audit_reason', '', true);
end;
$$;

create or replace function {{schema}}.settle_dues(p_entry_id uuid, p_uses jsonb)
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
  insert into {{schema}}.paid_lines (entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor, base_credit_minor,
    project_id, branch_id)
  select v_entry, row_number() over (order by x.due, x.key desc, w.n), e.entry_date, {{schema}}.account_for(x.key), x.due, w.amount,
    greatest(w.base, 0), greatest(-w.base, 0), w.project_id, w.branch_id
  from (
    select p.due, k.key, case k.key when 'salaries' then p.amount - w.employer else w.employer end as amount,
      case k.key when 'salaries' then p.base - w.employer_base else w.employer_base end as base
    from jsonb_to_recordset(v_paid) as p (due uuid, amount bigint, base bigint, employee bigint, whole bigint)
    cross join lateral (select round(p.amount::numeric * (p.whole - p.employee) / p.whole)::bigint as employer,
      round(p.base::numeric * (p.whole - p.employee) / p.whole)::bigint as employer_base) w
    cross join (values ('salaries'), ('employer_social')) k (key)
  ) x
  -- On the projects and branches where the payroll put this cost.
  cross join lateral {{schema}}.places_of_due(x.due, x.key, x.amount, x.base) w
  where w.amount <> 0 or w.base <> 0;
end;
$$;

-- Makes a draft of an invoice from approved hours of one project. `p`: {project, hours: [id], price, per: one | person | day,
-- text, tax, account}. Two people at the same moment: the second one is told that the hours are on an invoice.
create function {{schema}}.bill_hours(p_invoice_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
  v_project {{schema}}.projects;
  v_plan {{schema}}.project_plans;
  v_price bigint := (p ->> 'price')::bigint;
  v_per text := coalesce(p ->> 'per', 'one');
  v_text text := left(trim(coalesce(p ->> 'text', '')), 400);
  v_lines jsonb;
  v_count int;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('hours');
  select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(coalesce(nullif(p -> 'hours', 'null'), '[]')) x;
  if v_ids is null then
    raise exception 'Choose the hours for this invoice' using errcode = '23514', detail = 'hours';
  end if;
  perform {{schema}}.hold_hours();
  if exists (select 1 from {{schema}}.sales_invoices i where i.id = p_invoice_id) then
    if (select count(*) from {{schema}}.hours h where h.id = any (v_ids) and h.invoice_id = p_invoice_id) = cardinality(v_ids) then
      return p_invoice_id;
    end if;
    raise exception 'This invoice was already saved with other details.' using errcode = '23505';
  end if;
  select * into v_project from {{schema}}.projects where id = (p ->> 'project')::uuid;
  if v_project.id is null or v_project.contact_id is null then
    raise exception 'This project has no customer yet.' using errcode = '23514', detail = 'contact';
  end if;
  select * into v_plan from {{schema}}.project_plans where project_id = v_project.id;
  v_price := coalesce(v_price, v_plan.hour_price_minor);
  if coalesce(v_price, 0) <= 0 then
    raise exception 'Enter the price of an hour' using errcode = '23514', detail = 'price';
  end if;
  if v_text = '' then
    v_text := v_project.name;
  end if;
  perform 1 from {{schema}}.hours h where h.id = any (v_ids) order by h.id for update;
  select count(*) into v_count from {{schema}}.hours h where h.id = any (v_ids) and h.project_id = v_project.id and h.billable
    and h.state = 'approved' and h.invoice_id is null;
  if v_count <> cardinality(v_ids) then
    raise exception 'Some of these hours are on another invoice or were changed. Look at the list again.'
      using errcode = '23514', detail = 'changed';
  end if;
  select jsonb_agg(jsonb_build_object('description', x.name, 'quantity', round(x.minutes / 60.0, 4), 'price', v_price,
      'tax', p ->> 'tax', 'account', p ->> 'account', 'project', v_project.id, 'branch', v_project.branch_id) order by x.day, x.name) into v_lines
  from (
    select sum(h.minutes) as minutes, case when v_per = 'day' then h.worked_on end as day,
      v_text || case v_per when 'person' then ': ' || trim(e.first_name || ' ' || e.last_name)
        when 'day' then ', ' || to_char(h.worked_on, 'FMDD FMMonth YYYY') else '' end as name
    from {{schema}}.hours h join {{schema}}.employees e on e.id = h.employee_id where h.id = any (v_ids)
    group by 2, 3
  ) x;
  perform {{schema}}.save_sales_invoice(p_invoice_id, v_project.contact_id, coalesce(p ->> 'currency', v_plan.hour_currency, {{schema}}.main_currency()),
    null, null, v_lines);
  update {{schema}}.hours set invoice_id = p_invoice_id where id = any (v_ids);
  return p_invoice_id;
end;
$$;

-- The hours of a draft can be billed another time after all. The lines of the draft stay as they are.
create function {{schema}}.take_hours_off(p_invoice_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_count int;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_hours();
  perform 1 from {{schema}}.sales_invoices i where i.id = p_invoice_id and i.status = 'draft' for update;
  if not found then
    raise exception 'Only the hours of a draft can be taken off. Cancel the invoice instead.' using errcode = '23514';
  end if;
  update {{schema}}.hours set invoice_id = null where invoice_id = p_invoice_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- An invoice that is cancelled, or a draft that is deleted, gives its hours back.
create function {{schema}}.hours_come_back()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.hours h where h.invoice_id = old.id) then
    update {{schema}}.hours set invoice_id = null where invoice_id = old.id;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger hours_come_back before delete on {{schema}}.sales_invoices for each row execute function {{schema}}.hours_come_back();
create trigger hours_come_back_void after update of status on {{schema}}.sales_invoices
  for each row when (new.status = 'void' and old.status <> 'void') execute function {{schema}}.hours_come_back();

-- Reports ---------------------------------------------------------------------------------------------------

-- Income and costs with their label. The same lines as profit_lines(), so all parts together are the whole business (FIN-53).
create function {{schema}}.place_lines(p_from date, p_to date, p_basis text)
returns table (entry_id uuid, entry_date date, account_id uuid, contact_id uuid, project_id uuid, branch_id uuid, type text, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select l.entry_id, l.entry_date, l.account_id, l.contact_id, l.project_id, l.branch_id, c.type,
    case c.type when 'income' then l.base_credit_minor - l.base_debit_minor else l.base_debit_minor - l.base_credit_minor end
  from {{schema}}.journal_lines l
  join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
  where l.entry_date between p_from and p_to and (p_basis = 'billed' or not l.only_billed) and l.base_credit_minor <> l.base_debit_minor
  union all
  select p.entry_id, p.entry_date, p.account_id, p.contact_id, p.project_id, p.branch_id, c.type,
    case c.type when 'income' then p.base_credit_minor - p.base_debit_minor else p.base_debit_minor - p.base_credit_minor end
  from {{schema}}.paid_lines p
  join {{schema}}.chart_accounts c on c.id = p.account_id and c.type in ('income', 'cost')
  where p_basis = 'paid' and p.entry_date between p_from and p_to and p.base_credit_minor <> p.base_debit_minor;
$$;

-- Profit and loss of each project, or of each branch and department. An empty part is what has no label.
create function {{schema}}.profit_by_place(p_from date, p_to date, p_basis text, p_by text)
returns table (place_id uuid, account_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select case p_by when 'project' then l.project_id else l.branch_id end, l.account_id, sum(l.amount)::bigint
  from {{schema}}.place_lines(p_from, p_to, p_basis) l
  group by 1, 2 having sum(l.amount) <> 0;
$$;

-- The entries behind a figure of one project or branch. `p_place` empty: what has no label. A branch with its departments.
create function {{schema}}.entries_of_place(p_by text, p_place uuid, p_account_id uuid, p_from date, p_to date, p_basis text)
returns table (
  entry_no bigint, entry_id uuid, entry_date date, source_kind text, source_id uuid, memo text, contact text, amount bigint, total bigint
)
language sql stable security invoker set search_path = '' as $$
  with behind as (
    select l.entry_id, l.contact_id, l.amount * case when p_account_id is null and l.type = 'cost' then -1 else 1 end as amount
    from {{schema}}.place_lines(p_from, p_to, p_basis) l
    where (p_account_id is null or l.account_id = p_account_id) and case p_by when 'project' then l.project_id is not distinct from p_place
      else l.branch_id is not distinct from p_place
        or (p_place is not null and l.branch_id in (select b.id from {{schema}}.branches b where b.parent_id = p_place)) end
  )
  select e.entry_no, e.id, e.entry_date, e.source_kind, e.source_id, e.memo, min(x.name), sum(b.amount)::bigint,
    (sum(sum(b.amount)) over ())::bigint
  from behind b join {{schema}}.journal_entries e on e.id = b.entry_id
  left join {{schema}}.counterparties x on x.id = b.contact_id
  group by e.id having sum(b.amount) <> 0;
$$;

-- What each project of a page came to since it started, with its hours.
create function {{schema}}.project_figures(p_ids uuid[], p_basis text)
returns table (project_id uuid, income bigint, cost bigint, minutes bigint, open_minutes bigint, waiting_minutes bigint)
language sql stable security invoker set search_path = '' as $$
  with money as (
    select l.project_id, c.type, sum(case c.type when 'income' then l.base_credit_minor - l.base_debit_minor
      else l.base_debit_minor - l.base_credit_minor end) as amount
    from {{schema}}.journal_lines l join {{schema}}.chart_accounts c on c.id = l.account_id
    where l.project_id = any (p_ids) and (p_basis = 'billed' or not l.only_billed) group by 1, 2
    union all
    select p.project_id, c.type, sum(case c.type when 'income' then p.base_credit_minor - p.base_debit_minor
      else p.base_debit_minor - p.base_credit_minor end)
    from {{schema}}.paid_lines p join {{schema}}.chart_accounts c on c.id = p.account_id
    where p_basis = 'paid' and p.project_id = any (p_ids) group by 1, 2
  ),
  time as (
    select h.project_id, sum(h.minutes) filter (where h.state = 'approved') as minutes,
      sum(h.minutes) filter (where h.state = 'approved' and h.billable and h.invoice_id is null) as open_minutes,
      sum(h.minutes) filter (where h.state = 'waiting') as waiting_minutes
    from {{schema}}.hours h where h.project_id = any (p_ids) group by 1
  )
  select x.id, coalesce((select sum(m.amount) from money m where m.project_id = x.id and m.type = 'income'), 0)::bigint,
    coalesce((select sum(m.amount) from money m where m.project_id = x.id and m.type = 'cost'), 0)::bigint,
    coalesce(t.minutes, 0)::bigint, coalesce(t.open_minutes, 0)::bigint, coalesce(t.waiting_minutes, 0)::bigint
  from unnest(p_ids) x (id) left join time t on t.project_id = x.id;
$$;

-- Hours in one line for each person: what is approved, what waits, and what no payslip and no invoice holds yet.
create function {{schema}}.hours_totals(p_from date, p_to date)
returns table (employee_id uuid, minutes bigint, waiting bigint, billable bigint, unbilled bigint, unpaid bigint)
language sql stable security definer set search_path = '' as $$
  select h.employee_id, coalesce(sum(h.minutes) filter (where h.state = 'approved'), 0)::bigint,
    coalesce(sum(h.minutes) filter (where h.state = 'waiting'), 0)::bigint,
    coalesce(sum(h.minutes) filter (where h.state = 'approved' and h.billable), 0)::bigint,
    coalesce(sum(h.minutes) filter (where h.state = 'approved' and h.billable and h.invoice_id is null), 0)::bigint,
    -- Only for people who are paid by the hour.
    coalesce(sum(h.minutes) filter (where h.state = 'approved' and h.payslip_id is null and e.pay_by = 'hour'
      and h.worked_on >= e.hourly_from), 0)::bigint
  from {{schema}}.hours h join {{schema}}.employees e on e.id = h.employee_id
  where h.worked_on between p_from and p_to
    and ((select auth.uid()) is null or (select {{schema}}.can_read_books()) or h.employee_id = (select {{schema}}.my_employee()))
  group by h.employee_id;
$$;

create or replace function {{schema}}.book_device_work(d {{schema}}.devices, p_id uuid, p_kind text, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date := (p ->> 'date')::date;
  v_rate numeric := (p ->> 'rate')::numeric;
  v_divides boolean := coalesce((p ->> 'divides')::boolean, false);
  v_finish boolean := coalesce((p ->> 'finish')::boolean, false);
  v_number bigint := case when p_kind = 'invoice' then (p ->> 'number')::bigint end;
  v_series text := coalesce(p ->> 'series', '');
  v_total bigint;
  v_uses jsonb;
begin
  if p_kind not in ('contact', 'hours') then
    if v_date is null then
      raise exception 'Enter the date' using errcode = '23514';
    end if;
    if v_date > {{schema}}.business_today() then
      raise exception 'This day has not come yet' using errcode = '23514', detail = 'future';
    end if;
    -- Nothing slips into a month that was closed in the meantime (FIN-37), a bill neither.
    perform {{schema}}.hold_month(v_date);
  end if;

  if p_kind = 'contact' then
    perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
    insert into {{schema}}.counterparties (id, name, type, phone, email, address, tax_number, note)
    values (p_id, p ->> 'name', p ->> 'type', p ->> 'phone', p ->> 'email', p ->> 'address', p ->> 'tax_number', p ->> 'note')
    on conflict (id) do nothing;
  elsif p_kind = 'hours' then
    perform {{schema}}.save_hours(p_id, p - 'date' || jsonb_build_object('date', v_date));
  elsif p_kind = 'money' then
    perform {{schema}}.record_money(p_id, p ->> 'kind', v_date, (p ->> 'account')::uuid, (p ->> 'amount')::bigint,
      p -> 'parts', (p ->> 'contact')::uuid, p ->> 'memo', p ->> 'reference', v_rate, v_divides);
  elsif p_kind = 'count' then
    perform {{schema}}.count_cash(p_id, (p ->> 'account')::uuid, v_date, (p ->> 'counted')::bigint, (p ->> 'seen')::bigint,
      p ->> 'reason', nullif(p -> 'pieces', 'null'::jsonb), v_rate, v_divides);
  elsif p_kind = 'payment' then
    -- Two devices at the same moment: the second one waits here and then sees the first.
    perform 1 from {{schema}}.sales_invoices i
    where i.id in (select (x ->> 'invoice')::uuid from jsonb_array_elements(p -> 'uses') x) order by i.id for update;
    v_uses := {{schema}}.uses_left(p -> 'uses');
    if (select coalesce(sum((x ->> 'amount')::bigint), 0) from jsonb_array_elements(v_uses) x)
      < (select coalesce(sum((x ->> 'amount')::bigint), 0) from jsonb_array_elements(p -> 'uses') x) then
      perform set_config('corex.question', 'paid_twice', true);
      -- An invoice in another currency is paid whole or not at all.
      if exists (select 1 from jsonb_array_elements(p -> 'uses') x
        join {{schema}}.sales_invoices i on i.id = (x ->> 'invoice')::uuid
        join {{schema}}.accounts a on a.id = (p ->> 'account')::uuid where i.currency <> a.currency) then
        v_uses := '[]';
      end if;
    end if;
    perform {{schema}}.receive_customer_money(p_id, (p ->> 'contact')::uuid, (p ->> 'amount')::bigint, p ->> 'method',
      (p ->> 'account')::uuid, v_date, v_uses, p ->> 'reference', v_rate, v_divides);
  elsif p_kind = 'quote' then
    perform {{schema}}.save_quote(p_id, (p ->> 'contact')::uuid, p ->> 'currency', (p ->> 'until')::date, p ->> 'notes',
      p -> 'lines', jsonb_build_object('date', v_date, 'reference', p ->> 'reference', 'tax_included', p -> 'tax_included'));
    if v_finish then
      perform {{schema}}.send_quote(p_id, v_date);
    end if;
    select total_minor into v_total from {{schema}}.quotes where id = p_id;
  elsif p_kind = 'bill' then
    perform {{schema}}.save_bill(p_id, p - array['finish', 'rate', 'divides', 'total', 'sure']);
    if v_finish then
      -- Only the office says that a bill much like another one is a bill of its own (0018).
      perform {{schema}}.book_bill(p_id, coalesce((p ->> 'sure')::boolean, false), v_rate, v_divides);
    end if;
    select total_minor into v_total from {{schema}}.bills where id = p_id;
  elsif p_kind = 'invoice' then
    perform {{schema}}.save_sales_invoice(p_id, (p ->> 'contact')::uuid, p ->> 'currency', (p ->> 'due')::date, p ->> 'notes',
      p -> 'lines', jsonb_build_object('date', v_date, 'reference', p ->> 'reference', 'tax_included', p -> 'tax_included'));
    if v_number is not null then
      if v_number <= 0 or v_series not in ('', d.series) then
        raise exception 'The number of this invoice is not one of this device.' using errcode = '23514';
      end if;
      if v_series = '' and not exists (select 1 from {{schema}}.device_rules r where r.holder_id = d.id) then
        raise exception 'This device does not hold the invoice numbers any more.' using errcode = '23514', detail = 'numbers';
      end if;
      if exists (select 1 from {{schema}}.sales_invoices i where i.series = v_series and i.number = v_number and i.id <> p_id) then
        raise exception 'Another invoice has this number already.' using errcode = '23505', detail = 'numbers';
      end if;
      perform {{schema}}.number_sales_invoice(p_id, v_date, v_rate, v_divides, v_series, v_number);
      if v_series = '' then
        insert into {{schema}}.number_sequences as n (name, last_number) values ('sales_invoice', v_number)
        on conflict (name) do update set last_number = greatest(n.last_number, excluded.last_number);
      end if;
    elsif v_finish then
      perform {{schema}}.issue_sales_invoice(p_id, v_date, v_rate, v_divides);
    end if;
    select total_minor into v_total from {{schema}}.sales_invoices where id = p_id;
  else
    raise exception 'This kind of work is not known.' using errcode = '23514';
  end if;
  -- The customer has the paper already, so the books never say something else in silence.
  if p ->> 'total' is not null and v_total is distinct from (p ->> 'total')::bigint then
    raise exception 'The total on the device was another one. A tax changed in the meantime.' using errcode = '23514',
      detail = jsonb_build_object('total', v_total)::text;
  end if;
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
      'bank_reports', 'bank_matches', 'bank_rules', 'bank_starts', 'day_totals', 'files', 'categories', 'expense_requests', 'cost_spreads',
      'chart_accounts', 'exchange_rates') then 'money'
    when p_table in ('sales_invoices', 'credit_notes', 'quotes', 'sales_payments', 'refunds', 'items', 'document_links',
      'messages') then 'sales'
    when p_table in ('bills', 'supplier_notes', 'supplier_payments', 'supplier_refunds', 'payment_runs', 'payee_details', 'supplier_taxes') then 'bills'
    when p_table in ('counterparties', 'repeating') then 'contacts'
    when p_table in ('tax_returns', 'tax_payments', 'taxes', 'tax_rates', 'tax_setup', 'tax_due_rules', 'tax_office_marks', 'kept_taxes') then 'taxes'
    when p_table in ('employees', 'employee_components', 'pay_components', 'payroll_runs', 'pay_rules', 'pay_rule_versions',
      'pay_rule_exceptions', 'pay_openings', 'pay_changes', 'staff_loans', 'hours') then 'payroll'
    when p_table in ('months', 'business_years', 'month_requests', 'month_openings') then 'closing'
    when p_table in ('budget_amounts', 'expected_items', 'projects', 'project_plans', 'branches', 'place_changes') then 'plans'
    when p_table = 'exports' then 'files'
    when p_table in ('settings', 'business', 'memberships', 'staff_rights', 'readers', 'package', 'features',
      'document_look', 'pay_details', 'reminder_steps', 'device_rules', 'devices', 'day_shops', 'day_accounts',
      'currencies', 'connections', 'payment_connections', 'payment_formats') then 'settings'
  end;
$$;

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
    -- Tax kept back from suppliers: late, and due within a week.
    'kept_tax', (select jsonb_build_object('late', count(*) filter (where d.due_on < t.today),
        'late_base', coalesce(sum(d.base_minor) filter (where d.due_on < t.today), 0),
        'soon', count(*) filter (where d.due_on between t.today and t.today + 7),
        'soon_base', coalesce(sum(d.base_minor) filter (where d.due_on between t.today and t.today + 7), 0))
      from {{schema}}.supplier_taxes d cross join (select {{schema}}.business_today() as today) t
      where d.status = 'posted' and d.paid_id is null),
    -- Expenses above the limit: of others, and my own.
    'expenses', (select jsonb_build_object('others', count(*) filter (where q.asked_by is distinct from (select auth.uid())),
        'mine', count(*) filter (where q.asked_by = (select auth.uid())))
      from {{schema}}.expense_requests q where q.state = 'waiting'),
    -- Hours that this person may approve.
    'hours', (select coalesce(sum(x.n), 0) from (
        select h.employee_id, count(*) as n from {{schema}}.hours h where h.state = 'waiting' group by h.employee_id
      ) x where {{schema}}.may_answer_hours(x.employee_id)),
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

-- Access ----------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['branches', 'projects', 'project_plans', 'place_changes', 'hours'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
  end loop;
  foreach t in array array['branches', 'projects', 'project_plans', 'place_changes'] loop
    execute format('create trigger %I before delete on {{schema}}.%I for each row execute function {{schema}}.never_delete()', t || '_kept', t);
  end loop;
  foreach f in array array['save_branch(uuid, jsonb)', 'save_project(uuid, jsonb)', 'finish_project(uuid, boolean)', 'set_shop_branch(uuid, uuid)',
    'set_place(text, uuid, uuid, uuid)', 'my_employee()', 'hours_people()', 'may_answer_hours(uuid)', 'save_hours(uuid, jsonb)',
    'answer_hours(uuid[], boolean, text)', 'drop_hours(uuid)', 'bill_hours(uuid, jsonb)', 'take_hours_off(uuid)',
    'place_lines(date, date, text)', 'profit_by_place(date, date, text, text)', 'entries_of_place(text, uuid, uuid, date, date, text)',
    'project_figures(uuid[], text)', 'hours_totals(date, date)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
-- Everybody chooses from these lists.
create policy branches_read on {{schema}}.branches for select to authenticated using ((select {{schema}}.is_member()));
create policy projects_read on {{schema}}.projects for select to authenticated using ((select {{schema}}.is_member()));
create policy project_plans_read on {{schema}}.project_plans for select to authenticated using ((select {{schema}}.can_read_books()));
create policy place_changes_read on {{schema}}.place_changes for select to authenticated using ((select {{schema}}.can_read_books()));
create policy hours_read on {{schema}}.hours for select to authenticated
  using ((select {{schema}}.can_read_books()) or employee_id = (select {{schema}}.my_employee()));
