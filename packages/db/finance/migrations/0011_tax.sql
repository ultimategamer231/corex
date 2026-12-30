-- Corex Finance, sales tax (docs/finance-plan.md, block F7): when a tax counts, what a period makes, the
-- returns, paying the tax office and getting money back.
-- FIN-25, FIN-26, FIN-67 to FIN-70.

alter table {{schema}}.money_entry_parts
  add foreign key (tax_id) references {{schema}}.taxes (id),
  add foreign key (tax_rate_id) references {{schema}}.tax_rates (id);
create index money_entry_parts_tax_idx on {{schema}}.money_entry_parts (tax_rate_id) where tax_rate_id is not null;

-- Settings -----------------------------------------------------------------------------------------

-- FIN-68: tax counts when an invoice is sent or when it is paid, from a day on. An invoice or bill keeps
-- what was true on its own day, so an open one is never counted twice or left out.
create table {{schema}}.tax_due_rules (
  valid_from date primary key,
  due_when text not null check (due_when in ('sent', 'paid')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create function {{schema}}.tax_due_when(p_date date)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select r.due_when from {{schema}}.tax_due_rules r where r.valid_from <= p_date
    order by r.valid_from desc limit 1), 'sent');
$$;

-- How the tax return is made. Without a row the business makes none.
create table {{schema}}.tax_setup (
  id boolean primary key default true check (id),
  -- A return for how many months, and the month in which such a period begins.
  period_months int not null check (period_months in (1, 2, 3, 4, 6, 12)),
  first_month int not null default 1 check (first_month between 1 and 12),
  -- The first day a return made here is for.
  first_day date not null check (first_day = date_trunc('month', first_day)::date),
  -- FIN-70: the currency of the return, when the country asks for its own.
  currency text not null references {{schema}}.currencies (code),
  -- How many days after its period a return has to be there.
  due_days int check (due_days between 1 and 366),
  -- FIN-69: what happens with tax paid that is more than tax collected.
  left_over text not null default 'carry' check (left_over in ('carry', 'ask_back')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create function {{schema}}.save_tax_setup(
  p_period_months int, p_first_month int, p_first_day date, p_currency text, p_due_days int, p_left_over text
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if p_first_day is null or p_period_months is null then
    raise exception 'Choose the period and the first month' using errcode = '23514';
  end if;
  if date_trunc('month', p_first_day) < date_trunc('month', (select books_start from {{schema}}.business)) then
    raise exception 'The first return is before the start of these books.' using errcode = '23514';
  end if;
  -- Otherwise the first return would take in what older ones should have had.
  if not exists (select 1 from {{schema}}.tax_returns where kind = 'normal' and status = 'filed')
    and exists (select 1 from {{schema}}.tax_lines where return_id is null and tax_minor <> 0
      and entry_date < date_trunc('month', p_first_day)) then
    raise exception 'There is tax in the books before this month. Begin with the month of the first tax. Returns you handed in already can be written down here one after the other.'
      using errcode = '23514';
  end if;
  insert into {{schema}}.tax_setup as t (period_months, first_month, first_day, currency, due_days, left_over)
  values (p_period_months, coalesce(p_first_month, 1), date_trunc('month', p_first_day)::date, p_currency, p_due_days,
    coalesce(p_left_over, 'carry'))
  on conflict (id) do update set period_months = excluded.period_months, first_month = excluded.first_month,
    first_day = excluded.first_day, currency = excluded.currency, due_days = excluded.due_days,
    left_over = excluded.left_over;
end;
$$;

create function {{schema}}.save_tax_due_rule(p_from date, p_when text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if p_from is null then
    raise exception 'Choose the first day' using errcode = '23514';
  end if;
  insert into {{schema}}.tax_due_rules (valid_from, due_when) values (p_from, p_when)
  on conflict (valid_from) do update set due_when = excluded.due_when;
end;
$$;

create function {{schema}}.keep_tax_when()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- The tax of what was open on the first day belongs to the time before these books.
  if old.status = 'draft' and new.status <> 'draft' and new.starting_id is null then
    new.tax_when := {{schema}}.tax_due_when(case tg_argv[0] when 'bill' then (to_jsonb(new) ->> 'booked_on')::date
      else (to_jsonb(new) ->> 'issue_date')::date end);
  end if;
  return new;
end;
$$;
create trigger sales_invoices_tax_when before update on {{schema}}.sales_invoices
  for each row execute function {{schema}}.keep_tax_when('invoice');
create trigger bills_tax_when before update on {{schema}}.bills
  for each row execute function {{schema}}.keep_tax_when('bill');

-- What counts for the tax return ---------------------------------------------------------------------

create table {{schema}}.tax_returns (
  id uuid primary key,
  -- A correction holds only what changed in a period after its return was made.
  kind text not null check (kind in ('normal', 'correction')),
  corrects_id uuid references {{schema}}.tax_returns (id),
  from_date date not null,
  to_date date not null,
  status text not null default 'filed' check (status in ('filed', 'void')),
  -- What the return said, line by line, in the main currency and in its own (FIN-26, FIN-70).
  figures jsonb not null,
  currency text not null references {{schema}}.currencies (code),
  rate numeric(20, 10) not null default 1 check (rate > 0),
  rate_divides boolean not null default false,
  rate_source text check (length(rate_source) <= 300),
  collected_minor bigint not null,
  paid_tax_minor bigint not null,
  -- Left over from earlier returns and used here.
  brought_minor bigint not null default 0 check (brought_minor >= 0),
  -- To hand over, or left over: one of them.
  due_minor bigint not null default 0 check (due_minor >= 0),
  due_base bigint not null default 0,
  left_minor bigint not null default 0 check (left_minor >= 0),
  left_base bigint not null default 0,
  left_over text check (left_over in ('carry', 'ask_back')),
  -- The later return that used what was left over here.
  used_in uuid references {{schema}}.tax_returns (id),
  -- What was handed over, or what came back.
  settled_minor bigint not null default 0 check (settled_minor >= 0),
  settled_base bigint not null default 0,
  filed_on date not null,
  reference text check (length(reference) <= 120),
  void_reason text,
  request text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_date <= to_date),
  check ((kind = 'correction') = (corrects_id is not null)),
  check (due_minor = 0 or left_minor = 0),
  check ((left_minor > 0) = (left_over is not null)),
  check (settled_minor <= case when left_over = 'carry' then 0 else due_minor + left_minor end),
  check (used_in is null or left_over = 'carry'),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create unique index tax_returns_period_idx on {{schema}}.tax_returns (from_date) where kind = 'normal' and status = 'filed';

-- Every amount that counts for a tax return, with what it was worked out from, in the main currency. Written
-- together with the entry in the books, so the tax here is always the tax on the accounts (FIN-26). Something
-- that was cancelled is taken off with a line of its own.
create table {{schema}}.tax_lines (
  id bigint generated always as identity primary key,
  entry_id uuid not null references {{schema}}.journal_entries (id),
  entry_date date not null,
  side text not null check (side in ('sold', 'bought')),
  tax_rate_id uuid references {{schema}}.tax_rates (id),
  source text not null check (source in ('sales_invoice', 'credit_note', 'bill', 'supplier_note', 'money', 'day_total', 'other')),
  document_id uuid,
  contact_id uuid references {{schema}}.counterparties (id),
  -- Without tax; the tax; and tax that may not be claimed back and is a cost (FIN-67).
  net_minor bigint not null,
  tax_minor bigint not null,
  cost_tax_minor bigint not null default 0,
  return_id uuid references {{schema}}.tax_returns (id) deferrable initially deferred
);
create index tax_lines_date_idx on {{schema}}.tax_lines (entry_date);
create index tax_lines_open_idx on {{schema}}.tax_lines (entry_date) where return_id is null;
create index tax_lines_entry_idx on {{schema}}.tax_lines (entry_id);
create index tax_lines_document_idx on {{schema}}.tax_lines (document_id) where document_id is not null;
create index tax_lines_return_idx on {{schema}}.tax_lines (return_id) where return_id is not null;

create function {{schema}}.tax_line_fixed()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or (to_jsonb(new) - 'return_id') <> (to_jsonb(old) - 'return_id') then
    raise exception 'What is booked never changes. Correct it with a new entry.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger tax_lines_fixed before update or delete on {{schema}}.tax_lines
  for each row execute function {{schema}}.tax_line_fixed();

-- Internal: the lines of a sale or purchase for each rate, before they are divided in the main currency.
create function {{schema}}.taxed_parts(p_source text, p_id uuid)
returns table (side text, tax_rate_id uuid, document_id uuid, contact_id uuid, base bigint, sign int, net numeric, tax numeric, cost numeric)
language sql stable security definer set search_path = '' as $$
  select 'sold', l.tax_rate_id, i.id, i.contact_id, i.base_minor, 1, sum(l.amount_minor), sum(l.tax_minor), 0
  from {{schema}}.sales_invoices i join {{schema}}.sales_lines l on l.invoice_id = i.id
  where p_source = 'sales_invoice' and i.id = p_id and i.tax_when = 'sent' group by i.id, l.tax_rate_id
  union all
  select 'sold', l.tax_rate_id, i.id, i.contact_id, k.base_minor, -1, sum(l.amount_minor), sum(l.tax_minor), 0
  from {{schema}}.credit_notes k join {{schema}}.credit_note_lines l on l.credit_note_id = k.id
  join {{schema}}.sales_invoices i on i.id = k.invoice_id
  where p_source = 'credit_note' and k.id = p_id and i.tax_when = 'sent' group by k.id, i.id, l.tax_rate_id
  union all
  select 'bought', l.tax_rate_id, b.id, b.contact_id, b.base_minor, 1, sum(l.amount_minor), sum(l.tax_minor), sum(l.cost_tax_minor)
  from {{schema}}.bills b join {{schema}}.bill_lines l on l.bill_id = b.id
  where p_source = 'bill' and b.id = p_id and b.tax_when = 'sent' group by b.id, l.tax_rate_id
  union all
  select 'bought', l.tax_rate_id, b.id, b.contact_id, k.base_minor, -1, sum(l.amount_minor), sum(l.tax_minor), sum(l.cost_tax_minor)
  from {{schema}}.supplier_notes k join {{schema}}.supplier_note_lines l on l.note_id = k.id
  join {{schema}}.bills b on b.id = k.bill_id
  where p_source = 'supplier_note' and k.id = p_id and b.tax_when = 'sent' group by k.id, b.id, l.tax_rate_id
  union all
  -- A loan or money of the owner is neither sold nor bought.
  select case e.kind when 'in' then 'sold' else 'bought' end, p.tax_rate_id, e.id, e.contact_id,
    (sum(sum(p.base_minor)) over ())::bigint, 1,
    sum(p.amount_minor - p.tax_minor), sum(p.tax_minor), sum(p.cost_tax_minor)
  from {{schema}}.money_entries e join {{schema}}.money_entry_parts p on p.entry_id = e.id
  join {{schema}}.chart_accounts c on c.id = p.account_id
  where p_source = 'money' and e.id = p_id and e.for_kind = 'direct' and e.kind <> 'transfer'
    and (c.type in ('income', 'cost') or c.section = 'keep' or p.tax_minor > 0) group by e.id, p.tax_rate_id;
$$;

-- Internal: what an entry means for the tax return. The tax is read from its own lines in the books.
create function {{schema}}.count_tax(p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.journal_entries;
begin
  select * into e from {{schema}}.journal_entries where id = p_entry_id;
  if e.source_kind in ('tax_return', 'tax_due') then
    return;
  end if;
  if e.corrects_id is not null then
    insert into {{schema}}.tax_lines (entry_id, entry_date, side, tax_rate_id, source, document_id, contact_id, net_minor, tax_minor, cost_tax_minor)
    select e.id, e.entry_date, t.side, t.tax_rate_id, t.source, t.document_id, t.contact_id, -t.net_minor, -t.tax_minor, -t.cost_tax_minor
    from {{schema}}.tax_lines t
    -- What followed from a payment or credit note is counted again by count_paid_tax().
    where t.entry_id = e.corrects_id and t.source in (e.source_kind, 'other')
    order by t.id;
    return;
  end if;
  if e.source_kind in ('sales_invoice', 'credit_note', 'bill', 'supplier_note', 'money') then
    insert into {{schema}}.tax_lines (entry_id, entry_date, side, tax_rate_id, source, document_id, contact_id, net_minor, tax_minor, cost_tax_minor)
    with parts as materialized (
      select row_number() over (order by p.tax_rate_id nulls first) as n, p.*, coalesce(x.booked, 0) as booked
      from {{schema}}.taxed_parts(e.source_kind, e.source_id) p
      left join lateral (
        select abs(sum(l.base_debit_minor - l.base_credit_minor))::bigint as booked from {{schema}}.journal_lines l
        where l.entry_id = e.id and l.tax_rate_id = p.tax_rate_id
          and l.account_id = {{schema}}.tax_account(p.side = 'bought')) x on true
    ),
    -- Everything of the document that is not such a tax was earned or is a cost.
    rest as (
      select u.n, u.base from unnest(
        (select array_agg(p.n order by p.n) from parts p),
        {{schema}}.split_minor((select max(p.base) - sum(p.booked) from parts p)::bigint,
          (select array_agg(p.net + p.cost order by p.n) from parts p))) as u (n, base)
      where (select sum(p.net + p.cost) from parts p) > 0
    )
    select e.id, e.entry_date, p.side, p.tax_rate_id, e.source_kind, p.document_id, p.contact_id,
      p.sign * (coalesce(r.base, 0) - c.cost), p.sign * p.booked, p.sign * c.cost
    from parts p left join rest r on r.n = p.n
    cross join lateral (select case when p.cost = 0 then 0
      else {{schema}}.divide_rounded(coalesce(r.base, 0) * p.cost, p.net + p.cost)::bigint end as cost) c
    order by p.n;
    return;
  end if;
  -- The totals of a day from another system: each line of what was sold says its tax itself (FIN-90).
  if e.source_kind = 'day_total' then
    insert into {{schema}}.tax_lines (entry_id, entry_date, side, tax_rate_id, source, net_minor, tax_minor)
    select e.id, e.entry_date, 'sold', l.tax_rate_id, 'day_total',
      coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where c.type = 'income'), 0),
      coalesce(sum(l.base_credit_minor - l.base_debit_minor) filter (where c.id = {{schema}}.tax_account(false)), 0)
    from {{schema}}.journal_lines l join {{schema}}.chart_accounts c on c.id = l.account_id
    where l.entry_id = e.id and (c.type = 'income' or c.id = {{schema}}.tax_account(false))
    group by l.tax_rate_id;
    return;
  end if;
  -- Anything else on the tax accounts, like a starting balance.
  insert into {{schema}}.tax_lines (entry_id, entry_date, side, tax_rate_id, source, net_minor, tax_minor)
  select e.id, e.entry_date, s.side, l.tax_rate_id, 'other', 0,
    sum(l.base_debit_minor - l.base_credit_minor) * case s.side when 'bought' then 1 else -1 end
  from {{schema}}.journal_lines l
  join (values ('sold', {{schema}}.tax_account(false)), ('bought', {{schema}}.tax_account(true))) s (side, account_id)
    on s.account_id = l.account_id
  where l.entry_id = e.id group by s.side, l.tax_rate_id
  having sum(l.base_debit_minor - l.base_credit_minor) <> 0;
end;
$$;

-- Internal: for an invoice or bill whose tax counts when it is paid. Works out how much of it should count by
-- now, and books the difference with what was counted before: so a payment, a cancelled payment and a credit
-- note all go the same way, and in the end exactly its tax was moved (FIN-68).
create function {{schema}}.count_paid_tax(p_entry_id uuid, p_date date, p_document_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_bill boolean := ({{schema}}.document_owner(p_document_id)).bill;
  v_contact uuid;
  v_currency text;
  v_rate numeric;
  v_divides boolean;
  v_when text;
  v_name text;
  v_lines jsonb := '[]';
  v_counted jsonb := '[]';
  v_moved bigint;
  v_move bigint;
  v_move_base bigint;
  v_net bigint;
  v_tax bigint;
  v_cost bigint;
  r record;
begin
  if v_bill then
    select b.contact_id, b.currency, b.rate, b.rate_divides, b.tax_when, 'Bill ' || {{schema}}.bill_name(b)
      into v_contact, v_currency, v_rate, v_divides, v_when, v_name
    from {{schema}}.bills b where b.id = p_document_id;
  else
    select i.contact_id, i.currency, i.rate, i.rate_divides, i.tax_when, 'Invoice ' || {{schema}}.invoice_number(i)
      into v_contact, v_currency, v_rate, v_divides, v_when, v_name
    from {{schema}}.sales_invoices i where i.id = p_document_id;
  end if;
  if v_when <> 'paid' then
    return;
  end if;
  for r in
    with sources as materialized (
      select j.id from {{schema}}.journal_entries j
      where (j.source_kind in ('sales_invoice', 'bill') and j.source_id = p_document_id)
        or (j.source_kind = 'credit_note' and j.source_id in
          (select k.id from {{schema}}.credit_notes k where k.invoice_id = p_document_id))
        or (j.source_kind = 'supplier_note' and j.source_id in
          (select k.id from {{schema}}.supplier_notes k where k.bill_id = p_document_id))
    ),
    lines as (
      select l.id, l.tax_rate_id, 0::bigint as cost from {{schema}}.sales_lines l where l.invoice_id = p_document_id
      union all
      select l.id, l.tax_rate_id, l.cost_tax_minor - coalesce((select sum(c.cost_tax_minor)
        from {{schema}}.supplier_note_lines c join {{schema}}.supplier_notes k on k.id = c.note_id
        where c.bill_line_id = l.id and k.status = 'issued'), 0)::bigint
      from {{schema}}.bill_lines l where l.bill_id = p_document_id
    ),
    rates as materialized (
      select row_number() over (order by l.tax_rate_id nulls first) as n, l.tax_rate_id,
        coalesce(sum(p.amount) filter (where p.tax_rate_id is null), 0) as net,
        coalesce(sum(p.paid) filter (where p.tax_rate_id is null), 0) as net_paid,
        coalesce(sum(p.amount) filter (where p.tax_rate_id is not null), 0) as tax,
        coalesce(sum(p.paid) filter (where p.tax_rate_id is not null), 0) as tax_paid,
        coalesce((select sum(x.cost) from lines x where x.tax_rate_id is not distinct from l.tax_rate_id), 0) as cost
      from lines l join {{schema}}.document_parts(p_document_id) p on p.line_id = l.id
      group by l.tax_rate_id
    ),
    -- What the open and paid parts together are worth in the books.
    worth as (
      select abs(coalesce(sum(l.base_debit_minor - l.base_credit_minor) filter (where l.only_billed), 0))::bigint as net
      from {{schema}}.journal_lines l join sources s on s.id = l.entry_id
    ),
    nets as (
      select u.n, u.base from unnest((select array_agg(x.n order by x.n) from rates x),
        {{schema}}.split_minor((select w.net from worth w), (select array_agg(x.net order by x.n) from rates x))) as u (n, base)
      where (select sum(x.net) from rates x) > 0
    )
    select x.*, coalesce(m.base, 0) as net_base, (
        select coalesce(abs(sum(l.base_debit_minor - l.base_credit_minor)), 0)::bigint
        from {{schema}}.journal_lines l join sources s on s.id = l.entry_id
        where l.account_id = {{schema}}.tax_account(v_bill, 'paid') and l.tax_rate_id = x.tax_rate_id) as tax_base,
      c.net as was_net, c.tax as was_tax, c.cost as was_cost
    from rates x left join nets m on m.n = x.n
    cross join lateral (
      select coalesce(sum(t.net_minor), 0)::bigint as net, coalesce(sum(t.tax_minor), 0)::bigint as tax,
        coalesce(sum(t.cost_tax_minor), 0)::bigint as cost
      from {{schema}}.tax_lines t where t.document_id = p_document_id and t.tax_rate_id is not distinct from x.tax_rate_id
    ) c
    order by x.n
  loop
    v_net := case when r.net = 0 then 0 when r.net_paid >= r.net then r.net_base
      else {{schema}}.divide_rounded(r.net_base * r.net_paid, r.net)::bigint end;
    v_cost := case when r.cost = 0 or r.net = 0 then 0 else {{schema}}.divide_rounded(v_net * r.cost, r.net)::bigint end;
    v_net := v_net - v_cost;
    v_tax := case when r.tax = 0 then 0 when r.tax_paid >= r.tax then r.tax_base
      else {{schema}}.divide_rounded(r.tax_base * r.tax_paid, r.tax)::bigint end;
    -- From waiting to counted, in the currency of the document.
    select coalesce(sum(l.debit_minor - l.credit_minor), 0)::bigint * case when v_bill then -1 else 1 end into v_moved
    from {{schema}}.journal_lines l join {{schema}}.journal_entries j on j.id = l.entry_id
    where j.source_kind = 'tax_due' and j.source_id = p_document_id and l.tax_rate_id = r.tax_rate_id
      and l.account_id = {{schema}}.tax_account(v_bill, 'paid');
    v_move := r.tax_paid - v_moved;
    v_move_base := v_tax - r.was_tax;
    -- A cent of rounding against the direction of the amount waits for the next time.
    if sign(v_move) * sign(v_move_base) < 0 then
      v_tax := r.was_tax;
      v_move_base := 0;
    end if;
    if v_net <> r.was_net or v_tax <> r.was_tax or v_cost <> r.was_cost then
      v_counted := v_counted || jsonb_build_object('rate', r.tax_rate_id, 'net', v_net - r.was_net,
        'tax', v_tax - r.was_tax, 'cost', v_cost - r.was_cost);
    end if;
    if v_move <> 0 or v_move_base <> 0 then
      select v_lines || coalesce(jsonb_agg(jsonb_build_object('account', y.account_id, 'currency', v_currency,
        'rate', v_rate, 'divides', v_divides, 'tax_rate', r.tax_rate_id, 'contact', v_contact,
        'side', y.side, 'base', abs(v_move_base)) || case when v_move = 0 then '{}' else jsonb_build_object(y.side, abs(v_move)) end), '[]')
        into v_lines
      from (values
        ({{schema}}.tax_account(v_bill, 'paid'), case when v_bill = (sign(case when v_move = 0 then v_move_base else v_move end) > 0)
          then 'credit' else 'debit' end),
        ({{schema}}.tax_account(v_bill), case when v_bill = (sign(case when v_move = 0 then v_move_base else v_move end) > 0)
          then 'debit' else 'credit' end)
      ) y (account_id, side);
    end if;
  end loop;
  if v_lines <> '[]' then
    perform {{schema}}.book(p_date, 'tax_due', p_document_id, v_lines, 'Tax counted: ' || v_name, 'normal', p_entry_id::text);
  end if;
  insert into {{schema}}.tax_lines (entry_id, entry_date, side, tax_rate_id, source, document_id, contact_id, net_minor, tax_minor, cost_tax_minor)
  select p_entry_id, p_date, case when v_bill then 'bought' else 'sold' end, (c ->> 'rate')::uuid,
    case when v_bill then 'bill' else 'sales_invoice' end, p_document_id, v_contact, (c ->> 'net')::bigint, (c ->> 'tax')::bigint,
    (c ->> 'cost')::bigint
  from jsonb_array_elements(v_counted) c;
end;
$$;

-- Returns ------------------------------------------------------------------------------------------------

-- What a period makes, for each rate. `p_open`: only what is in no return yet. With `p_return`: what is in it.
-- What was sold or bought without tax before the first return belongs to no return. A tax always does.
create function {{schema}}.in_a_return(t {{schema}}.tax_lines)
returns boolean language sql stable security invoker set search_path = '' as $$
  select t.tax_minor <> 0 or t.cost_tax_minor <> 0
    or t.entry_date >= coalesce((select s.first_day from {{schema}}.tax_setup s), '-infinity');
$$;

create function {{schema}}.tax_figures(p_from date, p_to date, p_open boolean default false, p_return uuid default null)
returns table (side text, tax_rate_id uuid, source text, name text, percent numeric, net_minor bigint, tax_minor bigint, cost_tax_minor bigint, entries bigint)
language sql stable security invoker set search_path = '' as $$
  select x.side, x.tax_rate_id, x.source, x.name, x.percent, x.net, x.tax, x.cost, x.n from (
    select t.side, t.tax_rate_id, case t.source when 'other' then 'other' end as source,
      coalesce(r.name, (select n.name from {{schema}}.tax_rates n where n.tax_id = r.tax_id and n.valid_from <= r.valid_from
        and n.name is not null order by n.valid_from desc limit 1), a.name) as name, r.percent,
      sum(t.net_minor)::bigint as net, sum(t.tax_minor)::bigint as tax, sum(t.cost_tax_minor)::bigint as cost, count(*) as n
    from {{schema}}.tax_lines t
    left join {{schema}}.tax_rates r on r.id = t.tax_rate_id left join {{schema}}.taxes a on a.id = r.tax_id
    where case when p_return is not null then t.return_id = p_return
      else t.entry_date between coalesce(p_from, '-infinity') and p_to and (not p_open or (t.return_id is null and {{schema}}.in_a_return(t))) end
    group by t.side, t.tax_rate_id, 3, r.id, a.name
  ) x order by x.side desc, x.source nulls first, x.percent desc nulls last, x.name;
$$;

-- The next return: its first and last day. Nothing without the settings.
create function {{schema}}.next_tax_period(out from_date date, out to_date date)
language sql stable security definer set search_path = '' as $$
  select d.first, (date_trunc('month', d.first) + make_interval(months => s.period_months
      - ((extract(month from d.first)::int - s.first_month + 12) % 12) % s.period_months))::date - 1
  from {{schema}}.tax_setup s
  cross join lateral (select coalesce((select max(r.to_date) + 1 from {{schema}}.tax_returns r
    where r.kind = 'normal' and r.status = 'filed'), s.first_day) as first) d;
$$;

-- What changed in a period after its return was made (FIN-26). It goes into the next return, or into a
-- correction of that one.
create view {{schema}}.tax_changes with (security_invoker = true) as
select r.id, count(*) as entries, sum(case t.side when 'sold' then t.tax_minor else -t.tax_minor end)::bigint as tax_minor
from {{schema}}.tax_returns r
join {{schema}}.tax_lines t on t.return_id is null and t.entry_date between r.from_date and r.to_date
where r.kind = 'normal' and r.status = 'filed'
group by r.id;

-- For the home page: the return that is next, what is still to hand over, and changes after a return.
create function {{schema}}.tax_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('from', p.from_date, 'to', p.to_date, 'over', p.to_date < {{schema}}.business_today(),
    'due', p.to_date + s.due_days, 'changes', (select count(*) from {{schema}}.tax_changes),
    'unpaid', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'from', r.from_date, 'to', r.to_date, 'currency', r.currency,
        'open', r.due_minor - r.settled_minor, 'due', r.to_date + s.due_days) order by r.to_date)
      from {{schema}}.tax_returns r where r.status = 'filed' and r.due_minor > r.settled_minor), '[]'))
  from {{schema}}.tax_setup s cross join {{schema}}.next_tax_period() p;
$$;

create function {{schema}}.tax_return_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'void_reason', 'used_in', 'settled_minor', 'settled_base'];
begin
  if tg_op = 'DELETE' or old.status = 'void' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'A return that was filed keeps its figures.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger tax_returns_fixed before update or delete on {{schema}}.tax_returns
  for each row execute function {{schema}}.tax_return_fixed();

-- Internal: one side of the entry of a return, negative amounts on the other one.
create function {{schema}}.tax_side(p_key text, p_side text, p_minor bigint, p_currency text default null,
  p_rate numeric default null, p_divides boolean default null, p_base bigint default null)
returns jsonb language sql stable set search_path = '' as $$
  select case when p_minor = 0 then '[]'::jsonb else jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('key', p_key,
    case when (p_minor > 0) = (p_side = 'debit') then 'debit' else 'credit' end, abs(p_minor),
    'currency', p_currency, 'rate', p_rate, 'divides', p_divides, 'base', abs(p_base)))) end;
$$;

-- Marks a period as filed and books what it makes. `p`: {corrects, to, filed_on, reference, rate, divides,
-- rate_source, left_over, seen: {collected, paid}}. `seen` are the figures the person looked at: it is refused
-- when they changed in the meantime.
create function {{schema}}.file_tax_return(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_main text := {{schema}}.main_currency();
  v_today date := {{schema}}.business_today();
  s {{schema}}.tax_setup;
  v_old {{schema}}.tax_returns;
  v_from date;
  v_to date;
  v_day date;
  v_rate record;
  v_sold bigint;
  v_bought bigint;
  v_figures jsonb;
  v_collected bigint;
  v_paid bigint;
  v_brought bigint := 0;
  v_brought_base bigint := 0;
  v_total bigint;
  v_due bigint;
  v_left bigint;
  v_due_base bigint := 0;
  v_left_base bigint := 0;
  v_left_over text;
  v_lines jsonb := '[]';
  v_gain bigint;
  c record;
begin
  perform {{schema}}.require_office();
  perform pg_advisory_xact_lock(hashtext('{{schema}}.tax_returns'));
  select * into v_old from {{schema}}.tax_returns where id = p_id;
  if found then
    if v_old.request <> md5(p::text) then
      raise exception 'This return was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  select * into s from {{schema}}.tax_setup;
  if not found then
    raise exception 'Set up the tax return first.' using errcode = 'P0001';
  end if;
  if (p ->> 'corrects') is not null then
    select * into v_old from {{schema}}.tax_returns
    where id = (p ->> 'corrects')::uuid and kind = 'normal' and status = 'filed';
    if not found then
      raise exception 'The return to correct was not found' using errcode = 'P0002';
    end if;
    v_from := v_old.from_date;
    v_to := v_old.to_date;
  else
    select * into v_from, v_to from {{schema}}.next_tax_period();
    if v_to is distinct from (p ->> 'to')::date then
      raise exception 'This period was filed already.' using errcode = '23514', detail = 'changed';
    end if;
  end if;
  if v_to >= v_today then
    raise exception 'This period is not over yet.' using errcode = '23514';
  end if;
  v_day := case when {{schema}}.month_is_open(v_to) then v_to else v_today end;
  perform {{schema}}.hold_month(v_day);
  if s.currency <> v_main and (p ->> 'rate') is not null and length(trim(coalesce(p ->> 'rate_source', ''))) = 0 then
    raise exception 'Write down where the rate comes from' using errcode = '23514';
  end if;
  select r.rate, r.divides into v_rate from {{schema}}.rate_on(s.currency, v_to, (p ->> 'rate')::numeric,
    coalesce((p ->> 'divides')::boolean, false)) r;

  update {{schema}}.tax_lines t set return_id = p_id
  where t.return_id is null and t.entry_date <= v_to and ((p ->> 'corrects') is null or t.entry_date >= v_from)
    and {{schema}}.in_a_return(t);
  if not found and (p ->> 'corrects') is not null then
    raise exception 'Nothing changed in this period.' using errcode = '23514';
  end if;
  -- Every line in both currencies. The totals are the sum of the lines.
  select coalesce(jsonb_agg(jsonb_build_object('side', f.side, 'rate', f.tax_rate_id, 'source', f.source, 'name', f.name,
      'percent', f.percent, 'net', f.net_minor, 'tax', f.tax_minor, 'cost', f.cost_tax_minor,
      'net_own', {{schema}}.convert_minor(f.net_minor, v_main, s.currency, v_rate.rate, not v_rate.divides),
      'tax_own', x.tax, 'cost_own', {{schema}}.convert_minor(f.cost_tax_minor, v_main, s.currency, v_rate.rate, not v_rate.divides))
      order by f.side desc, f.source nulls first, f.percent desc nulls last, f.name), '[]'),
    coalesce(sum(f.tax_minor) filter (where f.side = 'sold'), 0), coalesce(sum(f.tax_minor) filter (where f.side = 'bought'), 0),
    coalesce(sum(x.tax) filter (where f.side = 'sold'), 0), coalesce(sum(x.tax) filter (where f.side = 'bought'), 0)
    into v_figures, v_sold, v_bought, v_collected, v_paid
  from {{schema}}.tax_figures(null, null, false, p_id) f
  cross join lateral (select {{schema}}.convert_minor(f.tax_minor, v_main, s.currency, v_rate.rate, not v_rate.divides) as tax) x;
  if (p #>> '{seen,collected}') is not null
    and (v_sold <> (p #>> '{seen,collected}')::bigint or v_bought <> (p #>> '{seen,paid}')::bigint) then
    raise exception 'The figures of this period changed in the meantime. Look at them again.'
      using errcode = '40001', detail = 'changed';
  end if;

  v_lines := {{schema}}.tax_side('tax_collected', 'debit', v_sold) || {{schema}}.tax_side('tax_paid', 'credit', v_bought);
  v_gain := v_sold - v_bought;
  if (p ->> 'corrects') is null then
    for c in
      select * from {{schema}}.tax_returns
      where status = 'filed' and left_over = 'carry' and used_in is null order by to_date, created_at for update
    loop
      v_brought := v_brought + case when c.currency = s.currency then c.left_minor
        else {{schema}}.convert_minor(c.left_base, v_main, s.currency, v_rate.rate, not v_rate.divides) end;
      v_brought_base := v_brought_base + c.left_base;
      v_lines := v_lines || {{schema}}.tax_side('tax_refund', 'credit', c.left_minor, c.currency, c.rate, c.rate_divides, c.left_base);
    end loop;
  end if;
  v_total := v_collected - v_paid - v_brought;
  v_due := greatest(v_total, 0);
  v_left := greatest(-v_total, 0);
  -- Without anything from before it is worth exactly what the tax accounts say.
  v_due_base := case when v_due = 0 then 0 when v_brought = 0 and v_gain > 0 then v_gain
    else {{schema}}.convert_minor(v_due, s.currency, v_main, v_rate.rate, v_rate.divides) end;
  v_left_base := case when v_left = 0 then 0 when v_brought = 0 and v_gain < 0 then -v_gain
    else {{schema}}.convert_minor(v_left, s.currency, v_main, v_rate.rate, v_rate.divides) end;
  if v_left > 0 then
    v_left_over := coalesce(p ->> 'left_over', s.left_over);
  end if;
  v_lines := v_lines
    || {{schema}}.tax_side('tax_due', 'credit', v_due, s.currency, v_rate.rate, v_rate.divides, v_due_base)
    || {{schema}}.tax_side('tax_refund', 'debit', v_left, s.currency, v_rate.rate, v_rate.divides, v_left_base);
  -- What the rate made more or less of the money from before.
  v_gain := v_gain - v_brought_base - v_due_base + v_left_base;
  v_lines := v_lines || {{schema}}.tax_side('exchange', 'credit', v_gain);

  insert into {{schema}}.tax_returns (
    id, kind, corrects_id, from_date, to_date, figures, currency, rate, rate_divides, rate_source, collected_minor,
    paid_tax_minor, brought_minor, due_minor, due_base, left_minor, left_base, left_over, filed_on, reference, request
  ) values (
    p_id, case when (p ->> 'corrects') is null then 'normal' else 'correction' end, (p ->> 'corrects')::uuid, v_from, v_to,
    v_figures, s.currency, v_rate.rate, v_rate.divides, case when s.currency <> v_main then nullif(trim(coalesce(p ->> 'rate_source', '')), '') end,
    v_collected, v_paid, v_brought, v_due, v_due_base, v_left, v_left_base, v_left_over,
    coalesce((p ->> 'filed_on')::date, v_today), nullif(trim(coalesce(p ->> 'reference', '')), ''), md5(p::text)
  );
  if (p ->> 'corrects') is null then
    update {{schema}}.tax_returns set used_in = p_id
    where status = 'filed' and left_over = 'carry' and used_in is null and id <> p_id;
  end if;
  if v_lines <> '[]' then
    perform {{schema}}.book(v_day, 'tax_return', p_id, v_lines, {{schema}}.tax_return_name(p_id));
  end if;
end;
$$;

create function {{schema}}.tax_return_name(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case r.kind when 'normal' then 'Tax return ' else 'Correction of the tax return ' end
    || to_char(r.from_date, 'FMMonth YYYY')
    || case when date_trunc('month', r.from_date) = date_trunc('month', r.to_date) then ''
      else ' to ' || to_char(r.to_date, 'FMMonth YYYY') end
  from {{schema}}.tax_returns r where r.id = p_id;
$$;

-- A return that was marked by mistake. Its period is open again.
create function {{schema}}.take_back_tax_return(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.tax_returns;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.tax_returns'));
  select * into r from {{schema}}.tax_returns where id = p_id;
  if not found then
    raise exception 'Return not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(r.to_date) then r.to_date else {{schema}}.business_today() end);
  select * into r from {{schema}}.tax_returns where id = p_id for update;
  if r.status = 'void' then
    raise exception 'This return was already taken back.' using errcode = '23514';
  end if;
  if r.settled_minor > 0 then
    raise exception 'Cancel the payments of this return first.' using errcode = '23514';
  end if;
  if r.used_in is not null or exists (select 1 from {{schema}}.tax_returns x where x.status = 'filed'
    and (x.corrects_id = p_id or (r.kind = 'normal' and x.kind = 'normal' and x.from_date > r.from_date))) then
    raise exception 'Take the later return back first.' using errcode = '23514';
  end if;
  update {{schema}}.tax_returns set status = 'void', void_reason = trim(p_reason) where id = p_id;
  update {{schema}}.tax_returns set used_in = null where used_in = p_id;
  update {{schema}}.tax_lines set return_id = null where return_id = p_id;
  select j.id into v_entry from {{schema}}.journal_entries j
  where j.source_kind = 'tax_return' and j.source_id = p_id and j.purpose = 'booking';
  if found then
    perform {{schema}}.book_reversal(v_entry, trim(p_reason), null, 'reversal');
  end if;
end;
$$;

-- Money to and from the tax office ---------------------------------------------------------------------------

create table {{schema}}.tax_payments (
  id uuid primary key references {{schema}}.money_entries (id),
  return_id uuid not null references {{schema}}.tax_returns (id),
  -- How much of the return it settled, in the currency of the return, and what that was worth in the books.
  settled_minor bigint not null check (settled_minor > 0),
  settled_base bigint not null,
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index tax_payments_return_idx on {{schema}}.tax_payments (return_id);

-- Pays what a return made, or takes in what the tax office gives back (FIN-69). With an account in another
-- currency `p_settled_minor` says how much of the return it was.
create function {{schema}}.pay_tax(
  p_id uuid, p_return_id uuid, p_account_id uuid, p_amount_minor bigint, p_date date, p_reference text default null,
  p_settled_minor bigint default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_return_id, p_account_id, p_amount_minor, p_date, p_settled_minor)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  r {{schema}}.tax_returns;
  e {{schema}}.money_entries;
  v_account {{schema}}.accounts;
  v_rate record;
  v_in boolean;
  v_open bigint;
  v_settled bigint;
  v_worth bigint;
  v_gain bigint;
  v_key text;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_date);
  select * into r from {{schema}}.tax_returns where id = p_return_id for update;
  if not found or r.status = 'void' then
    raise exception 'Return not found' using errcode = 'P0002';
  end if;
  select * into e from {{schema}}.money_entries where id = p_id;
  if found then
    if e.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  v_account := {{schema}}.open_account(p_account_id);
  v_in := r.left_minor > 0;
  v_key := case when v_in then 'tax_refund' else 'tax_due' end;
  if r.left_over = 'carry' then
    raise exception 'This was carried over to the next return.' using errcode = '23514';
  end if;
  v_open := r.due_minor + r.left_minor - r.settled_minor;
  v_settled := case when v_account.currency = r.currency then p_amount_minor else p_settled_minor end;
  if coalesce(v_settled, 0) <= 0 then
    raise exception 'Enter how much of the return this was' using errcode = '23514', detail = 'settled_missing';
  end if;
  if v_settled > v_open then
    raise exception 'This is more than what is open.' using errcode = '23514', detail = 'more_than_open';
  end if;
  v_worth := {{schema}}.part_value(r.due_base + r.left_base - r.settled_base, v_settled, v_open);
  v_rate := {{schema}}.rate_on(v_account.currency, v_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor, memo, reference, request
  ) values (
    p_id, case when v_in then 'in' else 'out' end, 'tax', v_date, p_account_id, p_amount_minor, v_account.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, v_account.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    {{schema}}.tax_return_name(p_return_id), nullif(trim(coalesce(p_reference, '')), ''), v_request
  ) returning * into e;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  values (p_id, 1, {{schema}}.account_for(v_key), p_amount_minor, e.base_minor);
  insert into {{schema}}.tax_payments (id, return_id, settled_minor, settled_base) values (p_id, p_return_id, v_settled, v_worth);
  update {{schema}}.tax_returns set settled_minor = settled_minor + v_settled, settled_base = settled_base + v_worth
  where id = p_return_id;
  v_gain := case when v_in then e.base_minor - v_worth else v_worth - e.base_minor end;
  perform {{schema}}.book(v_date, 'money', p_id,
    {{schema}}.tax_side(v_key, case when v_in then 'credit' else 'debit' end, v_settled, r.currency, r.rate, r.rate_divides, v_worth)
      || jsonb_build_object('account', p_account_id, 'currency', e.currency, case when v_in then 'debit' else 'credit' end,
        e.amount_minor, 'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor)
      || {{schema}}.tax_side('exchange', 'credit', v_gain),
    e.memo, 'normal', 'booking', e.happened_at, null, null, e.device_id, e.created_by);
end;
$$;

create function {{schema}}.cancel_tax_payment(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.tax_payments;
  v_date date;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select entry_date into v_date from {{schema}}.money_entries where id = p_id and for_kind = 'tax';
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(v_date) then v_date else {{schema}}.business_today() end);
  perform 1 from {{schema}}.tax_returns r where r.id = (select return_id from {{schema}}.tax_payments where id = p_id) for update;
  select * into t from {{schema}}.tax_payments where id = p_id for update;
  if t.status = 'void' then
    raise exception 'This payment is already cancelled.' using errcode = '23514';
  end if;
  update {{schema}}.tax_payments set status = 'void' where id = p_id;
  update {{schema}}.tax_returns set settled_minor = settled_minor - t.settled_minor, settled_base = settled_base - t.settled_base
  where id = t.return_id;
  perform {{schema}}.undo_money(p_id, p_reason);
end;
$$;

-- Access --------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['tax_due_rules', 'tax_setup', 'tax_returns', 'tax_lines', 'tax_payments'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    if t <> 'tax_lines' then
      execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    end if;
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  foreach f in array array[
    'save_tax_setup(int, int, date, text, int, text)',
    'save_tax_due_rule(date, text)',
    'tax_figures(date, date, boolean, uuid)',
    'next_tax_period()',
    'in_a_return({{schema}}.tax_lines)',
    'tax_work()',
    'file_tax_return(uuid, jsonb)',
    'take_back_tax_return(uuid, text)',
    'pay_tax(uuid, uuid, uuid, bigint, date, text, bigint, numeric, boolean)',
    'cancel_tax_payment(uuid, text)'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
revoke all on {{schema}}.tax_changes from authenticated, service_role;
grant select on {{schema}}.tax_changes to authenticated, service_role;
