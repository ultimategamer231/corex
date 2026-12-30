-- Corex Finance, buying (docs/finance-plan.md, block F6): bills of suppliers, what was paid of them,
-- money paid ahead, credit from suppliers and money they give back. A bill can be only tax, as at
-- customs. It mirrors selling: 0006 explains the words. FIN-17, FIN-24, FIN-48, FIN-66, FIN-67.

create function {{schema}}.may_buy()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.is_finance_manager() or ({{schema}}.has_role(array['staff']) and exists (
    select 1 from {{schema}}.staff_rights r where r.user_id = (select auth.uid()) and r.buy));
$$;

create function {{schema}}.may_read_bills()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.can_read_books() or {{schema}}.may_buy();
$$;

create function {{schema}}.require_buying()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.may_buy() then
    raise exception 'You cannot do this with bills.' using errcode = '42501';
  end if;
end;
$$;

-- Bills ---------------------------------------------------------------------------------------------

-- The number of a supplier the way it is compared (FIN-24): without spaces and signs, in capitals and
-- without zeros in front. Two groups of digits stay apart, so 1-11 is not 11-1.
create function {{schema}}.bill_key(p_number text)
returns text language sql immutable set search_path = '' as $$
  select nullif(replace(regexp_replace(regexp_replace(regexp_replace(trim(regexp_replace(
      upper(coalesce(p_number, '')), '[^[:alnum:]]+', ' ', 'g')),
    '(^|[^0-9])0+(?=[0-9])', '\1', 'g'),
    '([0-9]) (?=[0-9])', '\1-', 'g'),
    ' ', '', 'g'), ' ', ''), '');
$$;

create table {{schema}}.bills (
  id uuid primary key,
  contact_id uuid not null references {{schema}}.counterparties (id),
  -- The number the supplier gave it, as it was typed and as it is compared.
  number text check (length(trim(number)) between 1 and 60),
  number_key text,
  status text not null default 'draft' check (status in ('draft', 'booked', 'partially_paid', 'paid', 'void')),
  -- The day on the bill, and the day it counts from. They differ when it arrives after its month was closed.
  bill_date date,
  booked_on date,
  due_date date,
  currency text not null references {{schema}}.currencies (code),
  notes text check (length(notes) <= 2000),
  tax_included boolean not null default false,
  -- For the bill of customs: the bill of the goods.
  goods_bill_id uuid references {{schema}}.bills (id),
  rate numeric(20, 10) check (rate > 0),
  rate_divides boolean not null default false,
  -- With tax. `tax_minor` is the part of it that is tax.
  total_minor bigint not null default 0 check (total_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0,
  -- Whether its tax counts when it arrives or when it is paid (FIN-68). Kept from its own day.
  tax_when text not null default 'sent' check (tax_when in ('sent', 'paid')),
  base_minor bigint check (base_minor between 0 and 9007199254740991),
  paid_minor bigint not null default 0,
  -- What credit from the supplier took off what was still open.
  credited_minor bigint not null default 0,
  -- It was open on the first day of these books.
  starting_id uuid references {{schema}}.starting_balances (id) deferrable initially deferred,
  -- Goes up with every change of a draft, so nobody overwrites somebody else.
  revision int not null default 0,
  request text,
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  device_id uuid default {{schema}}.work_device(),
  happened_at timestamptz not null default {{schema}}.work_time(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (due_date is null or bill_date is null or due_date >= bill_date),
  check (paid_minor >= 0 and credited_minor >= 0 and paid_minor + credited_minor <= total_minor),
  check (tax_minor between 0 and total_minor),
  check (goods_bill_id is distinct from id),
  check (status = 'draft' or (bill_date is not null and booked_on is not null and rate is not null
    and base_minor is not null and total_minor > 0)),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0)),
  check (status not in ('booked', 'partially_paid') or paid_minor + credited_minor < total_minor),
  check (status <> 'paid' or paid_minor + credited_minor = total_minor),
  check (status not in ('draft', 'booked', 'void') or paid_minor = 0),
  check (status not in ('draft', 'void') or credited_minor = 0)
);
-- FIN-24: the same number of the same supplier once, whoever is faster.
create unique index bills_number_idx on {{schema}}.bills (contact_id, number_key)
  where number_key is not null and status <> 'void';
create index bills_contact_idx on {{schema}}.bills (contact_id, bill_date);
create index bills_open_idx on {{schema}}.bills (due_date) where status in ('booked', 'partially_paid');
create index bills_goods_idx on {{schema}}.bills (goods_bill_id) where goods_bill_id is not null;

create table {{schema}}.bill_lines (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references {{schema}}.bills (id),
  line_no int not null check (line_no > 0),
  item_id uuid references {{schema}}.items (id),
  description text not null check (length(trim(description)) between 1 and 500),
  note text check (length(note) <= 1000),
  quantity numeric(14, 4) not null default 1 check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 9007199254740991),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  -- Less the discount and without tax.
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and 9007199254740991),
  -- The tax was typed as the supplier wrote it.
  tax_typed boolean not null default false,
  -- How much of the tax may be claimed back, and the part that may not: it is a cost (FIN-67).
  claim_percent numeric(5, 2) not null default 100 check (claim_percent between 0 and 100),
  cost_tax_minor bigint not null default 0,
  tax_id uuid references {{schema}}.taxes (id),
  tax_rate_id uuid references {{schema}}.tax_rates (id),
  tax_name text,
  tax_percent numeric(7, 4),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  unique (bill_id, line_no),
  check (cost_tax_minor between 0 and tax_minor)
);
create index bill_lines_item_idx on {{schema}}.bill_lines (item_id) where item_id is not null;

create table {{schema}}.bill_files (
  bill_id uuid not null references {{schema}}.bills (id),
  file_id uuid not null unique references {{schema}}.files (id),
  primary key (bill_id, file_id)
);

create function {{schema}}.bill_name(b {{schema}}.bills)
returns text language sql immutable set search_path = '' as $$
  select coalesce(trim(b.number), 'without a number');
$$;

create function {{schema}}.bill_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'paid_minor', 'credited_minor', 'void_reason', 'voided_at', 'voided_by'];
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'A bill that is in the books is never deleted. Cancel it instead.' using errcode = '23514';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (old.status = 'void' or new.status = 'draft'
    or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free)) then
    raise exception 'A bill that is in the books does not change.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger bills_fixed before update or delete on {{schema}}.bills
  for each row execute function {{schema}}.bill_fixed();

create function {{schema}}.bill_line_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.bills b
    where b.id = case when tg_op = 'DELETE' then old.bill_id else new.bill_id end and b.status <> 'draft') then
    raise exception 'A bill that is in the books does not change.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger bill_lines_fixed before insert or update or delete on {{schema}}.bill_lines
  for each row execute function {{schema}}.bill_line_fixed();

-- Internal: `p_lines` as in price_lines(), and `claim`: how many percent of its tax may be claimed back,
-- when it is not the usual part of this tax.
create function {{schema}}.fill_bill_lines(p_id uuid, p_lines jsonb, p_date date, p_included boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]' end) l
    where coalesce((l ->> 'claim')::numeric, 100) not between 0 and 100) then
    raise exception 'The part of a tax you may claim back is between 0 and 100 percent' using errcode = '23514';
  end if;
  delete from {{schema}}.bill_lines where bill_id = p_id;
  insert into {{schema}}.bill_lines (
    bill_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id, tax_rate_id,
    tax_name, tax_percent, amount_minor, tax_minor, tax_typed, claim_percent, cost_tax_minor, account_id
  )
  select p_id, x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id,
    x.tax_rate_id, x.tax_name, x.tax_percent, x.amount_minor, x.tax_minor, (l ->> 'tax_amount') is not null, c.claim,
    x.tax_minor - {{schema}}.divide_rounded(x.tax_minor * c.claim, 100)::bigint, x.account_id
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

-- Internal: refuses a number this supplier has used already. Who writes a bill of the same supplier at the
-- same moment waits here.
create function {{schema}}.check_bill_number(p_id uuid, p_contact_id uuid, p_number text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_other {{schema}}.bills;
begin
  perform 1 from {{schema}}.counterparties where id = p_contact_id for no key update;
  select * into v_other from {{schema}}.bills
  where contact_id = p_contact_id and number_key = {{schema}}.bill_key(p_number) and status <> 'void' and id <> p_id;
  if found then
    raise exception 'This bill is already here: number % of this supplier.', trim(v_other.number)
      using errcode = '23505', detail = jsonb_build_object('twice', v_other.id)::text;
  end if;
end;
$$;

-- Saves a draft as a whole. `p`: {contact, currency, number, date, due, notes, tax_included, goods_bill, lines,
-- files, revision}. With `revision` it is refused when somebody else changed the draft in the meantime.
create function {{schema}}.save_bill(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old {{schema}}.bills;
  v_request text := md5((p - 'revision')::text);
  v_contact uuid := (p ->> 'contact')::uuid;
  v_number text := nullif(trim(coalesce(p ->> 'number', '')), '');
  v_goods uuid := (p ->> 'goods_bill')::uuid;
  v_included boolean := coalesce((p ->> 'tax_included')::boolean, false);
  v_files uuid[] := array(select x::uuid from jsonb_array_elements_text(coalesce(p -> 'files', '[]')) x);
begin
  perform {{schema}}.require_buying();
  if not exists (select 1 from {{schema}}.counterparties where id = v_contact) then
    raise exception 'Choose the supplier' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p ->> 'currency') then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  select * into v_old from {{schema}}.bills where id = p_id for update;
  if found then
    if v_old.request = v_request then
      return p_id;
    end if;
    if v_old.status <> 'draft' then
      raise exception 'A bill that is in the books does not change.' using errcode = '23514';
    end if;
    if (p ->> 'revision')::int <> v_old.revision then
      raise exception 'Somebody else changed this draft in the meantime.' using errcode = '40001', detail = 'changed';
    end if;
  end if;
  if v_goods is not null and not exists (select 1 from {{schema}}.bills where id = v_goods and status <> 'void') then
    raise exception 'The bill of the goods was not found' using errcode = '23514';
  end if;
  perform {{schema}}.check_bill_number(p_id, v_contact, v_number);
  insert into {{schema}}.bills as b (
    id, contact_id, number, number_key, currency, bill_date, due_date, notes, tax_included, goods_bill_id, revision, request
  ) values (
    p_id, v_contact, v_number, {{schema}}.bill_key(v_number), p ->> 'currency', (p ->> 'date')::date, (p ->> 'due')::date,
    nullif(trim(coalesce(p ->> 'notes', '')), ''), v_included, v_goods, 1, v_request
  )
  on conflict (id) do update set contact_id = excluded.contact_id, number = excluded.number,
    number_key = excluded.number_key, currency = excluded.currency, bill_date = excluded.bill_date,
    due_date = excluded.due_date, notes = excluded.notes, tax_included = excluded.tax_included,
    goods_bill_id = excluded.goods_bill_id, revision = b.revision + 1, request = excluded.request;
  perform {{schema}}.fill_bill_lines(p_id, p -> 'lines', coalesce((p ->> 'date')::date, {{schema}}.business_today()), v_included);
  if exists (select 1 from {{schema}}.bill_files f where f.file_id = any (v_files) and f.bill_id <> p_id)
    or exists (select 1 from {{schema}}.money_files f where f.file_id = any (v_files)) then
    raise exception 'This photo belongs to another entry' using errcode = '23514';
  end if;
  delete from {{schema}}.bill_files where bill_id = p_id and file_id <> all (v_files);
  insert into {{schema}}.bill_files (bill_id, file_id) select p_id, f from unnest(v_files) f on conflict do nothing;
  return p_id;
end;
$$;

-- Internal: a bill that may be the same one: the same supplier and amount, five days apart at most.
create function {{schema}}.similar_bill(p_id uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select o.id from {{schema}}.bills b join {{schema}}.bills o on o.contact_id = b.contact_id and o.currency = b.currency
    and o.total_minor = b.total_minor and o.id <> b.id and o.status <> 'void'
    and abs(o.bill_date - b.bill_date) <= 5
  where b.id = p_id order by abs(o.bill_date - b.bill_date), o.created_at, o.id limit 1;
$$;

-- Puts a draft into the books. A bill that arrives after its month was closed counts from today. `p_sure`: it
-- was looked at and is not the same as a similar one.
create function {{schema}}.book_bill(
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
    select jsonb_build_object('account', l.account_id, 'amount', l.amount_minor + l.cost_tax_minor, 'n', l.line_no) as r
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

create function {{schema}}.delete_bill_draft(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_buying();
  perform 1 from {{schema}}.bills where id = p_id and status = 'draft' for update;
  if not found then
    raise exception 'Only a draft can be deleted.' using errcode = '23514';
  end if;
  delete from {{schema}}.bill_lines where bill_id = p_id;
  delete from {{schema}}.bill_files where bill_id = p_id;
  delete from {{schema}}.bills where id = p_id;
end;
$$;

create function {{schema}}.cancel_bill(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b {{schema}}.bills;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into b from {{schema}}.bills where id = p_id;
  if not found then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if b.status = 'draft' then
    raise exception 'A draft is deleted, not cancelled.' using errcode = '23514';
  end if;
  if b.starting_id is not null then
    raise exception 'This bill belongs to the starting balances and is taken back with them.' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(b.booked_on) then b.booked_on else {{schema}}.business_today() end);
  select * into b from {{schema}}.bills where id = p_id for update;
  if b.status = 'void' then
    raise exception 'This bill is already cancelled.' using errcode = '23514';
  end if;
  if b.paid_minor > 0 then
    raise exception 'Cancel the payments of this bill first.' using errcode = '23514';
  end if;
  if b.credited_minor > 0 then
    raise exception 'Cancel the credit of this bill first.' using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', trim(p_reason), true);
  update {{schema}}.bills set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  perform set_config('corex.audit_reason', '', true);
  perform {{schema}}.book_reversal((select j.id from {{schema}}.journal_entries j
    where j.source_kind = 'bill' and j.source_id = p_id and j.purpose = 'booking'), trim(p_reason), null, 'reversal');
end;
$$;

-- Paying ---------------------------------------------------------------------------------------------

-- Money that went to a supplier.
create table {{schema}}.supplier_payments (
  -- The same id as the money that went out.
  id uuid primary key references {{schema}}.money_entries (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  method text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  number bigint not null unique check (number > 0),
  status text not null default 'posted' check (status in ('posted', 'void')),
  void_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index supplier_payments_contact_idx on {{schema}}.supplier_payments (contact_id);

-- What a supplier owes the business: money paid ahead, or credit for something that was paid already.
create table {{schema}}.supplier_credits (
  id uuid primary key,
  source text not null check (source in ('payment', 'note')),
  contact_id uuid not null references {{schema}}.counterparties (id),
  since date not null,
  currency text not null references {{schema}}.currencies (code),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  used_minor bigint not null default 0,
  used_base bigint not null default 0,
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (used_minor between 0 and amount_minor),
  check (status = 'posted' or used_minor = 0)
);
create index supplier_credits_open_idx on {{schema}}.supplier_credits (contact_id, currency)
  where status = 'posted' and used_minor < amount_minor;
create trigger supplier_credits_fixed before update or delete on {{schema}}.supplier_credits
  for each row execute function {{schema}}.customer_credit_fixed();

-- Credit a supplier gave for one of their bills, on their paper.
create table {{schema}}.supplier_notes (
  id uuid primary key,
  number text check (length(trim(number)) between 1 and 60),
  bill_id uuid not null references {{schema}}.bills (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  note_date date not null,
  reason text not null check (length(trim(reason)) between 1 and 500),
  total_minor bigint not null check (total_minor between 1 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and total_minor),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  -- The part of a bill that was paid already: credit with the supplier from then on.
  credit_minor bigint not null default 0 check (credit_minor between 0 and total_minor),
  request text not null,
  status text not null default 'issued' check (status in ('issued', 'void')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index supplier_notes_bill_idx on {{schema}}.supplier_notes (bill_id);
create index supplier_notes_contact_idx on {{schema}}.supplier_notes (contact_id, note_date);
create trigger supplier_notes_fixed before update or delete on {{schema}}.supplier_notes
  for each row execute function {{schema}}.credit_note_fixed();

create table {{schema}}.supplier_note_lines (
  note_id uuid not null references {{schema}}.supplier_notes (id),
  line_no int not null check (line_no > 0),
  bill_line_id uuid not null references {{schema}}.bill_lines (id),
  description text not null,
  -- Without tax, the tax, and the part of the tax that was a cost.
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and 9007199254740991),
  cost_tax_minor bigint not null default 0,
  tax_rate_id uuid references {{schema}}.tax_rates (id),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  primary key (note_id, line_no),
  unique (note_id, bill_line_id),
  check (cost_tax_minor between 0 and tax_minor)
);
create index supplier_note_lines_line_idx on {{schema}}.supplier_note_lines (bill_line_id);
create trigger supplier_note_lines_fixed before update or delete on {{schema}}.supplier_note_lines
  for each row execute function {{schema}}.never_change();

-- Which payment, credit or note settles which bill, and by how much.
create table {{schema}}.bill_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid references {{schema}}.supplier_payments (id),
  credit_id uuid references {{schema}}.supplier_credits (id),
  note_id uuid references {{schema}}.supplier_notes (id),
  bill_id uuid not null references {{schema}}.bills (id),
  allocated_on date not null,
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(payment_id, credit_id, note_id) = 1)
);
create index bill_allocations_bill_idx on {{schema}}.bill_allocations (bill_id);
create index bill_allocations_payment_idx on {{schema}}.bill_allocations (payment_id);
create index bill_allocations_credit_idx on {{schema}}.bill_allocations (credit_id) where credit_id is not null;
create index bill_allocations_note_idx on {{schema}}.bill_allocations (note_id) where note_id is not null;
create trigger supplier_payments_fixed before update or delete on {{schema}}.supplier_payments
  for each row execute function {{schema}}.settlement_fixed();
create trigger bill_allocations_fixed before update or delete on {{schema}}.bill_allocations
  for each row execute function {{schema}}.settlement_fixed();

-- Internal: more or less of a bill is settled.
create function {{schema}}.settle_bill(p_bill_id uuid, p_paid bigint, p_credited bigint)
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.bills set
    paid_minor = paid_minor + p_paid, credited_minor = credited_minor + p_credited,
    status = case when paid_minor + p_paid + credited_minor + p_credited = total_minor then 'paid'
      when paid_minor + p_paid > 0 then 'partially_paid' else 'booked' end
  where id = p_bill_id;
$$;

-- Internal: what the open part of a bill is worth in the books.
create function {{schema}}.open_bill_value(p_bill_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select b.base_minor - coalesce((select sum(a.base_minor) from {{schema}}.bill_allocations a
    where a.bill_id = b.id and a.status = 'posted'), 0)::bigint
  from {{schema}}.bills b where b.id = p_bill_id;
$$;

-- Internal: a bill that can be paid, or the reason why not.
create function {{schema}}.check_payable(b {{schema}}.bills, p_contact_id uuid, p_amount bigint, p_date date)
returns void language plpgsql stable set search_path = '' as $$
begin
  if b.id is null or b.contact_id is distinct from p_contact_id then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if b.status not in ('booked', 'partially_paid') then
    raise exception '%', case b.status when 'draft' then 'Put the bill into the books first.'
      when 'paid' then 'This bill is already paid.' else 'This bill is cancelled.' end using errcode = '23514';
  end if;
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if p_amount > b.total_minor - b.paid_minor - b.credited_minor then
    raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
  end if;
  if p_date < b.booked_on then
    raise exception 'The payment is before the day of the bill.' using errcode = '23514';
  end if;
end;
$$;

-- Money paid to a supplier. `p_uses`: [{bill, amount}] says what it pays, in the currency of the bill. The
-- rest is money paid ahead. Money in another currency pays one bill. The same id twice is saved once.
create function {{schema}}.pay_supplier(
  p_id uuid, p_contact_id uuid, p_amount_minor bigint, p_method text, p_account_id uuid, p_date date,
  p_uses jsonb default '[]', p_reference text default null, p_rate numeric default null,
  p_rate_divides boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_contact_id, p_amount_minor, p_account_id, p_date, p_uses)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  v_old {{schema}}.money_entries;
  v_account {{schema}}.accounts;
  e {{schema}}.money_entries;
  b {{schema}}.bills;
  v_rate record;
  v_cross boolean := false;
  v_rest bigint;
  v_rest_base bigint := 0;
  v_bases bigint[];
  v_values bigint[] := '{}';
  v_weights numeric[] := '{}';
  v_names text[] := '{}';
  v_lines jsonb;
  v_gain bigint;
  v_entry uuid;
  u record;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_date);
  perform 1 from {{schema}}.bills x
  where x.id in (select (y ->> 'bill')::uuid from jsonb_array_elements(p_uses) y) order by x.id for update;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.counterparties where id = p_contact_id) then
    raise exception 'Choose the supplier' using errcode = '23514';
  end if;
  -- Also money somebody of the staff holds.
  v_account := {{schema}}.open_account(p_account_id, true);
  if (select count(*) <> count(distinct x ->> 'bill') from jsonb_array_elements(p_uses) x) then
    raise exception 'The same bill is in the list twice' using errcode = '23514';
  end if;
  v_rest := p_amount_minor;
  for u in
    select (x.u ->> 'bill')::uuid as id, (x.u ->> 'amount')::bigint as amount
    from jsonb_array_elements(p_uses) with ordinality as x (u, n) order by x.n
  loop
    select * into b from {{schema}}.bills where id = u.id;
    perform {{schema}}.check_payable(b, p_contact_id, u.amount, v_date);
    v_cross := v_cross or b.currency <> v_account.currency;
    v_rest := v_rest - u.amount;
    v_values := v_values || {{schema}}.part_value({{schema}}.open_bill_value(u.id), u.amount,
      b.total_minor - b.paid_minor - b.credited_minor);
    v_weights := v_weights || u.amount::numeric;
    v_names := v_names || {{schema}}.bill_name(b);
  end loop;
  if v_cross then
    if cardinality(v_weights) > 1 then
      raise exception 'Money in another currency pays one bill at a time.' using errcode = '23514';
    end if;
    v_rest := 0;
  end if;
  if v_rest < 0 then
    raise exception 'The bills together are more than the money that went out.' using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(v_account.currency, v_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
    base_minor, contact_id, memo, reference, request
  ) values (
    p_id, 'out', 'supplier_payment', v_date, p_account_id, p_amount_minor, v_account.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, v_account.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    p_contact_id, case cardinality(v_names) when 0 then 'Paid ahead' when 1 then 'Bill ' || v_names[1]
      else left('Bills ' || array_to_string(v_names, ', '), 500) end,
    nullif(trim(coalesce(p_reference, '')), ''), v_request
  ) on conflict (id) do nothing;
  if not found then
    return {{schema}}.pay_supplier(p_id, p_contact_id, p_amount_minor, p_method, p_account_id, p_date,
      p_uses, p_reference, p_rate, p_rate_divides);
  end if;
  select * into e from {{schema}}.money_entries where id = p_id;
  v_bases := {{schema}}.split_minor(e.base_minor, v_weights || case when v_rest > 0 then array[v_rest::numeric] else '{}' end);
  if v_rest > 0 then
    v_rest_base := v_bases[cardinality(v_bases)];
  end if;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  select p_id, x.n, x.account_id, x.amount, x.base from (values
    (1, {{schema}}.account_for('suppliers'), p_amount_minor - v_rest, e.base_minor - v_rest_base),
    (2, {{schema}}.account_for('supplier_deposits'), v_rest, v_rest_base)
  ) x (n, account_id, amount, base) where x.amount > 0;
  insert into {{schema}}.supplier_payments (id, contact_id, method, number)
  values (p_id, p_contact_id, p_method, {{schema}}.next_number('supplier_payment'));

  -- We owe less by the value the bills had; the difference to today's rate is a gain or a loss (FIN-17).
  v_lines := '[]';
  v_gain := -e.base_minor;
  for u in
    select x.n::int as n, d.*, (x.u ->> 'amount')::bigint as amount
    from jsonb_array_elements(p_uses) with ordinality as x (u, n)
    join {{schema}}.bills d on d.id = (x.u ->> 'bill')::uuid order by x.n
  loop
    v_lines := v_lines || jsonb_build_object('key', 'suppliers', 'currency', u.currency, 'debit', u.amount,
      'rate', u.rate, 'divides', u.rate_divides, 'base', v_values[u.n], 'contact', p_contact_id, 'document', u.id);
    v_gain := v_gain + v_values[u.n];
    insert into {{schema}}.bill_allocations (payment_id, bill_id, allocated_on, amount_minor, base_minor)
    values (p_id, u.id, v_date, u.amount, v_values[u.n]);
  end loop;
  if v_rest > 0 then
    insert into {{schema}}.supplier_credits (id, source, contact_id, since, currency, amount_minor, base_minor)
    values (p_id, 'payment', p_contact_id, v_date, e.currency, v_rest, v_rest_base);
    v_lines := v_lines || jsonb_build_object('key', 'supplier_deposits', 'currency', e.currency, 'debit', v_rest,
      'rate', e.rate, 'divides', e.rate_divides, 'base', v_rest_base, 'contact', p_contact_id, 'document', p_id);
    v_gain := v_gain + v_rest_base;
  end if;
  v_lines := v_lines || jsonb_build_object('account', e.account_id, 'currency', e.currency, 'credit', e.amount_minor,
    'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor);
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain), 'only_billed', true);
  end if;
  v_entry := {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, 'normal', 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);
  for u in
    select x.n::int as n, (x.u ->> 'bill')::uuid as id, (x.u ->> 'amount')::bigint as amount
    from jsonb_array_elements(p_uses) with ordinality as x (u, n) order by x.n
  loop
    perform {{schema}}.spread_paid(v_entry, v_date, u.id, u.amount, v_bases[u.n]);
    perform {{schema}}.settle_bill(u.id, u.amount, 0);
  end loop;
  return p_id;
end;
$$;

-- Internal: the bills a payment or credit settled are open again.
create function {{schema}}.unsettle_bills(p_payment_id uuid, p_allocation_id uuid, p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a record;
  v_date date := (select entry_date from {{schema}}.journal_entries where id = p_entry_id);
begin
  for a in
    select * from {{schema}}.bill_allocations
    where (payment_id = p_payment_id or id = p_allocation_id) and status = 'posted' order by bill_id
  loop
    update {{schema}}.bill_allocations set status = 'void' where id = a.id;
    perform {{schema}}.settle_bill(a.bill_id, -a.amount_minor, 0);
    perform {{schema}}.spread_again(p_entry_id, v_date, a.bill_id, 0, 0);
  end loop;
end;
$$;

create function {{schema}}.cancel_supplier_payment(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select entry_date into v_date from {{schema}}.money_entries where id = p_id and for_kind = 'supplier_payment';
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(v_date) then v_date else {{schema}}.business_today() end);
  perform 1 from {{schema}}.bills b where b.id in
    (select x.bill_id from {{schema}}.bill_allocations x where x.payment_id = p_id) order by b.id for update;
  perform 1 from {{schema}}.supplier_credits where id = p_id for update;
  perform 1 from {{schema}}.supplier_payments where id = p_id and status = 'posted' for update;
  if not found then
    raise exception 'This payment is already cancelled.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.supplier_credits where id = p_id and used_minor > 0) then
    raise exception 'The money paid ahead was used already. Take that back first.' using errcode = '23514';
  end if;
  update {{schema}}.supplier_credits set status = 'void' where id = p_id;
  update {{schema}}.supplier_payments set status = 'void', void_reason = trim(p_reason) where id = p_id;
  perform {{schema}}.undo_money(p_id, p_reason);
  perform {{schema}}.unsettle_bills(p_id, null, (select j.id from {{schema}}.journal_entries j
    where j.source_kind = 'money' and j.source_id = p_id and j.purpose = 'reversal'));
end;
$$;

-- Credit with suppliers ------------------------------------------------------------------------------------

-- Internal: takes a part of a credit, which is held until the end. Answers with its value.
create function {{schema}}.take_supplier_credit(p_credit_id uuid, p_amount_minor bigint, p_date date)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  c {{schema}}.supplier_credits;
  v_value bigint;
begin
  select * into c from {{schema}}.supplier_credits where id = p_credit_id for update;
  if not found or c.status = 'void' then
    raise exception 'This credit does not exist any more.' using errcode = '23514';
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if p_amount_minor > c.amount_minor - c.used_minor then
    raise exception 'This is more than what is left of the credit.' using errcode = '23514', detail = 'more_than_credit';
  end if;
  if p_date < c.since then
    raise exception 'The credit is from a later day.' using errcode = '23514';
  end if;
  v_value := {{schema}}.part_value(c.base_minor - c.used_base, p_amount_minor, c.amount_minor - c.used_minor);
  update {{schema}}.supplier_credits set used_minor = used_minor + p_amount_minor, used_base = used_base + v_value
  where id = p_credit_id;
  return v_value;
end;
$$;

-- Uses money paid ahead, or other credit, for a bill of the same supplier.
create function {{schema}}.use_supplier_credit(p_id uuid, p_credit_id uuid, p_bill_id uuid, p_amount_minor bigint, p_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date := coalesce(p_date, {{schema}}.business_today());
  b {{schema}}.bills;
  c {{schema}}.supplier_credits;
  a {{schema}}.bill_allocations;
  v_credit_value bigint;
  v_value bigint;
  v_gain bigint;
  v_lines jsonb;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_date);
  select * into b from {{schema}}.bills where id = p_bill_id for update;
  select * into a from {{schema}}.bill_allocations where id = p_id;
  if found then
    if a.credit_id is distinct from p_credit_id or a.bill_id <> p_bill_id or a.amount_minor <> p_amount_minor then
      raise exception 'This was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  select * into c from {{schema}}.supplier_credits where id = p_credit_id;
  if c.contact_id is distinct from b.contact_id or c.currency is distinct from b.currency then
    raise exception 'This credit belongs to another supplier or currency.' using errcode = '23514';
  end if;
  perform {{schema}}.check_payable(b, b.contact_id, p_amount_minor, v_date);
  v_credit_value := {{schema}}.take_supplier_credit(p_credit_id, p_amount_minor, v_date);
  v_value := {{schema}}.part_value({{schema}}.open_bill_value(p_bill_id), p_amount_minor,
    b.total_minor - b.paid_minor - b.credited_minor);
  insert into {{schema}}.bill_allocations (id, credit_id, bill_id, allocated_on, amount_minor, base_minor)
  values (p_id, p_credit_id, p_bill_id, v_date, p_amount_minor, v_value);
  v_gain := v_value - v_credit_value;
  v_lines := jsonb_build_array(
    jsonb_build_object('key', 'suppliers', 'currency', b.currency, 'debit', p_amount_minor,
      'rate', b.rate, 'divides', b.rate_divides, 'base', v_value, 'contact', b.contact_id, 'document', b.id),
    jsonb_build_object('key', 'supplier_deposits', 'currency', b.currency, 'credit', p_amount_minor,
      'rate', b.rate, 'divides', b.rate_divides, 'base', v_credit_value, 'contact', b.contact_id, 'document', p_credit_id));
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain), 'only_billed', true);
  end if;
  v_entry := {{schema}}.book(v_date, 'supplier_credit_use', p_id, v_lines, 'Credit used for bill ' || {{schema}}.bill_name(b));
  perform {{schema}}.spread_paid(v_entry, v_date, p_bill_id, p_amount_minor, v_credit_value);
  perform {{schema}}.settle_bill(p_bill_id, p_amount_minor, 0);
end;
$$;

create function {{schema}}.cancel_supplier_credit_use(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a {{schema}}.bill_allocations;
  v_booked uuid;
  v_value bigint;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into a from {{schema}}.bill_allocations where id = p_id and credit_id is not null;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(a.allocated_on) then a.allocated_on else {{schema}}.business_today() end);
  perform 1 from {{schema}}.bills where id = a.bill_id for update;
  perform 1 from {{schema}}.supplier_credits where id = a.credit_id for update;
  if (select status from {{schema}}.bill_allocations where id = p_id) = 'void' then
    raise exception 'This is already cancelled.' using errcode = '23514';
  end if;
  select j.id, l.base_credit_minor into v_booked, v_value
  from {{schema}}.journal_entries j join {{schema}}.journal_lines l on l.entry_id = j.id and l.document_id = a.credit_id
  where j.source_kind = 'supplier_credit_use' and j.source_id = p_id and j.purpose = 'booking';
  update {{schema}}.supplier_credits set used_minor = used_minor - a.amount_minor, used_base = used_base - v_value
  where id = a.credit_id;
  perform {{schema}}.unsettle_bills(null, p_id, {{schema}}.book_reversal(v_booked, trim(p_reason), null, 'reversal'));
end;
$$;

-- Money a supplier gave back, always from credit with them.
create table {{schema}}.supplier_refunds (
  id uuid primary key references {{schema}}.money_entries (id),
  credit_id uuid not null references {{schema}}.supplier_credits (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  method text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  amount_minor bigint not null check (amount_minor > 0),
  credit_base bigint not null check (credit_base >= 0),
  status text not null default 'posted' check (status in ('posted', 'void')),
  void_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index supplier_refunds_credit_idx on {{schema}}.supplier_refunds (credit_id);
create index supplier_refunds_contact_idx on {{schema}}.supplier_refunds (contact_id);
create trigger supplier_refunds_fixed before update or delete on {{schema}}.supplier_refunds
  for each row execute function {{schema}}.settlement_fixed();

create function {{schema}}.supplier_gives_back(
  p_id uuid, p_credit_id uuid, p_amount_minor bigint, p_method text, p_account_id uuid, p_date date,
  p_reference text default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_credit_id, p_amount_minor, p_account_id, p_date)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  v_old {{schema}}.money_entries;
  v_account {{schema}}.accounts;
  c {{schema}}.supplier_credits;
  e {{schema}}.money_entries;
  v_rate record;
  v_value bigint;
  v_gain bigint;
  v_lines jsonb;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_date);
  select * into c from {{schema}}.supplier_credits where id = p_credit_id for update;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  v_value := {{schema}}.take_supplier_credit(p_credit_id, p_amount_minor, v_date);
  v_account := {{schema}}.open_account(p_account_id);
  if v_account.currency <> c.currency then
    raise exception 'Choose an account in %', c.currency using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(c.currency, v_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
    base_minor, contact_id, memo, reference, request
  ) values (
    p_id, 'in', 'supplier_refund', v_date, p_account_id, p_amount_minor, c.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, c.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    c.contact_id, 'Money back from a supplier', nullif(trim(coalesce(p_reference, '')), ''), v_request
  ) returning * into e;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  values (p_id, 1, {{schema}}.account_for('supplier_deposits'), e.amount_minor, e.base_minor);
  insert into {{schema}}.supplier_refunds (id, credit_id, contact_id, method, amount_minor, credit_base)
  values (p_id, p_credit_id, c.contact_id, p_method, p_amount_minor, v_value);
  v_gain := e.base_minor - v_value;
  v_lines := jsonb_build_array(
    jsonb_build_object('account', e.account_id, 'currency', e.currency, 'debit', e.amount_minor,
      'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor),
    jsonb_build_object('key', 'supplier_deposits', 'currency', e.currency, 'credit', e.amount_minor,
      'rate', e.rate, 'divides', e.rate_divides, 'base', v_value, 'contact', c.contact_id, 'document', p_credit_id));
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain));
  end if;
  perform {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, 'normal', 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);
end;
$$;

create function {{schema}}.cancel_supplier_refund(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.supplier_refunds;
  v_date date;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into r from {{schema}}.supplier_refunds where id = p_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  select entry_date into v_date from {{schema}}.money_entries where id = p_id;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(v_date) then v_date else {{schema}}.business_today() end);
  perform 1 from {{schema}}.supplier_credits where id = r.credit_id for update;
  perform 1 from {{schema}}.supplier_refunds where id = p_id and status = 'posted' for update;
  if not found then
    raise exception 'This payment is already cancelled.' using errcode = '23514';
  end if;
  update {{schema}}.supplier_refunds set status = 'void', void_reason = trim(p_reason) where id = p_id;
  update {{schema}}.supplier_credits set used_minor = used_minor - r.amount_minor, used_base = used_base - r.credit_base
  where id = r.credit_id;
  perform {{schema}}.undo_money(p_id, p_reason);
end;
$$;

-- Credit from a supplier for a part or all of a bill. `p_lines`: [{line, amount}], the amount the way the bill
-- shows it: with the tax when its prices include it. First it makes smaller what is still open; what was
-- paid already becomes credit with the supplier.
create function {{schema}}.credit_bill(p_id uuid, p_bill_id uuid, p_date date, p_number text, p_reason text, p_lines jsonb)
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
    v_sides := v_sides || jsonb_build_object('account', l.account_id, 'amount', v_part + v_part_cost, 'n', v_n);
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

create function {{schema}}.cancel_supplier_note(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.supplier_notes;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into k from {{schema}}.supplier_notes where id = p_id;
  if not found then
    raise exception 'Credit not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(k.note_date) then k.note_date else {{schema}}.business_today() end);
  perform 1 from {{schema}}.bills where id = k.bill_id for update;
  perform 1 from {{schema}}.supplier_credits where id = p_id for update;
  select * into k from {{schema}}.supplier_notes where id = p_id for update;
  if k.status = 'void' then
    raise exception 'This credit is already cancelled.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.supplier_credits where id = p_id and used_minor > 0) then
    raise exception 'This credit was used already. Take that back first.' using errcode = '23514';
  end if;
  update {{schema}}.supplier_notes set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  update {{schema}}.bill_allocations set status = 'void' where note_id = p_id;
  update {{schema}}.supplier_credits set status = 'void' where id = p_id;
  perform {{schema}}.settle_bill(k.bill_id, 0, k.credit_minor - k.total_minor);
  v_entry := {{schema}}.book_reversal((select j.id from {{schema}}.journal_entries j
    where j.source_kind = 'supplier_note' and j.source_id = p_id and j.purpose = 'booking'), trim(p_reason), null, 'reversal');
  perform {{schema}}.spread_again(v_entry, (select entry_date from {{schema}}.journal_entries where id = v_entry), k.bill_id, 0, 0);
end;
$$;

-- What is still open of every bill, also in the main currency. Added up it is what the books say that the
-- business owes suppliers (FIN-11).
create view {{schema}}.open_bills with (security_invoker = true) as
select b.id, b.number, b.contact_id, b.currency, b.bill_date, b.due_date,
  b.total_minor - b.paid_minor - b.credited_minor as open_minor,
  b.base_minor - coalesce((select sum(a.base_minor) from {{schema}}.bill_allocations a
    where a.bill_id = b.id and a.status = 'posted'), 0)::bigint as open_base
from {{schema}}.bills b
where b.status in ('booked', 'partially_paid');

-- Access --------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['bills', 'bill_lines', 'bill_files', 'supplier_payments', 'supplier_credits', 'supplier_notes',
    'supplier_note_lines', 'bill_allocations', 'supplier_refunds']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    if t not in ('bill_lines', 'bill_files', 'supplier_note_lines') then
      execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    end if;
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.may_read_bills()))', t || '_read', t);
  end loop;
  foreach f in array array[
    'may_buy()',
    'may_read_bills()',
    'save_bill(uuid, jsonb)',
    'book_bill(uuid, boolean, numeric, boolean)',
    'delete_bill_draft(uuid)',
    'cancel_bill(uuid, text)',
    'pay_supplier(uuid, uuid, bigint, text, uuid, date, jsonb, text, numeric, boolean)',
    'cancel_supplier_payment(uuid, text)',
    'use_supplier_credit(uuid, uuid, uuid, bigint, date)',
    'cancel_supplier_credit_use(uuid, text)',
    'supplier_gives_back(uuid, uuid, bigint, text, uuid, date, text, numeric, boolean)',
    'cancel_supplier_refund(uuid, text)',
    'credit_bill(uuid, uuid, date, text, text, jsonb)',
    'cancel_supplier_note(uuid, text)'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
revoke all on {{schema}}.open_bills from authenticated, service_role;
grant select on {{schema}}.open_bills to authenticated, service_role;
