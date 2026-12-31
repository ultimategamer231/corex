-- What the audit of release 3 found: a false exchange rate that was saved first, a transfer that costs more than one
-- person may spend, and the exchange difference of a loan in the wrong part of the cash flow. FIN-52, FIN-82.

-- Exchange rates that were ever saved --------------------------------------------------------------------------------
-- Somebody could replace or remove the right rate, spend at a false one, and nobody was asked. For the limit every rate
-- counts that was saved in the last 30 days, and the last one from before. Only the Owner or an Admin makes one forgotten,
-- by putting a mistake right.
create table {{schema}}.rates_seen (
  id bigint generated always as identity primary key,
  date date not null,
  from_currency text not null references {{schema}}.currencies (code),
  to_currency text not null references {{schema}}.currencies (code),
  rate numeric(20, 10) not null,
  seen_at timestamptz not null default {{schema}}.clock(),
  seen_by uuid default auth.uid(),
  unique (date, from_currency, to_currency, rate)
);
alter table {{schema}}.rates_seen enable row level security;
revoke all on {{schema}}.rates_seen from public, anon, authenticated;
insert into {{schema}}.rates_seen (date, from_currency, to_currency, rate, seen_at, seen_by)
select date, from_currency, to_currency, rate, least(created_at, date::timestamptz), null from {{schema}}.exchange_rates;

create function {{schema}}.remember_rate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_who uuid := (select auth.uid());
begin
  if tg_op <> 'INSERT' and (v_who is null or {{schema}}.has_role(array['owner', 'admin'])) then
    delete from {{schema}}.rates_seen where date = old.date and from_currency = old.from_currency and to_currency = old.to_currency;
  end if;
  if tg_op <> 'DELETE' then
    insert into {{schema}}.rates_seen (date, from_currency, to_currency, rate, seen_at)
    values (new.date, new.from_currency, new.to_currency, new.rate,
      case when v_who is null then new.date::timestamptz else {{schema}}.clock() end)
    on conflict (date, from_currency, to_currency, rate) do nothing;
  end if;
  return null;
end;
$$;
create trigger remember_rate after insert or update or delete on {{schema}}.exchange_rates
  for each row execute function {{schema}}.remember_rate();

-- Internal: the least and the most an amount is worth with those rates, in the main currency.
create function {{schema}}.worth_between(p_minor bigint, p_currency text, p_day date, out low bigint, out high bigint)
language sql stable security definer set search_path = '' as $$
  with seen as (
    select r.date, r.rate, r.from_currency = b.main as divides, r.seen_at from {{schema}}.rates_seen r
    cross join (select {{schema}}.main_currency() as main) b
    where r.date <= greatest(p_day, {{schema}}.business_today())
      and ((r.from_currency = p_currency and r.to_currency = b.main) or (r.from_currency = b.main and r.to_currency = p_currency))
  )
  select min(w.worth), max(w.worth) from (
    select p_minor as worth where p_currency = {{schema}}.main_currency()
    union all
    select {{schema}}.convert_minor(p_minor, p_currency, {{schema}}.main_currency(), s.rate, s.divides) from seen s
    where s.date >= coalesce((select max(x.date) from seen x where x.date <= p_day and x.seen_at < {{schema}}.clock() - interval '30 days'), s.date)
  ) w;
$$;

create or replace function {{schema}}.expense_worth(e {{schema}}.money_entries)
returns bigint language sql stable security definer set search_path = '' as $$
  select greatest(e.base_minor, (select w.high from {{schema}}.worth_between(e.amount_minor, e.currency, e.entry_date) w));
$$;

-- What goes out for tax and salaries needs no second person, because it settles a debt. At a false rate much more could go out
-- than the debt. More than a tenth above it, and by more than the limit, is refused. The Owner can put a wrong saved rate right.
create function {{schema}}.false_rate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limit bigint;
  v_worth bigint;
begin
  select expense_limit_minor into v_limit from {{schema}}.business;
  if v_limit is null or (select auth.uid()) is null or not {{schema}}.feature_on('approvals') then
    return null;
  end if;
  v_worth := {{schema}}.expense_worth(new);
  if v_worth - new.base_minor > v_limit and v_worth > new.base_minor * 1.1 then
    raise exception 'At the exchange rates that were saved, this is much more than what is owed. Check the rate, or ask the Owner to correct it.'
      using errcode = '23514', detail = 'false_rate';
  end if;
  return null;
end;
$$;
create trigger false_rate after insert on {{schema}}.money_entries
  for each row when (new.kind = 'out' and new.for_kind in ('payroll', 'payroll_due', 'tax', 'kept_tax')) execute function {{schema}}.false_rate();

-- An expense in parts is one expense. Payments to two suppliers are not, although both stand on "Suppliers we owe":
-- they count together only when the supplier, the lender or the customer is the same.
create or replace function {{schema}}.same_expense(e {{schema}}.money_entries)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum({{schema}}.expense_worth(o)), 0)::bigint from {{schema}}.money_entries o
  where o.id <> e.id and o.status = 'posted' and o.kind = 'out' and o.for_kind in ('direct', 'supplier_payment', 'staff_loan', 'refund', 'loan_payment')
    and (o.entry_date = e.entry_date or {{schema}}.business_day(o.created_at) = {{schema}}.business_day(e.created_at))
    and (o.contact_id = e.contact_id or (o.created_by = e.created_by and e.for_kind in ('direct', 'staff_loan') and o.for_kind in ('direct', 'staff_loan')
      and exists (select 1 from {{schema}}.money_entry_parts x join {{schema}}.money_entry_parts y on y.account_id = x.account_id
        where x.entry_id = o.id and y.entry_id = e.id)))
    and not exists (select 1 from {{schema}}.expense_requests q where q.id = o.id and q.state = 'approved')
    and not exists (select 1 from {{schema}}.payment_run_items i where i.id = o.id);
$$;

-- A transfer that costs more than the limit --------------------------------------------------------------------------
-- The fee is a cost, and what is worth less when it arrives is gone as well. Both waited for nobody.
create function {{schema}}.transfer_cost(e {{schema}}.money_entries)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(greatest(e.fee_base_minor, (select w.high from {{schema}}.worth_between(e.fee_minor, e.currency, e.entry_date) w)), 0)
    + case when e.currency = e.to_currency then 0 else coalesce(greatest(
        (select w.high from {{schema}}.worth_between(e.amount_minor, e.currency, e.entry_date) w)
          - (select w.low from {{schema}}.worth_between(e.to_amount_minor, e.to_currency, e.entry_date) w), 0), 0) end;
$$;

create function {{schema}}.dear_transfer()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limit bigint;
  v_cost bigint;
begin
  select expense_limit_minor into v_limit from {{schema}}.business;
  if v_limit is null or (select auth.uid()) is null or not {{schema}}.feature_on('approvals')
    or current_setting('corex.agreed', true) = new.id::text then
    return null;
  end if;
  perform {{schema}}.hold_expenses();
  v_cost := {{schema}}.transfer_cost(new);
  -- In parts on one day it is the same transfer.
  if v_cost > 0 then
    select v_cost + coalesce(sum({{schema}}.transfer_cost(o)), 0) into v_cost from {{schema}}.money_entries o
    where o.kind = 'transfer' and o.status = 'posted' and o.id <> new.id and o.created_by = new.created_by
      and (o.entry_date = new.entry_date or {{schema}}.business_day(o.created_at) = {{schema}}.business_day(new.created_at))
      and not exists (select 1 from {{schema}}.expense_requests q where q.id = o.id and q.state = 'approved');
  end if;
  if v_cost > v_limit then
    raise exception 'This transfer costs more than one person may spend alone. Somebody else has to agree.'
      using errcode = '23514', detail = 'needs_approval';
  end if;
  return null;
end;
$$;
create trigger dear_transfer after insert on {{schema}}.money_entries
  for each row when (new.kind = 'transfer') execute function {{schema}}.dear_transfer();

alter table {{schema}}.expense_requests drop constraint expense_requests_kind_check;
alter table {{schema}}.expense_requests add constraint expense_requests_kind_check
  check (kind in ('money', 'supplier', 'loan', 'refund', 'loan_payment', 'transfer'));
alter function {{schema}}.do_spend(uuid, jsonb) rename to do_spend_before;
create function {{schema}}.do_spend(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p ->> 'what' is distinct from 'transfer' then
    perform {{schema}}.do_spend_before(p_id, p);
  elsif p ->> 'replaces' is not null then
    perform {{schema}}.correct_money((p ->> 'replaces')::uuid, p ->> 'reason', p || jsonb_build_object('id', p_id, 'kind', 'transfer'));
  else
    perform {{schema}}.move_money(p_id, (p ->> 'date')::date, (p ->> 'account')::uuid, (p ->> 'to_account')::uuid,
      (p ->> 'amount')::bigint, p ->> 'memo', (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false),
      (p ->> 'to_amount')::bigint, (p ->> 'fee')::bigint);
  end if;
end;
$$;

-- Cash flow ----------------------------------------------------------------------------------------------------------
-- The difference in the exchange rate stands where the money does it belongs to: with a loan under loans, not under the
-- daily business.
create or replace function {{schema}}.cash_lines(p_from date, p_to date)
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
      else coalesce(k.cash_flow, c.cash_flow) end,
    coalesce(k.account_id, l.account_id), l.contact_id, l.base_credit_minor - l.base_debit_minor
  from moved v
  join {{schema}}.journal_entries e on e.id = v.entry_id
  left join {{schema}}.journal_entries o on o.id = e.corrects_id
  join {{schema}}.journal_lines l on l.entry_id = v.entry_id
  join {{schema}}.chart_accounts c on c.id = l.account_id and c.section <> 'money'
  left join lateral (
    select x.account_id, a.cash_flow from {{schema}}.journal_lines x
    join {{schema}}.chart_accounts a on a.id = x.account_id and a.section <> 'money' and a.key is distinct from 'exchange'
    where x.entry_id = l.entry_id
    order by (a.key is not distinct from 'loans') desc, x.base_debit_minor + x.base_credit_minor desc, x.line_no limit 1
  ) k on c.key = 'exchange' and e.source_kind <> 'value'
  where l.base_debit_minor <> l.base_credit_minor
  union all
  select p.entry_id, p.entry_date, k.part, k.account_id, p.contact_id, (p.base_debit_minor - p.base_credit_minor) * k.sign
  from moved v
  join {{schema}}.paid_lines p on p.entry_id = v.entry_id and p.base_debit_minor <> p.base_credit_minor
  join {{schema}}.chart_accounts c on c.id = p.account_id and c.section = 'keep'
  cross join lateral (values ('keep', p.account_id, -1),
    ('daily', (select s.id from {{schema}}.chart_accounts s where s.key = 'suppliers'), 1)) k (part, account_id, sign);
$$;
