-- Corex Finance, moving over (docs/finance-plan.md, "From today's tables to the ledger"): what
-- was entered before the ledger is booked in it once, with its own date, rate and amounts.
-- Nothing is rounded again. Customers, categories, invoices, receipts and photos keep their
-- ids. The figures are added up before and after, and if one of them differs, nothing is saved.
-- A schema without entries has nothing to move; its books start when the business is set up.

-- What was compared, and with which result. Kept for good.
create table {{schema}}.moved_figures (
  what text not null,
  key text not null,
  currency text not null default '',
  before_minor bigint not null,
  after_minor bigint not null,
  moved_at timestamptz not null default now(),
  primary key (what, key, currency),
  check (before_minor = after_minor)
);
alter table {{schema}}.moved_figures enable row level security;
revoke all on {{schema}}.moved_figures from authenticated, service_role;
grant select on {{schema}}.moved_figures to authenticated, service_role;
create policy moved_figures_read on {{schema}}.moved_figures
  for select to authenticated using ((select {{schema}}.can_read_books()));

-- The old figures, from the old tables.
create function {{schema}}.old_figures()
returns table (what text, key text, currency text, minor bigint)
language sql stable set search_path = '' as $$
  -- Every account: its balance at the end of each day on which something happened.
  select 'balance of an account by day', a.name || ' ' || d.day, a.currency,
    (a.opening_balance_minor + coalesce((select sum(l.amount_minor) from {{schema}}.ledger l
      where l.account_id = a.id and l.date <= d.day), 0))::bigint
  from {{schema}}.accounts a
  cross join lateral (
    select l.date as day from {{schema}}.ledger l where l.account_id = a.id
    union select (now() at time zone 'UTC')::date + 400
  ) d
  union all
  select 'earned or spent by category and month',
    c.type || ' ' || c.id || ' ' || to_char(l.date, 'YYYY-MM'), '',
    sum(case c.type when 'income' then l.base_amount_minor else -l.base_amount_minor end)::bigint
  from {{schema}}.ledger l join {{schema}}.categories c on c.id = l.category_id
  group by c.type, c.id, to_char(l.date, 'YYYY-MM')
  having sum(l.base_amount_minor) <> 0
  union all
  select 'earned or spent by customer or supplier', p.id::text || ' ' || c.type, '',
    sum(case c.type when 'income' then l.base_amount_minor else -l.base_amount_minor end)::bigint
  from {{schema}}.ledger l join {{schema}}.categories c on c.id = l.category_id
  join {{schema}}.counterparties p on p.id = l.counterparty_id
  group by p.id, c.type having sum(l.base_amount_minor) <> 0
  union all
  select 'amount of an invoice', b.invoice_id::text, b.currency, b.total_minor
  from {{schema}}.invoice_balances b
  union all
  select 'paid of an invoice', b.invoice_id::text, b.currency, b.paid_minor
  from {{schema}}.invoice_balances b
  union all
  select 'pay for a month', to_char(r.period_month, 'YYYY-MM') || ' ' || r.status, s.currency,
    sum(s.net_minor)::bigint
  from {{schema}}.payroll_runs r join {{schema}}.payslips s on s.payroll_run_id = r.id
  group by r.period_month, r.status, s.currency
  union all
  select 'number of entries', '', '', count(*) from {{schema}}.transactions
  union all
  select 'number of invoices', '', '', count(*) from {{schema}}.invoices
  union all
  select 'last invoice number', '', '', coalesce(max(number), 0) from {{schema}}.invoices
  union all
  select 'receipt of a payment', r.id::text, '', r.number from {{schema}}.receipts r
  union all
  select 'photos of receipts', '', '', count(*) from {{schema}}.transactions
  where receipt_file_id is not null and reversal_of_id is null;
$$;

-- The same figures from the ledger.
create function {{schema}}.new_figures()
returns table (what text, key text, currency text, minor bigint)
language sql stable set search_path = '' as $$
  select 'balance of an account by day', a.name || ' ' || d.day, a.currency,
    coalesce((select sum(l.debit_minor - l.credit_minor) from {{schema}}.journal_lines l
      where l.account_id = a.id and l.entry_date <= d.day), 0)::bigint
  from {{schema}}.accounts a
  cross join lateral (
    select l.entry_date as day from {{schema}}.journal_lines l
    join {{schema}}.journal_entries e on e.id = l.entry_id
    where l.account_id = a.id and e.kind <> 'opening'
    union select (now() at time zone 'UTC')::date + 400
  ) d
  union all
  select 'earned or spent by category and month',
    case p.type when 'income' then 'income ' else 'expense ' end || p.account_id || ' ' || to_char(p.month, 'YYYY-MM'),
    '', p.amount_minor
  from {{schema}}.profit_by('1900-01-01', '2999-12-31', 'paid', array['month', 'account']) p
  where p.amount_minor <> 0
  union all
  select 'earned or spent by customer or supplier',
    p.contact_id || case p.type when 'income' then ' income' else ' expense' end, '', p.amount_minor
  from {{schema}}.profit_by('1900-01-01', '2999-12-31', 'paid', array['contact']) p
  where p.contact_id is not null and p.amount_minor <> 0
  union all
  select 'amount of an invoice', i.id::text, i.currency, i.total_minor from {{schema}}.sales_invoices i
  union all
  -- From the ledger, not from the total kept with the invoice (FIN-11).
  select 'paid of an invoice', i.id::text, i.currency,
    coalesce((select sum(a.amount_minor) from {{schema}}.allocations a
      where a.invoice_id = i.id and a.status = 'posted'), 0)::bigint
  from {{schema}}.sales_invoices i
  union all
  select 'pay for a month', to_char(r.period_month, 'YYYY-MM') || ' ' || r.status, s.currency,
    sum(s.net_minor)::bigint
  from {{schema}}.payroll_runs r join {{schema}}.payslips s on s.payroll_run_id = r.id
  group by r.period_month, r.status, s.currency
  union all
  select 'number of entries', '', '', count(*) + count(*) filter (where status = 'void')
  from {{schema}}.money_entries
  union all
  select 'number of invoices', '', '', count(*) from {{schema}}.sales_invoices
  union all
  select 'last invoice number', '', '', coalesce((select last_number from {{schema}}.number_sequences
    where name = 'sales_invoice'), 0)
  union all
  select 'receipt of a payment', p.receipt_id::text, '', p.receipt_number from {{schema}}.sales_payments p
  union all
  select 'photos of receipts', '', '', count(*) from {{schema}}.money_files;
$$;

-- The rate of a day for figures that never needed one before: the opening balance of an account
-- and an unpaid invoice in another currency. The saved rate before that day, else the first one
-- after it, else the rate of the first entry in that currency.
create function {{schema}}.moving_rate(p_currency text, p_date date, out rate numeric, out divides boolean)
language plpgsql stable set search_path = '' as $$
declare
  v_main text := {{schema}}.main_currency();
begin
  rate := 1;
  divides := false;
  if p_currency = v_main then
    return;
  end if;
  select r.rate, r.from_currency = v_main into rate, divides from {{schema}}.exchange_rates r
  where (r.from_currency = p_currency and r.to_currency = v_main)
    or (r.from_currency = v_main and r.to_currency = p_currency)
  order by (r.date > p_date), abs(r.date - p_date), r.id
  limit 1;
  if found then
    return;
  end if;
  select t.fx_rate_to_base, false into rate, divides from {{schema}}.transactions t
  where t.currency = p_currency order by t.date, t.created_at, t.id limit 1;
  if not found then
    raise exception 'Save an exchange rate for % first, then move over.', p_currency using errcode = 'P0001';
  end if;
end;
$$;

create function {{schema}}.move_old_entries()
returns void language plpgsql set search_path = '' as $$
declare
  v_start date;
  v_id uuid;
  v_rate record;
  v_bad text;
  a record;
  t record;
  i record;
begin
  if not exists (select 1 from {{schema}}.settings)
    or not (exists (select 1 from {{schema}}.accounts) or exists (select 1 from {{schema}}.categories)
      or exists (select 1 from {{schema}}.transactions) or exists (select 1 from {{schema}}.invoices)) then
    return;
  end if;
  create temporary table old_kept on commit drop as select * from {{schema}}.old_figures();

  -- The books begin on the first day anything happened.
  select least(
    (select min(opened_on) from {{schema}}.accounts), (select min(date) from {{schema}}.transactions),
    (select min(issue_date) from {{schema}}.invoices), {{schema}}.business_day(now())) into v_start;
  perform {{schema}}.start_books('shop', 'LR',
    (select base_currency from {{schema}}.settings), (select timezone from {{schema}}.settings), 1, v_start);
  update {{schema}}.currencies set used = true
  where code = any (select unnest(enabled_currencies) from {{schema}}.settings) and not used;

  -- Categories become accounts of the chart with the same id. The accounts the system needs
  -- stay; the other suggestions are left out, because this business has its own list.
  delete from {{schema}}.chart_accounts where key is null;
  update {{schema}}.chart_accounts set everyday = false where everyday;
  for a in
    select c.*, row_number() over (partition by c.type, lower(trim(c.name)) order by c.active desc, c.created_at, c.id) as twin,
      row_number() over (partition by c.type order by c.name, c.id) as n
    from {{schema}}.categories c
  loop
    update {{schema}}.chart_accounts set id = a.id, everyday = a.active
    where a.twin = 1 and key is not null and lower(name) = lower(trim(a.name))
      and type = case a.type when 'income' then 'income' else 'cost' end;
    if not found then
      insert into {{schema}}.chart_accounts (id, code, name, type, section, everyday, active)
      values (a.id, case a.type when 'income' then 4010 + a.n else 6500 + a.n end::text,
        left(trim(a.name), 70) || case when a.twin > 1 then ' (' || a.twin || ')' else '' end,
        case a.type when 'income' then 'income' else 'cost' end,
        case a.type when 'income' then 'sales' else 'running' end, a.active, a.active);
    end if;
  end loop;

  -- Cash boxes, banks and mobile money, with what was in them.
  for a in select *, row_number() over (order by created_at, name) as n from {{schema}}.accounts loop
    insert into {{schema}}.chart_accounts (id, code, name, type, section, cash_flow, currency, active)
    values (a.id, (1000 + a.n)::text, left(trim(a.name), 80), 'asset', 'money', 'money', a.currency, a.active);
    if a.opening_balance_minor <> 0 then
      select least(a.opened_on, min(l.date)) into v_start from {{schema}}.ledger l where l.account_id = a.id;
      v_rate := {{schema}}.moving_rate(a.currency, v_start);
      perform {{schema}}.book(v_start, 'money_account', a.id, jsonb_build_array(
        jsonb_build_object('account', a.id, 'currency', a.currency, 'rate', v_rate.rate, 'divides', v_rate.divides,
          case when a.opening_balance_minor > 0 then 'debit' else 'credit' end, abs(a.opening_balance_minor)),
        jsonb_build_object('key', 'opening', 'currency', a.currency, 'rate', v_rate.rate, 'divides', v_rate.divides,
          case when a.opening_balance_minor > 0 then 'credit' else 'debit' end, abs(a.opening_balance_minor))
      ), 'Starting balance of ' || trim(a.name), 'opening', 'opening', a.created_at, null, null, null, null);
    end if;
  end loop;

  -- Invoices first as they were sent; their lines count under the category their first payment
  -- named, or under sales.
  for i in
    select v.*, b.total_minor,
      coalesce((select x.category_id from {{schema}}.transactions x
        join {{schema}}.payments p on p.id = x.invoice_payment_id
        where p.invoice_id = v.id and x.reversal_of_id is null
        order by (p.status = 'void'), x.date, x.created_at, x.id limit 1),
        {{schema}}.account_for('sales')) as category_id
    from {{schema}}.invoices v join {{schema}}.invoice_balances b on b.invoice_id = v.id
    order by v.number nulls last, v.created_at, v.id
  loop
    insert into {{schema}}.sales_invoices (id, contact_id, currency, due_date, notes, happened_at, created_by, created_at)
    values (i.id, i.party_id, i.currency, i.due_date, left(i.notes, 2000), i.created_at, i.created_by, i.created_at);
    insert into {{schema}}.sales_lines (
      id, invoice_id, line_no, description, quantity, unit_price_minor, amount_minor, account_id
    )
    select l.id, i.id, row_number() over (order by l.created_at, l.id), left(trim(l.description), 500), l.quantity,
      l.unit_amount_minor, l.amount_minor, i.category_id
    from {{schema}}.invoice_lines l where l.invoice_id = i.id;
    update {{schema}}.sales_invoices set total_minor = i.total_minor where id = i.id;
    if i.status <> 'draft' then
      v_start := coalesce(i.issue_date, {{schema}}.business_day(i.created_at));
      v_rate := {{schema}}.moving_rate(i.currency, v_start);
      update {{schema}}.sales_invoices set
        number = i.number, issue_date = v_start, rate = v_rate.rate, rate_divides = v_rate.divides,
        base_minor = {{schema}}.convert_minor(i.total_minor, i.currency, {{schema}}.main_currency(),
          v_rate.rate, v_rate.divides),
        status = case when i.total_minor = 0 then 'paid' else 'issued' end
      where id = i.id;
      perform {{schema}}.book_sales_invoice(i.id, 'converted');
    end if;
  end loop;

  -- Then the entries in the order they happened, each with the rate and value it was saved with.
  for t in
    select x.*, p.invoice_id, p.method, p.reference, p.received_by, r.id as receipt_id, r.number as receipt_number,
      z.id as undone, z.created_by as undone_by, z.created_at as undone_at,
      (select run.id from {{schema}}.payroll_runs run where run.status = 'paid' and run.paid_at = x.created_at
        and x.memo like 'Payroll ' || to_char(run.period_month, 'Mon YYYY') || ' (%') as run_id
    from {{schema}}.transactions x
    left join {{schema}}.payments p on p.id = x.invoice_payment_id
    left join {{schema}}.receipts r on r.payment_id = p.id
    left join {{schema}}.transactions z on z.reversal_of_id = x.id
    where x.reversal_of_id is null
    order by x.date, x.created_at, x.id
  loop
    insert into {{schema}}.money_entries (
      id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, base_minor, to_account_id,
      to_amount_minor, to_currency, contact_id, payroll_run_id, memo, reference, happened_at, created_by, created_at
    ) values (
      t.id, case t.type when 'income' then 'in' when 'expense' then 'out' else 'transfer' end,
      case when t.invoice_payment_id is not null then 'sales_payment' when t.run_id is not null then 'payroll' else 'direct' end,
      t.date, t.account_id, t.amount_minor, t.currency, t.fx_rate_to_base, t.base_amount_minor, t.to_account_id,
      case when t.type = 'transfer' then t.amount_minor end, case when t.type = 'transfer' then t.currency end,
      t.counterparty_id, t.run_id, left(t.memo, 500), left(t.reference, 120), t.created_at, t.created_by, t.created_at
    );
    if t.type <> 'transfer' then
      insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
      values (t.id, 1, case when t.invoice_payment_id is null then t.category_id
        else {{schema}}.account_for('customers') end, t.amount_minor, t.base_amount_minor);
    end if;
    if t.receipt_file_id is not null then
      insert into {{schema}}.money_files (entry_id, file_id) values (t.id, t.receipt_file_id);
    end if;
    if t.invoice_payment_id is null then
      v_id := {{schema}}.book_money(t.id, 'converted');
    else
      insert into {{schema}}.sales_payments (id, contact_id, method, receipt_id, receipt_number, created_by, created_at)
      values (t.id, t.counterparty_id, t.method, t.receipt_id, t.receipt_number, t.received_by, t.created_at);
      perform {{schema}}.settle_invoice(t.id, t.invoice_id, t.amount_minor, 'converted', t.category_id);
      select e.id into v_id from {{schema}}.journal_entries e
      where e.source_kind = 'money' and e.source_id = t.id and e.purpose = 'booking';
    end if;
    if t.status = 'void' then
      if t.invoice_payment_id is not null then
        update {{schema}}.allocations set status = 'void' where payment_id = t.id;
        update {{schema}}.sales_invoices set paid_minor = paid_minor - t.amount_minor,
          status = case when paid_minor = t.amount_minor then 'issued' else 'partially_paid' end
        where id = t.invoice_id;
        update {{schema}}.sales_payments set status = 'void', void_reason = t.void_reason where id = t.id;
      end if;
      update {{schema}}.money_entries set status = 'void', void_reason = t.void_reason, voided_at = t.undone_at,
        voided_by = t.undone_by where id = t.id;
      perform {{schema}}.book_reversal(v_id, t.void_reason, t.date, 'reversal', t.undone_at, t.undone_by);
    end if;
  end loop;

  -- Cancelled invoices last, because their payments were cancelled before them.
  for i in
    select n.*, e.id as booked from {{schema}}.invoices v
    join {{schema}}.sales_invoices n on n.id = v.id
    left join {{schema}}.journal_entries e on e.source_kind = 'sales_invoice' and e.source_id = v.id
      and e.purpose = 'booking'
    where v.status = 'void' order by v.number
  loop
    update {{schema}}.sales_invoices set status = 'void', void_reason = 'Cancelled before the change to the new books'
    where id = i.id;
    if i.booked is not null then
      perform {{schema}}.book_reversal(i.booked, 'Cancelled before the change to the new books', i.issue_date,
        'reversal', i.created_at, i.created_by);
    end if;
  end loop;

  -- The numbers go on where they stopped.
  insert into {{schema}}.number_sequences (name, last_number)
  select case kind when 'invoice' then 'sales_invoice' else kind end, last_number
  from {{schema}}.document_sequences
  on conflict (name) do update set last_number = excluded.last_number;

  -- The check. Every figure of before must be there again, and no other.
  select string_agg(d.line, E'\n') into v_bad from (
    select format('%s, %s %s: %s before, %s after', coalesce(o.what, n.what), coalesce(o.key, n.key),
      coalesce(o.currency, n.currency), coalesce(o.minor::text, 'nothing'), coalesce(n.minor::text, 'nothing')) as line
    from old_kept o
    full join {{schema}}.new_figures() n on n.what = o.what and n.key = o.key and n.currency = o.currency
    where o.minor is distinct from n.minor
    order by 1 limit 20
  ) d;
  if v_bad is not null then
    raise exception E'The figures differ after moving over. Nothing was changed.\n%', v_bad using errcode = 'P0001';
  end if;
  insert into {{schema}}.moved_figures (what, key, currency, before_minor, after_minor)
  select o.what, o.key, o.currency, o.minor, n.minor
  from old_kept o join {{schema}}.new_figures() n on n.what = o.what and n.key = o.key and n.currency = o.currency;
  v_id := {{schema}}.account_for('customers');
  -- FIN-11: what the invoices say is open is what the ledger says customers owe.
  if (select coalesce(sum(base_minor), 0) from {{schema}}.sales_invoices where status <> 'void')
      - (select coalesce(sum(base_minor), 0) from {{schema}}.allocations where status = 'posted')
    <> (select coalesce(sum(base_debit_minor - base_credit_minor), 0) from {{schema}}.journal_lines
      where account_id = v_id) then
    raise exception 'The open invoices and the ledger differ. Nothing was changed.' using errcode = 'P0001';
  end if;
end;
$$;

select {{schema}}.move_old_entries();
-- Every entry is checked now and not at the very end, so the tables can still be changed below.
set constraints all immediate;
set constraints all deferred;

drop function {{schema}}.move_old_entries();
drop function {{schema}}.moving_rate(text, date);
drop function {{schema}}.new_figures();
drop function {{schema}}.old_figures();
drop function {{schema}}.settle_invoice(uuid, uuid, bigint, text, uuid);

-- A cash box or bank is the account of the chart with the same id.
alter table {{schema}}.accounts add foreign key (id) references {{schema}}.chart_accounts (id);

-- Balances come from the ledger from now on. Staff see the names of the accounts, not what is in them.
drop view {{schema}}.account_balances;
drop view {{schema}}.ledger;
create view {{schema}}.account_balances with (security_invoker = true) as
select a.id as account_id, a.currency,
  case when (select {{schema}}.can_read_books()) or (select auth.uid()) is null then x.minor end as balance_minor,
  case when (select {{schema}}.can_read_books()) or (select auth.uid()) is null then x.base end as base_minor
from {{schema}}.accounts a
cross join lateral (
  select coalesce(sum(l.debit_minor - l.credit_minor), 0)::bigint as minor,
    coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0)::bigint as base
  from {{schema}}.journal_lines l where l.account_id = a.id
) x;
grant select on {{schema}}.account_balances to authenticated;

-- The old tables can only be read from now on, by nobody but the office.
create function {{schema}}.moved_table()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'This list moved to the new books and can only be read.' using errcode = '23514';
end;
$$;
do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'categories', 'invoices', 'invoice_lines', 'payments', 'receipts'] loop
    execute format('revoke insert, update, delete on {{schema}}.%I from authenticated, service_role', t);
    execute format('create trigger a_moved_table before insert or update or delete on {{schema}}.%I
      for each row execute function {{schema}}.moved_table()', t);
  end loop;
end;
$$;
