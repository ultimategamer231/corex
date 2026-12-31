-- Corex Finance, grants (docs/finance-plan.md, block F21): donors, money with a purpose, costs that several grants share, and
-- the donor report. FIN-59 to FIN-61, FIN-111 to FIN-113.
-- A grant hangs on projects, so everything that can say its project (money, bills, hours, payroll, stock) says its grant too.
-- The ledger keeps both sides of an entry equal for each grant (FIN-64): what a grant paid from the common money stands on the
-- account "Between grants and own money", which is always zero in total.

-- Accounts and parts ------------------------------------------------------------------------------------------------

alter function {{schema}}.chart_template(text) rename to chart_template_before_grants;
create function {{schema}}.chart_template(p_kind text)
returns table (code text, name text, type text, section text, cash_flow text, key text, everyday boolean)
language sql immutable set search_path = '' as $$
  select * from {{schema}}.chart_template_before_grants(p_kind)
  union all
  select t.* from (values
    ('1260', 'Grants donors still owe', 'asset', 'owed_to_us', 'daily', 'grants_owed', false),
    ('2610', 'Between grants and own money', 'liability', 'other', 'daily', 'grants_between', false),
    ('5030', 'Equipment for projects', 'cost', 'goods', 'daily', null, true)
  ) as t (code, name, type, section, cash_flow, key, everyday) where p_kind = 'ngo';
$$;

create or replace function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null), ('paying', 'business', null), ('approvals', 'business', null), ('kept_tax', 'business', null),
    ('budgets', 'business', null), ('forecast', 'business', null), ('spreading', 'business', null),
    ('projects', 'business', null), ('branches', 'business', null), ('hours', 'business', null),
    ('stock', 'business', null), ('things', 'business', null), ('loans', 'business', null), ('grants', 'ngo', 'projects');
$$;
select {{schema}}.fill_features();

-- Tables ------------------------------------------------------------------------------------------------------------

create table {{schema}}.grants (
  id uuid primary key,
  -- gift: money for one purpose without a budget, from anybody.
  kind text not null default 'grant' check (kind in ('grant', 'gift')),
  name text not null check (length(trim(name)) between 1 and 120),
  code text check (length(trim(code)) between 1 and 60),
  purpose text check (length(purpose) <= 1000),
  -- The donor.
  contact_id uuid references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  -- What was agreed. A gift is what came.
  amount_minor bigint check (amount_minor between 1 and 9007199254740991),
  starts_on date,
  ends_on date,
  -- A bank account that is only for this grant.
  account_id uuid references {{schema}}.accounts (id),
  -- When it counts as income: with what is spent, or at once when it comes.
  counts text not null default 'spent' check (counts in ('spent', 'received')),
  income_account_id uuid not null references {{schema}}.chart_accounts (id),
  -- A few days before this day the report is due.
  report_on date,
  state text not null default 'open' check (state in ('open', 'done')),
  -- What happened to the rest: the donor lets us keep it, or does not pay it.
  rest text check (rest in ('keep', 'waive')),
  reason text check (length(reason) <= 500),
  ended_on date,
  revision int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default {{schema}}.clock(),
  check (kind = 'gift' or amount_minor is not null),
  check (ends_on is null or starts_on is null or ends_on >= starts_on),
  check ((state = 'done') = (ended_on is not null))
);
create unique index grants_name_idx on {{schema}}.grants (lower(trim(name)));
create unique index grants_account_idx on {{schema}}.grants (account_id) where account_id is not null and state = 'open';
create index grants_contact_idx on {{schema}}.grants (contact_id) where contact_id is not null;
create index grants_state_idx on {{schema}}.grants (state, lower(name));

-- The budget the donor agreed to, in the currency of the donor. A cost belongs to the first line that names its category; a line
-- without categories takes everything else.
create table {{schema}}.grant_lines (
  id uuid primary key default gen_random_uuid(),
  grant_id uuid not null references {{schema}}.grants (id),
  line_no int not null check (line_no > 0),
  name text not null check (length(trim(name)) between 1 and 120),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  accounts uuid[] not null default '{}',
  unique (grant_id, line_no)
);

-- The rate the donor agreed to, from a day on.
create table {{schema}}.grant_rates (
  grant_id uuid not null references {{schema}}.grants (id),
  valid_from date not null,
  rate numeric(20, 10) not null check (rate > 0),
  divides boolean not null default false,
  primary key (grant_id, valid_from)
);

alter table {{schema}}.projects
  add column grant_id uuid references {{schema}}.grants (id),
  -- shared: a way to divide a cost over projects, and over the own money.
  add column kind text not null default 'project' check (kind in ('project', 'shared'));
create index projects_grant_idx on {{schema}}.projects (grant_id) where grant_id is not null;

create table {{schema}}.project_shares (
  project_id uuid not null references {{schema}}.projects (id),
  valid_from date not null,
  line_no int not null check (line_no > 0),
  -- Empty: the own money.
  part_id uuid references {{schema}}.projects (id),
  share numeric(9, 4) not null check (share > 0),
  primary key (project_id, valid_from, line_no),
  unique nulls not distinct (project_id, valid_from, part_id),
  check (part_id is distinct from project_id)
);
create index project_shares_part_idx on {{schema}}.project_shares (part_id) where part_id is not null;

-- A salary that a project or several grants pay, for the hours nobody wrote down for another project.
alter table {{schema}}.employees add column project_id uuid references {{schema}}.projects (id);

-- The Owner decided that money with a purpose may be used for something else for a while.
create table {{schema}}.purpose_uses (
  id uuid primary key,
  -- The grant whose own account is used. Empty: the common money.
  grant_id uuid references {{schema}}.grants (id),
  base_minor bigint not null check (base_minor > 0),
  reason text not null check (length(trim(reason)) between 3 and 500),
  -- back: there is enough own money again, so it does not count any more.
  state text not null default 'open' check (state in ('open', 'back')),
  made_by uuid default auth.uid(),
  made_name text default {{schema}}.my_name(),
  made_at timestamptz not null default {{schema}}.clock(),
  back_at timestamptz,
  check ((state = 'back') = (back_at is not null))
);
create index purpose_uses_open_idx on {{schema}}.purpose_uses (grant_id) where state = 'open';

alter table {{schema}}.paid_lines add constraint paid_lines_grant_fkey foreign key (grant_id) references {{schema}}.grants (id);
alter table {{schema}}.journal_lines add constraint journal_lines_grant_fkey foreign key (grant_id) references {{schema}}.grants (id);
create index paid_lines_grant_idx on {{schema}}.paid_lines (grant_id, entry_date) where grant_id is not null;

alter table {{schema}}.money_entries drop constraint money_entries_for_kind_check;
alter table {{schema}}.money_entries add constraint money_entries_for_kind_check check (for_kind in
  ('direct', 'sales_payment', 'refund', 'supplier_payment', 'supplier_refund', 'payroll', 'payroll_due', 'staff_loan', 'tax', 'kept_tax',
    'loan', 'loan_payment', 'grant_back'));

-- The label on a line -------------------------------------------------------------------------------------------------

-- As before, and only a cost can be divided.
create or replace function {{schema}}.new_place()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  p {{schema}}.projects;
  v_cost boolean;
begin
  if new.project_id is not null and not {{schema}}.feature_on('projects') then
    new.project_id := null;
  end if;
  if new.branch_id is not null and not {{schema}}.feature_on('branches') then
    new.branch_id := null;
  end if;
  if new.project_id is not null then
    select * into p from {{schema}}.projects x where x.id = new.project_id;
    if p.state = 'done' then
      raise exception 'The project "%" is finished. Choose another one, or open it again.', p.name
        using errcode = '23514', detail = 'project_done';
    end if;
    if p.kind = 'shared' then
      v_cost := tg_table_name <> 'sales_lines' and exists (select 1 from {{schema}}.chart_accounts c
        where c.id = (to_jsonb(new) ->> 'account_id')::uuid and c.type = 'cost');
      if not v_cost then
        raise exception 'Only a cost can be divided. Choose one project for this.' using errcode = '23514', detail = 'project_shared';
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Internal: the parts of a divided cost, with the key that was valid on a day (FIN-61). Before the first key, the first one.
create function {{schema}}.shares_on(p_project_id uuid, p_day date)
returns table (n int, part_id uuid, share numeric)
language sql stable security definer set search_path = '' as $$
  select s.line_no, s.part_id, s.share from {{schema}}.project_shares s
  where s.project_id = p_project_id and s.valid_from = coalesce(
    (select max(x.valid_from) from {{schema}}.project_shares x where x.project_id = p_project_id and x.valid_from <= p_day),
    (select min(x.valid_from) from {{schema}}.project_shares x where x.project_id = p_project_id))
  order by s.line_no;
$$;

-- Internal: the lines of an entry, with every divided cost as one line for each part, to the last cent.
create function {{schema}}.divide_lines(p_lines jsonb, p_day date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_out jsonb := '[]';
  l jsonb;
  v_shares numeric[];
  v_parts uuid[];
  v_amounts bigint[];
  v_bases bigint[];
  v_side text;
begin
  if not exists (select 1 from jsonb_array_elements(p_lines) x join {{schema}}.projects p on p.id = (x ->> 'project')::uuid and p.kind = 'shared') then
    return p_lines;
  end if;
  for l in select x from jsonb_array_elements(p_lines) with ordinality as y (x, n) order by n loop
    if not exists (select 1 from {{schema}}.projects p where p.id = (l ->> 'project')::uuid and p.kind = 'shared') then
      v_out := v_out || l;
      continue;
    end if;
    select array_agg(s.share order by s.n), array_agg(s.part_id order by s.n) into v_shares, v_parts
    from {{schema}}.shares_on((l ->> 'project')::uuid, coalesce((l ->> 'shared_day')::date, p_day)) s;
    v_side := case when coalesce((l ->> 'debit')::bigint, 0) > 0 then 'debit' when coalesce((l ->> 'credit')::bigint, 0) > 0 then 'credit' end;
    v_amounts := {{schema}}.split_minor(coalesce((l ->> v_side)::bigint, 0), v_shares);
    v_bases := case when l ->> 'base' is not null then {{schema}}.split_minor((l ->> 'base')::bigint, v_shares) end;
    for i in 1 .. array_length(v_parts, 1) loop
      v_out := v_out || (l || jsonb_build_object('project', v_parts[i])
        || case when v_side is not null then jsonb_build_object(v_side, v_amounts[i]) else '{}' end
        || case when v_bases is not null then jsonb_build_object('base', v_bases[i]) else '{}' end);
    end loop;
  end loop;
  return v_out;
end;
$$;

-- In the ledger only income and costs have a label, and their project says their grant.
create or replace function {{schema}}.ledger_place()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.project_id is null and new.branch_id is null then
    return new;
  end if;
  if not exists (select 1 from {{schema}}.chart_accounts c where c.id = new.account_id and c.type in ('income', 'cost')) then
    new.project_id := null;
    new.branch_id := null;
  elsif new.grant_id is null and new.project_id is not null then
    select p.grant_id into new.grant_id from {{schema}}.projects p where p.id = new.project_id;
  end if;
  return new;
end;
$$;

-- What is paid has the label of the line of the invoice or bill it pays. A divided line is divided again, with the key of the day
-- of the bill, so its parts are more lines of the same payment.
create or replace function {{schema}}.paid_place()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
  v_shares numeric[];
  v_parts uuid[];
  v_amounts bigint[];
  v_debits bigint[];
  v_credits bigint[];
begin
  -- The parts themselves, and the other side of a payment that is taken back.
  if current_setting('corex.paid_as_it_is', true) = 'on' then
    return new;
  end if;
  if new.source_line_id is not null and new.project_id is null and new.branch_id is null then
    select x.project_id, x.branch_id into new.project_id, new.branch_id from (
      select l.project_id, l.branch_id from {{schema}}.sales_lines l where l.id = new.source_line_id
      union all select l.project_id, l.branch_id from {{schema}}.bill_lines l where l.id = new.source_line_id) x;
  end if;
  if new.tax_rate_id is not null then
    new.project_id := null;
    new.branch_id := null;
    new.grant_id := null;
    return new;
  end if;
  if new.project_id is null then
    return new;
  end if;
  if exists (select 1 from {{schema}}.projects p where p.id = new.project_id and p.kind = 'shared') then
    select b.bill_date into v_day from {{schema}}.bill_lines l join {{schema}}.bills b on b.id = l.bill_id where l.id = new.source_line_id;
    select array_agg(s.share order by s.n), array_agg(s.part_id order by s.n) into v_shares, v_parts
    from {{schema}}.shares_on(new.project_id, coalesce(v_day, new.entry_date)) s;
    v_amounts := {{schema}}.split_minor(new.amount_minor, v_shares);
    v_debits := {{schema}}.split_minor(new.base_debit_minor, v_shares);
    v_credits := {{schema}}.split_minor(new.base_credit_minor, v_shares);
    perform set_config('corex.paid_as_it_is', 'on', true);
    for i in 2 .. coalesce(array_length(v_parts, 1), 1) loop
      insert into {{schema}}.paid_lines (entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor,
        base_credit_minor, contact_id, project_id, branch_id, grant_id)
      values (new.entry_id, new.line_no + i * 100000, new.entry_date, new.account_id, new.source_line_id, v_amounts[i], v_debits[i],
        v_credits[i], new.contact_id, v_parts[i], new.branch_id, (select p.grant_id from {{schema}}.projects p where p.id = v_parts[i]));
    end loop;
    perform set_config('corex.paid_as_it_is', '', true);
    new.amount_minor := v_amounts[1];
    new.base_debit_minor := v_debits[1];
    new.base_credit_minor := v_credits[1];
    new.project_id := v_parts[1];
  end if;
  if new.grant_id is null and new.project_id is not null then
    select p.grant_id into new.grant_id from {{schema}}.projects p where p.id = new.project_id;
  end if;
  return new;
end;
$$;

-- Internal: the amount of a grant in the currency of its donor: as it is when the money moved in that currency, and at the rate the
-- donor agreed to on that day otherwise (FIN-60). Before the first rate, the first one.
create function {{schema}}.donor_money(p_grant_id uuid, p_currency text, p_minor bigint, p_base bigint, p_day date)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  v_currency text;
  v_main text := {{schema}}.main_currency();
  r record;
begin
  select g.currency into v_currency from {{schema}}.grants g where g.id = p_grant_id;
  if p_currency = v_currency then
    return p_minor;
  end if;
  if v_currency = v_main then
    return p_base;
  end if;
  select x.rate, x.divides into r from {{schema}}.grant_rates x where x.grant_id = p_grant_id
  order by x.valid_from <= p_day desc, case when x.valid_from <= p_day then -(x.valid_from - '2000-01-01'::date) else x.valid_from - '2000-01-01'::date end limit 1;
  return sign(p_base)::int * {{schema}}.convert_minor(abs(p_base), v_main, v_currency, r.rate, not r.divides);
end;
$$;
-- The same for the reports, only for those who read the books.
create function {{schema}}.in_donor_money(p_grant_id uuid, p_currency text, p_minor bigint, p_base bigint, p_day date)
returns bigint language sql stable security definer set search_path = '' as $$
  select {{schema}}.donor_money(p_grant_id, p_currency, p_minor, p_base, p_day) where (select {{schema}}.can_read_books());
$$;

-- Internal: what came for a grant, what it cost and what counts as income so far, in the main currency; `came` also in the currency
-- of the donor. The lines that only move income to its own time carry the grant as their document.
create function {{schema}}.grant_state(p_grant_id uuid, out came bigint, out came_donor bigint, out cost bigint, out other bigint, out income bigint,
  out ahead bigint, out owed bigint)
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where l.account_id = g.income_account_id and l.document_id is distinct from g.id), 0),
    coalesce(sum({{schema}}.donor_money(g.id, l.currency, l.credit_minor - l.debit_minor, l.base_credit_minor - l.base_debit_minor, l.entry_date))
      filter (where l.account_id = g.income_account_id and l.document_id is distinct from g.id), 0),
    coalesce(sum(l.base_debit_minor - l.base_credit_minor) filter (where c.type = 'cost'), 0),
    coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where c.type = 'income' and l.account_id <> g.income_account_id), 0),
    coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where l.account_id = g.income_account_id), 0),
    coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where c.key = 'grants_ahead'), 0),
    coalesce(sum(l.base_debit_minor - l.base_credit_minor) filter (where c.key = 'grants_owed'), 0)
  from {{schema}}.grants g
  join {{schema}}.journal_lines l on l.grant_id = g.id
  join {{schema}}.chart_accounts c on c.id = l.account_id
  where g.id = p_grant_id;
$$;

-- Internal: what has to be booked so that a grant counts as it should: more income, more that waits, more that is owed.
create function {{schema}}.grant_due(p_grant_id uuid, out income bigint, out ahead bigint, out owed bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  g {{schema}}.grants;
  s record;
  r record;
  v_limit bigint;
  v_target bigint;
begin
  income := 0;
  ahead := 0;
  owed := 0;
  select * into g from {{schema}}.grants where id = p_grant_id;
  if g.counts <> 'spent' then
    return;
  end if;
  s := {{schema}}.grant_state(g.id);
  v_limit := s.came;
  if g.state = 'open' and g.amount_minor > s.came_donor then
    if g.currency = {{schema}}.main_currency() then
      v_limit := s.came + g.amount_minor - s.came_donor;
    else
      select x.rate, x.divides into r from {{schema}}.grant_rates x where x.grant_id = g.id order by x.valid_from desc limit 1;
      v_limit := s.came + {{schema}}.convert_minor(g.amount_minor - s.came_donor, g.currency, {{schema}}.main_currency(), r.rate, r.divides);
    end if;
  end if;
  v_target := case when g.rest = 'keep' then s.came else least(greatest(s.cost - s.other, 0), greatest(v_limit, 0)) end;
  income := v_target - s.income;
  ahead := greatest(s.came - v_target, 0) - s.ahead;
  owed := greatest(v_target - s.came, 0) - s.owed;
end;
$$;

-- Internal: what an entry means for each grant in it. What the common money paid or got for a grant is owed between the two, so
-- both sides are equal for the grant as well. And a grant that counts with what is spent is income as far as it is spent: the rest
-- of what came waits, and what was spent before the money came is owed by the donor. Nobody books in between (after_booking).
create function {{schema}}.balance_grants(p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date;
  v_n int;
  g {{schema}}.grants;
  s record;
  v_off bigint;
  v_project uuid;
begin
  if not exists (select 1 from {{schema}}.journal_lines l where l.entry_id = p_entry_id and l.grant_id is not null) then
    return;
  end if;
  select max(l.line_no), max(l.entry_date) into v_n, v_day from {{schema}}.journal_lines l where l.entry_id = p_entry_id;
  for g in select x.* from {{schema}}.grants x where x.id in (select l.grant_id from {{schema}}.journal_lines l where l.entry_id = p_entry_id) order by x.id loop
    select sum(l.base_debit_minor - l.base_credit_minor) into v_off from {{schema}}.journal_lines l where l.entry_id = p_entry_id and l.grant_id = g.id;
    if v_off <> 0 then
      insert into {{schema}}.journal_lines (entry_id, line_no, entry_date, account_id, currency, debit_minor, credit_minor, base_debit_minor, base_credit_minor, grant_id)
      select p_entry_id, v_n + x.n, v_day, {{schema}}.account_for('grants_between'), {{schema}}.main_currency(), greatest(x.v, 0), greatest(-x.v, 0),
        greatest(x.v, 0), greatest(-x.v, 0), x.id
      from (values (1, -v_off, g.id), (2, v_off, null::uuid)) x (n, v, id);
      v_n := v_n + 2;
    end if;
    s := {{schema}}.grant_due(g.id);
    continue when s.income = 0 and s.ahead = 0 and s.owed = 0;
    -- The project that caused it, so its own figures hold the income too.
    select l.project_id into v_project from {{schema}}.journal_lines l where l.entry_id = p_entry_id and l.grant_id = g.id and l.project_id is not null
    order by l.base_debit_minor + l.base_credit_minor desc, l.line_no limit 1;
    insert into {{schema}}.journal_lines (entry_id, line_no, entry_date, account_id, currency, debit_minor, credit_minor, base_debit_minor, base_credit_minor,
      document_id, project_id, grant_id, only_billed)
    select p_entry_id, v_n + x.n, v_day, x.account, {{schema}}.main_currency(), greatest(-x.v, 0), greatest(x.v, 0), greatest(-x.v, 0), greatest(x.v, 0),
      g.id, x.project, g.id, true
    from (values (1, g.income_account_id, s.income, coalesce(v_project, (select p.id from {{schema}}.projects p where p.grant_id = g.id order by p.created_at, p.id limit 1))),
      (2, {{schema}}.account_for('grants_ahead'), s.ahead, null), (3, {{schema}}.account_for('grants_owed'), -s.owed, null)) x (n, account, v, project)
    where x.v <> 0;
    v_n := v_n + 3;
  end loop;
end;
$$;

-- As in 0002, with divided costs and what an entry means for its grants.
create or replace function {{schema}}.book(
  p_date date,
  p_source_kind text,
  p_source_id uuid,
  p_lines jsonb,
  p_memo text default null,
  p_kind text default 'normal',
  p_purpose text default 'booking',
  p_happened_at timestamptz default null,
  p_corrects uuid default null,
  p_reason text default null,
  p_device uuid default null,
  p_created_by uuid default auth.uid()
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_main text := {{schema}}.main_currency();
  v_missing text;
  v_off record;
  v_lines jsonb;
begin
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  -- A cost that several grants share, with the key of its own day: a credit note goes back the way the bill came.
  v_lines := {{schema}}.divide_lines(p_lines, coalesce((select b.bill_date from {{schema}}.supplier_notes n
    join {{schema}}.bills b on b.id = n.bill_id where p_source_kind = 'supplier_note' and n.id = p_source_id), p_date));
  -- Locks are always taken in the same order: month, document, account, number.
  perform {{schema}}.hold_month(p_date);
  select l ->> 'key' into v_missing
  from jsonb_array_elements(v_lines) l
  where l ->> 'account' is null
    and not exists (select 1 from {{schema}}.chart_accounts c where c.key = l ->> 'key')
  limit 1;
  if found then
    raise exception 'The account "%" is missing in the chart of accounts.', coalesce(v_missing, '')
      using errcode = 'P0001';
  end if;

  insert into {{schema}}.journal_entries (
    id, entry_no, entry_date, happened_at, kind, source_kind, source_id, purpose, memo,
    corrects_id, reason, device_id, created_by
  ) values (
    v_id, {{schema}}.next_number('journal'), p_date, coalesce(p_happened_at, {{schema}}.work_time()), p_kind,
    p_source_kind, p_source_id, p_purpose, nullif(trim(coalesce(p_memo, '')), ''),
    p_corrects, nullif(trim(coalesce(p_reason, '')), ''), coalesce(p_device, {{schema}}.work_device()), p_created_by
  );

  with raw as (
    select
      n::int as n,
      coalesce((l ->> 'account')::uuid, (select c.id from {{schema}}.chart_accounts c where c.key = l ->> 'key')) as account_id,
      coalesce(l ->> 'currency', v_main) as currency,
      coalesce((l ->> 'debit')::bigint, 0) as debit,
      coalesce((l ->> 'credit')::bigint, 0) as credit,
      case when coalesce(l ->> 'currency', v_main) = v_main then 1
        -- A change of value has no rate of its own.
        when l ->> 'debit' is null and l ->> 'credit' is null then 1
        else (l ->> 'rate')::numeric end as rate,
      coalesce(l ->> 'currency', v_main) <> v_main and coalesce((l ->> 'divides')::boolean, false) as divides,
      (l ->> 'base')::bigint as base,
      (l ->> 'contact')::uuid as contact_id,
      (l ->> 'document')::uuid as document_id,
      (l ->> 'tax_rate')::uuid as tax_rate_id,
      (l ->> 'project')::uuid as project_id,
      (l ->> 'branch')::uuid as branch_id,
      (l ->> 'grant')::uuid as grant_id,
      coalesce((l ->> 'only_billed')::boolean, false) as only_billed,
      nullif(trim(coalesce(l ->> 'memo', '')), '') as memo,
      -- A line without an amount says on which side its change of value stands.
      coalesce(l ->> 'side', case when coalesce((l ->> 'debit')::bigint, 0) > 0 then 'debit' else 'credit' end) as side
    from jsonb_array_elements(v_lines) with ordinality as x (l, n)
  ),
  groups as (
    select r.currency, r.rate, r.divides, r.side, r.grant_id, sum(r.debit + r.credit) as amount,
      array_agg(r.debit + r.credit order by r.n) as amounts, array_agg(r.n order by r.n) as ns
    from raw r where r.base is null
    group by r.currency, r.rate, r.divides, r.side, r.grant_id
  ),
  wholes as (
    select g.currency, g.rate, g.divides, g.side,
      array_agg(g.amount order by g.grant_id nulls first) as amounts,
      array_agg(g.grant_id order by g.grant_id nulls first) as grants,
      {{schema}}.convert_minor(sum(g.amount)::bigint, g.currency, v_main, g.rate, g.divides) as total
    from groups g group by g.currency, g.rate, g.divides, g.side
  ),
  shares as (
    select w.currency, w.rate, w.divides, w.side, s.grant_id, s.total
    from wholes w,
      unnest(w.grants, {{schema}}.split_minor(w.total, w.amounts::numeric[])) as s (grant_id, total)
  ),
  values_in_main as (
    select v.n, v.base
    from groups g
    join shares s on s.currency = g.currency and s.rate = g.rate and s.divides = g.divides
      and s.side = g.side and s.grant_id is not distinct from g.grant_id,
      unnest(g.ns, {{schema}}.split_minor(s.total, g.amounts::numeric[])) as v (n, base)
  ),
  ready as (
    select r.*, coalesce(r.base, v.base) as value
    from raw r left join values_in_main v on v.n = r.n
  )
  insert into {{schema}}.journal_lines (
    entry_id, line_no, entry_date, account_id, currency, debit_minor, credit_minor, rate,
    rate_divides, base_debit_minor, base_credit_minor, contact_id, document_id, tax_rate_id, project_id,
    branch_id, grant_id, only_billed, memo
  )
  select v_id, row_number() over (order by r.n), p_date, r.account_id, r.currency, r.debit,
    r.credit, r.rate, r.divides,
    case when r.side = 'debit' then r.value else 0 end,
    case when r.side = 'credit' then r.value else 0 end,
    r.contact_id, r.document_id, r.tax_rate_id, r.project_id, r.branch_id, r.grant_id, r.only_billed, r.memo
  from ready r
  -- Parts of nothing are left out.
  where r.debit + r.credit + r.value > 0;

  perform {{schema}}.balance_grants(v_id);

  -- Said at once, so the person who saves reads it; the check at the end stays.
  select sum(l.base_debit_minor) as debit, sum(l.base_credit_minor) as credit into v_off
  from {{schema}}.journal_lines l where l.entry_id = v_id
  group by l.grant_id having sum(l.base_debit_minor) <> sum(l.base_credit_minor) limit 1;
  if found then
    raise exception 'The two sides of the entry are not equal: % and %', v_off.debit, v_off.credit
      using errcode = '23514';
  end if;
  if p_kind not in ('converted', 'revaluation', 'settled_rate') then
    perform {{schema}}.after_booking(v_id);
  end if;
  return v_id;
end;
$$;

-- As before, and what was moved to another project goes back with the entry it belongs to.
create or replace function {{schema}}.book_reversal(
  p_entry_id uuid, p_reason text, p_date date default null, p_purpose text default null,
  p_happened_at timestamptz default null, p_created_by uuid default auth.uid()
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_entry {{schema}}.journal_entries;
  v_lines jsonb;
  v_date date;
  v_id uuid;
  m uuid;
begin
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into v_entry from {{schema}}.journal_entries where id = p_entry_id;
  if not found then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  v_date := coalesce(p_date, case when {{schema}}.month_is_open(v_entry.entry_date)
    then v_entry.entry_date else {{schema}}.business_today() end);
  select jsonb_agg(jsonb_build_object(
      'account', l.account_id, 'currency', l.currency, 'debit', l.credit_minor,
      'credit', l.debit_minor, 'rate', l.rate, 'divides', l.rate_divides,
      'base', l.base_debit_minor + l.base_credit_minor,
      'side', case when l.debit_minor + l.base_debit_minor > 0 then 'credit' else 'debit' end,
      'contact', l.contact_id, 'document', l.document_id, 'tax_rate', l.tax_rate_id, 'project', l.project_id,
      'branch', l.branch_id, 'grant', l.grant_id, 'only_billed', l.only_billed, 'memo', l.memo) order by l.line_no)
    into v_lines
  from {{schema}}.journal_lines l where l.entry_id = p_entry_id;
  v_id := {{schema}}.book(
    v_date, v_entry.source_kind, v_entry.source_id, v_lines, v_entry.memo, 'correction',
    coalesce(p_purpose, 'reversal:' || v_entry.entry_no), p_happened_at, v_entry.id, p_reason,
    null, p_created_by
  );
  perform set_config('corex.paid_as_it_is', 'on', true);
  insert into {{schema}}.paid_lines (
    entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor,
    base_credit_minor, contact_id, tax_rate_id, project_id, branch_id, grant_id
  )
  select v_id, l.line_no, v_date, l.account_id, l.source_line_id, -l.amount_minor,
    l.base_credit_minor, l.base_debit_minor, l.contact_id, l.tax_rate_id, l.project_id,
    l.branch_id, l.grant_id
  from {{schema}}.paid_lines l where l.entry_id = p_entry_id;
  perform set_config('corex.paid_as_it_is', '', true);
  if v_entry.source_kind <> 'grant_move' then
    for m in
      select x.id from {{schema}}.journal_entries x where x.source_kind = 'grant_move' and x.source_id = p_entry_id and x.corrects_id is null
        and not exists (select 1 from {{schema}}.journal_entries y where y.corrects_id = x.id) order by x.entry_no
    loop
      perform {{schema}}.book_reversal(m, p_reason, v_date, null, p_happened_at, p_created_by);
    end loop;
  end if;
  return v_id;
end;
$$;

-- Choosing the project again ------------------------------------------------------------------------------------------

-- FIN-10 stays as it is. A payment of a bill follows the project of the bill, and so its grant.
create or replace function {{schema}}.only_the_place()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_free text[] := array['project_id', 'branch_id'] || case when tg_table_name = 'paid_lines' then array['grant_id'] else '{}' end;
begin
  if tg_op = 'UPDATE' and current_setting('corex.new_place', true) = 'on' and to_jsonb(new) - v_free = to_jsonb(old) - v_free then
    return new;
  end if;
  raise exception 'What is booked never changes. Correct it with a new entry.' using errcode = '23514';
end;
$$;

-- As before, with what was moved.
create or replace function {{schema}}.entries_of(p_kind text, p_id uuid)
returns table (entry_id uuid) language sql stable security definer set search_path = '' as $$
  with own as (
    select e.id from {{schema}}.journal_entries e
    where (p_kind = 'invoice' and ((e.source_kind = 'sales_invoice' and e.source_id = p_id)
        or (e.source_kind = 'credit_note' and e.source_id in (select n.id from {{schema}}.credit_notes n where n.invoice_id = p_id))))
      or (p_kind = 'bill' and ((e.source_kind = 'bill' and e.source_id = p_id)
        or (e.source_kind = 'supplier_note' and e.source_id in (select n.id from {{schema}}.supplier_notes n where n.bill_id = p_id))))
      or (p_kind = 'money' and e.source_kind = 'money' and e.source_id = p_id)
      or (p_kind in ('bill', 'money') and e.source_kind = 'spread'
        and e.source_id in (select s.id from {{schema}}.cost_spreads s where s.source_id = p_id))
  )
  select o.id from own o
  union all
  select m.id from own o join {{schema}}.journal_entries m on m.source_kind = 'grant_move' and m.source_id = o.id;
$$;

alter function {{schema}}.set_place(text, uuid, uuid, uuid) rename to set_place_before;

-- Chooses the project and the branch of a whole document again. Without a grant only the label changes, as before. With one the
-- cost moves from one grant to the other, or to the own money, with an entry on the same day (FIN-113).
create function {{schema}}.set_place(p_kind text, p_id uuid, p_project_id uuid, p_branch_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  p {{schema}}.projects;
  v_was jsonb;
  v_day date;
  v_state text;
  v_lines jsonb;
  v_source uuid[] := '{}';
  m date;
  e record;
  v_short jsonb;
begin
  select * into p from {{schema}}.projects x where x.id = p_project_id;
  if not (p.grant_id is not null or coalesce(p.kind, 'project') = 'shared' or exists (
      select 1 from {{schema}}.entries_of(p_kind, p_id) o join {{schema}}.journal_lines l on l.entry_id = o.entry_id and l.grant_id is not null)
    or exists (select 1 from {{schema}}.bill_lines l join {{schema}}.projects x on x.id = l.project_id and x.kind = 'shared' where p_kind = 'bill' and l.bill_id = p_id)
    or exists (select 1 from {{schema}}.money_entry_parts l join {{schema}}.projects x on x.id = l.project_id and x.kind = 'shared' where p_kind = 'money' and l.entry_id = p_id)) then
    perform {{schema}}.set_place_before(p_kind, p_id, p_project_id, p_branch_id);
    return;
  end if;
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('projects');
  if p_branch_id is not null then
    perform {{schema}}.require_feature('branches');
  end if;
  if p.state = 'done' then
    raise exception 'The project "%" is finished. Choose another one, or open it again.', p.name using errcode = '23514', detail = 'project_done';
  end if;
  for m in
    select distinct date_trunc('month', l.entry_date)::date from {{schema}}.entries_of(p_kind, p_id) o
    join {{schema}}.journal_lines l on l.entry_id = o.entry_id
    union
    select distinct date_trunc('month', d.entry_date)::date from {{schema}}.paid_lines d where d.source_line_id in (
      select l.id from {{schema}}.sales_lines l where p_kind = 'invoice' and l.invoice_id = p_id
      union all select l.id from {{schema}}.bill_lines l where p_kind = 'bill' and l.bill_id = p_id)
    order by 1
  loop
    perform {{schema}}.hold_month(m);
  end loop;
  if p_kind = 'invoice' then
    select i.status, i.issue_date into v_state, v_day from {{schema}}.sales_invoices i where i.id = p_id for update;
    select array_agg(l.id), jsonb_agg(distinct jsonb_build_object('project', l.project_id, 'branch', l.branch_id)) into v_source, v_was
    from {{schema}}.sales_lines l where l.invoice_id = p_id;
  elsif p_kind = 'bill' then
    select b.status, b.bill_date into v_state, v_day from {{schema}}.bills b where b.id = p_id for update;
    select array_agg(l.id), jsonb_agg(distinct jsonb_build_object('project', l.project_id, 'branch', l.branch_id)) into v_source, v_was
    from {{schema}}.bill_lines l where l.bill_id = p_id;
  elsif p_kind = 'money' then
    select x.status, x.entry_date into v_state, v_day from {{schema}}.money_entries x where x.id = p_id and x.for_kind = 'direct' for update;
    select jsonb_agg(distinct jsonb_build_object('project', x.project_id, 'branch', x.branch_id)) into v_was
    from {{schema}}.money_entry_parts x join {{schema}}.chart_accounts c on c.id = x.account_id and c.type in ('income', 'cost') where x.entry_id = p_id;
  end if;
  if v_state is null or v_was is null then
    raise exception 'This has no project or branch of its own.' using errcode = '23514';
  end if;
  if v_state = 'void' then
    raise exception 'This is cancelled.' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.entries_of(p_kind, p_id) o join {{schema}}.journal_entries j on j.id = o.entry_id
      where not {{schema}}.month_is_open(j.entry_date)
    union all select 1 from {{schema}}.paid_lines d where d.source_line_id = any (v_source) and not {{schema}}.month_is_open(d.entry_date)) then
    raise exception 'A part of this is in a closed month.' using errcode = 'P0001', detail = 'month_closed';
  end if;
  if v_was = jsonb_build_array(jsonb_build_object('project', p_project_id, 'branch', p_branch_id)) then
    return;
  end if;
  if p.kind = 'shared' then
    if p_kind = 'invoice' or exists (select 1 from {{schema}}.money_entries x where x.id = p_id and x.kind = 'in') then
      raise exception 'Only a cost can be divided. Choose one project for this.' using errcode = '23514', detail = 'project_shared';
    end if;
    if exists (select 1 from {{schema}}.paid_lines d where d.source_line_id = any (v_source) and d.amount_minor <> 0) then
      raise exception 'A part of this bill is paid already. Cancel the payment first, or choose one project.' using errcode = '23514', detail = 'project_shared';
    end if;
  end if;

  select coalesce(jsonb_object_agg(coalesce(x.grant_id::text, 'all'), x.short), '{}') into v_short from {{schema}}.purpose_short() x;
  perform set_config('corex.new_place', 'on', true);
  update {{schema}}.sales_lines set project_id = p_project_id, branch_id = p_branch_id where p_kind = 'invoice' and invoice_id = p_id;
  update {{schema}}.bill_lines l set branch_id = p_branch_id, project_id = case when p.kind is distinct from 'shared'
    or exists (select 1 from {{schema}}.chart_accounts c where c.id = l.account_id and c.type = 'cost') then p_project_id end where p_kind = 'bill' and bill_id = p_id;
  update {{schema}}.money_entry_parts set project_id = p_project_id, branch_id = p_branch_id where p_kind = 'money' and entry_id = p_id;
  update {{schema}}.paid_lines d set project_id = p_project_id, branch_id = p_branch_id, grant_id = p.grant_id
  where d.source_line_id = any (v_source) and d.tax_rate_id is null;
  perform set_config('corex.new_place', '', true);

  for e in
    select j.id, j.entry_date from {{schema}}.entries_of(p_kind, p_id) o join {{schema}}.journal_entries j on j.id = o.entry_id
    where j.corrects_id is null and j.source_kind <> 'grant_move' and not exists (select 1 from {{schema}}.journal_entries y where y.corrects_id = j.id)
    order by j.entry_no
  loop
    select jsonb_agg(x.line order by x.n) into v_lines from (
      select row_number() over (order by y.account_id, y.project_id nulls first, y.branch_id nulls first, y.currency, y.rate, z.way) as n,
        jsonb_build_object('account', y.account_id, 'currency', y.currency, 'rate', y.rate, 'divides', y.rate_divides, 'only_billed', y.only_billed,
          'contact', y.contact_id, 'shared_day', v_day, 'base', abs(y.base), 'side', case when (y.base > 0) = (z.way = 1) then 'credit' else 'debit' end,
          case when (y.amount > 0) = (z.way = 1) then 'credit' else 'debit' end, abs(y.amount))
        || case z.way when 1 then jsonb_build_object('project', y.project_id, 'branch', y.branch_id, 'grant', y.grant_id)
          else jsonb_build_object('project', p_project_id, 'branch', p_branch_id) end as line
      from (
        select l.account_id, l.currency, l.rate, l.rate_divides, l.only_billed, l.contact_id, l.project_id, l.branch_id, l.grant_id,
          sum(l.debit_minor - l.credit_minor)::bigint as amount, sum(l.base_debit_minor - l.base_credit_minor)::bigint as base
        from {{schema}}.journal_lines l join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost') and coalesce(c.key, '') <> 'exchange'
        where (l.entry_id = e.id or l.entry_id in (select j.id from {{schema}}.journal_entries j where j.source_kind = 'grant_move' and j.source_id = e.id))
          and (l.document_id is null or not exists (select 1 from {{schema}}.grants g where g.id = l.document_id))
        group by 1, 2, 3, 4, 5, 6, 7, 8, 9 having sum(l.base_debit_minor - l.base_credit_minor) <> 0
      ) y
      cross join (values (1), (2)) z (way)
      where (y.project_id, y.branch_id) is distinct from (p_project_id, p_branch_id)
    ) x;
    if v_lines is not null then
      perform {{schema}}.book(e.entry_date, 'grant_move', e.id, v_lines, left('For another project: ' || coalesce(p.name, 'own money'), 500), 'normal',
        'place:' || (select count(*) + 1 from {{schema}}.journal_entries j where j.source_kind = 'grant_move' and j.source_id = e.id and j.corrects_id is null));
    end if;
  end loop;
  insert into {{schema}}.place_changes (kind, document_id, project_id, branch_id, was, made_name)
  values (p_kind, p_id, p_project_id, p_branch_id, v_was, {{schema}}.my_name());
  -- Spent for a grant and then moved to the own money: that is money of the grant used for something else (FIN-59).
  if (select auth.uid()) is not null and {{schema}}.feature_on('grants') and exists (select 1 from {{schema}}.purpose_short() x
      where x.short > coalesce((v_short ->> coalesce(x.grant_id::text, 'all'))::bigint, 0)) then
    raise exception 'Then money of a grant was used for something else, and there is not enough of your own. The Owner can allow it on the page Grants.' using errcode = '23514', detail = 'purpose';
  end if;
end;
$$;

-- As before. The hours nobody wrote down for a project belong to the project, or the divided cost, that pays this person.
create or replace function {{schema}}.pay_places(p_run_id uuid)
returns table (currency text, project_id uuid, branch_id uuid, pay bigint, employer bigint, loans bigint)
language sql stable security definer set search_path = '' as $$
  with slips as (
    select s.id, s.currency, s.employer_minor, s.minutes, w.period_month, e.id as employee_id, e.month_hours,
      case when {{schema}}.feature_on('branches') then e.branch_id end as branch_id,
      case when {{schema}}.feature_on('projects') then (select x.id from {{schema}}.projects x where x.id = e.project_id and x.state = 'open') end as home,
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
    select s.id, s.home, case when s.minutes is not null or s.month_hours is null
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

-- Hours and goods belong to one project.
create function {{schema}}.one_project()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.projects p where p.id = new.project_id and p.kind = 'shared') then
    raise exception 'Only a cost can be divided. Choose one project for this.' using errcode = '23514', detail = 'project_shared';
  end if;
  return new;
end;
$$;
create trigger one_project before insert or update of project_id on {{schema}}.hours
  for each row when (new.project_id is not null) execute function {{schema}}.one_project();
create trigger one_project before insert or update of project_id on {{schema}}.stock_changes
  for each row when (new.project_id is not null) execute function {{schema}}.one_project();

-- Grants --------------------------------------------------------------------------------------------------------------

-- Internal: the accounts a business that began as something else does not have yet.
create function {{schema}}.grant_accounts()
returns void language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  perform pg_advisory_xact_lock(hashtext('{{schema}}.chart'));
  for t in
    select * from {{schema}}.chart_template('ngo') x where x.key in ('grants_ahead', 'grants_owed', 'grants_between')
      and not exists (select 1 from {{schema}}.chart_accounts c where c.key = x.key)
  loop
    insert into {{schema}}.chart_accounts (code, name, type, section, cash_flow, key, everyday)
    values ({{schema}}.next_code(t.code::int, t.code::int + 200), t.name, t.type, t.section, t.cash_flow, t.key, t.everyday);
  end loop;
  -- An NGO has income from grants already.
  if not exists (select 1 from {{schema}}.chart_accounts c where c.key = 'grants_income') and not exists (select 1 from {{schema}}.business where kind = 'ngo') then
    update {{schema}}.chart_accounts c set key = 'grants_income', active = true
    where c.type = 'income' and c.key is null and lower(trim(c.name)) = 'grants and donations';
    if not found then
      insert into {{schema}}.chart_accounts (code, name, type, section, cash_flow, key, everyday)
      values ({{schema}}.next_code(4100, 4799), 'Grants and donations', 'income', 'sales', 'daily', 'grants_income', true);
    end if;
  end if;
end;
$$;

-- Internal: books what a grant counts now, after it was finished, opened again or its amount changed.
create function {{schema}}.settle_grant(p_id uuid, p_purpose text, p_memo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date := {{schema}}.business_today();
  v_lines jsonb;
begin
  -- Nobody books while it is worked out.
  perform {{schema}}.hold_month(v_day);
  insert into {{schema}}.number_sequences (name) values ('journal') on conflict do nothing;
  perform 1 from {{schema}}.number_sequences where name = 'journal' for update;
  select jsonb_agg(jsonb_build_object('account', x.account, case when x.v > 0 then 'credit' else 'debit' end, abs(x.v), 'document', p_id, 'grant', p_id,
      'only_billed', true, 'project', x.project) order by x.n) into v_lines
  from {{schema}}.grant_due(p_id) d cross join lateral (values
    (1, (select g.income_account_id from {{schema}}.grants g where g.id = p_id), d.income,
      (select p.id from {{schema}}.projects p where p.grant_id = p_id order by p.created_at, p.id limit 1)),
    (2, {{schema}}.account_for('grants_ahead'), d.ahead, null), (3, {{schema}}.account_for('grants_owed'), -d.owed, null)) x (n, account, v, project)
  where x.v <> 0;
  if v_lines is not null then
    perform {{schema}}.book(v_day, 'grant', p_id, v_lines, left(p_memo, 500), 'normal', p_purpose);
  end if;
end;
$$;

-- `p`: {kind, name, code, purpose, contact, currency, amount, starts_on, ends_on, report_on, account, counts, income_account, rate, divides,
-- rate_from, lines: [{name, amount, accounts}], projects: [ids], seen}. What decides about figures that are booked cannot change.
create function {{schema}}.save_grant(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g {{schema}}.grants;
  v_new boolean;
  v_main text := {{schema}}.main_currency();
  v_kind text := coalesce(p ->> 'kind', 'grant');
  v_currency text := coalesce(p ->> 'currency', v_main);
  v_amount bigint := (p ->> 'amount')::bigint;
  v_account uuid := (p ->> 'account')::uuid;
  v_income uuid := (p ->> 'income_account')::uuid;
  v_counts text := coalesce(p ->> 'counts', 'spent');
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_lines jsonb := coalesce(nullif(p -> 'lines', 'null'), '[]');
  v_booked boolean;
  v_rate_from date;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('grants');
  perform pg_advisory_xact_lock(hashtext('{{schema}}.projects'));
  select * into g from {{schema}}.grants where id = p_id for update;
  v_new := not found;
  if not v_new and g.state = 'done' then
    raise exception 'This grant is finished. Open it again first.' using errcode = '23514', detail = 'done';
  end if;
  if not v_new and p ->> 'seen' is not null and (p ->> 'seen')::int <> g.revision then
    raise exception 'Somebody else changed this in the meantime. Look at it again.' using errcode = '40001', detail = 'changed';
  end if;
  if length(v_name) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if exists (select 1 from {{schema}}.grants x where lower(trim(x.name)) = lower(v_name) and x.id <> p_id) then
    raise exception 'There is a grant with this name already.' using errcode = '23505', detail = 'name';
  end if;
  if v_kind = 'grant' and coalesce(v_amount, 0) <= 0 then
    raise exception 'Enter what the donor agreed to give' using errcode = '23514', detail = 'amount';
  end if;
  if (p ->> 'ends_on')::date < (p ->> 'starts_on')::date then
    raise exception 'The last day is before the first day.' using errcode = '23514', detail = 'ends_on';
  end if;
  if not exists (select 1 from {{schema}}.currencies c where c.code = v_currency) then
    raise exception 'Choose the currency' using errcode = '23514', detail = 'currency';
  end if;
  if p ->> 'contact' is not null and not exists (select 1 from {{schema}}.counterparties c where c.id = (p ->> 'contact')::uuid and c.type in ('customer', 'both')) then
    raise exception 'Choose the donor' using errcode = '23514', detail = 'contact';
  end if;
  if v_kind = 'grant' and p ->> 'contact' is null then
    raise exception 'Choose the donor' using errcode = '23514', detail = 'contact';
  end if;
  if v_account is not null and not exists (select 1 from {{schema}}.accounts a where a.id = v_account and a.active and a.type <> 'staff') then
    raise exception 'Choose a bank account that is open' using errcode = '23514', detail = 'account';
  end if;
  if v_account is not null and exists (select 1 from {{schema}}.grants x where x.account_id = v_account and x.state = 'open' and x.id <> p_id) then
    raise exception 'This account belongs to another grant already.' using errcode = '23505', detail = 'account';
  end if;
  if jsonb_array_length(v_lines) > 60 or exists (select 1 from jsonb_array_elements(v_lines) l
      where length(trim(coalesce(l ->> 'name', ''))) = 0 or coalesce((l ->> 'amount')::bigint, -1) < 0) then
    raise exception 'Every budget line needs a name and an amount.' using errcode = '23514', detail = 'lines';
  end if;
  if jsonb_array_length(v_lines) > 0 and (select sum((l ->> 'amount')::bigint) from jsonb_array_elements(v_lines) l) is distinct from v_amount then
    raise exception 'The budget lines do not make the amount of the grant.' using errcode = '23514', detail = 'lines';
  end if;
  if (select count(*) from jsonb_array_elements(v_lines) l where coalesce(jsonb_array_length(nullif(l -> 'accounts', 'null')), 0) = 0) > 1 then
    raise exception 'Only one budget line can take everything else. Choose categories for the others.' using errcode = '23514', detail = 'lines';
  end if;
  if exists (select a from jsonb_array_elements(v_lines) l, jsonb_array_elements_text(coalesce(nullif(l -> 'accounts', 'null'), '[]')) a group by a having count(*) > 1) then
    raise exception 'A category can be in one budget line only.' using errcode = '23514', detail = 'lines';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lines) l, jsonb_array_elements_text(coalesce(nullif(l -> 'accounts', 'null'), '[]')) a
      where not exists (select 1 from {{schema}}.chart_accounts c where c.id = a::uuid and c.type = 'cost')) then
    raise exception 'Choose a cost category' using errcode = '23514', detail = 'lines';
  end if;

  perform {{schema}}.grant_accounts();
  v_income := coalesce(v_income, g.income_account_id, (select c.id from {{schema}}.chart_accounts c where c.key = 'grants_income'),
    (select c.id from {{schema}}.chart_accounts c where v_kind = 'gift' and c.code = '4010' and c.type = 'income' and c.active and exists (select 1 from {{schema}}.business where kind = 'ngo')),
    {{schema}}.account_for('sales'));
  if not exists (select 1 from {{schema}}.chart_accounts c where c.id = v_income and c.type = 'income' and c.key is distinct from 'exchange' and c.key is distinct from 'things_sold') then
    raise exception 'Choose an income category' using errcode = '23514', detail = 'income_account';
  end if;
  v_booked := exists (select 1 from {{schema}}.journal_lines l where l.grant_id = p_id);
  if v_booked and (g.currency <> v_currency or g.counts <> v_counts or g.income_account_id <> v_income or g.kind <> v_kind) then
    raise exception 'Something is booked for this grant already, so its currency and the way it counts stay as they are.' using errcode = '23514', detail = 'booked';
  end if;

  insert into {{schema}}.grants as x (id, kind, name, code, purpose, contact_id, currency, amount_minor, starts_on, ends_on, report_on, account_id, counts, income_account_id)
  values (p_id, v_kind, v_name, nullif(trim(coalesce(p ->> 'code', '')), ''), nullif(trim(coalesce(p ->> 'purpose', '')), ''), (p ->> 'contact')::uuid, v_currency,
    v_amount, (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, (p ->> 'report_on')::date, v_account, v_counts, v_income)
  on conflict (id) do update set kind = excluded.kind, name = excluded.name, code = excluded.code, purpose = excluded.purpose, contact_id = excluded.contact_id,
    currency = excluded.currency, amount_minor = excluded.amount_minor, starts_on = excluded.starts_on, ends_on = excluded.ends_on,
    report_on = excluded.report_on, account_id = excluded.account_id, counts = excluded.counts, income_account_id = excluded.income_account_id,
    revision = x.revision + 1;

  if v_currency <> v_main then
    v_rate_from := coalesce((p ->> 'rate_from')::date, (p ->> 'starts_on')::date, {{schema}}.business_today());
    if p ->> 'rate' is not null then
      if (p ->> 'rate')::numeric <= 0 then
        raise exception 'The exchange rate must be greater than zero' using errcode = '23514', detail = 'rate';
      end if;
      perform {{schema}}.save_grant_rate(p_id, v_rate_from, (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false));
    end if;
    if not exists (select 1 from {{schema}}.grant_rates r where r.grant_id = p_id) then
      raise exception 'Enter the exchange rate that was agreed with the donor' using errcode = '23514', detail = 'rate';
    end if;
  end if;

  -- Only what changed is written, so the history shows what somebody did.
  with want as (
    select y.n::int as line_no, trim(y.l ->> 'name') as name, (y.l ->> 'amount')::bigint as amount_minor,
      array(select a::uuid from jsonb_array_elements_text(coalesce(nullif(y.l -> 'accounts', 'null'), '[]')) a) as accounts
    from jsonb_array_elements(v_lines) with ordinality as y (l, n)
  ), gone as (
    delete from {{schema}}.grant_lines b where b.grant_id = p_id and b.line_no > jsonb_array_length(v_lines)
  )
  insert into {{schema}}.grant_lines as b (grant_id, line_no, name, amount_minor, accounts)
  select p_id, w.line_no, w.name, w.amount_minor, w.accounts from want w
  on conflict (grant_id, line_no) do update set name = excluded.name, amount_minor = excluded.amount_minor, accounts = excluded.accounts
    where (b.name, b.amount_minor, b.accounts) is distinct from (excluded.name, excluded.amount_minor, excluded.accounts);

  -- A grant without a project gets one of its own, with the same name.
  if v_new and coalesce(jsonb_array_length(nullif(p -> 'projects', 'null')), 0) = 0 then
    insert into {{schema}}.projects (id, name, contact_id, starts_on, ends_on, grant_id)
    values (gen_random_uuid(), case when exists (select 1 from {{schema}}.projects x where lower(trim(x.name)) = lower(v_name)) then left(v_name, 100) || ' (grant)' else v_name end,
      (p ->> 'contact')::uuid, (p ->> 'starts_on')::date, (p ->> 'ends_on')::date, p_id);
  elsif jsonb_typeof(p -> 'projects') = 'array' then
    if exists (
      select 1 from {{schema}}.projects x left join jsonb_array_elements_text(p -> 'projects') w on w::uuid = x.id
      where (x.grant_id = p_id) is distinct from (w is not null) and (x.grant_id = p_id or w is not null)
        and (x.kind = 'shared' or (x.grant_id is not null and x.grant_id <> p_id) or {{schema}}.project_is_used(x.id))) then
      raise exception 'Something is booked for this project already, or it belongs to another grant. Make a new project.' using errcode = '23514', detail = 'projects';
    end if;
    update {{schema}}.projects x set grant_id = case when x.id in (select w::uuid from jsonb_array_elements_text(p -> 'projects') w) then p_id end
    where coalesce(x.grant_id = p_id, false) is distinct from (x.id in (select w::uuid from jsonb_array_elements_text(p -> 'projects') w));
  end if;
  if v_booked and g.amount_minor is distinct from v_amount then
    perform {{schema}}.settle_grant(p_id, 'amount:' || (g.revision + 1), 'Another amount: ' || left(v_name, 400));
  end if;
end;
$$;

create function {{schema}}.project_is_used(p_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from {{schema}}.journal_lines l where l.project_id = p_id) or exists (select 1 from {{schema}}.paid_lines l where l.project_id = p_id)
    or exists (select 1 from {{schema}}.project_shares s where s.part_id = p_id);
$$;

-- The donor changed the rate, from a day on. A rate that figures of a closed month used stays.
create function {{schema}}.save_grant_rate(p_grant_id uuid, p_from date, p_rate numeric, p_divides boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('grants');
  if p_from is null or coalesce(p_rate, 0) <= 0 then
    raise exception 'The exchange rate must be greater than zero' using errcode = '23514', detail = 'rate';
  end if;
  if exists (select 1 from {{schema}}.grant_rates r where r.grant_id = p_grant_id)
    and exists (select 1 from {{schema}}.journal_lines l where l.grant_id = p_grant_id and l.entry_date >= p_from and not {{schema}}.month_is_open(l.entry_date))
    and not exists (select 1 from {{schema}}.grant_rates r where r.grant_id = p_grant_id and r.valid_from = p_from and r.rate = p_rate and r.divides = coalesce(p_divides, false)) then
    raise exception 'This would change figures of a closed month. Choose a later day.' using errcode = 'P0001', detail = 'month_closed';
  end if;
  insert into {{schema}}.grant_rates (grant_id, valid_from, rate, divides) values (p_grant_id, p_from, p_rate, coalesce(p_divides, false))
  on conflict (grant_id, valid_from) do update set rate = excluded.rate, divides = excluded.divides;
end;
$$;

-- Finished: nothing is left, or the donor lets us keep it; and nothing is owed, or the donor will not pay it.
create function {{schema}}.finish_grant(p_id uuid, p_rest text default null, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g {{schema}}.grants;
  s record;
begin
  perform {{schema}}.require_office();
  select * into g from {{schema}}.grants where id = p_id for update;
  if not found then
    raise exception 'Grant not found' using errcode = 'P0002';
  end if;
  if g.state = 'done' then
    return;
  end if;
  if p_rest is not null and (p_rest not in ('keep', 'waive') or length(trim(coalesce(p_reason, ''))) < 3) then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  if p_rest is not null and not {{schema}}.has_role(array['owner']) and (select auth.uid()) is not null then
    raise exception 'Only the Owner decides about the rest of a grant.' using errcode = '42501', detail = 'owner';
  end if;
  s := {{schema}}.grant_state(p_id);
  if s.came - s.cost > 0 and p_rest is distinct from 'keep' then
    raise exception 'Some of this money is not spent. Give it back to the donor, or write down that you may keep it.' using errcode = '23514', detail = 'left';
  end if;
  if s.owed > 0 and p_rest is distinct from 'waive' then
    raise exception 'The donor still owes a part of what was spent.' using errcode = '23514', detail = 'owed';
  end if;
  update {{schema}}.grants set state = 'done', rest = p_rest, reason = nullif(trim(coalesce(p_reason, '')), ''), ended_on = {{schema}}.business_today(),
    revision = revision + 1 where id = p_id;
  update {{schema}}.projects set state = 'done' where grant_id = p_id;
  update {{schema}}.purpose_uses set state = 'back', back_at = {{schema}}.clock() where grant_id = p_id and state = 'open';
  perform {{schema}}.settle_grant(p_id, 'finished:' || (g.revision + 1), 'Finished: ' || g.name);
end;
$$;

-- The report went to the donor. The next one is due on this day, or there is none.
create function {{schema}}.report_handed_in(p_id uuid, p_next date default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  update {{schema}}.grants set report_on = p_next, revision = revision + 1 where id = p_id;
  if not found then
    raise exception 'Grant not found' using errcode = 'P0002';
  end if;
end;
$$;

create function {{schema}}.reopen_grant(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  g {{schema}}.grants;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('grants');
  select * into g from {{schema}}.grants where id = p_id for update;
  if g.state is distinct from 'done' then
    return;
  end if;
  if g.rest is not null and not {{schema}}.has_role(array['owner']) and (select auth.uid()) is not null then
    raise exception 'Only the Owner decides about the rest of a grant.' using errcode = '42501', detail = 'owner';
  end if;
  if exists (select 1 from {{schema}}.grants x where x.account_id = g.account_id and x.state = 'open') then
    raise exception 'The account of this grant belongs to another grant now.' using errcode = '23505', detail = 'account';
  end if;
  update {{schema}}.grants set state = 'open', rest = null, reason = null, ended_on = null, revision = revision + 1 where id = p_id;
  update {{schema}}.projects set state = 'open' where grant_id = p_id;
  perform {{schema}}.settle_grant(p_id, 'opened:' || (g.revision + 1), 'Open again: ' || g.name);
end;
$$;

-- What was not spent goes back to the donor. `p`: {grant, account, amount, date, memo, reference, rate, divides}.
create function {{schema}}.give_grant_back(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  g {{schema}}.grants;
  a {{schema}}.accounts;
  r record;
  e {{schema}}.money_entries;
  s record;
  v_day date := (p ->> 'date')::date;
  v_amount bigint := (p ->> 'amount')::bigint;
  v_request text := md5((p - 'files')::text);
  v_old text;
  v_base bigint;
begin
  perform {{schema}}.require_owner();
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'date';
  end if;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'amount';
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into g from {{schema}}.grants where id = (p ->> 'grant')::uuid for update;
  if not found or g.state = 'done' then
    raise exception 'Choose a grant that is open' using errcode = '23514', detail = 'grant';
  end if;
  select request into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old is distinct from v_request then
      raise exception 'This entry was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  a := {{schema}}.open_account((p ->> 'account')::uuid);
  select x.rate, x.divides into r from {{schema}}.rate_on(a.currency, v_day, (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false)) x;
  v_base := {{schema}}.convert_minor(v_amount, a.currency, {{schema}}.main_currency(), r.rate, r.divides);
  s := {{schema}}.grant_state(g.id);
  if v_base > s.came - s.cost then
    raise exception 'This is more than what is left of the grant.' using errcode = '23514', detail = 'amount';
  end if;
  insert into {{schema}}.money_entries (id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor, contact_id, memo, reference, request)
  values (p_id, 'out', 'grant_back', v_day, a.id, v_amount, a.currency, r.rate, r.divides, v_base, g.contact_id,
    coalesce(nullif(trim(coalesce(p ->> 'memo', '')), ''), left('Back to the donor: ' || g.name, 500)), nullif(trim(coalesce(p ->> 'reference', '')), ''), v_request)
  returning * into e;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor, project_id)
  select p_id, 1, g.income_account_id, v_amount, v_base, (select x.id from {{schema}}.projects x where x.grant_id = g.id order by x.created_at, x.id limit 1);
  perform {{schema}}.book_money(p_id);
  return p_id;
end;
$$;

-- A cost that is divided: rent over three grants and the own money. `p`: {name, note, from, parts: [{project, share}]}. An empty project
-- is the own money. What is booked keeps the key of its day.
create function {{schema}}.save_shared(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_from date := (p ->> 'from')::date;
  v_parts jsonb := coalesce(nullif(p -> 'parts', 'null'), '[]');
  v_same boolean;
  v_next date;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('projects');
  perform pg_advisory_xact_lock(hashtext('{{schema}}.projects'));
  if length(v_name) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if exists (select 1 from {{schema}}.projects x where lower(trim(x.name)) = lower(v_name) and x.id <> p_id) then
    raise exception 'There is a project with this name already.' using errcode = '23505', detail = 'name';
  end if;
  if exists (select 1 from {{schema}}.projects x where x.id = p_id and x.kind <> 'shared') then
    raise exception 'This is a project.' using errcode = '23514';
  end if;
  if v_from is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'from';
  end if;
  if jsonb_array_length(v_parts) not between 2 and 50 or exists (select 1 from jsonb_array_elements(v_parts) x where coalesce((x ->> 'share')::numeric, 0) <= 0) then
    raise exception 'Divide it over at least two, each with a share greater than zero.' using errcode = '23514', detail = 'parts';
  end if;
  if exists (select 1 from jsonb_array_elements(v_parts) x group by x ->> 'project' having count(*) > 1) then
    raise exception 'The same project is in the list twice.' using errcode = '23514', detail = 'parts';
  end if;
  if exists (select 1 from jsonb_array_elements(v_parts) x where x ->> 'project' is not null
      and not exists (select 1 from {{schema}}.projects q where q.id = (x ->> 'project')::uuid and q.kind = 'project' and q.state = 'open')) then
    raise exception 'Choose projects that are open' using errcode = '23514', detail = 'parts';
  end if;
  insert into {{schema}}.projects as x (id, name, note, kind) values (p_id, v_name, nullif(trim(coalesce(p ->> 'note', '')), ''), 'shared')
  on conflict (id) do update set name = excluded.name, note = excluded.note;
  select coalesce(jsonb_agg(jsonb_build_array(s.part_id, s.share) order by s.part_id nulls first), '[]')
      = (select jsonb_agg(jsonb_build_array(x ->> 'project', (x ->> 'share')::numeric(9, 4)) order by x ->> 'project' nulls first) from jsonb_array_elements(v_parts) x)
    into v_same from {{schema}}.project_shares s where s.project_id = p_id and s.valid_from = v_from;
  if v_same then
    return;
  end if;
  select min(s.valid_from) into v_next from {{schema}}.project_shares s where s.project_id = p_id and s.valid_from > v_from;
  if exists (select 1 from {{schema}}.project_shares s where s.project_id = p_id) and exists (
    select 1 from {{schema}}.bill_lines l join {{schema}}.bills b on b.id = l.bill_id
      where l.project_id = p_id and b.status not in ('draft', 'void') and b.bill_date >= v_from and (v_next is null or b.bill_date < v_next)
    union all select 1 from {{schema}}.money_entry_parts l join {{schema}}.money_entries m on m.id = l.entry_id
      where l.project_id = p_id and m.status = 'posted' and m.entry_date >= v_from and (v_next is null or m.entry_date < v_next)) then
    raise exception 'Something was divided with the key of these days already. Let the new key begin on a later day.' using errcode = '23514', detail = 'from';
  end if;
  delete from {{schema}}.project_shares where project_id = p_id and valid_from = v_from;
  insert into {{schema}}.project_shares (project_id, valid_from, line_no, part_id, share)
  select p_id, v_from, y.n, (y.x ->> 'project')::uuid, (y.x ->> 'share')::numeric from jsonb_array_elements(v_parts) with ordinality as y (x, n);
end;
$$;

-- A project that ends takes nothing from a divided cost any more, so the key has to change first.
create function {{schema}}.project_in_key()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select k.name into v_name from {{schema}}.projects k where k.kind = 'shared' and k.state = 'open'
    and exists (select 1 from {{schema}}.shares_on(k.id, {{schema}}.business_today()) s where s.part_id = new.id) limit 1;
  if found then
    raise exception 'The shared cost "%" still gives this project a share. Change that first.', v_name using errcode = '23514', detail = 'shared';
  end if;
  return new;
end;
$$;
create trigger project_in_key before update of state on {{schema}}.projects
  for each row when (new.state = 'done' and old.state = 'open' and new.kind = 'project') execute function {{schema}}.project_in_key();

-- Money with a purpose (FIN-59) ----------------------------------------------------------------------------------------

-- The money of each grant that is still here: what came less what was paid for it.
create function {{schema}}.grant_money(p_grant_id uuid, p_entry_id uuid default null)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(x.v), 0)::bigint from (
    select sum(l.base_credit_minor - l.base_debit_minor) as v from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
    where l.grant_id = p_grant_id and not l.only_billed and (p_entry_id is null or l.entry_id = p_entry_id)
    union all
    select sum(l.base_credit_minor - l.base_debit_minor) from {{schema}}.paid_lines l
    where l.grant_id = p_grant_id and (p_entry_id is null or l.entry_id = p_entry_id)) x;
$$;

-- Looks at every entry that takes money away, when its step ends and its payments are known: is there still enough for the money with a
-- purpose? All money together has to cover all grants, and the own account of a grant has to cover that grant. An entry that makes it no
-- worse always passes. The Owner may say yes with a reason; that counts until there is enough again.
create function {{schema}}.purpose_kept()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_who uuid := (select auth.uid());
  v_said text := nullif(current_setting('corex.purpose', true), '');
  v_free bigint;
  v_was bigint;
  v_moved bigint;
  v_allowed bigint;
  v_names text;
  p record;
begin
  if v_who is null or new.kind <> 'normal' or not {{schema}}.feature_on('grants')
    or not exists (select 1 from {{schema}}.grants g where g.state = 'open')
    or not exists (select 1 from {{schema}}.journal_lines l join {{schema}}.accounts a on a.id = l.account_id where l.entry_id = new.id) then
    return null;
  end if;
  for p in
    select g.id, g.name, g.account_id from {{schema}}.grants g where g.state = 'open' and g.account_id is not null
      and exists (select 1 from {{schema}}.journal_lines l where l.entry_id = new.id and l.account_id = g.account_id)
    union all select null, null, null
    order by 1 nulls last
  loop
    select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0), coalesce(sum(l.base_debit_minor - l.base_credit_minor) filter (where l.entry_id = new.id), 0)
      into v_free, v_moved
    from {{schema}}.journal_lines l join {{schema}}.accounts a on a.id = l.account_id where p.id is null or a.id = p.account_id;
    v_was := v_free - v_moved;
    select v_free - coalesce(sum(greatest(x.now, 0)), 0), v_was - coalesce(sum(greatest(x.now - x.here, 0)), 0),
        string_agg(x.name, ', ' order by x.now desc) filter (where x.now > 0)
      into v_free, v_was, v_names
    from (select g.name, {{schema}}.grant_money(g.id) as now, {{schema}}.grant_money(g.id, new.id) as here
      from {{schema}}.grants g where g.state = 'open' and (p.id is null or g.id = p.id)) x;
    if v_free >= 0 then
      update {{schema}}.purpose_uses set state = 'back', back_at = {{schema}}.clock() where state = 'open' and grant_id is not distinct from p.id;
      continue;
    end if;
    continue when v_free >= v_was;
    select coalesce(sum(u.base_minor), 0) into v_allowed from {{schema}}.purpose_uses u where u.state = 'open' and u.grant_id is not distinct from p.id;
    continue when -v_free <= v_allowed;
    if v_said is not null then
      insert into {{schema}}.purpose_uses (id, grant_id, base_minor, reason, made_by, made_name)
      select gen_random_uuid(), p.id, -v_free - v_allowed, substr(v_said, 38), left(v_said, 36)::uuid, nullif(current_setting('corex.purpose_name', true), '');
      continue;
    end if;
    raise exception 'This uses money that is meant for: %. If it was for that, choose its project. If not, the Owner can allow it on the page Grants.', left(coalesce(v_names, ''), 300) using errcode = '23514', detail = 'purpose',
      hint = jsonb_build_object('need', -v_free - v_allowed, 'grant', p.id)::text;
  end loop;
  return null;
end;
$$;
create constraint trigger purpose_kept after insert on {{schema}}.journal_entries
  deferrable initially deferred for each row execute function {{schema}}.purpose_kept();

-- The Owner decides before: so much may be used for something else until it is back.
create function {{schema}}.allow_purpose(p_id uuid, p_grant_id uuid, p_minor bigint, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_owner();
  perform {{schema}}.require_feature('grants');
  if coalesce(p_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'amount';
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  insert into {{schema}}.purpose_uses (id, grant_id, base_minor, reason) values (p_id, p_grant_id, p_minor, trim(p_reason)) on conflict (id) do nothing;
end;
$$;

-- An allowance that is not needed.
create function {{schema}}.end_purpose_use(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_owner();
  update {{schema}}.purpose_uses set state = 'back', back_at = {{schema}}.clock() where id = p_id and state = 'open';
end;
$$;

-- Internal: how it stands: the money there is, what belongs to grants, and what may be used for something else for now. The first
-- line is all money together, then every account that is only for one grant.
create function {{schema}}.purpose_state()
returns table (grant_id uuid, name text, account_id uuid, money bigint, kept bigint, allowed bigint)
language sql stable security definer set search_path = '' as $$
  select null::uuid, null::text, null::uuid, (select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0)::bigint from {{schema}}.journal_lines l
      join {{schema}}.accounts a on a.id = l.account_id),
    (select coalesce(sum(greatest({{schema}}.grant_money(g.id), 0)), 0)::bigint from {{schema}}.grants g where g.state = 'open'),
    (select coalesce(sum(u.base_minor), 0)::bigint from {{schema}}.purpose_uses u where u.state = 'open' and u.grant_id is null)
  union all
  select g.id, g.name, g.account_id, (select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0)::bigint from {{schema}}.journal_lines l where l.account_id = g.account_id),
    greatest({{schema}}.grant_money(g.id), 0), (select coalesce(sum(u.base_minor), 0)::bigint from {{schema}}.purpose_uses u where u.state = 'open' and u.grant_id = g.id)
  from {{schema}}.grants g where g.state = 'open';
$$;
create function {{schema}}.purpose_now()
returns table (grant_id uuid, name text, account_id uuid, money bigint, kept bigint, allowed bigint)
language sql stable security definer set search_path = '' as $$
  select * from {{schema}}.purpose_state() where (select {{schema}}.can_read_books());
$$;
-- Internal: money of grants that is gone, and nobody allowed it. A new expense cannot do this, but something that is cancelled can: the
-- books always take what is true, and show this until it is put right.
create function {{schema}}.purpose_short()
returns table (grant_id uuid, short bigint)
language sql stable security definer set search_path = '' as $$
  select s.grant_id, s.kept - s.money - s.allowed from {{schema}}.purpose_state() s
  where (s.grant_id is null or s.account_id is not null) and s.kept > 0 and s.kept - s.money - s.allowed > 0;
$$;

-- The Owner's yes comes with the expense itself: `purpose_reason`.
alter function {{schema}}.do_spend(uuid, jsonb) rename to do_spend_before_grants;
create function {{schema}}.do_spend(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if length(trim(coalesce(p ->> 'purpose_reason', ''))) >= 3 then
    perform {{schema}}.require_owner();
    perform set_config('corex.purpose', coalesce((select auth.uid())::text, repeat('0', 36)) || ':' || left(trim(p ->> 'purpose_reason'), 500), true),
      set_config('corex.purpose_name', coalesce({{schema}}.my_name(), ''), true);
  end if;
  perform {{schema}}.do_spend_before_grants(p_id, p - 'purpose_reason');
end;
$$;

-- Work of a device that would use it waits for a person, like everything else that cannot be booked.
alter function {{schema}}.book_device_work({{schema}}.devices, uuid, text, jsonb) rename to book_device_work_before_grants;
create function {{schema}}.book_device_work(d {{schema}}.devices, p_id uuid, p_kind text, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.book_device_work_before_grants(d, p_id, p_kind, p);
  set constraints {{schema}}.purpose_kept immediate;
  set constraints {{schema}}.purpose_kept deferred;
end;
$$;

-- Reports -------------------------------------------------------------------------------------------------------------

-- Internal: the costs of a grant in the currency of the donor, each with its budget line: the first one that names the category, or
-- the one for everything else. Nothing: not in the budget.
create function {{schema}}.grant_costs(p_id uuid, p_from date, p_to date)
returns table (entry_id uuid, entry_date date, journal_line int, line_no int, account_id uuid, contact_id uuid, project_id uuid, currency text, minor bigint,
  base bigint, donor bigint)
language sql stable security invoker set search_path = '' as $$
  select l.entry_id, l.entry_date, l.line_no, coalesce((select b.line_no from {{schema}}.grant_lines b where b.grant_id = p_id
      and (l.account_id = any (b.accounts) or b.accounts = '{}') order by b.accounts = '{}', b.line_no limit 1), 0),
    l.account_id, l.contact_id, l.project_id, l.currency, l.debit_minor - l.credit_minor, l.base_debit_minor - l.base_credit_minor,
    {{schema}}.in_donor_money(p_id, l.currency, l.debit_minor - l.credit_minor, l.base_debit_minor - l.base_credit_minor, l.entry_date)
  from {{schema}}.journal_lines l join {{schema}}.chart_accounts c on c.id = l.account_id and c.type = 'cost'
  where l.grant_id = p_id and l.entry_date between p_from and p_to;
$$;

-- The donor report (FIN-60): budget, spent before, spent in these days and left, for each line.
create function {{schema}}.donor_report(p_id uuid, p_from date, p_to date)
returns table (line_no int, name text, budget bigint, before bigint, spent bigint, spent_base bigint)
language sql stable security invoker set search_path = '' as $$
  with costs as (
    select x.line_no, sum(x.donor) filter (where x.entry_date < p_from) as before, sum(x.donor) filter (where x.entry_date >= p_from) as spent,
      sum(x.base) filter (where x.entry_date >= p_from) as spent_base
    from {{schema}}.grant_costs(p_id, '0001-01-01', p_to) x group by 1
  )
  select b.line_no, b.name, b.amount_minor, coalesce(c.before, 0)::bigint, coalesce(c.spent, 0)::bigint, coalesce(c.spent_base, 0)::bigint
  from {{schema}}.grant_lines b left join costs c on c.line_no = b.line_no where b.grant_id = p_id
  union all
  select 0, null, 0, coalesce(c.before, 0)::bigint, coalesce(c.spent, 0)::bigint, coalesce(c.spent_base, 0)::bigint from costs c where c.line_no = 0
  order by 1;
$$;

-- What the donor paid until a day, one row for each payment: in the currency of the donor.
create function {{schema}}.grant_receipts(p_id uuid, p_from date, p_to date)
returns table (entry_id uuid, entry_date date, source_kind text, source_id uuid, memo text, currency text, minor bigint, base bigint, donor bigint)
language sql stable security invoker set search_path = '' as $$
  select e.id, e.entry_date, e.source_kind, e.source_id, e.memo, l.currency, l.credit_minor - l.debit_minor, l.base_credit_minor - l.base_debit_minor,
    {{schema}}.in_donor_money(p_id, l.currency, l.credit_minor - l.debit_minor, l.base_credit_minor - l.base_debit_minor, l.entry_date)
  from {{schema}}.journal_lines l join {{schema}}.journal_entries e on e.id = l.entry_id
  join {{schema}}.grants g on g.id = p_id and l.account_id = g.income_account_id
  where l.grant_id = p_id and l.document_id is distinct from p_id and l.entry_date between p_from and p_to;
$$;

-- The figures of the grants of a page: in the currency of the donor, with what is still here in the main currency.
create function {{schema}}.grant_figures(p_ids uuid[], p_to date default null)
-- other_base: income of its projects under another category. It is not money of the donor, or somebody chose the wrong one.
returns table (grant_id uuid, came bigint, spent bigint, came_base bigint, spent_base bigint, here_base bigint, other_base bigint)
language sql stable security invoker set search_path = '' as $$
  select g.id, coalesce(r.donor, 0)::bigint, coalesce(c.donor, 0)::bigint, coalesce(r.base, 0)::bigint, coalesce(c.base, 0)::bigint,
    case when g.state = 'open' then greatest(coalesce(m.v, 0), 0) else 0 end::bigint, coalesce(o.v, 0)::bigint
  from {{schema}}.grants g
  left join lateral (select sum(x.donor) as donor, sum(x.base) as base from {{schema}}.grant_receipts(g.id, '0001-01-01', coalesce(p_to, 'infinity')) x) r on true
  left join lateral (select sum(x.donor) as donor, sum(x.base) as base from {{schema}}.grant_costs(g.id, '0001-01-01', coalesce(p_to, 'infinity')) x) c on true
  left join lateral (select sum(y.v) as v from (
      select sum(l.base_credit_minor - l.base_debit_minor) as v from {{schema}}.journal_lines l join {{schema}}.chart_accounts a on a.id = l.account_id and a.type in ('income', 'cost')
      where l.grant_id = g.id and not l.only_billed and l.entry_date <= coalesce(p_to, 'infinity')
      union all select sum(l.base_credit_minor - l.base_debit_minor) from {{schema}}.paid_lines l where l.grant_id = g.id and l.entry_date <= coalesce(p_to, 'infinity')) y) m on true
  left join lateral (select sum(l.base_credit_minor - l.base_debit_minor) as v from {{schema}}.journal_lines l
      join {{schema}}.chart_accounts a on a.id = l.account_id and a.type = 'income' and a.key is distinct from 'exchange'
      where l.grant_id = g.id and l.account_id <> g.income_account_id and l.entry_date <= coalesce(p_to, 'infinity')) o on true
  where g.id = any (p_ids);
$$;

-- The entries of the donor report, with the number of their receipts.
create function {{schema}}.grant_entries(p_id uuid, p_from date, p_to date, p_line int default null, p_skip int default 0, p_limit int default 1000)
returns table (entry_no bigint, entry_id uuid, entry_date date, source_kind text, source_id uuid, memo text, contact text, line_no int, account_id uuid,
  currency text, minor bigint, base bigint, donor bigint, files bigint, total bigint)
language sql stable security invoker set search_path = '' as $$
  select e.entry_no, e.id, e.entry_date, b.source_kind, b.source_id, coalesce(b.memo, e.memo), k.name, x.line_no, x.account_id, x.currency, x.minor, x.base, x.donor,
    (select count(*) from {{schema}}.money_files f where b.source_kind = 'money' and f.entry_id = b.source_id)
      + (select count(*) from {{schema}}.bill_files f where b.source_kind = 'bill' and f.bill_id = b.source_id), count(*) over ()
  from {{schema}}.grant_costs(p_id, p_from, p_to) x
  join {{schema}}.journal_entries e on e.id = x.entry_id
  -- What was moved here shows the document it came from.
  join {{schema}}.journal_entries b on b.id = case when e.source_kind = 'grant_move' then e.source_id else e.id end
  left join {{schema}}.counterparties k on k.id = x.contact_id
  where (p_line is null or x.line_no = p_line)
  order by e.entry_date desc, e.entry_no desc, x.journal_line offset greatest(p_skip, 0) limit least(greatest(p_limit, 1), 1000);
$$;

-- As before, with what waits for a grant to be spent.
drop function {{schema}}.basis_difference(date, date);
create function {{schema}}.basis_difference(p_from date, p_to date)
returns table (
  billed bigint, paid bigint, invoices_billed bigint, invoices_paid bigint, bills_billed bigint, bills_paid bigint,
  rates bigint, salaries_billed bigint, salaries_paid bigint, spread bigint, grants bigint
)
language sql stable security invoker set search_path = '' as $$
  with only_billed as (
    select case when exists (select 1 from {{schema}}.grants g where g.id = l.document_id) then 'grant'
        when e.source_kind = 'grant_move' then 'moved'
        when e.source_kind in ('sales_invoice', 'credit_note') then 'invoice'
        when e.source_kind in ('bill', 'supplier_note') then 'bill' when e.source_kind = 'payroll' then 'salary'
        when e.source_kind in ('spread', 'by_hand') then 'spread' else 'rates' end as what,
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
    coalesce((select -p.amount from paid p where p.what = 'salary'), 0),
    coalesce((select -o.amount from only_billed o where o.what = 'spread'), 0),
    coalesce((select o.amount from only_billed o where o.what = 'grant'), 0);
$$;

-- Signs, closing, switches and the history --------------------------------------------------------------------------------

alter function {{schema}}.waiting_work() rename to waiting_work_before_grants;
create function {{schema}}.waiting_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select {{schema}}.waiting_work_before_grants() || jsonb_build_object('grants', (
    select jsonb_build_object('report', count(*) filter (where g.report_on <= t.today + 14), 'late', count(*) filter (where g.report_on < t.today),
      'ending', count(*) filter (where g.ends_on <= t.today + 30),
      'short', case when count(*) > 0 then (select coalesce(max(n.kept - n.money - n.allowed), 0) from {{schema}}.purpose_now() n
        where (n.grant_id is null or n.account_id is not null) and n.kept > 0) else 0 end)
    from {{schema}}.grants g cross join (select {{schema}}.business_today() as today) t where g.state = 'open'));
$$;

alter function {{schema}}.closing_check(date) rename to closing_check_before_grants;
create function {{schema}}.closing_check(p_month date)
returns table (what text, id uuid, name text, state text, about jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  return query select * from {{schema}}.closing_check_before_grants(p_month);
  -- Money with a purpose that is used for something else at the moment.
  return query
    select 'purpose', null::uuid, null::text, case when d.short > 0 then 'open' else 'info' end, jsonb_build_object('count', d.n, 'short', d.short)
    from (select (select count(*) from {{schema}}.purpose_uses u where u.state = 'open') as n,
      (select coalesce(max(x.short), 0) from {{schema}}.purpose_short() x) as short) d where d.n > 0 or d.short > 0;
end;
$$;

alter function {{schema}}.set_feature(text, boolean) rename to set_feature_before_grants;
create function {{schema}}.set_feature(p_id text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  if not p_on and p_id in ('grants', 'projects') and exists (select 1 from {{schema}}.grants g where g.state = 'open') then
    raise exception 'A grant is not finished yet.' using errcode = '23514';
  end if;
  perform {{schema}}.set_feature_before_grants(p_id, p_on);
end;
$$;

alter function {{schema}}.history_area(text, text) rename to history_area_before_grants;
create function {{schema}}.history_area(p_table text, p_action text)
returns text language sql immutable set search_path = '' as $$
  select case when p_table in ('grants', 'grant_lines', 'grant_rates', 'project_shares', 'purpose_uses') and p_action not in ('login', 'view') then 'plans'
    else {{schema}}.history_area_before_grants(p_table, p_action) end;
$$;

-- Access ----------------------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['grants', 'grant_lines', 'grant_rates', 'project_shares', 'purpose_uses'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  perform {{schema}}.enable_audit('{{schema}}.grants');
  perform {{schema}}.enable_audit('{{schema}}.grant_lines');
  perform {{schema}}.enable_audit('{{schema}}.project_shares');
  perform {{schema}}.enable_audit('{{schema}}.grant_rates');
  perform {{schema}}.enable_audit('{{schema}}.purpose_uses');
  foreach f in array array['chart_template_before_grants(text)', 'closing_check_before_grants(date)', 'set_feature_before_grants(text, boolean)',
    'set_place_before(text, uuid, uuid, uuid)', 'do_spend_before_grants(uuid, jsonb)', 'book_device_work_before_grants({{schema}}.devices, uuid, text, jsonb)'] loop
    execute 'revoke execute on function {{schema}}.' || f || ' from public, anon, authenticated, service_role';
  end loop;
  foreach f in array array['save_grant(uuid, jsonb)', 'save_grant_rate(uuid, date, numeric, boolean)', 'finish_grant(uuid, text, text)', 'reopen_grant(uuid)', 'report_handed_in(uuid, date)',
    'give_grant_back(uuid, jsonb)', 'save_shared(uuid, jsonb)', 'allow_purpose(uuid, uuid, bigint, text)', 'end_purpose_use(uuid)', 'purpose_now()',
    'in_donor_money(uuid, text, bigint, bigint, date)', 'grant_costs(uuid, date, date)', 'donor_report(uuid, date, date)', 'grant_receipts(uuid, date, date)', 'grant_figures(uuid[], date)',
    'grant_entries(uuid, date, date, int, int, int)', 'basis_difference(date, date)', 'set_place(text, uuid, uuid, uuid)',
    'waiting_work()', 'closing_check(date)', 'set_feature(text, boolean)', 'history_area(text, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
