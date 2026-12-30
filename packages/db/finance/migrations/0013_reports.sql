-- Reports (docs/finance-plan.md, FIN-30, FIN-31, FIN-73 to FIN-84). Everything here only reads, with the
-- rights of the person who asks. Each report is made of lines that say which entry they come from, and the
-- same lines are listed when somebody opens a number: so a number is always the sum of what stands behind it.

-- What was earned and what it cost -------------------------------------------------------------------------

-- How reports count invoices and bills when nobody chooses: when they are sent, or when they
-- are paid (FIN-31). A business that moved over keeps the figures it knows: when paid.
alter table {{schema}}.business
  add column report_basis text not null default 'billed' check (report_basis in ('billed', 'paid'));
update {{schema}}.business set report_basis = 'paid' where id;

create function {{schema}}.set_report_basis(p_basis text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  update {{schema}}.business set report_basis = p_basis where id;
end;
$$;
grant execute on function {{schema}}.set_report_basis(text) to authenticated, service_role;


-- Income and cost are both positive when they are what one expects. 'billed' counts an invoice when it is
-- sent, 'paid' when its money comes in.
create function {{schema}}.profit_lines(p_from date, p_to date, p_basis text)
returns table (entry_id uuid, entry_date date, account_id uuid, contact_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select l.entry_id, l.entry_date, l.account_id, l.contact_id,
    case c.type when 'income' then l.base_credit_minor - l.base_debit_minor
      else l.base_debit_minor - l.base_credit_minor end
  from {{schema}}.journal_lines l
  join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
  where l.entry_date between p_from and p_to and (p_basis = 'billed' or not l.only_billed)
    and l.base_credit_minor <> l.base_debit_minor
  union all
  select p.entry_id, p.entry_date, p.account_id, p.contact_id,
    case c.type when 'income' then p.base_credit_minor - p.base_debit_minor
      else p.base_debit_minor - p.base_credit_minor end
  from {{schema}}.paid_lines p
  join {{schema}}.chart_accounts c on c.id = p.account_id and c.type in ('income', 'cost')
  where p_basis = 'paid' and p.entry_date between p_from and p_to and p.base_credit_minor <> p.base_debit_minor;
$$;

create function {{schema}}.profit_and_loss(p_from date, p_to date, p_basis text)
returns table (account_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select l.account_id, sum(l.amount)::bigint
  from {{schema}}.profit_lines(p_from, p_to, p_basis) l group by l.account_id having sum(l.amount) <> 0;
$$;

-- Why the profit is not the same on both bases (FIN-31): what was billed and what was paid of it, for
-- invoices and for bills, and gains and losses by the exchange rate that only invoices and bills have.
create function {{schema}}.basis_difference(p_from date, p_to date)
returns table (
  billed bigint, paid bigint, invoices_billed bigint, invoices_paid bigint, bills_billed bigint, bills_paid bigint,
  rates bigint
)
language sql stable security invoker set search_path = '' as $$
  with only_billed as (
    select case when e.source_kind in ('sales_invoice', 'credit_note') then 'invoice'
        when e.source_kind in ('bill', 'supplier_note') then 'bill' else 'rates' end as what,
      sum(l.base_credit_minor - l.base_debit_minor)::bigint as amount
    from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
    join {{schema}}.journal_entries e on e.id = l.entry_id
    where l.only_billed and l.entry_date between p_from and p_to group by 1
  ),
  paid as (
    select case when exists (select 1 from {{schema}}.sales_lines s where s.id = p.source_line_id) then 'invoice'
        else 'bill' end as what,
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
    coalesce((select o.amount from only_billed o where o.what = 'rates'), 0);
$$;

-- The balance of every account ------------------------------------------------------------------------------

-- Internal: the lines that make the balances of a day. What was earned and spent counts for its own business
-- year. The profit of earlier years belongs to what was kept, without an entry that somebody has to make.
create function {{schema}}.balance_lines(p_date date)
returns table (entry_id uuid, entry_date date, account_id uuid, contact_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select l.entry_id, l.entry_date,
    case when c.type in ('income', 'cost') and l.entry_date < y.first then y.kept else l.account_id end,
    l.contact_id, l.base_debit_minor - l.base_credit_minor
  from {{schema}}.journal_lines l
  join {{schema}}.chart_accounts c on c.id = l.account_id
  cross join (select {{schema}}.year_start(p_date) as first,
    (select k.id from {{schema}}.chart_accounts k where k.key = 'kept_profit') as kept) y
  where l.entry_date <= p_date and l.base_debit_minor <> l.base_credit_minor;
$$;

-- FIN-74 and FIN-76: every account on one day. Debit is positive, and all of them together are zero.
create function {{schema}}.balances_on(p_date date)
returns table (account_id uuid, balance bigint)
language sql stable security invoker set search_path = '' as $$
  select l.account_id, sum(l.amount)::bigint from {{schema}}.balance_lines(p_date) l
  group by l.account_id having sum(l.amount) <> 0;
$$;

-- Internal: on the first day of a business year, what was earned and spent starts at zero again and goes to
-- what was kept. These are the steps between two days, one for each account.
create function {{schema}}.year_steps(p_from date, p_to date)
returns table (day date, account_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  with firsts as (
    select m::date as day from generate_series(date_trunc('month', p_from), p_to, interval '1 month') m
    where m::date >= p_from and {{schema}}.year_start(m::date) = m::date
  ),
  years as (
    select f.day, l.account_id, sum(l.base_debit_minor - l.base_credit_minor)::bigint as amount
    from firsts f
    join {{schema}}.journal_lines l on l.entry_date >= (f.day - interval '1 year')::date and l.entry_date < f.day
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
    group by f.day, l.account_id having sum(l.base_debit_minor - l.base_credit_minor) <> 0
  )
  select y.day, y.account_id, -y.amount from years y
  union all
  select y.day, (select k.id from {{schema}}.chart_accounts k where k.key = 'kept_profit'), sum(y.amount)::bigint
  from years y group by y.day having sum(y.amount) <> 0;
$$;

-- FIN-77: every account between two days: before, what came on each side, and after.
create function {{schema}}.ledger_accounts(p_from date, p_to date)
returns table (account_id uuid, before bigint, debit bigint, credit bigint, after bigint)
language sql stable security invoker set search_path = '' as $$
  with moves as (
    select l.account_id, l.base_debit_minor as debit, l.base_credit_minor as credit
    from {{schema}}.journal_lines l where l.entry_date between p_from and p_to
    union all
    select s.account_id, greatest(s.amount, 0), greatest(-s.amount, 0) from {{schema}}.year_steps(p_from, p_to) s
  ),
  sums as (
    select m.account_id, sum(m.debit)::bigint as debit, sum(m.credit)::bigint as credit from moves m group by 1
  )
  select coalesce(b.account_id, s.account_id), coalesce(b.balance, 0), coalesce(s.debit, 0), coalesce(s.credit, 0),
    coalesce(b.balance, 0) + coalesce(s.debit, 0) - coalesce(s.credit, 0)
  from {{schema}}.balances_on(p_from - 1) b full join sums s on s.account_id = b.account_id;
$$;

-- Every line of one account with the balance after it. Line 0 is the balance before the first day.
create function {{schema}}.ledger_lines(p_account_id uuid, p_from date, p_to date)
returns table (
  line int, entry_id uuid, entry_date date, entry_no bigint, source_kind text, source_id uuid, memo text,
  contact text, debit bigint, credit bigint, balance bigint
)
language sql stable security invoker set search_path = '' as $$
  with before as (
    select coalesce(sum(b.balance), 0)::bigint as balance
    from {{schema}}.balances_on(p_from - 1) b where b.account_id = p_account_id
  ),
  moves as (
    select e.id, l.entry_date, e.entry_no, l.line_no, e.source_kind, e.source_id, coalesce(l.memo, e.memo) as memo,
      x.name as contact, l.base_debit_minor as debit, l.base_credit_minor as credit
    from {{schema}}.journal_lines l
    join {{schema}}.journal_entries e on e.id = l.entry_id
    left join {{schema}}.counterparties x on x.id = l.contact_id
    where l.account_id = p_account_id and l.entry_date between p_from and p_to
      and l.base_debit_minor <> l.base_credit_minor
    union all
    select null, s.day, 0, 0, 'new_year', null, null, null, greatest(s.amount, 0), greatest(-s.amount, 0)
    from {{schema}}.year_steps(p_from, p_to) s where s.account_id = p_account_id
  )
  select 0, null::uuid, p_from, null::bigint, null, null::uuid, null, null, 0::bigint, 0::bigint, b.balance from before b
  union all
  select (row_number() over w)::int, m.id, m.entry_date, nullif(m.entry_no, 0), m.source_kind, m.source_id, m.memo, m.contact,
    m.debit, m.credit, (select b.balance from before b) + (sum(m.debit - m.credit) over w)::bigint
  from moves m
  window w as (order by m.entry_date, m.entry_no, m.line_no rows unbounded preceding)
  order by 1;
$$;

-- Where the money came from and went ------------------------------------------------------------------------

-- FIN-75: the other side of everything that moved cash, bank or mobile money. Moving money between two own
-- accounts has no other side, only a fee or a difference by the exchange rate. 'start' is money the business
-- had before its books began. When a bill for something the business keeps is paid, that part belongs to what
-- was bought to keep and not to daily work. What the rate made of an invoice until it was paid belongs to the
-- invoice, so the customer's line is what really came in.
create function {{schema}}.cash_lines(p_from date, p_to date)
returns table (entry_id uuid, entry_date date, part text, account_id uuid, contact_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  with moved as (
    select distinct l.entry_id
    from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.section = 'money'
    where l.entry_date between p_from and p_to
  )
  select l.entry_id, l.entry_date,
    case
      when coalesce(o.kind, e.kind) = 'opening' then 'start'
      when coalesce(o.kind, e.kind) in ('revaluation', 'settled_rate') then 'rates'
      when c.key = 'exchange' and exists (select 1 from {{schema}}.money_entries m
        where m.id = e.source_id and m.kind = 'transfer') then 'rates'
      else c.cash_flow end,
    case when c.key = 'exchange' and e.source_kind <> 'value' then coalesce((
        select k.account_id from {{schema}}.journal_lines k
        join {{schema}}.chart_accounts o on o.id = k.account_id and o.section <> 'money' and o.key is distinct from 'exchange'
        where k.entry_id = l.entry_id order by k.base_debit_minor + k.base_credit_minor desc, k.line_no limit 1
      ), l.account_id) else l.account_id end,
    l.contact_id, l.base_credit_minor - l.base_debit_minor
  from moved v
  join {{schema}}.journal_entries e on e.id = v.entry_id
  left join {{schema}}.journal_entries o on o.id = e.corrects_id
  join {{schema}}.journal_lines l on l.entry_id = v.entry_id
  join {{schema}}.chart_accounts c on c.id = l.account_id and c.section <> 'money'
  where l.base_debit_minor <> l.base_credit_minor
  union all
  select p.entry_id, p.entry_date, k.part, k.account_id, p.contact_id, (p.base_debit_minor - p.base_credit_minor) * k.sign
  from moved v
  join {{schema}}.paid_lines p on p.entry_id = v.entry_id and p.base_debit_minor <> p.base_credit_minor
  join {{schema}}.chart_accounts c on c.id = p.account_id and c.section = 'keep'
  cross join lateral (values ('keep', p.account_id, -1),
    ('daily', (select s.id from {{schema}}.chart_accounts s where s.key = 'suppliers'), 1)) k (part, account_id, sign);
$$;

create function {{schema}}.cash_flow(p_from date, p_to date)
returns table (part text, account_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select l.part, l.account_id, sum(l.amount)::bigint
  from {{schema}}.cash_lines(p_from, p_to) l group by l.part, l.account_id having sum(l.amount) <> 0;
$$;

-- Who owes whom ----------------------------------------------------------------------------------------------

-- FIN-78 and FIN-79: every invoice or bill that was open on a day, in its own currency and at its value in the
-- books. All of them make the balance of "Customers who owe us" or "Suppliers we owe" of that day.
create function {{schema}}.open_on(p_date date, p_side text)
returns table (
  document_id uuid, contact_id uuid, contact text, number text, issued date, due date, late int,
  currency text, open_minor bigint, open_base bigint
)
language sql stable security invoker set search_path = '' as $$
  with sums as (
    select l.document_id, (array_agg(l.contact_id) filter (where l.contact_id is not null))[1] as contact_id,
      max(l.currency) filter (where l.debit_minor + l.credit_minor > 0) as currency,
      sum(l.debit_minor - l.credit_minor) * case p_side when 'supplier' then -1 else 1 end as minor,
      sum(l.base_debit_minor - l.base_credit_minor) * case p_side when 'supplier' then -1 else 1 end as base
    from {{schema}}.journal_lines l
    where l.entry_date <= p_date and l.account_id =
      (select c.id from {{schema}}.chart_accounts c where c.key = case p_side when 'supplier' then 'suppliers' else 'customers' end)
    group by l.document_id
    having sum(l.debit_minor - l.credit_minor) <> 0 or sum(l.base_debit_minor - l.base_credit_minor) <> 0
  )
  select s.document_id, s.contact_id, coalesce(x.name, d.name), coalesce({{schema}}.invoice_number(i), {{schema}}.bill_name(b)),
    coalesce(i.issue_date, b.bill_date), coalesce(i.due_date, b.due_date),
    greatest(p_date - coalesce(i.due_date, b.due_date), 0),
    s.currency, s.minor::bigint, s.base::bigint
  from sums s
  left join {{schema}}.counterparties x on x.id = s.contact_id
  left join {{schema}}.sales_invoices i on i.id = s.document_id
  left join {{schema}}.bills b on b.id = s.document_id
  -- What the customers of a shop with its own system still have to pay stands in one line.
  left join {{schema}}.day_shops d on d.id = s.document_id;
$$;

-- What was sold ------------------------------------------------------------------------------------------------

-- FIN-80 and FIN-81: what stands under sales in the profit and loss, divided over what was sold. An amount in
-- the main currency is divided over the lines of its invoice so that nothing is left over. Quantities belong
-- to an invoice, so they are only counted on that basis.
create function {{schema}}.sales_parts(p_from date, p_to date, p_basis text)
returns table (entry_id uuid, entry_date date, item_id uuid, contact_id uuid, quantity numeric, amount bigint)
language sql stable security invoker set search_path = '' as $$
  with sold as (
    select l.*, e.source_kind, e.source_id, l.base_credit_minor - l.base_debit_minor as amount
    from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.type = 'income' and c.section = 'sales'
    join {{schema}}.journal_entries e on e.id = l.entry_id
    where l.entry_date between p_from and p_to
  )
  select s.entry_id, s.entry_date, d.item_id, s.contact_id, d.quantity * sign(s.amount), d.base * sign(s.amount)::int
  from sold s
  cross join lateral (
    select u.item_id, u.quantity, u.base
    from (
      select array_agg(k.item_id order by k.line_no) as items, array_agg(k.quantity order by k.line_no) as quantities,
        array_agg(k.amount_minor::numeric order by k.line_no) as weights
      from (
        select l.line_no, l.item_id, l.quantity, l.amount_minor from {{schema}}.sales_lines l
        where s.source_kind = 'sales_invoice' and l.invoice_id = s.source_id and l.account_id = s.account_id
        union all
        select n.line_no, l.item_id, n.quantity, n.amount_minor
        from {{schema}}.credit_note_lines n join {{schema}}.sales_lines l on l.id = n.sales_line_id
        where s.source_kind = 'credit_note' and n.credit_note_id = s.source_id and n.account_id = s.account_id
      ) k
    ) a
    cross join lateral unnest(a.items, a.quantities, {{schema}}.split_minor(abs(s.amount), a.weights)) as u (item_id, quantity, base)
  ) d
  where p_basis = 'billed' and s.only_billed and s.amount <> 0 and s.source_kind in ('sales_invoice', 'credit_note')
  union all
  select s.entry_id, s.entry_date, null, s.contact_id, null, s.amount from sold s
  where s.amount <> 0 and (not s.only_billed
    or (p_basis = 'billed' and s.source_kind not in ('sales_invoice', 'credit_note')))
  union all
  select p.entry_id, p.entry_date, l.item_id, p.contact_id, null, p.base_credit_minor - p.base_debit_minor
  from {{schema}}.paid_lines p
  join {{schema}}.chart_accounts c on c.id = p.account_id and c.type = 'income' and c.section = 'sales'
  left join {{schema}}.sales_lines l on l.id = p.source_line_id
  where p_basis = 'paid' and p.entry_date between p_from and p_to and p.base_credit_minor <> p.base_debit_minor;
$$;

create function {{schema}}.sales_by(p_from date, p_to date, p_basis text, p_by text)
returns table (id uuid, name text, quantity numeric, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select s.id, coalesce(x.name, i.name), s.quantity, s.amount
  from (
    select case p_by when 'item' then l.item_id else l.contact_id end as id, sum(l.quantity) as quantity,
      sum(l.amount)::bigint as amount
    from {{schema}}.sales_parts(p_from, p_to, p_basis) l group by 1
    having sum(l.amount) <> 0 or sum(l.quantity) <> 0
  ) s
  left join {{schema}}.counterparties x on p_by <> 'item' and x.id = s.id
  left join {{schema}}.items i on p_by = 'item' and i.id = s.id;
$$;

-- Tax ------------------------------------------------------------------------------------------------------------

-- FIN-82: the tax between two days, by rate. It is the same as what was booked on the tax accounts, without
-- the returns themselves.
create function {{schema}}.tax_summary(p_from date, p_to date)
returns table (side text, tax_rate_id uuid, source text, name text, percent numeric, net bigint, tax bigint, cost bigint)
language sql stable security invoker set search_path = '' as $$
  select l.side, l.tax_rate_id, case when l.source = 'other' then 'other' end,
    coalesce((select n.name from {{schema}}.tax_rates n where n.tax_id = r.tax_id and n.valid_from <= r.valid_from
      and n.name is not null order by n.valid_from desc limit 1), t.name),
    r.percent, sum(l.net_minor)::bigint, sum(l.tax_minor)::bigint, sum(l.cost_tax_minor)::bigint
  from {{schema}}.tax_lines l
  left join {{schema}}.tax_rates r on r.id = l.tax_rate_id
  left join {{schema}}.taxes t on t.id = r.tax_id
  where l.entry_date between p_from and p_to
  group by l.side, l.tax_rate_id, case when l.source = 'other' then 'other' end, r.tax_id, r.valid_from, r.percent, t.name
  having sum(l.net_minor) <> 0 or sum(l.tax_minor) <> 0 or sum(l.cost_tax_minor) <> 0;
$$;

-- What stands behind a number (FIN-30) -----------------------------------------------------------------------------

-- `p_report`: profit, balance, cash, customers, suppliers, sales_customer or sales_item. `p_id` is the account,
-- the invoice or bill, the customer or the product of the line that was opened, and empty for the line without
-- one. `p_part` is the part of the cash flow. The amounts have the sign they have in the report.
create function {{schema}}.entries_behind(
  p_report text, p_id uuid, p_from date, p_to date, p_basis text default 'billed', p_part text default null
)
returns table (
  entry_no bigint, entry_id uuid, entry_date date, source_kind text, source_id uuid, memo text, contact text, amount bigint,
  -- All of them together, on every row: the figure somebody opened.
  total bigint
)
language sql stable security invoker set search_path = '' as $$
  with behind as (
    select l.entry_id, l.contact_id, l.amount from {{schema}}.profit_lines(p_from, p_to, p_basis) l
    where p_report = 'profit' and l.account_id = p_id
    union all
    select l.entry_id, l.contact_id, l.amount * case when c.type in ('asset', 'cost') then 1 else -1 end
    from {{schema}}.balance_lines(p_to) l join {{schema}}.chart_accounts c on c.id = l.account_id
    where p_report = 'balance' and l.account_id = p_id
    union all
    select l.entry_id, l.contact_id, l.amount from {{schema}}.cash_lines(p_from, p_to) l
    where p_report = 'cash' and l.account_id = p_id and l.part = p_part
    union all
    select l.entry_id, l.contact_id, (l.base_debit_minor - l.base_credit_minor) * case p_report when 'suppliers' then -1 else 1 end
    from {{schema}}.journal_lines l
    where p_report in ('customers', 'suppliers') and l.entry_date <= p_to and l.document_id is not distinct from p_id
      and l.account_id = (select c.id from {{schema}}.chart_accounts c where c.key = p_report)
    union all
    select l.entry_id, l.contact_id, l.amount from {{schema}}.sales_parts(p_from, p_to, p_basis) l
    where (p_report = 'sales_customer' and l.contact_id is not distinct from p_id)
      or (p_report = 'sales_item' and l.item_id is not distinct from p_id)
  )
  select e.entry_no, e.id, e.entry_date, e.source_kind, e.source_id, e.memo, min(x.name), sum(b.amount)::bigint,
    (sum(sum(b.amount)) over ())::bigint
  from behind b
  join {{schema}}.journal_entries e on e.id = b.entry_id
  left join {{schema}}.counterparties x on x.id = b.contact_id
  group by e.id having sum(b.amount) <> 0;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['profit_lines(date, date, text)', 'profit_and_loss(date, date, text)',
    'basis_difference(date, date)', 'balance_lines(date)', 'balances_on(date)', 'year_steps(date, date)',
    'ledger_accounts(date, date)', 'ledger_lines(uuid, date, date)', 'cash_lines(date, date)', 'cash_flow(date, date)',
    'open_on(date, text)', 'sales_parts(date, date, text)', 'sales_by(date, date, text, text)',
    'tax_summary(date, date)', 'entries_behind(text, uuid, date, date, text, text)', 'year_start(date)',
    'split_minor(bigint, numeric[])', 'invoice_number({{schema}}.sales_invoices)', 'bill_name({{schema}}.bills)']
  loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
