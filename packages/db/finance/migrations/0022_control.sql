-- Corex Finance, control (docs/finance-plan.md, block F16): large expenses that a second person agrees to, tax kept
-- back when a supplier is paid, budgets, costs that belong to several months, and the money of the next 90 days.
-- FIN-52 and FIN-58.

create or replace function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null), ('paying', 'business', null), ('approvals', 'business', null), ('kept_tax', 'business', null),
    ('budgets', 'business', null), ('forecast', 'business', null), ('spreading', 'business', null);
$$;
select {{schema}}.fill_features();

alter table {{schema}}.business
  -- Above it a second person has to agree. Nothing means there is no such rule.
  add column expense_limit_minor bigint check (expense_limit_minor between 1 and 9007199254740991),
  -- The forecast warns below this much money.
  add column low_money_minor bigint not null default 0 check (low_money_minor between 0 and 9007199254740991),
  -- After how many days from today late invoices are expected. Nothing: they are shown and not counted.
  add column late_days int check (late_days between 0 and 90);

alter table {{schema}}.money_entries drop constraint money_entries_for_kind_check;
alter table {{schema}}.money_entries add constraint money_entries_for_kind_check check (for_kind in
  ('direct', 'sales_payment', 'refund', 'supplier_payment', 'supplier_refund', 'payroll', 'payroll_due', 'staff_loan', 'tax', 'kept_tax'));

-- Large expenses (FIN-52) -----------------------------------------------------------------------------------

-- What somebody wants to pay, or paid, above the limit. It is in the books only after somebody else agreed.
create table {{schema}}.expense_requests (
  -- The entry gets the same id.
  id uuid primary key,
  kind text not null check (kind in ('money', 'supplier', 'loan', 'refund')),
  -- What will be booked, exactly as it was entered.
  payload jsonb not null,
  -- The entry it corrects.
  replaces_id uuid references {{schema}}.money_entries (id),
  entry_date date not null,
  account_id uuid not null references {{schema}}.accounts (id),
  contact_id uuid references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  amount_minor bigint not null check (amount_minor > 0),
  base_minor bigint not null,
  limit_minor bigint not null,
  memo text,
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'declined', 'withdrawn')),
  asked_by uuid default auth.uid(),
  asked_name text default {{schema}}.my_name(),
  asked_at timestamptz not null default {{schema}}.clock(),
  decided_by uuid,
  decided_name text,
  decided_at timestamptz,
  -- There is no second person (business.one_person).
  decided_alone boolean not null default false,
  answer text check (length(answer) <= 500),
  check ((state = 'waiting') = (decided_at is null)),
  check (state <> 'declined' or length(trim(coalesce(answer, ''))) > 0)
);
create index expense_requests_waiting_idx on {{schema}}.expense_requests (asked_at) where state = 'waiting';
create index expense_requests_asked_idx on {{schema}}.expense_requests (asked_by, asked_at);

create function {{schema}}.expense_request_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['state', 'decided_by', 'decided_name', 'decided_at', 'decided_alone', 'answer'];
begin
  if tg_op = 'DELETE' or old.state <> 'waiting' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'An expense that was asked for cannot be changed.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger expense_requests_fixed before update or delete on {{schema}}.expense_requests
  for each row execute function {{schema}}.expense_request_fixed();

create function {{schema}}.set_expense_limit(p_minor bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_owner();
  if p_minor is not null then
    perform {{schema}}.require_feature('approvals');
    if p_minor <= 0 then
      raise exception 'The amount must be greater than zero' using errcode = '23514';
    end if;
  end if;
  update {{schema}}.business set expense_limit_minor = p_minor where id;
end;
$$;

-- One after the other, before anything else is held, so two parts at the same moment see each other.
create function {{schema}}.hold_expenses()
returns void language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtext('{{schema}}.expenses'));
$$;

-- Internal: what it is worth for the limit. A rate that somebody typed cannot make it smaller: it counts at whichever makes it
-- largest: that rate, the saved ones of the last 30 days, or the last one before them.
create function {{schema}}.expense_worth(e {{schema}}.money_entries)
returns bigint language sql stable security definer set search_path = '' as $$
  with saved as (
    select r.date, r.rate, r.from_currency = {{schema}}.main_currency() as divides from {{schema}}.exchange_rates r
    where r.date <= greatest(e.entry_date, {{schema}}.business_today())
      and ((r.from_currency = e.currency and r.to_currency = {{schema}}.main_currency())
        or (r.from_currency = {{schema}}.main_currency() and r.to_currency = e.currency))
  )
  select greatest(e.base_minor, max({{schema}}.convert_minor(e.amount_minor, e.currency, {{schema}}.main_currency(), s.rate, s.divides)))
  from saved s
  where s.date >= least(e.entry_date - 30, (select max(x.date) from saved x where x.date <= e.entry_date));
$$;

-- Internal: what already went out that is the same expense in parts: on the same day, or written down on the same day,
-- to the same supplier, or by the same person for the same category. What somebody agreed to is not counted again.
create function {{schema}}.same_expense(e {{schema}}.money_entries)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum({{schema}}.expense_worth(o)), 0)::bigint from {{schema}}.money_entries o
  where o.id <> e.id and o.status = 'posted' and o.kind = 'out' and o.for_kind in ('direct', 'supplier_payment', 'staff_loan', 'refund')
    and (o.entry_date = e.entry_date or {{schema}}.business_day(o.created_at) = {{schema}}.business_day(e.created_at))
    and (o.contact_id = e.contact_id or (o.created_by = e.created_by and exists (
      select 1 from {{schema}}.money_entry_parts x join {{schema}}.money_entry_parts y on y.account_id = x.account_id
      where x.entry_id = o.id and y.entry_id = e.id)))
    and not exists (select 1 from {{schema}}.expense_requests q where q.id = o.id and q.state = 'approved')
    and not exists (select 1 from {{schema}}.payment_run_items i where i.id = o.id);
$$;

-- Money that goes out above the limit is refused here, whichever way it came: by hand, from a bank line, from a device.
-- corex.agreed is set only by the steps in which a second person agreed.
create function {{schema}}.large_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limit bigint;
  v_who uuid := (select auth.uid());
  v_made_by uuid;
  v_worth bigint;
  e {{schema}}.money_entries;
begin
  select expense_limit_minor into v_limit from {{schema}}.business;
  if v_limit is null or v_who is null or not {{schema}}.feature_on('approvals') then
    return null;
  end if;
  for e in
    select m.* from {{schema}}.money_entries m where m.id in (select p.entry_id from new_parts p)
      and m.kind = 'out' and m.for_kind in ('direct', 'supplier_payment', 'staff_loan', 'refund')
  loop
    continue when current_setting('corex.agreed', true) = e.id::text;
    perform {{schema}}.hold_expenses();
    v_worth := {{schema}}.expense_worth(e);
    continue when v_worth <= v_limit and v_worth + {{schema}}.same_expense(e) <= v_limit;
    -- Work of a device that waited for a person: booking it is agreeing to it.
    select d.made_by into v_made_by from {{schema}}.device_entries d where d.id = e.id and d.state = 'waiting' and d.kind = 'money';
    if found and {{schema}}.may_approve() and (v_made_by <> v_who or (select one_person from {{schema}}.business)) then
      insert into {{schema}}.expense_requests (id, kind, payload, entry_date, account_id, contact_id, currency, amount_minor,
        base_minor, limit_minor, memo, state, asked_by, asked_name, asked_at, decided_by, decided_name, decided_at, decided_alone)
      select e.id, 'money', d.payload, e.entry_date, e.account_id, e.contact_id, e.currency, e.amount_minor, e.base_minor, v_limit,
        e.memo, 'approved', d.made_by, d.made_name, d.happened_at, v_who, {{schema}}.my_name(), {{schema}}.clock(), d.made_by = v_who
      from {{schema}}.device_entries d where d.id = e.id;
      continue;
    end if;
    raise exception 'This is above the amount one person may spend alone. Somebody else has to agree.'
      using errcode = '23514', detail = 'needs_approval';
  end loop;
  return null;
end;
$$;
create trigger large_expense after insert on {{schema}}.money_entry_parts referencing new table as new_parts
  for each statement execute function {{schema}}.large_expense();

-- Internal: books what was entered. `p`: {what, ...} with the arguments of the function it is for.
create function {{schema}}.do_spend(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  case p ->> 'what'
    when 'money' then
      if p ->> 'replaces' is not null then
        perform {{schema}}.correct_money((p ->> 'replaces')::uuid, p ->> 'reason', p || jsonb_build_object('id', p_id));
      else
        perform {{schema}}.record_money(p_id, 'out', (p ->> 'date')::date, (p ->> 'account')::uuid, (p ->> 'amount')::bigint,
          p -> 'parts', (p ->> 'contact')::uuid, p ->> 'memo', p ->> 'reference', (p ->> 'rate')::numeric,
          coalesce((p ->> 'divides')::boolean, false),
          array(select f::uuid from jsonb_array_elements_text(coalesce(nullif(p -> 'files', 'null'), '[]')) f));
      end if;
    when 'supplier' then
      perform {{schema}}.pay_supplier_less_tax(p_id, p);
    when 'loan' then
      perform {{schema}}.give_staff_loan(p_id, p - 'what');
    when 'refund' then
      perform {{schema}}.refund_customer(p_id, (p ->> 'credit')::uuid, (p ->> 'amount')::bigint, p ->> 'method', (p ->> 'account')::uuid,
        (p ->> 'date')::date, p ->> 'reference', (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false));
    else
      raise exception 'This kind of work is not known.' using errcode = '23514';
  end case;
end;
$$;

-- Money out: 'booked', or 'waiting' when it is above the limit. Then nothing is in the books until somebody else agrees.
create function {{schema}}.spend(p_id uuid, p jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  q {{schema}}.expense_requests;
  e {{schema}}.money_entries;
  v_detail text;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  if p ->> 'what' = 'money' and coalesce(p ->> 'kind', 'out') <> 'out' then
    raise exception 'Choose money in or money out' using errcode = '23514';
  end if;
  perform {{schema}}.hold_expenses();
  select * into q from {{schema}}.expense_requests where id = p_id;
  if found then
    -- Its photos were stored again with the second try.
    if q.payload - 'files' <> p - 'files' or q.asked_by is distinct from (select auth.uid()) then
      raise exception 'This entry was already saved with other details.' using errcode = '23505';
    end if;
    return case q.state when 'approved' then 'booked' else q.state end;
  end if;
  begin
    perform {{schema}}.do_spend(p_id, p);
    return 'booked';
  exception when check_violation then
    get stacked diagnostics v_detail = pg_exception_detail;
    if v_detail is distinct from 'needs_approval' then
      raise;
    end if;
  end;
  -- Tried once with everything that belongs to it and taken back, so only what can be booked is asked for.
  begin
    perform set_config('corex.agreed', p_id::text, true);
    perform {{schema}}.do_spend(p_id, p);
    select * into e from {{schema}}.money_entries where id = p_id;
    raise exception 'only tried' using errcode = 'CX001';
  exception when sqlstate 'CX001' then
    null;
  end;
  insert into {{schema}}.expense_requests (id, kind, payload, replaces_id, entry_date, account_id, contact_id, currency,
    amount_minor, base_minor, limit_minor, memo)
  select p_id, p ->> 'what', p, (p ->> 'replaces')::uuid, e.entry_date, e.account_id, e.contact_id, e.currency, e.amount_minor,
    e.base_minor, b.expense_limit_minor, e.memo
  from {{schema}}.business b;
  return 'waiting';
end;
$$;

-- Somebody else agrees, and it goes into the books in the name of the person who asked. `p_today`: its month was closed
-- in the meantime, so it counts from today.
create function {{schema}}.approve_expense(p_id uuid, p_today boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  q {{schema}}.expense_requests;
  v_who uuid := (select auth.uid());
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_one boolean := (select one_person from {{schema}}.business);
begin
  if not {{schema}}.may_approve() then
    raise exception 'You cannot agree to expenses.' using errcode = '42501';
  end if;
  perform {{schema}}.hold_expenses();
  select * into q from {{schema}}.expense_requests where id = p_id for update;
  if not found then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  if q.state <> 'waiting' then
    raise exception 'This was answered already.' using errcode = '23514', detail = 'answered';
  end if;
  if q.asked_by is not distinct from v_who and not v_one then
    raise exception 'You entered this expense. Somebody else has to agree.' using errcode = '42501', detail = 'second_person';
  end if;
  perform set_config('corex.agreed', p_id::text, true);
  perform set_config('request.jwt.claims', (coalesce(nullif(v_claims, ''), '{}')::jsonb || jsonb_build_object('sub', q.asked_by))::text, true),
    set_config('request.jwt.claim.sub', q.asked_by::text, true);
  perform {{schema}}.do_spend(p_id, case when p_today then q.payload
    || jsonb_build_object(case q.kind when 'loan' then 'day' else 'date' end, {{schema}}.business_today()) else q.payload end);
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true), set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  perform set_config('corex.agreed', '', true);
  update {{schema}}.expense_requests set state = 'approved', decided_by = v_who, decided_name = {{schema}}.my_name(),
    decided_at = {{schema}}.clock(), decided_alone = q.asked_by is not distinct from v_who
  where id = p_id;
end;
$$;

-- Somebody says no, with a reason; or the person who asked takes it back.
create function {{schema}}.decline_expense(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  q {{schema}}.expense_requests;
  v_mine boolean;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  select * into q from {{schema}}.expense_requests where id = p_id for update;
  v_mine := q.asked_by is not distinct from (select auth.uid());
  if q.id is null or not (v_mine or {{schema}}.may_approve()) then
    raise exception 'Expense not found' using errcode = 'P0002';
  end if;
  if q.state <> 'waiting' then
    raise exception 'This was answered already.' using errcode = '23514', detail = 'answered';
  end if;
  if not v_mine and length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  update {{schema}}.expense_requests set state = case when v_mine then 'withdrawn' else 'declined' end,
    answer = nullif(left(trim(coalesce(p_reason, '')), 500), ''), decided_by = (select auth.uid()), decided_name = {{schema}}.my_name(),
    decided_at = {{schema}}.clock()
  where id = p_id;
end;
$$;

-- Tax kept back from suppliers ------------------------------------------------------------------------------

-- The kinds of tax a country asks to keep back, with the percent of today. What was kept back holds its own copy.
create table {{schema}}.kept_taxes (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 80),
  authority text check (length(authority) <= 80),
  percent numeric(7, 4) not null check (percent > 0 and percent < 100),
  -- Counted on the amount without sales tax, or on all of it.
  counts_on text not null default 'net' check (counts_on in ('net', 'all')),
  -- The day of the next month by which it is handed over.
  due_day int check (due_day between 1 and 31),
  active boolean not null default true,
  source text check (length(source) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index kept_taxes_name_key on {{schema}}.kept_taxes (lower(trim(name)));
-- What is usually kept back from this supplier.
alter table {{schema}}.counterparties add column kept_tax_id uuid references {{schema}}.kept_taxes (id);

create table {{schema}}.supplier_taxes (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references {{schema}}.supplier_payments (id),
  bill_id uuid not null references {{schema}}.bills (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  tax_id uuid not null references {{schema}}.kept_taxes (id),
  name text not null,
  authority text,
  percent numeric(7, 4) not null,
  kept_on date not null,
  currency text not null references {{schema}}.currencies (code),
  -- What it was counted on, and what stayed back.
  on_minor bigint not null check (on_minor > 0),
  amount_minor bigint not null check (amount_minor > 0),
  rate numeric(20, 10) not null,
  rate_divides boolean not null,
  base_minor bigint not null check (base_minor >= 0),
  due_on date,
  entry_id uuid references {{schema}}.journal_entries (id),
  -- The payment to the tax office.
  paid_id uuid references {{schema}}.money_entries (id),
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (status = 'posted' or paid_id is null)
);
create index supplier_taxes_day_idx on {{schema}}.supplier_taxes (kept_on);
create index supplier_taxes_open_idx on {{schema}}.supplier_taxes (due_on) where status = 'posted' and paid_id is null;
create index supplier_taxes_payment_idx on {{schema}}.supplier_taxes (payment_id);
create index supplier_taxes_bill_idx on {{schema}}.supplier_taxes (bill_id);
create index supplier_taxes_contact_idx on {{schema}}.supplier_taxes (contact_id);
create index supplier_taxes_paid_idx on {{schema}}.supplier_taxes (paid_id) where paid_id is not null;

create function {{schema}}.supplier_tax_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'paid_id', 'entry_id'];
begin
  if tg_op = 'DELETE' or old.status = 'void' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'Tax that was kept back is not changed. Cancel the payment to the supplier.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger supplier_taxes_fixed before update or delete on {{schema}}.supplier_taxes
  for each row execute function {{schema}}.supplier_tax_fixed();

-- It settles a part of the bill, like money.
alter table {{schema}}.bill_allocations add column tax_kept_id uuid references {{schema}}.supplier_taxes (id);
alter table {{schema}}.bill_allocations drop constraint bill_allocations_check;
alter table {{schema}}.bill_allocations add constraint bill_allocations_check
  check (num_nonnulls(payment_id, credit_id, note_id, tax_kept_id) = 1);
create index bill_allocations_tax_idx on {{schema}}.bill_allocations (tax_kept_id) where tax_kept_id is not null;

-- `p`: {name, authority, percent, counts_on, due_day, active, source}.
create function {{schema}}.save_kept_tax(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('kept_tax');
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514';
  end if;
  if coalesce((p ->> 'percent')::numeric, 0) <= 0 or (p ->> 'percent')::numeric >= 100 then
    raise exception 'The percent is between 0 and 100' using errcode = '23514', detail = 'percent';
  end if;
  if exists (select 1 from {{schema}}.kept_taxes where lower(trim(name)) = lower(trim(p ->> 'name')) and id <> p_id) then
    raise exception 'There is one with this name already.' using errcode = '23505', detail = 'name';
  end if;
  insert into {{schema}}.kept_taxes as k (id, name, authority, percent, counts_on, due_day, active, source)
  values (p_id, trim(p ->> 'name'), nullif(trim(coalesce(p ->> 'authority', '')), ''), (p ->> 'percent')::numeric,
    coalesce(p ->> 'counts_on', 'net'), (p ->> 'due_day')::int, coalesce((p ->> 'active')::boolean, true),
    nullif(trim(coalesce(p ->> 'source', '')), ''))
  on conflict (id) do update set name = excluded.name, authority = excluded.authority, percent = excluded.percent,
    counts_on = excluded.counts_on, due_day = excluded.due_day, active = excluded.active, source = excluded.source;
end;
$$;

create function {{schema}}.set_supplier_tax(p_contact_id uuid, p_tax_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('kept_tax');
  update {{schema}}.counterparties set kept_tax_id = p_tax_id where id = p_contact_id;
  if not found then
    raise exception 'Choose the supplier' using errcode = '23514';
  end if;
end;
$$;

-- Internal: what stays back when `p_minor` of a bill is settled.
create function {{schema}}.kept_part(p_tax {{schema}}.kept_taxes, b {{schema}}.bills, p_minor bigint, out on_minor bigint, out tax bigint)
language sql stable security definer set search_path = '' as $$
  select o.v, {{schema}}.divide_rounded(o.v * p_tax.percent, 100)::bigint
  from (select case when p_tax.counts_on = 'all' then p_minor
    else {{schema}}.divide_rounded(p_minor::numeric * (b.total_minor - b.tax_minor), b.total_minor)::bigint end as v) o;
$$;

-- Internal: the tax of one bill of a payment. It settles the bill like money, and is owed to the tax office from then on.
create function {{schema}}.keep_tax(p_payment_id uuid, p_bill_id uuid, p_tax_id uuid, p_on bigint, p_minor bigint, p_date date,
  p_rate numeric, p_divides boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b {{schema}}.bills;
  k {{schema}}.kept_taxes;
  v_id uuid := gen_random_uuid();
  v_value bigint;
  v_base bigint;
  v_entry uuid;
begin
  select * into b from {{schema}}.bills where id = p_bill_id for update;
  select * into k from {{schema}}.kept_taxes where id = p_tax_id;
  perform {{schema}}.check_payable(b, b.contact_id, p_minor, p_date);
  v_value := {{schema}}.part_value({{schema}}.open_bill_value(p_bill_id), p_minor, b.total_minor - b.paid_minor - b.credited_minor);
  v_base := {{schema}}.convert_minor(p_minor, b.currency, {{schema}}.main_currency(), p_rate, p_divides);
  insert into {{schema}}.supplier_taxes (id, payment_id, bill_id, contact_id, tax_id, name, authority, percent, kept_on, currency,
    on_minor, amount_minor, rate, rate_divides, base_minor, due_on)
  values (v_id, p_payment_id, p_bill_id, b.contact_id, k.id, k.name, k.authority, k.percent, p_date, b.currency, p_on, p_minor,
    p_rate, p_divides, v_base, case when k.due_day is not null then least(
      (date_trunc('month', p_date) + interval '1 month')::date + k.due_day - 1, (date_trunc('month', p_date) + interval '2 months')::date - 1) end);
  v_entry := {{schema}}.book(p_date, 'kept_tax', v_id, jsonb_build_array(
      jsonb_build_object('key', 'suppliers', 'currency', b.currency, 'debit', p_minor, 'rate', b.rate, 'divides', b.rate_divides,
        'base', v_value, 'contact', b.contact_id, 'document', b.id),
      jsonb_build_object('key', 'tax_kept_back', 'currency', b.currency, 'credit', p_minor, 'rate', p_rate, 'divides', p_divides,
        'base', v_base, 'contact', b.contact_id, 'document', v_id))
    || case when v_value = v_base then '[]' else jsonb_build_array(jsonb_build_object('key', 'exchange',
      case when v_value > v_base then 'credit' else 'debit' end, abs(v_value - v_base), 'only_billed', true)) end,
    left(k.name || ', bill ' || {{schema}}.bill_name(b), 500));
  update {{schema}}.supplier_taxes set entry_id = v_entry where id = v_id;
  insert into {{schema}}.bill_allocations (tax_kept_id, bill_id, allocated_on, amount_minor, base_minor)
  values (v_id, p_bill_id, p_date, p_minor, v_value);
  perform {{schema}}.spread_paid(v_entry, p_date, p_bill_id, p_minor, v_base);
  perform {{schema}}.settle_bill(p_bill_id, p_minor, 0);
end;
$$;

-- Internal: the rate of the currency of a bill on a day: the one that was typed when the money is in that currency.
create function {{schema}}.bill_rate(b {{schema}}.bills, p_currency text, p_date date, p_rate numeric, p_divides boolean,
  out rate numeric, out divides boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  select r.rate, r.divides into rate, divides
  from {{schema}}.rate_on(b.currency, p_date, case when b.currency = p_currency then p_rate end, p_divides) r;
exception when others then
  -- No rate was ever saved for it: the one of the bill.
  rate := b.rate;
  divides := b.rate_divides;
end;
$$;

-- Money to a supplier, with or without tax that stays back. `p`: {contact, amount, method, account, date, uses: [{bill,
-- amount}], tax, reference, rate, divides}. With a tax the amount of each bill is what gets settled: the money and the tax.
create function {{schema}}.pay_supplier_less_tax(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uses jsonb := coalesce(p -> 'uses', '[]');
  v_net jsonb := '[]';
  v_kept jsonb := '[]';
  v_date date := coalesce((p ->> 'date')::date, {{schema}}.business_today());
  v_rate numeric := (p ->> 'rate')::numeric;
  v_divides boolean := coalesce((p ->> 'divides')::boolean, false);
  k {{schema}}.kept_taxes;
  a {{schema}}.accounts;
  b {{schema}}.bills;
  u record;
  x record;
  v_new boolean := not exists (select 1 from {{schema}}.money_entries where id = p_id);
begin
  perform {{schema}}.require_office();
  if p ->> 'tax' is null then
    return {{schema}}.pay_supplier(p_id, (p ->> 'contact')::uuid, (p ->> 'amount')::bigint, p ->> 'method', (p ->> 'account')::uuid,
      v_date, v_uses, p ->> 'reference', v_rate, v_divides);
  end if;
  perform {{schema}}.require_feature('kept_tax');
  perform {{schema}}.hold_month(v_date);
  perform 1 from {{schema}}.bills o where o.id in
    (select (y ->> 'bill')::uuid from jsonb_array_elements(v_uses) y) order by o.id for update;
  select * into k from {{schema}}.kept_taxes where id = (p ->> 'tax')::uuid;
  if not found or not k.active then
    raise exception 'Choose the tax to keep back' using errcode = '23514';
  end if;
  if jsonb_array_length(v_uses) = 0 then
    raise exception 'Tax is kept back when a bill is paid. Choose the bill.' using errcode = '23514';
  end if;
  for u in select (y.u ->> 'bill')::uuid as bill, (y.u ->> 'amount')::bigint as amount
    from jsonb_array_elements(v_uses) with ordinality as y (u, n) order by y.n
  loop
    select * into b from {{schema}}.bills where id = u.bill;
    if v_new then
      perform {{schema}}.check_payable(b, (p ->> 'contact')::uuid, u.amount, v_date);
    end if;
    select * into x from {{schema}}.kept_part(k, b, u.amount);
    v_net := v_net || jsonb_build_object('bill', u.bill, 'amount', u.amount - x.tax);
    if x.tax > 0 then
      v_kept := v_kept || jsonb_build_object('bill', u.bill, 'on', x.on_minor, 'tax', x.tax);
    end if;
  end loop;
  perform {{schema}}.pay_supplier(p_id, (p ->> 'contact')::uuid, (p ->> 'amount')::bigint, p ->> 'method', (p ->> 'account')::uuid,
    v_date, v_net, p ->> 'reference', v_rate, v_divides);
  if not v_new then
    return p_id;
  end if;
  select * into a from {{schema}}.accounts where id = (p ->> 'account')::uuid;
  for u in select (y ->> 'bill')::uuid as bill, (y ->> 'on')::bigint as on_minor, (y ->> 'tax')::bigint as tax from jsonb_array_elements(v_kept) y loop
    select * into b from {{schema}}.bills where id = u.bill;
    select * into x from {{schema}}.bill_rate(b, a.currency, v_date, v_rate, v_divides);
    perform {{schema}}.keep_tax(p_id, u.bill, k.id, u.on_minor, u.tax, v_date, x.rate, x.divides);
  end loop;
  return p_id;
end;
$$;

-- A payment that is cancelled takes its tax back too, unless that was handed over already.
create function {{schema}}.kept_tax_goes_back()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  if new.status <> 'void' or old.status = 'void' then
    return null;
  end if;
  if exists (select 1 from {{schema}}.supplier_taxes where payment_id = new.id and status = 'posted' and paid_id is not null) then
    raise exception 'The tax of this payment was handed over already. Cancel that payment first.' using errcode = '23514', detail = 'tax_paid';
  end if;
  for t in
    select s.id, s.entry_id, a.id as allocation from {{schema}}.supplier_taxes s
    join {{schema}}.bill_allocations a on a.tax_kept_id = s.id and a.status = 'posted'
    where s.payment_id = new.id and s.status = 'posted' order by s.bill_id for update of s
  loop
    update {{schema}}.supplier_taxes set status = 'void' where id = t.id;
    perform {{schema}}.unsettle_bills(null, t.allocation, {{schema}}.book_reversal(t.entry_id, new.void_reason, null, 'reversal'));
  end loop;
  return null;
end;
$$;
create trigger kept_tax_goes_back after update of status on {{schema}}.supplier_payments
  for each row execute function {{schema}}.kept_tax_goes_back();

-- What was kept back is handed over to the tax office: whole lines, of one currency, in one payment.
create function {{schema}}.pay_kept_tax(p_id uuid, p_lines uuid[], p_account_id uuid, p_amount_minor bigint, p_date date,
  p_reference text default null, p_rate numeric default null, p_rate_divides boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array((select jsonb_agg(x order by x) from unnest(p_lines) x), p_account_id, p_amount_minor, p_date)::text);
  v_old {{schema}}.money_entries;
  a {{schema}}.accounts;
  s record;
  v_rate record;
  v_base bigint;
  v_lines jsonb;
begin
  perform {{schema}}.require_office();
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(p_date);
  perform 1 from {{schema}}.supplier_taxes t where t.id = any (p_lines) order by t.id for update;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  select count(*)::int as n, count(*) filter (where t.status <> 'posted' or t.paid_id is not null)::int as gone,
    count(distinct t.currency)::int as currencies, min(t.currency) as currency, sum(t.amount_minor)::bigint as total,
    sum(t.base_minor)::bigint as base, count(distinct t.name)::int as names, min(t.name) as name, max(t.kept_on) as last
  into s from {{schema}}.supplier_taxes t where t.id = any (p_lines);
  if s.n = 0 or s.n <> cardinality(p_lines) then
    raise exception 'Choose what to pay' using errcode = '23514';
  end if;
  if s.gone > 0 then
    raise exception 'Some of this was paid or cancelled in the meantime. Look at the list again.' using errcode = '23514', detail = 'changed';
  end if;
  if s.currencies > 1 then
    raise exception 'Pay each currency on its own.' using errcode = '23514';
  end if;
  if p_date < s.last then
    raise exception 'The payment is before the day the tax was kept back.' using errcode = '23514';
  end if;
  a := {{schema}}.open_account(p_account_id);
  -- In its own currency the amount is known.
  if p_amount_minor is null and a.currency = s.currency then
    p_amount_minor := s.total;
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if a.currency = s.currency and p_amount_minor <> s.total then
    raise exception 'The parts do not make the whole amount.' using errcode = '23514', detail = 'amount';
  end if;
  v_rate := {{schema}}.rate_on(a.currency, p_date, p_rate, p_rate_divides);
  v_base := {{schema}}.convert_minor(p_amount_minor, a.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides);
  insert into {{schema}}.money_entries (id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor,
    memo, reference, request)
  values (p_id, 'out', 'kept_tax', p_date, p_account_id, p_amount_minor, a.currency, v_rate.rate, v_rate.divides, v_base,
    case when s.names = 1 then s.name else 'Tax kept back from suppliers' end, nullif(trim(coalesce(p_reference, '')), ''), v_request);
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  values (p_id, 1, {{schema}}.account_for('tax_kept_back'), p_amount_minor, v_base);
  select jsonb_agg(jsonb_build_object('key', 'tax_kept_back', 'currency', t.currency, 'debit', t.amount_minor, 'rate', t.rate,
    'divides', t.rate_divides, 'base', t.base_minor, 'contact', t.contact_id, 'document', t.id) order by t.kept_on, t.id) into v_lines
  from {{schema}}.supplier_taxes t where t.id = any (p_lines);
  perform {{schema}}.book(p_date, 'money', p_id, v_lines
    || jsonb_build_object('account', a.id, 'currency', a.currency, 'credit', p_amount_minor, 'rate', v_rate.rate, 'divides', v_rate.divides, 'base', v_base)
    || case when s.base = v_base then '[]' else jsonb_build_array(jsonb_build_object('key', 'exchange',
      case when s.base > v_base then 'credit' else 'debit' end, abs(s.base - v_base))) end,
    (select memo from {{schema}}.money_entries where id = p_id));
  update {{schema}}.supplier_taxes set paid_id = p_id where id = any (p_lines);
  return p_id;
end;
$$;

-- Cancelled with cancel_money(), what it paid is open again.
create function {{schema}}.kept_tax_open_again()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.supplier_taxes set paid_id = null where paid_id = new.id;
  return null;
end;
$$;
create trigger kept_tax_open_again after update of status on {{schema}}.money_entries
  for each row when (new.for_kind = 'kept_tax' and new.status = 'void') execute function {{schema}}.kept_tax_open_again();

-- In a payment run the approved amount is what the supplier gets; the tax of each bill stands beside it.
alter table {{schema}}.payment_run_lines
  add column kept_tax_id uuid references {{schema}}.kept_taxes (id),
  add column kept_on_minor bigint not null default 0 check (kept_on_minor >= 0),
  add column kept_minor bigint not null default 0 check (kept_minor >= 0),
  add constraint payment_run_lines_kept_check check ((kept_minor = 0 or kept_tax_id is not null) and (kept_tax_id is null or bill_id is not null));

-- Internal: what each part of a run pays out and keeps back. `p_uses` as in prepare_payment_run(), with {tax} on a bill.
create function {{schema}}.run_uses(p_uses jsonb)
returns table (n bigint, bill_id uuid, payslip_id uuid, contact_id uuid, employee_id uuid, whole bigint, amount bigint,
  tax_id uuid, on_minor bigint, tax bigint)
language sql stable security definer set search_path = '' as $$
  select x.n, b.id, p.id, b.contact_id, p.employee_id, w.whole, w.whole - coalesce(k.tax, 0), t.id, coalesce(k.on_minor, 0), coalesce(k.tax, 0)
  from jsonb_array_elements(p_uses) with ordinality as x (u, n)
  left join {{schema}}.bills b on b.id = (x.u ->> 'bill')::uuid
  left join {{schema}}.payslips p on p.id = (x.u ->> 'payslip')::uuid
  cross join lateral (select case when b.id is null then p.net_minor else (x.u ->> 'amount')::bigint end as whole) w
  left join {{schema}}.kept_taxes t on t.id = (x.u ->> 'tax')::uuid and b.id is not null and t.active
  left join lateral {{schema}}.kept_part(t, b, w.whole) k on t.id is not null;
$$;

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
  if exists (select 1 from jsonb_array_elements(v_uses) x where x ->> 'tax' is not null) then
    perform {{schema}}.require_feature('kept_tax');
  end if;
  select coalesce(sum(x.amount), 0)::bigint, count(distinct coalesce(x.contact_id, x.employee_id))::int into v_total, v_people
  from {{schema}}.run_uses(v_uses) x;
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
    select x.bill, x.amount, x.tax, r.number as run
    from jsonb_to_recordset(p_uses) as x (bill uuid, amount bigint, tax uuid)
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
    if u.tax is not null and not exists (select 1 from {{schema}}.kept_taxes k where k.id = u.tax and k.active) then
      raise exception 'Choose the tax to keep back' using errcode = '23514';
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
      jsonb_agg(jsonb_build_object('bill', y.bill_id, 'payslip', y.payslip_id, 'amount', y.amount, 'tax', y.tax_id, 'on', y.on_minor,
        'kept', y.tax) order by y.n) as parts
    from {{schema}}.run_uses(p_uses) y group by y.contact_id, y.employee_id order by min(y.n)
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
    insert into {{schema}}.payment_run_lines (item_id, run_id, line_no, bill_id, payslip_id, amount_minor, kept_tax_id, kept_on_minor, kept_minor)
    select v_item, p_run.id, z.n, (z.v ->> 'bill')::uuid, (z.v ->> 'payslip')::uuid, (z.v ->> 'amount')::bigint, (z.v ->> 'tax')::uuid,
      (z.v ->> 'on')::bigint, (z.v ->> 'kept')::bigint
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
  v_kept jsonb;
  v_part numeric;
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
    v_kept := '[]';
    for l in select x.* from {{schema}}.payment_run_lines x where x.item_id = i.id order by x.line_no loop
      if v_left > 0 then
        v_uses := v_uses || jsonb_build_object('bill', l.bill_id, 'amount', least(v_left, l.amount_minor));
        -- Of a smaller payment only its part of the tax stays back.
        v_part := least(v_left, l.amount_minor)::numeric;
        if {{schema}}.divide_rounded(l.kept_minor * v_part, l.amount_minor) > 0 then
          v_kept := v_kept || jsonb_build_object('bill', l.bill_id, 'tax', l.kept_tax_id,
            'on', {{schema}}.divide_rounded(l.kept_on_minor * v_part, l.amount_minor)::bigint,
            'minor', {{schema}}.divide_rounded(l.kept_minor * v_part, l.amount_minor)::bigint);
        end if;
      end if;
      update {{schema}}.payment_run_lines set state = case when v_left > 0 then 'paid' else 'free' end where id = l.id;
      v_left := greatest(v_left - l.amount_minor, 0);
    end loop;
    -- Two people agreed to it already.
    perform set_config('corex.agreed', i.id::text, true);
    perform {{schema}}.pay_supplier(i.id, i.contact_id, coalesce(u.amount, i.amount_minor), a.type, a.id, p_date, v_uses,
      u.reference, p_rate, p_rate_divides);
    perform set_config('corex.agreed', '', true);
    if v_kept <> '[]' then
      v_rate := {{schema}}.rate_on(r.currency, p_date, p_rate, p_rate_divides);
      for l in select x.bill, x.tax, x."on" as on_minor, x.minor from jsonb_to_recordset(v_kept) as x (bill uuid, tax uuid, "on" bigint, minor bigint) loop
        perform {{schema}}.keep_tax(i.id, l.bill, l.tax, l.on_minor, l.minor, p_date, v_rate.rate, v_rate.divides);
      end loop;
    end if;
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

-- Budgets ----------------------------------------------------------------------------------------------------

-- What is planned for a category in a month, in the main currency.
create table {{schema}}.budget_amounts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  month date not null check (month = date_trunc('month', month)::date),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (account_id, month)
);
create index budget_amounts_month_idx on {{schema}}.budget_amounts (month);

-- `p_lines`: [{account, month, amount}]. A plan can be changed at any time; the activity log keeps what it was.
create function {{schema}}.save_budget(p_lines jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('budgets');
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 1200 then
    raise exception 'Enter an amount' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l left join {{schema}}.chart_accounts c on c.id = (l ->> 'account')::uuid
    where c.type is null or c.type not in ('income', 'cost')) then
    raise exception 'Choose a category' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l where coalesce((l ->> 'amount')::bigint, -1) < 0) then
    raise exception 'A plan is zero or more.' using errcode = '23514', detail = 'amount';
  end if;
  insert into {{schema}}.budget_amounts as b (account_id, month, amount_minor)
  select (l ->> 'account')::uuid, date_trunc('month', (l ->> 'month')::date)::date, (l ->> 'amount')::bigint
  from jsonb_array_elements(p_lines) l order by 1, 2
  on conflict (account_id, month) do update set amount_minor = excluded.amount_minor
    where b.amount_minor <> excluded.amount_minor;
end;
$$;

-- Fills the plan of a business year with the figures of the year before, more or less a percentage. Categories that
-- have a plan already stay as they are. Answers for how many it made one.
create function {{schema}}.fill_budget(p_year_start date, p_percent numeric default 0, p_basis text default 'billed')
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_from date := {{schema}}.year_start(p_year_start);
  v_count int;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('budgets');
  if v_from is null or coalesce(p_percent, 0) not between -90 and 900 then
    raise exception 'Choose the year' using errcode = '23514';
  end if;
  with was as (
    select l.account_id, date_trunc('month', l.entry_date)::date as month, sum(l.amount) as amount
    from {{schema}}.profit_lines((v_from - interval '1 year')::date, v_from - 1, p_basis) l group by 1, 2
  ),
  made as (
    insert into {{schema}}.budget_amounts (account_id, month, amount_minor)
    select w.account_id, (v_from + make_interval(months => n))::date,
      {{schema}}.divide_rounded(greatest(coalesce(x.amount, 0), 0) * (100 + coalesce(p_percent, 0)), 100)::bigint
    from (select account_id from was group by account_id having sum(amount) > 0) w
    cross join generate_series(0, 11) n
    left join was x on x.account_id = w.account_id and x.month = (v_from - interval '1 year' + make_interval(months => n))::date
    where not exists (select 1 from {{schema}}.budget_amounts b where b.account_id = w.account_id and b.amount_minor > 0
      and b.month between v_from and (v_from + interval '11 months')::date)
    on conflict (account_id, month) do update set amount_minor = excluded.amount_minor
    returning account_id
  )
  select count(distinct account_id) into v_count from made;
  return v_count;
end;
$$;

-- Planned beside real, for whole months.
create function {{schema}}.budget_compare(p_from date, p_to date, p_basis text)
returns table (account_id uuid, planned bigint, actual bigint)
language sql stable security invoker set search_path = '' as $$
  select account_id, coalesce(sum(x.planned), 0)::bigint, coalesce(sum(x.actual), 0)::bigint from (
    select b.account_id, b.amount_minor as planned, 0::bigint as actual from {{schema}}.budget_amounts b
    where b.month between date_trunc('month', p_from)::date and p_to
    union all
    select l.account_id, 0, l.amount from {{schema}}.profit_and_loss(p_from, p_to, p_basis) l
  ) x group by account_id having sum(x.planned) <> 0 or sum(x.actual) <> 0;
$$;

-- Month by month for one category.
create function {{schema}}.budget_months(p_account_id uuid, p_from date, p_basis text)
returns table (month date, planned bigint, actual bigint)
language sql stable security invoker set search_path = '' as $$
  select m::date, coalesce((select b.amount_minor from {{schema}}.budget_amounts b where b.account_id = p_account_id and b.month = m::date), 0),
    coalesce((select sum(l.amount) from {{schema}}.profit_lines(m::date, (m + interval '1 month')::date - 1, p_basis) l
      where l.account_id = p_account_id), 0)::bigint
  from generate_series(date_trunc('month', p_from), date_trunc('month', p_from) + interval '11 months', interval '1 month') m order by 1;
$$;

-- Costs that belong to several months --------------------------------------------------------------------------

-- A cost that was paid or billed at once and belongs to several months, such as a year of rent. It moves to "Paid in
-- advance", and each month takes its part.
create table {{schema}}.cost_spreads (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 160),
  source_kind text not null check (source_kind in ('money', 'bill')),
  source_id uuid not null,
  account_id uuid not null references {{schema}}.chart_accounts (id),
  contact_id uuid references {{schema}}.counterparties (id),
  -- In the main currency, as the cost stands in the books.
  amount_minor bigint not null check (amount_minor > 0),
  first_month date not null check (first_month = date_trunc('month', first_month)::date),
  months int not null check (months between 2 and 120),
  booked_on date not null,
  -- stopped: the rest became a cost at once. undone: as if it was never spread.
  state text not null default 'running' check (state in ('running', 'done', 'stopped', 'undone')),
  ended_on date,
  reason text check (length(reason) <= 500),
  request text not null,
  created_by uuid default auth.uid(),
  created_name text default {{schema}}.my_name(),
  created_at timestamptz not null default {{schema}}.clock(),
  check ((state in ('running', 'done')) = (reason is null))
);
create index cost_spreads_source_idx on {{schema}}.cost_spreads (source_id);
create index cost_spreads_state_idx on {{schema}}.cost_spreads (state);
create table {{schema}}.cost_spread_steps (
  id uuid primary key default gen_random_uuid(),
  spread_id uuid not null references {{schema}}.cost_spreads (id),
  n int not null,
  month date not null,
  amount_minor bigint not null check (amount_minor >= 0),
  state text not null default 'waiting' check (state in ('waiting', 'booked', 'dropped')),
  entry_id uuid references {{schema}}.journal_entries (id),
  unique (spread_id, n),
  check (state <> 'booked' or entry_id is not null or amount_minor = 0)
);
create index cost_spread_steps_waiting_idx on {{schema}}.cost_spread_steps (month) where state = 'waiting';

-- Internal: one side to the cost, the other to "Paid in advance". Only for reports that count what was billed: on
-- paid basis a cost counts when it is paid.
create function {{schema}}.book_spread(s {{schema}}.cost_spreads, p_date date, p_minor bigint, p_to_cost boolean, p_purpose text)
returns uuid language sql security definer set search_path = '' as $$
  select {{schema}}.book(p_date, 'spread', s.id, jsonb_build_array(
    jsonb_build_object('account', s.account_id, case when p_to_cost then 'debit' else 'credit' end, p_minor, 'contact', s.contact_id, 'only_billed', true),
    jsonb_build_object('key', 'prepaid', case when p_to_cost then 'credit' else 'debit' end, p_minor, 'document', s.id)), s.name, 'normal', p_purpose);
$$;

-- Internal: every month that has begun, once (FIN-22). A month that was closed in the meantime counts today.
create function {{schema}}.book_spread_steps(p_spread_id uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  s {{schema}}.cost_spreads;
  t record;
  v_today date := {{schema}}.business_today();
  v_day date;
  v_made int := 0;
begin
  for s in
    select x.* from {{schema}}.cost_spreads x where x.state = 'running' and (p_spread_id is null or x.id = p_spread_id)
      and exists (select 1 from {{schema}}.cost_spread_steps y where y.spread_id = x.id and y.state = 'waiting' and y.month <= v_today)
    order by x.id for update
  loop
    for t in select y.* from {{schema}}.cost_spread_steps y where y.spread_id = s.id and y.state = 'waiting' and y.month <= v_today order by y.n loop
      v_day := greatest(t.month, s.booked_on);
      if not {{schema}}.month_is_open(v_day) then
        v_day := v_today;
      end if;
      update {{schema}}.cost_spread_steps set state = 'booked',
        entry_id = case when t.amount_minor > 0 then {{schema}}.book_spread(s, v_day, t.amount_minor, true, 'month:' || t.n) end
      where id = t.id;
      v_made := v_made + 1;
    end loop;
    if not exists (select 1 from {{schema}}.cost_spread_steps y where y.spread_id = s.id and y.state = 'waiting') then
      update {{schema}}.cost_spreads set state = 'done' where id = s.id;
    end if;
  end loop;
  return v_made;
end;
$$;

-- The app asks when somebody opens the books, like for repeating bills.
create function {{schema}}.run_spreads()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_made int;
begin
  perform {{schema}}.require_office();
  -- Nobody made them: they come by themselves.
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
  v_made := {{schema}}.book_spread_steps();
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true), set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_made;
end;
$$;

-- The costs of an entry or bill that can be spread, and how much of each is not spread yet.
create function {{schema}}.spreadable(p_source_kind text, p_source_id uuid)
returns table (account_id uuid, name text, open_minor bigint)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, (sum(l.base_debit_minor - l.base_credit_minor) - coalesce((select sum(s.amount_minor) from {{schema}}.cost_spreads s
    where s.source_id = p_source_id and s.account_id = c.id and s.state <> 'undone'), 0))::bigint
  from {{schema}}.journal_entries e
  join {{schema}}.journal_lines l on l.entry_id = e.id
  join {{schema}}.chart_accounts c on c.id = l.account_id and c.type = 'cost' and coalesce(c.key, '') not in ('exchange', 'bank_fees', 'salaries', 'employer_social')
  where (select {{schema}}.can_read_books()) and ((e.source_kind = p_source_kind and e.source_id = p_source_id)
    or (p_source_kind = 'bill' and e.source_kind = 'supplier_note'
      and e.source_id in (select n.id from {{schema}}.supplier_notes n where n.bill_id = p_source_id)))
  group by c.id, c.name order by 3 desc, 2;
$$;

-- `p`: {source_kind, source_id, account, amount, first_month, months, name}.
create function {{schema}}.spread_cost(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(p::text);
  v_kind text := p ->> 'source_kind';
  v_source uuid := (p ->> 'source_id')::uuid;
  v_amount bigint := (p ->> 'amount')::bigint;
  v_months int := (p ->> 'months')::int;
  v_first date := date_trunc('month', (p ->> 'first_month')::date)::date;
  v_day date;
  v_contact uuid;
  v_open bigint;
  s {{schema}}.cost_spreads;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('spreading');
  -- The cost it comes from stays as it is until this is saved.
  if v_kind = 'money' then
    select e.entry_date, e.contact_id into v_day, v_contact from {{schema}}.money_entries e where e.id = v_source and e.status = 'posted' for share;
  elsif v_kind = 'bill' then
    select b.booked_on, b.contact_id into v_day, v_contact from {{schema}}.bills b where b.id = v_source and b.status not in ('draft', 'void') for share;
  end if;
  if v_day is null then
    raise exception 'Choose the cost to spread' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.spread:' || v_source));
  select * into s from {{schema}}.cost_spreads where id = p_id;
  if found then
    if s.request <> v_request then
      raise exception 'This was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if v_months is null or v_months not between 2 and 120 then
    raise exception 'Choose between 2 and 120 months' using errcode = '23514', detail = 'months';
  end if;
  if v_first is null then
    raise exception 'Choose the first month' using errcode = '23514', detail = 'first_month';
  end if;
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  select x.open_minor into v_open from {{schema}}.spreadable(v_kind, v_source) x where x.account_id = (p ->> 'account')::uuid;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'amount';
  end if;
  if v_amount > coalesce(v_open, 0) then
    raise exception 'This is more than what is left of this cost.' using errcode = '23514', detail = 'amount';
  end if;
  if not {{schema}}.month_is_open(v_day) then
    v_day := {{schema}}.business_today();
  end if;
  insert into {{schema}}.cost_spreads (id, name, source_kind, source_id, account_id, contact_id, amount_minor, first_month, months, booked_on, request)
  values (p_id, trim(p ->> 'name'), v_kind, v_source, (p ->> 'account')::uuid, v_contact, v_amount, v_first, v_months, v_day, v_request)
  returning * into s;
  insert into {{schema}}.cost_spread_steps (spread_id, n, month, amount_minor)
  select p_id, x.n, (v_first + make_interval(months => x.n::int - 1))::date, x.part
  from unnest({{schema}}.split_minor(v_amount, array_fill(1::numeric, array[v_months]))) with ordinality as x (part, n);
  perform {{schema}}.book_spread(s, v_day, v_amount, false, 'booking');
  perform {{schema}}.book_spread_steps(p_id);
  return p_id;
end;
$$;

-- Ends it before its last month: the rest becomes a cost today, or, when it was a mistake, everything goes back.
create function {{schema}}.end_spread(p_id uuid, p_reason text, p_undo boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s {{schema}}.cost_spreads;
  v_today date := {{schema}}.business_today();
  v_rest bigint;
  e record;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into s from {{schema}}.cost_spreads where id = p_id for update;
  if not found then
    raise exception 'Cost not found' using errcode = 'P0002';
  end if;
  if s.state not in ('running', 'done') or (s.state = 'done' and not p_undo) then
    raise exception 'This has ended already.' using errcode = '23514', detail = 'ended';
  end if;
  if p_undo then
    for e in select j.id from {{schema}}.journal_entries j where j.source_kind = 'spread' and j.source_id = p_id and j.kind = 'normal'
      order by j.entry_date, j.entry_no
    loop
      perform {{schema}}.book_reversal(e.id, trim(p_reason));
    end loop;
  else
    select coalesce(sum(amount_minor), 0) into v_rest from {{schema}}.cost_spread_steps where spread_id = p_id and state = 'waiting';
    if v_rest > 0 then
      perform {{schema}}.book_spread(s, v_today, v_rest, true, 'rest');
    end if;
  end if;
  update {{schema}}.cost_spread_steps set state = 'dropped' where spread_id = p_id and state = 'waiting';
  update {{schema}}.cost_spreads set state = case when p_undo then 'undone' else 'stopped' end, reason = left(trim(p_reason), 500),
    ended_on = v_today where id = p_id;
end;
$$;

-- A cost that is being spread cannot be taken away under it.
create function {{schema}}.spread_needs_its_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'void' and old.status <> 'void'
    and exists (select 1 from {{schema}}.cost_spreads s where s.source_id = new.id and s.state = 'running') then
    raise exception 'This cost is spread over several months. End that first.' using errcode = '23514', detail = 'spread';
  end if;
  return new;
end;
$$;
create trigger spread_needs_its_cost before update of status on {{schema}}.money_entries
  for each row execute function {{schema}}.spread_needs_its_cost();
create trigger spread_needs_its_cost before update of status on {{schema}}.bills
  for each row execute function {{schema}}.spread_needs_its_cost();

-- No month closes while its part of a cost is missing. The closing page books it first.
create function {{schema}}.spread_before_closing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.cost_spread_steps t where t.state = 'waiting' and t.month <= new.month) then
    raise exception 'A cost that is spread over several months is not booked for this month yet. Open this page again.'
      using errcode = '23514', detail = 'spread';
  end if;
  return new;
end;
$$;
create trigger spread_before_closing before update of state on {{schema}}.months
  for each row when (new.state = 'closed' and old.state <> 'closed') execute function {{schema}}.spread_before_closing();

-- The money of the next days (FIN-58) --------------------------------------------------------------------------

-- What nobody billed yet and somebody expects, in the main currency: a loan that comes, a machine to buy.
create table {{schema}}.expected_items (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 120),
  kind text not null check (kind in ('in', 'out')),
  day date not null,
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index expected_items_day_idx on {{schema}}.expected_items (day) where active;

create function {{schema}}.save_expected(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('forecast');
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Write down what it is for' using errcode = '23514', detail = 'name';
  end if;
  if (p ->> 'day')::date is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'day';
  end if;
  if coalesce((p ->> 'amount')::bigint, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'amount';
  end if;
  insert into {{schema}}.expected_items as x (id, name, kind, day, amount_minor, active)
  values (p_id, trim(p ->> 'name'), p ->> 'kind', (p ->> 'day')::date, (p ->> 'amount')::bigint, coalesce((p ->> 'active')::boolean, true))
  on conflict (id) do update set name = excluded.name, kind = excluded.kind, day = excluded.day, amount_minor = excluded.amount_minor,
    active = excluded.active;
end;
$$;

create function {{schema}}.save_forecast_settings(p_low bigint, p_late_days int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('forecast');
  update {{schema}}.business set low_money_minor = coalesce(p_low, 0), late_days = p_late_days where id;
end;
$$;

-- Internal: an amount at the latest rate, in the main currency. Without any rate it is what the books say.
create function {{schema}}.worth_today(p_minor bigint, p_currency text, p_else bigint)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
begin
  if p_currency = {{schema}}.main_currency() then
    return p_minor;
  end if;
  select l.rate, l.divides into r from {{schema}}.latest_rates() l where l.currency = p_currency;
  if not found then
    return p_else;
  end if;
  return sign(p_minor) * {{schema}}.convert_minor(abs(p_minor), p_currency, {{schema}}.main_currency(), r.rate, r.divides);
end;
$$;

-- Internal: what one repeating invoice or bill comes to. One that cannot be made any more counts nothing.
create function {{schema}}.repeating_worth(r {{schema}}.repeating)
returns bigint language plpgsql stable security definer set search_path = '' as $$
begin
  return (select {{schema}}.worth_today(coalesce(sum(l.amount_minor + l.tax_minor), 0)::bigint, r.currency, 0)
    from {{schema}}.price_lines(r.lines, greatest(r.next_on, {{schema}}.business_today()), r.tax_included, r.kind = 'bill') l);
exception when others then
  return 0;
end;
$$;

-- Internal: all money that is expected up to a day, each amount once. Below zero goes out. `counted` is false for late
-- invoices when nobody said when they are expected. `due` is the day on the paper.
create function {{schema}}.expected_money(p_to date)
returns table (day date, due date, kind text, source_id uuid, name text, amount bigint, counted boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.business_today();
  v_late int := (select b.late_days from {{schema}}.business b);
  v_last {{schema}}.payroll_runs;
begin
  -- Invoices that were sent.
  return query
  select case when d.due >= v_today then d.due else v_today + coalesce(v_late, 0) end, d.due, 'invoice'::text, d.id, d.name,
    d.worth, d.due >= v_today or v_late is not null
  from (select o.id, coalesce(o.due_date, o.issue_date) as due,
      concat_ws(', ', (select {{schema}}.invoice_number(i) from {{schema}}.sales_invoices i where i.id = o.id), c.name) as name,
      {{schema}}.worth_today(o.open_minor::bigint, o.currency, o.open_base) as worth
    from {{schema}}.open_invoices o left join {{schema}}.counterparties c on c.id = o.contact_id) d;
  -- Bills. What is late has to be paid now.
  return query
  select greatest(coalesce(o.due_date, o.bill_date), v_today), coalesce(o.due_date, o.bill_date), 'bill'::text, o.id,
    concat_ws(', ', (select {{schema}}.bill_name(b) from {{schema}}.bills b where b.id = o.id), c.name),
    -{{schema}}.worth_today(o.open_minor::bigint, o.currency, o.open_base), true
  from {{schema}}.open_bills o left join {{schema}}.counterparties c on c.id = o.contact_id;
  -- What will be made again and again: only what is not made yet.
  return query
  select greatest(w.made + coalesce(r.pay_days, 0), v_today), w.made + coalesce(r.pay_days, 0),
    case r.kind when 'invoice' then 'repeating_invoice' else 'repeating_bill' end, r.id, c.name,
    case r.kind when 'invoice' then t.worth else -t.worth end, true
  from {{schema}}.repeating r join {{schema}}.counterparties c on c.id = r.contact_id
  cross join lateral (select {{schema}}.period_day(r.starts_on, r.every, r.every_count, n) as made
    from generate_series(r.next_n, r.next_n + 60) n) w
  cross join lateral (select {{schema}}.repeating_worth(r) as worth offset 0) t
  where r.state = 'running' and r.problem is null and (r.ends_on is null or w.made <= r.ends_on)
    and w.made + coalesce(r.pay_days, 0) <= p_to;
  -- Salaries that are approved, and what was kept back from them.
  return query
  select greatest(x.at, v_today), x.at, case d.kind when 'net' then 'salaries' else 'payroll_due' end, r.id,
    case d.kind when 'net' then null else d.name end || ', ' || to_char(r.period_month, 'YYYY-MM'),
    -{{schema}}.worth_today(d.amount_minor - d.paid_minor, d.currency, d.base_minor - d.paid_base), true
  from {{schema}}.payroll_dues d join {{schema}}.payroll_runs r on r.id = d.run_id
  cross join lateral (select case d.kind when 'net' then (r.period_month + interval '1 month')::date - 1
    else coalesce(d.due_on, (r.period_month + interval '2 months')::date - 1) end as at) x
  where d.status = 'open' and d.paid_minor <> d.amount_minor;
  -- The next months cost what the last one did.
  select r.* into v_last from {{schema}}.payroll_runs r where r.status in ('approved', 'paid') order by r.period_month desc limit 1;
  if found and v_last.period_month >= (date_trunc('month', v_today) - interval '3 months')::date and {{schema}}.feature_on('payroll') then
    return query
    select greatest(x.at, v_today), x.at, case d.kind when 'net' then 'salaries_next' else 'payroll_due_next' end, null::uuid,
      case d.kind when 'net' then null else d.name end || ', ' || to_char(m, 'YYYY-MM'),
      -{{schema}}.worth_today(d.minor, d.currency, d.base), true
    from generate_series(greatest(v_last.period_month + interval '1 month', date_trunc('month', v_today) - interval '1 month'),
      date_trunc('month', p_to), interval '1 month') m
    cross join lateral (
      select y.kind, y.name, y.currency, y.amount_minor as minor, y.base_minor as base, y.due_on
      from {{schema}}.payroll_dues y where y.run_id = v_last.id and y.status = 'open' and y.amount_minor > 0
      union all
      select 'net', null, s.currency, sum(s.net_minor)::bigint, 0, null from {{schema}}.payslips s
      where s.payroll_run_id = v_last.id and v_last.booked_on is null group by s.currency
    ) d
    cross join lateral (select case d.kind when 'net' then (m + interval '1 month')::date - 1
      else coalesce((d.due_on + age(m, v_last.period_month))::date, (m + interval '2 months')::date - 1) end as at) x
    where x.at <= p_to;
  end if;
  -- Sales tax: returns that are not paid, and what the next one holds so far.
  return query
  select greatest(x.at, v_today), x.at, 'tax'::text, r.id, to_char(r.from_date, 'YYYY-MM') || ' - ' || to_char(r.to_date, 'YYYY-MM'),
    -{{schema}}.worth_today(r.due_minor - r.settled_minor, r.currency, 0), true
  from {{schema}}.tax_returns r cross join {{schema}}.tax_setup s
  cross join lateral (select r.to_date + coalesce(s.due_days, 30) as at) x
  where r.status = 'filed' and r.due_minor > r.settled_minor;
  return query
  select greatest(x.at, v_today), x.at, 'tax_next'::text, null::uuid, to_char(n.from_date, 'YYYY-MM') || ' - ' || to_char(n.to_date, 'YYYY-MM'), -f.tax, true
  from {{schema}}.tax_setup s cross join {{schema}}.next_tax_period() n
  cross join lateral (select n.to_date + coalesce(s.due_days, 30) as at) x
  cross join lateral (select coalesce(sum(case t.side when 'sold' then t.tax_minor else -t.tax_minor end), 0)::bigint as tax
    from {{schema}}.tax_figures(null, least(n.to_date, v_today), true) t) f
  where f.tax > 0;
  -- Tax kept back from suppliers.
  return query
  select greatest(x.at, v_today), x.at, 'kept_tax'::text, null::uuid, t.name || ', ' || to_char(t.kept_on, 'YYYY-MM'),
    -sum({{schema}}.worth_today(t.amount_minor, t.currency, t.base_minor))::bigint, true
  from {{schema}}.supplier_taxes t
  cross join lateral (select coalesce(t.due_on, (date_trunc('month', t.kept_on) + interval '2 months')::date - 1) as at) x
  where t.status = 'posted' and t.paid_id is null group by x.at, t.name, to_char(t.kept_on, 'YYYY-MM');
  -- What somebody wrote down. After its day it has happened or not, and is not counted any more.
  return query
  select e.day, e.day, case e.kind when 'in' then 'expected_in' else 'expected_out' end, e.id, e.name,
    case e.kind when 'in' then e.amount_minor else -e.amount_minor end, true
  from {{schema}}.expected_items e where e.active and e.day >= v_today;
end;
$$;

-- Money of today, day by day up to 90 days, and the first day it is below the amount in the settings.
create function {{schema}}.cash_forecast(p_days int)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.business_today();
  v_to date := {{schema}}.business_today() + least(greatest(coalesce(p_days, 30), 1), 366);
  v_start bigint;
  v_limit bigint := (select b.low_money_minor from {{schema}}.business b);
  v jsonb;
begin
  if not {{schema}}.can_read_books() then
    raise exception 'You cannot see this.' using errcode = '42501';
  end if;
  perform {{schema}}.require_feature('forecast');
  select coalesce(sum({{schema}}.worth_today(m.minor, m.currency, m.base)), 0) into v_start from (
    select l.currency, sum(l.debit_minor - l.credit_minor)::bigint as minor, sum(l.base_debit_minor - l.base_credit_minor)::bigint as base
    from {{schema}}.accounts a join {{schema}}.journal_lines l on l.account_id = a.id
    where a.type in ('cash', 'bank', 'mobile_money') and l.entry_date <= v_today group by l.currency) m;
  with items as materialized (select * from {{schema}}.expected_money(v_to)),
  days as (
    select i.day, coalesce(sum(i.amount) filter (where i.amount > 0), 0)::bigint as money_in,
      coalesce(-sum(i.amount) filter (where i.amount < 0), 0)::bigint as money_out
    from items i where i.counted and i.day <= v_to group by i.day
  ),
  line as (
    select d.day, d.money_in, d.money_out, v_start + (sum(d.money_in - d.money_out) over (order by d.day))::bigint as after from days d
  )
  select jsonb_build_object('today', v_today, 'to', v_to, 'start', v_start, 'limit', v_limit,
    'end', coalesce((select l.after from line l order by l.day desc limit 1), v_start),
    'days', coalesce((select jsonb_agg(jsonb_build_object('day', l.day, 'in', l.money_in, 'out', l.money_out, 'after', l.after) order by l.day) from line l), '[]'),
    'low', case when v_start < v_limit then jsonb_build_object('day', v_today, 'after', v_start) else
      (select jsonb_build_object('day', l.day, 'after', l.after) from line l where l.after < v_limit order by l.day limit 1) end,
    'lowest', (select jsonb_build_object('day', x.day, 'after', x.after) from (
      select l.day, l.after from line l union all select v_today, v_start) x order by x.after, x.day limit 1),
    'kinds', coalesce((select jsonb_agg(jsonb_build_object('kind', k.kind, 'count', k.n, 'amount', k.amount) order by abs(k.amount) desc)
      from (select i.kind, count(*) as n, sum(i.amount)::bigint as amount from items i where i.counted and i.day <= v_to group by i.kind) k), '[]'),
    'late', (select jsonb_build_object('count', count(*), 'amount', coalesce(sum(i.amount), 0)) from items i where not i.counted)
  ) into v;
  return v;
end;
$$;

-- What is behind it, a page at a time.
create function {{schema}}.forecast_items(p_days int, p_skip int default 0, p_limit int default 10, p_late boolean default false)
returns table (day date, due date, kind text, source_id uuid, name text, amount bigint, total bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not {{schema}}.can_read_books() then
    raise exception 'You cannot see this.' using errcode = '42501';
  end if;
  perform {{schema}}.require_feature('forecast');
  return query
  select i.day, i.due, i.kind, i.source_id, i.name, i.amount, count(*) over ()
  from {{schema}}.expected_money({{schema}}.business_today() + least(greatest(coalesce(p_days, 30), 1), 366)) i
  where i.counted <> p_late and (p_late or i.day <= {{schema}}.business_today() + least(greatest(coalesce(p_days, 30), 1), 366))
  order by i.day, i.amount, i.kind, i.name, i.source_id offset greatest(p_skip, 0) limit least(greatest(p_limit, 1), 1000);
end;
$$;

-- The signs in the menu, the parts, the history and the reports -------------------------------------------------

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
  if not p_on and p_id = 'approvals' and exists (select 1 from {{schema}}.expense_requests where state = 'waiting') then
    raise exception 'An expense still waits for an answer. Answer it first.' using errcode = '23514';
  end if;
  if not p_on and p_id = 'kept_tax' and exists (select 1 from {{schema}}.supplier_taxes where status = 'posted' and paid_id is null) then
    raise exception 'Tax was kept back from suppliers and not handed over yet. Pay it first.' using errcode = '23514';
  end if;
  if not p_on and p_id = 'spreading' and exists (select 1 from {{schema}}.cost_spreads where state = 'running') then
    raise exception 'A cost is still being spread. End it first.' using errcode = '23514';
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
      'bank_reports', 'bank_matches', 'bank_rules', 'bank_starts', 'day_totals', 'files', 'categories', 'expense_requests', 'cost_spreads',
      'chart_accounts', 'exchange_rates') then 'money'
    when p_table in ('sales_invoices', 'credit_notes', 'quotes', 'sales_payments', 'refunds', 'items', 'document_links',
      'messages') then 'sales'
    when p_table in ('bills', 'supplier_notes', 'supplier_payments', 'supplier_refunds', 'payment_runs', 'payee_details', 'supplier_taxes') then 'bills'
    when p_table in ('counterparties', 'repeating') then 'contacts'
    when p_table in ('tax_returns', 'tax_payments', 'taxes', 'tax_rates', 'tax_setup', 'tax_due_rules', 'tax_office_marks', 'kept_taxes') then 'taxes'
    when p_table in ('employees', 'employee_components', 'pay_components', 'payroll_runs', 'pay_rules', 'pay_rule_versions',
      'pay_rule_exceptions', 'pay_openings', 'pay_changes', 'staff_loans') then 'payroll'
    when p_table in ('months', 'business_years', 'month_requests', 'month_openings') then 'closing'
    when p_table in ('budget_amounts', 'expected_items') then 'plans'
    when p_table = 'exports' then 'files'
    when p_table in ('settings', 'business', 'memberships', 'staff_rights', 'readers', 'package', 'features',
      'document_look', 'pay_details', 'reminder_steps', 'device_rules', 'devices', 'day_shops', 'day_accounts',
      'currencies', 'connections', 'payment_connections', 'payment_formats') then 'settings'
  end;
$$;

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

-- The forms that pay show what stays back before anything is saved.
create or replace view {{schema}}.open_bills with (security_invoker = true) as
select b.id, b.number, b.contact_id, b.currency, b.bill_date, b.due_date,
  b.total_minor - b.paid_minor - b.credited_minor as open_minor,
  b.base_minor - coalesce((select sum(a.base_minor) from {{schema}}.bill_allocations a
    where a.bill_id = b.id and a.status = 'posted'), 0)::bigint as open_base,
  b.total_minor, b.tax_minor
from {{schema}}.bills b
where b.status in ('booked', 'partially_paid');
create or replace view {{schema}}.payable_bills with (security_invoker = true) as
select b.id, b.contact_id, c.name as contact, b.number, b.bill_date, b.due_date, b.booked_on, b.currency,
  b.total_minor - b.paid_minor - b.credited_minor as open_minor,
  exists (select 1 from {{schema}}.payee_details d where d.contact_id = b.contact_id and d.state = 'confirmed') as has_details,
  exists (select 1 from {{schema}}.payee_details d where d.contact_id = b.contact_id and d.state = 'waiting') as details_wait,
  b.total_minor, b.tax_minor, c.kept_tax_id
from {{schema}}.bills b join {{schema}}.counterparties c on c.id = b.contact_id
where b.status in ('booked', 'partially_paid') and b.total_minor > b.paid_minor + b.credited_minor
  and not exists (select 1 from {{schema}}.payment_run_lines l where l.bill_id = b.id and l.state = 'held');

-- What was kept back from suppliers, by month and kind: one line for each list of the tax office.
create view {{schema}}.kept_tax_months with (security_invoker = true) as
select t.tax_id, t.currency, date_trunc('month', t.kept_on)::date as month, k.name, k.authority, count(*)::int as lines,
  sum(t.amount_minor)::bigint as amount_minor, sum(t.base_minor)::bigint as base_minor,
  coalesce(sum(t.amount_minor) filter (where t.paid_id is null), 0)::bigint as open_minor,
  min(t.due_on) filter (where t.paid_id is null) as due_on
from {{schema}}.supplier_taxes t join {{schema}}.kept_taxes k on k.id = t.tax_id
where t.status = 'posted'
group by t.tax_id, t.currency, date_trunc('month', t.kept_on), k.name, k.authority;
revoke all on {{schema}}.kept_tax_months from anon, authenticated;
grant select on {{schema}}.kept_tax_months to authenticated, service_role;

-- Reports ---------------------------------------------------------------------------------------------------

drop function {{schema}}.basis_difference(date, date);
create function {{schema}}.basis_difference(p_from date, p_to date)
returns table (
  billed bigint, paid bigint, invoices_billed bigint, invoices_paid bigint, bills_billed bigint, bills_paid bigint,
  rates bigint, salaries_billed bigint, salaries_paid bigint, spread bigint
)
language sql stable security invoker set search_path = '' as $$
  with only_billed as (
    select case when e.source_kind in ('sales_invoice', 'credit_note') then 'invoice'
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
    coalesce((select -o.amount from only_billed o where o.what = 'spread'), 0);
$$;

-- Access ----------------------------------------------------------------------------------------------------

-- Everybody sees what they asked for; the office and a reader see all of it. An advance to somebody of the staff is
-- seen by those who see the payslips.
create policy expense_requests_read on {{schema}}.expense_requests for select to authenticated
  using ((asked_by = (select auth.uid()) and (select {{schema}}.is_member()))
    or (kind <> 'loan' and (select {{schema}}.can_read_books())) or (kind = 'loan' and (select {{schema}}.may_read_pay())));

drop policy audit_events_reader_read on {{schema}}.audit_events;
create policy audit_events_reader_read on {{schema}}.audit_events for select to authenticated
  using ((select {{schema}}.is_reader())
    and table_name not in ('devices', 'device_entries', 'document_links', 'connections', 'payment_connections')
    and ((table_name not in ('employees', 'employee_components', 'payslips', 'payslip_lines', 'pay_rule_exceptions', 'pay_openings',
          'pay_changes', 'staff_loans')
        and (table_name <> 'payee_details' or coalesce(after, before) ->> 'employee_id' is null)
        and (table_name <> 'expense_requests' or coalesce(after, before) ->> 'kind' <> 'loan'))
      or (select {{schema}}.may_read_pay())));

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['expense_requests', 'kept_taxes', 'supplier_taxes', 'budget_amounts', 'cost_spreads', 'cost_spread_steps', 'expected_items'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    if t <> 'expense_requests' then
      execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
    end if;
  end loop;
  foreach t in array array['kept_taxes', 'budget_amounts', 'cost_spreads', 'cost_spread_steps', 'expected_items'] loop
    execute format('create trigger %I before delete on {{schema}}.%I for each row execute function {{schema}}.never_delete()', t || '_kept', t);
  end loop;
  foreach f in array array['set_expense_limit(bigint)', 'spend(uuid, jsonb)', 'approve_expense(uuid, boolean)', 'decline_expense(uuid, text)',
    'save_kept_tax(uuid, jsonb)', 'set_supplier_tax(uuid, uuid)',
    'pay_kept_tax(uuid, uuid[], uuid, bigint, date, text, numeric, boolean)', 'save_budget(jsonb)', 'fill_budget(date, numeric, text)',
    'budget_compare(date, date, text)', 'budget_months(uuid, date, text)', 'run_spreads()', 'spreadable(text, uuid)',
    'spread_cost(uuid, jsonb)', 'end_spread(uuid, text, boolean)', 'save_expected(uuid, jsonb)', 'save_forecast_settings(bigint, int)',
    'cash_forecast(int)', 'forecast_items(int, int, int, boolean)', 'basis_difference(date, date)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
