-- Corex Finance, everyday money: money given to staff, corrected entries, what foreign money and
-- open invoices are worth at the end of a month, statements of customers, and the starting
-- balances. FIN-12, FIN-13, FIN-17, FIN-63, FIN-72, FIN-83 (docs/finance-plan.md, block F4).

-- Money given to staff (FIN-72) -----------------------------------------------------------------

-- Giving money is a transfer to the person, a receipt is a cost paid from it, and change is a
-- transfer back. What is left stays open under their name; below zero the business owes them.

-- Internal: the account of one person in one currency, made when it is first needed.
create function {{schema}}.staff_account(p_user_id uuid, p_name text, p_currency text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_name text := trim(coalesce(p_name, ''));
  v_label text;
  v_id uuid;
  v_n int;
begin
  if p_user_id is not null then
    select trim(m.display_name) into v_name from {{schema}}.memberships m where m.user_id = p_user_id;
    if not found then
      raise exception 'Choose who gets the money' using errcode = '23514';
    end if;
  end if;
  if length(coalesce(v_name, '')) = 0 then
    raise exception 'Enter who gets the money' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.next_code'));
  select id into v_id from {{schema}}.accounts
  where type = 'staff' and currency = p_currency
    and case when p_user_id is null then holder_id is null and lower(trim(holder_name)) = lower(v_name)
      else holder_id = p_user_id end;
  if found then
    update {{schema}}.accounts set active = true where id = v_id and not active;
    update {{schema}}.chart_accounts set active = true where id = v_id and not active;
    return v_id;
  end if;
  v_id := gen_random_uuid();
  -- Two people can have the same name.
  select 'Money with ' || left(v_name, 50) || ' (' || p_currency || ')' || case n when 1 then '' else ' ' || n end
    into v_label
  from generate_series(1, 99) n
  where not exists (select 1 from {{schema}}.chart_accounts c where c.type = 'asset' and lower(c.name)
      = lower('Money with ' || left(v_name, 50) || ' (' || p_currency || ')' || case n when 1 then '' else ' ' || n end))
  order by n limit 1;
  select count(*) + 1 into v_n from {{schema}}.accounts where type = 'staff';
  insert into {{schema}}.chart_accounts (id, code, name, type, section, cash_flow, currency)
  values (v_id, '1210-' || lpad(v_n::text, 3, '0'), v_label, 'asset', 'owed_to_us', 'daily', p_currency);
  insert into {{schema}}.accounts (id, name, type, currency, opened_on, holder_id, holder_name)
  values (v_id, v_label, 'staff', p_currency, {{schema}}.business_today(), p_user_id, v_name);
  return v_id;
end;
$$;

-- Gives money to a person: to somebody who signs in here, or to anybody by name.
create function {{schema}}.give_money(
  p_id uuid, p_date date, p_account_id uuid, p_amount_minor bigint, p_user_id uuid default null,
  p_name text default null, p_memo text default null, p_rate numeric default null,
  p_rate_divides boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_from {{schema}}.accounts;
begin
  perform {{schema}}.require_office();
  v_from := {{schema}}.open_account(p_account_id);
  return {{schema}}.move_money(p_id, p_date, p_account_id,
    {{schema}}.staff_account(p_user_id, p_name, v_from.currency), p_amount_minor, p_memo, p_rate, p_rate_divides);
end;
$$;

-- A corrected entry (FIN-12) ----------------------------------------------------------------------

-- Cancels an entry and writes the right one in its place, in one step. Both stay visible and
-- point to each other. `p_new` holds the arguments of record_money() or move_money().
create function {{schema}}.correct_money(p_old_id uuid, p_reason text, p_new jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := (p_new ->> 'id')::uuid;
  v_old {{schema}}.money_entries;
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() then
    raise exception 'Only the Owner or Accountant can correct an entry' using errcode = '42501';
  end if;
  if v_id is null or v_id = p_old_id then
    raise exception 'The corrected entry needs its own id' using errcode = '23514';
  end if;
  select * into v_old from {{schema}}.money_entries where id = p_old_id for update;
  if not found then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  -- Sent twice, it is saved once.
  if exists (select 1 from {{schema}}.money_entries where id = v_id and replaces_id = p_old_id) then
    return v_id;
  end if;
  if v_old.for_kind <> 'direct' then
    raise exception 'This entry belongs to an invoice or to payroll. Correct it there.' using errcode = '23514';
  end if;
  perform {{schema}}.cancel_money(p_old_id, p_reason);
  perform set_config('corex.replaces_id', p_old_id::text, true);
  if p_new ->> 'kind' = 'transfer' then
    perform {{schema}}.move_money(
      v_id, (p_new ->> 'date')::date, (p_new ->> 'account')::uuid, (p_new ->> 'to_account')::uuid,
      (p_new ->> 'amount')::bigint, p_new ->> 'memo', (p_new ->> 'rate')::numeric,
      coalesce((p_new ->> 'divides')::boolean, false), (p_new ->> 'to_amount')::bigint, (p_new ->> 'fee')::bigint);
  else
    perform {{schema}}.record_money(
      v_id, p_new ->> 'kind', (p_new ->> 'date')::date, (p_new ->> 'account')::uuid,
      (p_new ->> 'amount')::bigint, p_new -> 'parts', (p_new ->> 'contact')::uuid, p_new ->> 'memo',
      p_new ->> 'reference', (p_new ->> 'rate')::numeric, coalesce((p_new ->> 'divides')::boolean, false),
      array(select f::uuid from jsonb_array_elements_text(coalesce(p_new -> 'files', '[]')) f));
  end if;
  perform set_config('corex.replaces_id', '', true);
  return v_id;
end;
$$;

-- What foreign money and open invoices are worth (FIN-17, FIN-63) -----------------------------------

-- When the money and the open invoices of a month got their value at its last day.
alter table {{schema}}.months add column valued_at timestamptz;

-- Internal: books the difference between what the ledger says and what it should say. Only the
-- difference is booked, so it can be asked for again at any time and adds nothing twice.
create function {{schema}}.book_value(
  p_date date, p_kind text, p_memo text, p_account_id uuid, p_currency text, p_difference bigint,
  p_contact_id uuid default null, p_document_id uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_difference = 0 then
    return;
  end if;
  perform {{schema}}.book(p_date, 'value', gen_random_uuid(), jsonb_build_array(
    jsonb_build_object('account', p_account_id, 'currency', p_currency, 'base', abs(p_difference),
      'side', case when p_difference > 0 then 'debit' else 'credit' end,
      'contact', p_contact_id, 'document', p_document_id),
    jsonb_build_object('key', 'exchange', case when p_difference > 0 then 'credit' else 'debit' end,
      abs(p_difference), 'only_billed', p_document_id is not null)
  ), p_memo, p_kind, 'booking', null, null, null, null, null);
end;
$$;

-- Internal: a cash box, bank, mobile money or money with staff in a foreign currency gets its
-- value at the end of a day. Nothing in it is worth nothing.
create function {{schema}}.value_account(p_account_id uuid, p_date date, p_kind text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a {{schema}}.accounts;
  v_amount bigint;
  v_base bigint;
  v_rate record;
  v_value bigint := 0;
begin
  select * into a from {{schema}}.accounts where id = p_account_id;
  select coalesce(sum(debit_minor - credit_minor), 0), coalesce(sum(base_debit_minor - base_credit_minor), 0)
    into v_amount, v_base
  from {{schema}}.journal_lines where account_id = p_account_id and entry_date <= p_date;
  if v_amount <> 0 then
    v_rate := {{schema}}.rate_on(a.currency, p_date);
    v_value := sign(v_amount) * {{schema}}.convert_minor(abs(v_amount), a.currency, {{schema}}.main_currency(),
      v_rate.rate, v_rate.divides);
  end if;
  perform {{schema}}.book_value(p_date, p_kind, 'Exchange rate: ' || a.name, p_account_id, a.currency,
    v_value - v_base);
end;
$$;

-- Internal: open invoices and bills in a foreign currency get their value at the end of a month.
-- It goes back on the next day, because the gain or loss is real only when the money comes.
-- With `p_documents` only these are looked at again.
create function {{schema}}.value_documents(p_month date, p_documents uuid[] default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_main text := {{schema}}.main_currency();
  v_day date := (p_month + interval '1 month')::date - 1;
  v_rate record;
  v_difference bigint;
  d record;
begin
  for d in
    select l.document_id, l.account_id, l.currency, min(l.contact_id::text)::uuid as contact_id,
      sum(l.debit_minor - l.credit_minor)::bigint as amount,
      sum(l.base_debit_minor - l.base_credit_minor)::bigint as base,
      (select j.memo from {{schema}}.journal_lines f join {{schema}}.journal_entries j on j.id = f.entry_id
        where f.document_id = l.document_id order by j.entry_no limit 1) as memo
    from {{schema}}.journal_lines l
    where l.document_id is not null and l.currency <> v_main and l.entry_date <= v_day
      and (p_documents is null or l.document_id = any (p_documents))
    group by l.document_id, l.account_id, l.currency
    having sum(l.debit_minor - l.credit_minor) <> 0 or sum(l.base_debit_minor - l.base_credit_minor) <> 0
    order by l.document_id
  loop
    v_difference := -d.base;
    if d.amount <> 0 then
      v_rate := {{schema}}.rate_on(d.currency, v_day);
      v_difference := v_difference + sign(d.amount) * {{schema}}.convert_minor(abs(d.amount), d.currency,
        v_main, v_rate.rate, v_rate.divides);
    end if;
    perform {{schema}}.book_value(v_day, 'revaluation', left('Exchange rate: ' || coalesce(d.memo, ''), 500),
      d.account_id, d.currency, v_difference, d.contact_id, d.document_id);
    perform {{schema}}.book_value(v_day + 1, 'revaluation', left('Exchange rate goes back: ' || coalesce(d.memo, ''), 500),
      d.account_id, d.currency, -v_difference, d.contact_id, d.document_id);
  end loop;
end;
$$;

-- Internal: what follows from an entry: with foreign money, and for the tax return. Whoever books holds the number of the
-- journal until the end, so nobody else books in between.
create or replace function {{schema}}.after_booking(p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_main text := {{schema}}.main_currency();
  v_date date;
  v_day date;
  v_documents uuid[];
  a record;
  m record;
begin
  select entry_date into v_date from {{schema}}.journal_entries where id = p_entry_id;
  -- A box that is empty is worth nothing from that day on, also when the entry arrived late.
  for a in
    select distinct l.account_id as id from {{schema}}.journal_lines l
    join {{schema}}.accounts x on x.id = l.account_id
    where l.entry_id = p_entry_id and l.currency <> v_main
    order by 1
  loop
    loop
      select d.entry_date into v_day from (
        select t.entry_date,
          sum(t.amount) over (order by t.entry_date) as amount, sum(t.base) over (order by t.entry_date) as base
        from (
          select greatest(l.entry_date, v_date - 1) as entry_date,
            sum(l.debit_minor - l.credit_minor) as amount, sum(l.base_debit_minor - l.base_credit_minor) as base
          from {{schema}}.journal_lines l where l.account_id = a.id group by 1
        ) t
      ) d
      where d.entry_date >= v_date and d.amount = 0 and d.base <> 0
        and {{schema}}.month_is_open(d.entry_date)
      order by d.entry_date limit 1;
      exit when not found;
      perform {{schema}}.value_account(a.id, v_day, 'settled_rate');
    end loop;
  end loop;

  -- Months that already have their value get it again.
  select array_agg(distinct l.document_id) into v_documents from {{schema}}.journal_lines l
  where l.entry_id = p_entry_id and l.currency <> v_main and l.document_id is not null;
  for m in
    select month from {{schema}}.months
    where valued_at is not null and state = 'open' and month >= date_trunc('month', v_date)::date order by month
  loop
    perform {{schema}}.value_account(x.id, (m.month + interval '1 month')::date - 1, 'revaluation')
    from (select distinct l.account_id as id from {{schema}}.journal_lines l
      join {{schema}}.accounts y on y.id = l.account_id
      where l.entry_id = p_entry_id and l.currency <> v_main) x;
    if v_documents is not null then
      perform {{schema}}.value_documents(m.month, v_documents);
    end if;
  end loop;
  perform {{schema}}.count_tax(p_entry_id);
end;
$$;

-- Values all foreign money and open invoices at the last day of a month that is over. `p_rates`:
-- {"LRD": {"rate": 190, "divides": true}} saves the rates of that day first. Again later it books
-- only what changed.
create function {{schema}}.value_month(p_month date, p_rates jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_day date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  v_main text := {{schema}}.main_currency();
  r record;
begin
  perform {{schema}}.require_office();
  if v_month is null or v_day >= {{schema}}.business_today() then
    raise exception 'The month is not over yet.' using errcode = '23514';
  end if;
  perform {{schema}}.ensure_month(v_month);
  -- Alone in this month; bookings that are being saved are waited for.
  perform 1 from {{schema}}.months where month = v_month for update;
  perform {{schema}}.hold_month(v_month);
  perform {{schema}}.hold_month(v_day + 1);
  insert into {{schema}}.number_sequences (name) values ('journal') on conflict do nothing;
  perform 1 from {{schema}}.number_sequences where name = 'journal' for update;
  for r in select key, value from jsonb_each(coalesce(p_rates, '{}')) order by key loop
    if r.key = v_main or not exists (select 1 from {{schema}}.currencies where code = r.key)
      or coalesce((r.value ->> 'rate')::numeric, 0) <= 0 then
      raise exception 'The exchange rate must be greater than zero' using errcode = '23514';
    end if;
    delete from {{schema}}.exchange_rates where date = v_day
      and ((from_currency = r.key and to_currency = v_main) or (from_currency = v_main and to_currency = r.key));
    insert into {{schema}}.exchange_rates (date, from_currency, to_currency, rate)
    values (v_day,
      case when (r.value ->> 'divides')::boolean then v_main else r.key end,
      case when (r.value ->> 'divides')::boolean then r.key else v_main end, (r.value ->> 'rate')::numeric);
  end loop;
  perform {{schema}}.value_account(a.id, v_day, 'revaluation')
  from (select id from {{schema}}.accounts where currency <> v_main order by id) a;
  perform {{schema}}.value_documents(v_month);
  update {{schema}}.months set valued_at = {{schema}}.clock() where month = v_month;
end;
$$;

-- The months that are over and still wait for their value, the oldest first, with the
-- currencies they need a rate for.
create function {{schema}}.months_to_value()
returns table (month date, currencies text[])
language sql stable security invoker set search_path = '' as $$
  with foreign_lines as materialized (
    -- What each foreign box and open document changed in each month, read once.
    select date_trunc('month', x.entry_date)::date as month, x.currency, x.account_id, x.document_id,
      sum(x.debit_minor - x.credit_minor) as amount
    from {{schema}}.journal_lines x
    where x.currency <> (select main_currency from {{schema}}.business)
      and (x.document_id is not null or exists (select 1 from {{schema}}.accounts a where a.id = x.account_id))
    group by 1, 2, 3, 4
  )
  select g.month::date, array_agg(distinct l.currency order by l.currency)
  from generate_series((select min(f.month) from foreign_lines f)::timestamp, {{schema}}.business_today(), interval '1 month') g (month)
  left join {{schema}}.months m on m.month = g.month::date
  join lateral (
    select f.currency from foreign_lines f where f.month <= g.month
    group by f.currency, f.account_id, f.document_id having sum(f.amount) <> 0
  ) l on true
  where coalesce(m.state, 'open') = 'open' and m.valued_at is null
    and (g.month + interval '1 month')::date <= {{schema}}.business_today()
  group by g.month order by g.month;
$$;

-- Customers and suppliers (FIN-83) -------------------------------------------------------------------

-- Whom money can be given to: everybody who signs in here. An accountant may not read the
-- memberships themselves, only the names.
create function {{schema}}.staff_list()
returns table (user_id uuid, name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query select m.user_id, trim(m.display_name) from {{schema}}.memberships m
    where m.status = 'active' order by lower(trim(m.display_name)), m.user_id;
end;
$$;

-- What people hold now. The office sees everybody, a person only what is theirs.
create function {{schema}}.staff_money()
returns table (id uuid, person text, holder uuid, currency text, balance bigint, base bigint)
language sql stable security definer set search_path = '' as $$
  select a.id, a.holder_name, a.holder_id, a.currency,
    coalesce(sum(l.debit_minor - l.credit_minor), 0)::bigint,
    coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0)::bigint
  from {{schema}}.accounts a left join {{schema}}.journal_lines l on l.account_id = a.id
  where a.type = 'staff' and ({{schema}}.can_read_books()
    or ({{schema}}.is_member() and a.holder_id = (select auth.uid())))
  group by a.id order by lower(a.holder_name), a.id;
$$;

alter table {{schema}}.counterparties
  add column address text check (length(address) <= 300),
  add column tax_number text check (length(tax_number) <= 60),
  add column note text check (length(note) <= 1000),
  add column active boolean not null default true;

-- Everything a customer bought and paid, or a supplier sold and got, in the currency of the
-- documents. The first line is what was open before. Something cancelled on its own day is left
-- out: for the customer it never happened.
create function {{schema}}.contact_statement(p_contact_id uuid, p_from date, p_to date, p_side text default 'customer')
returns table (
  currency text, line int, entry_date date, source_kind text, source_id uuid, what text,
  charged bigint, paid bigint, open bigint
)
language sql stable security invoker set search_path = '' as $$
  with moves as (
    -- One line for each entry: a deposit that is used for an invoice changes nothing here.
    select l.currency, e.entry_date, e.entry_no, 1 as line_no, e.source_kind, e.source_id, e.kind, e.memo,
      sum(case p_side when 'supplier' then l.credit_minor - l.debit_minor else l.debit_minor - l.credit_minor end) as amount
    from {{schema}}.journal_lines l
    join {{schema}}.journal_entries e on e.id = l.entry_id
    join {{schema}}.chart_accounts c on c.id = l.account_id
    where l.contact_id = p_contact_id and l.entry_date <= p_to and l.debit_minor + l.credit_minor > 0
      and c.key = any (case p_side when 'supplier' then array['suppliers', 'supplier_deposits']
        else array['customers', 'customer_credit'] end)
      and not exists (select 1 from {{schema}}.journal_entries o
        where (o.corrects_id = e.id or o.id = e.corrects_id) and o.entry_date = e.entry_date)
    group by l.currency, e.id
    having sum(l.debit_minor - l.credit_minor) <> 0
  ),
  used as (select distinct m.currency from moves m),
  before as (
    select u.currency, coalesce(sum(m.amount) filter (where m.entry_date < p_from), 0)::bigint as open
    from used u left join moves m on m.currency = u.currency group by u.currency
  )
  select b.currency, 0, p_from, null, null::uuid, null, 0::bigint, 0::bigint, b.open from before b
  union all
  select m.currency, (row_number() over w)::int, m.entry_date, m.source_kind, m.source_id, m.memo,
    greatest(m.amount, 0)::bigint, greatest(-m.amount, 0)::bigint,
    (select b.open from before b where b.currency = m.currency) + (sum(m.amount) over w)::bigint
  from moves m where m.entry_date >= p_from
  window w as (partition by m.currency order by m.entry_date, m.entry_no, m.line_no rows unbounded preceding)
  order by 1, 2;
$$;

-- Starting balances (FIN-13) ----------------------------------------------------------------------------

create table {{schema}}.starting_balances (
  id uuid primary key,
  -- The same content twice is the same starting balance.
  fingerprint text not null,
  entry_id uuid not null references {{schema}}.journal_entries (id),
  taken_back_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index starting_balances_one_idx on {{schema}}.starting_balances ((true)) where taken_back_at is null;
alter table {{schema}}.sales_invoices add column starting_id uuid
  references {{schema}}.starting_balances (id) deferrable initially deferred;

-- Where the business stood on the first day of the books. `p_lines`: [{account, currency, debit
-- or credit, base}], `base` for amounts in another currency. `p_open`: the invoices customers had
-- not paid yet, [{contact or name, number, date, due, currency, amount}]; `p_bills`: the same for bills of
-- suppliers. Both sides must be equal, and the open invoices and bills must make what customers owe and
-- what suppliers are owed, to the last cent.
create function {{schema}}.book_starting_balances(p_id uuid, p_lines jsonb, p_open jsonb default '[]', p_bills jsonb default '[]')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_print text := md5(p_lines::text || p_open::text || p_bills::text);
  v_main text := {{schema}}.main_currency();
  v_day date := (select books_start from {{schema}}.business);
  v_customers uuid := {{schema}}.account_for('customers');
  v_suppliers uuid := {{schema}}.account_for('suppliers');
  v_old {{schema}}.starting_balances;
  v_bad record;
  v_lines jsonb;
  v_contact uuid;
  o record;
begin
  perform {{schema}}.require_office();
  perform pg_advisory_xact_lock(hashtext('{{schema}}.starting_balances'));
  select * into v_old from {{schema}}.starting_balances where id = p_id or taken_back_at is null
  order by (id = p_id) desc limit 1;
  if found then
    if v_old.fingerprint = v_print and v_old.taken_back_at is null then
      return v_old.id;
    end if;
    raise exception 'There are already starting balances. Take them back first.' using errcode = '23505';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Enter at least one balance' using errcode = '23514';
  end if;
  if jsonb_array_length(p_lines) > 2000 or jsonb_array_length(p_open) > 5000 or jsonb_array_length(p_bills) > 5000 then
    raise exception 'Enter at most 2,000 balances, 5,000 open invoices and 5,000 open bills' using errcode = '23514';
  end if;

  create temporary table starting_lines on commit drop as
  select n::int as n, (l ->> 'account')::uuid as account_id, coalesce(l ->> 'currency', v_main) as currency,
    coalesce((l ->> 'debit')::bigint, 0) - coalesce((l ->> 'credit')::bigint, 0) as amount,
    case when coalesce(l ->> 'currency', v_main) = v_main
      then coalesce((l ->> 'debit')::bigint, 0) - coalesce((l ->> 'credit')::bigint, 0)
      else (l ->> 'base')::bigint * case when l ->> 'debit' is null then -1 else 1 end end as base,
    (l ->> 'debit') is not null and (l ->> 'credit') is not null
      or coalesce((l ->> 'debit')::bigint, 0) < 0 or coalesce((l ->> 'credit')::bigint, 0) < 0 as odd
  from jsonb_array_elements(p_lines) with ordinality as x (l, n);
  select s.*, c.name into v_bad from starting_lines s left join {{schema}}.chart_accounts c on c.id = s.account_id
  where c.id is null or s.odd or s.amount = 0 or s.base is null or sign(s.base) <> sign(s.amount)
    or (c.currency is not null and c.currency <> s.currency)
    or not exists (select 1 from {{schema}}.currencies x where x.code = s.currency)
  order by s.n limit 1;
  if found then
    raise exception 'Row % is not complete: %', v_bad.n, coalesce(v_bad.name, 'the account does not exist')
      using errcode = '23514';
  end if;
  select sum(base) filter (where base > 0) as debit, -sum(base) filter (where base < 0) as credit into v_bad
  from starting_lines;
  if v_bad.debit is distinct from v_bad.credit then
    raise exception 'The two sides are not equal.' using errcode = '23514',
      detail = jsonb_build_object('debit', coalesce(v_bad.debit, 0), 'credit', coalesce(v_bad.credit, 0))::text;
  end if;

  create temporary table starting_open on commit drop as
  select x.side, x.n::int as n, gen_random_uuid() as id, (l ->> 'contact')::uuid as contact_id,
    nullif(trim(coalesce(l ->> 'name', '')), '') as name, trim(coalesce(l ->> 'number', '')) as number,
    (l ->> 'date')::date as issued, (l ->> 'due')::date as due, coalesce(l ->> 'currency', v_main) as currency,
    (l ->> 'amount')::bigint as amount, 0::bigint as base
  from (select 'customer' as side, y.l, y.n from jsonb_array_elements(p_open) with ordinality as y (l, n)
    union all select 'supplier', y.l, y.n from jsonb_array_elements(p_bills) with ordinality as y (l, n)) x;
  select s.side, s.n into v_bad from starting_open s
  where (s.contact_id is null and s.name is null) or length(s.number) not between 1 and 40 or s.issued is null
    or s.issued > v_day or s.due < s.issued or coalesce(s.amount, 0) <= 0
  order by s.side, s.n limit 1;
  if found then
    raise exception 'Open % % is not complete.', case v_bad.side when 'customer' then 'invoice' else 'bill' end, v_bad.n
      using errcode = '23514';
  end if;
  select coalesce(l.side, x.side) as side, coalesce(l.currency, x.currency) as currency, coalesce(l.amount, 0) as said,
    coalesce(x.amount, 0) as made into v_bad
  from (select case account_id when v_customers then 'customer' else 'supplier' end as side, currency,
      sum(case account_id when v_customers then amount else -amount end) as amount
    from starting_lines where account_id in (v_customers, v_suppliers) group by 1, 2) l
  full join (select side, currency, sum(amount) as amount from starting_open group by side, currency) x
    on x.side = l.side and x.currency = l.currency
  where l.amount is distinct from x.amount order by 1, 2 limit 1;
  if found then
    raise exception '%', case v_bad.side when 'customer' then 'The open invoices do not make what customers owe.'
      else 'The open bills do not make what you owe suppliers.' end using errcode = '23514',
      detail = jsonb_build_object('currency', v_bad.currency, 'balance', v_bad.said, 'invoices', v_bad.made)::text;
  end if;

  -- What was already entered as the start of a cash box or bank is counted once.
  select c.name into v_bad
  from {{schema}}.journal_lines l join {{schema}}.journal_entries e on e.id = l.entry_id
  join {{schema}}.chart_accounts c on c.id = l.account_id
  where e.source_kind = 'money_account' and e.kind = 'opening' and c.key is distinct from 'opening'
    and not exists (select 1 from starting_lines s where s.account_id = l.account_id)
  limit 1;
  if found then
    raise exception 'The account % already has a starting balance. Add it here too.', v_bad.name using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(v_day);

  -- Each open invoice or bill takes its part of the value.
  update starting_open t set base = p.base from (
    select u.id, u.base from (
      select array_agg(s.id order by s.n) as ids,
        {{schema}}.split_minor((select abs(sum(l.base))::bigint from starting_lines l
          where l.account_id = case s.side when 'customer' then v_customers else v_suppliers end
            and l.currency = s.currency), array_agg(s.amount::numeric order by s.n)) as bases
      from starting_open s group by s.side, s.currency
    ) y, unnest(y.ids, y.bases) as u (id, base)
  ) p where p.id = t.id;
  for o in select * from starting_open order by side, n loop
    v_contact := o.contact_id;
    if v_contact is null then
      select id into v_contact from {{schema}}.counterparties where lower(trim(name)) = lower(o.name)
      order by (type = case o.side when 'customer' then 'vendor' else 'customer' end), created_at, id limit 1;
      if not found then
        insert into {{schema}}.counterparties (name, type) values (o.name, case o.side when 'customer' then 'customer' else 'vendor' end)
        returning id into v_contact;
      end if;
    end if;
    update starting_open set contact_id = v_contact where id = o.id;
    if o.side = 'supplier' then
      insert into {{schema}}.bills (id, contact_id, number, number_key, currency, bill_date, due_date, total_minor, starting_id)
      values (o.id, v_contact, o.number, {{schema}}.bill_key(o.number), o.currency, o.issued, o.due, o.amount, p_id);
      insert into {{schema}}.bill_lines (bill_id, line_no, description, unit_price_minor, amount_minor, account_id)
      values (o.id, 1, 'Open on the first day of these books', o.amount, o.amount, {{schema}}.account_for('other_costs'));
      update {{schema}}.bills set status = 'booked', booked_on = v_day, base_minor = o.base,
        rate = case when o.currency = v_main then 1 else {{schema}}.implied_rate(o.amount, o.currency, o.base) end,
        rate_divides = o.currency <> v_main
      where id = o.id;
      continue;
    end if;
    insert into {{schema}}.sales_invoices (id, contact_id, currency, due_date, total_minor, starting_id)
    values (o.id, v_contact, o.currency, o.due, o.amount, p_id);
    insert into {{schema}}.sales_lines (invoice_id, line_no, description, unit_price_minor, amount_minor, account_id)
    values (o.id, 1, 'Open on the first day of these books', o.amount, o.amount, {{schema}}.account_for('sales'));
    update {{schema}}.sales_invoices set status = 'issued', old_number = o.number, issue_date = o.issued,
      base_minor = o.base, rate = case when o.currency = v_main then 1
        else {{schema}}.implied_rate(o.amount, o.currency, o.base) end, rate_divides = o.currency <> v_main
    where id = o.id;
  end loop;

  select jsonb_agg(jsonb_build_object('account', x.account_id, 'currency', x.currency,
      case when x.amount > 0 or (x.amount = 0 and x.base > 0) then 'debit' else 'credit' end, abs(x.amount),
      'side', case when x.amount > 0 or (x.amount = 0 and x.base > 0) then 'debit' else 'credit' end,
      'base', abs(x.base), 'contact', x.contact_id, 'document', x.document_id, 'divides', x.currency <> v_main,
      'rate', case when x.currency = v_main then 1 else {{schema}}.implied_rate(abs(x.amount), x.currency, abs(x.base)) end)
      order by x.n)
    into v_lines
  from (
    -- Less what is booked already for the same account.
    select min(z.n) as n, z.account_id, z.currency, null::uuid as contact_id, null::uuid as document_id,
      sum(z.amount)::bigint as amount, sum(z.base)::bigint as base
    from (
      select s.n, s.account_id, s.currency, s.amount, s.base from starting_lines s
      where s.account_id not in (v_customers, v_suppliers)
      union all
      select 100000, l.account_id, l.currency, l.credit_minor - l.debit_minor, l.base_credit_minor - l.base_debit_minor
      from {{schema}}.journal_lines l join {{schema}}.journal_entries e on e.id = l.entry_id
      where e.source_kind = 'money_account' and e.kind = 'opening'
    ) z
    group by z.account_id, z.currency having sum(z.amount) <> 0 or sum(z.base) <> 0
    union all
    select 200000 + t.n, v_customers, t.currency, t.contact_id, t.id, t.amount, t.base from starting_open t
    where t.side = 'customer'
    union all
    select 300000 + t.n, v_suppliers, t.currency, t.contact_id, t.id, -t.amount, -t.base from starting_open t
    where t.side = 'supplier'
  ) x;
  if v_lines is null then
    raise exception 'These balances are in the books already.' using errcode = '23505';
  end if;
  insert into {{schema}}.starting_balances (id, fingerprint, entry_id)
  values (p_id, v_print, {{schema}}.book(v_day, 'starting_balances', p_id, v_lines, 'Starting balances', 'opening'));
  drop table starting_lines;
  drop table starting_open;
  return p_id;
end;
$$;

-- Takes the starting balances back, for a file with a mistake. Not while one of their invoices
-- was paid.
create function {{schema}}.take_back_starting_balances(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b {{schema}}.starting_balances;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month((select books_start from {{schema}}.business));
  select * into b from {{schema}}.starting_balances where id = p_id for update;
  if not found or b.taken_back_at is not null then
    raise exception 'These starting balances were already taken back.' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.sales_invoices where starting_id = p_id order by id for update;
  if exists (select 1 from {{schema}}.sales_invoices where starting_id = p_id and paid_minor + credited_minor > 0) then
    raise exception 'One of the open invoices was paid. Cancel its payments first.' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.bills where starting_id = p_id order by id for update;
  if exists (select 1 from {{schema}}.bills where starting_id = p_id and paid_minor + credited_minor > 0) then
    raise exception 'One of the open bills was paid. Cancel its payments first.' using errcode = '23514';
  end if;
  update {{schema}}.sales_invoices set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where starting_id = p_id;
  update {{schema}}.bills set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where starting_id = p_id;
  update {{schema}}.starting_balances set taken_back_at = {{schema}}.clock() where id = p_id;
  perform {{schema}}.book_reversal(b.entry_id, trim(p_reason));
end;
$$;

-- Access --------------------------------------------------------------------------------------------------

alter table {{schema}}.starting_balances enable row level security;
revoke all on {{schema}}.starting_balances from authenticated, service_role;
grant select on {{schema}}.starting_balances to authenticated, service_role;
create policy starting_balances_read on {{schema}}.starting_balances for select to authenticated
  using ((select {{schema}}.can_read_books()));
select {{schema}}.enable_audit('{{schema}}.starting_balances');

grant execute on function {{schema}}.give_money(uuid, date, uuid, bigint, uuid, text, text, numeric, boolean) to authenticated, service_role;
grant execute on function {{schema}}.staff_money() to authenticated, service_role;
grant execute on function {{schema}}.staff_list() to authenticated, service_role;
grant execute on function {{schema}}.correct_money(uuid, text, jsonb) to authenticated, service_role;
grant execute on function {{schema}}.value_month(date, jsonb) to authenticated, service_role;
grant execute on function {{schema}}.months_to_value() to authenticated, service_role;
grant execute on function {{schema}}.contact_statement(uuid, date, date, text) to authenticated, service_role;
grant execute on function {{schema}}.book_starting_balances(uuid, jsonb, jsonb, jsonb) to authenticated, service_role;
grant execute on function {{schema}}.take_back_starting_balances(uuid, text) to authenticated, service_role;
