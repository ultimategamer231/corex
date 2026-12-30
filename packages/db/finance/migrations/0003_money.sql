-- Corex Finance, money and sales on the ledger (docs/finance-plan.md, block F2): money in and
-- out, transfers, sales invoices and their payments, payroll. The functions here replace those
-- of 0001; 0004 moves what was entered before. FIN-01 to FIN-07 keep their meaning, FIN-11 is
-- new: every document is booked once, and reports are calculated from the ledger.

-- Any currency -------------------------------------------------------------------------------

alter table {{schema}}.accounts drop constraint accounts_currency_check;
alter table {{schema}}.accounts add foreign key (currency) references {{schema}}.currencies (code);
-- Money somebody of the staff holds to buy something is an account of its own (FIN-72).
alter table {{schema}}.accounts drop constraint accounts_type_check;
alter table {{schema}}.accounts add constraint accounts_type_check
  check (type in ('cash', 'bank', 'mobile_money', 'staff'));
alter table {{schema}}.accounts add column holder_id uuid;
alter table {{schema}}.accounts add column holder_name text check (length(trim(holder_name)) between 1 and 80);
alter table {{schema}}.accounts add check ((type = 'staff') = (holder_name is not null));
alter table {{schema}}.accounts add check (type = 'staff' or holder_id is null);
create unique index accounts_holder_idx on {{schema}}.accounts
  (coalesce(holder_id::text, lower(trim(holder_name))), currency) where type = 'staff';
alter table {{schema}}.employees drop constraint employees_currency_check;
alter table {{schema}}.employees add foreign key (currency) references {{schema}}.currencies (code);
alter table {{schema}}.payslips drop constraint payslips_currency_check;
alter table {{schema}}.payslips add foreign key (currency) references {{schema}}.currencies (code);
alter table {{schema}}.exchange_rates drop constraint exchange_rates_from_currency_check;
alter table {{schema}}.exchange_rates drop constraint exchange_rates_to_currency_check;
alter table {{schema}}.exchange_rates add foreign key (from_currency) references {{schema}}.currencies (code);
alter table {{schema}}.exchange_rates add foreign key (to_currency) references {{schema}}.currencies (code);
alter table {{schema}}.exchange_rates alter column rate type numeric(20, 10);

-- The rate for an amount in another currency: the one that was entered, or the latest saved one
-- on or before the day, in either direction.
create function {{schema}}.rate_on(
  p_currency text, p_date date, p_rate numeric default null, p_divides boolean default false,
  out rate numeric, out divides boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_main text := {{schema}}.main_currency();
begin
  if p_currency = v_main then
    rate := 1;
    divides := false;
    return;
  end if;
  if p_rate is not null then
    if p_rate <= 0 then
      raise exception 'The exchange rate must be greater than zero' using errcode = '23514';
    end if;
    rate := p_rate;
    divides := coalesce(p_divides, false);
    return;
  end if;
  select r.rate, r.from_currency = v_main into rate, divides
  from {{schema}}.exchange_rates r
  where r.date <= p_date
    and ((r.from_currency = p_currency and r.to_currency = v_main)
      or (r.from_currency = v_main and r.to_currency = p_currency))
  order by r.date desc, r.created_at desc, r.id
  limit 1;
  if rate is null then
    raise exception 'Enter the exchange rate from % to %', p_currency, v_main
      using errcode = 'P0001', detail = 'rate_missing';
  end if;
end;
$$;
grant execute on function {{schema}}.rate_on(text, date, numeric, boolean) to authenticated;

-- Money ----------------------------------------------------------------------------------------

-- Everything that goes into or out of a cash box, bank or mobile money, also when it belongs
-- to an invoice or to payroll.
create table {{schema}}.money_entries (
  -- Made by the device, so a form that arrives twice is saved once (FIN-02).
  id uuid primary key,
  kind text not null check (kind in ('in', 'out', 'transfer')),
  -- What it belongs to; `direct` was entered by hand.
  for_kind text not null default 'direct' check (for_kind in ('direct', 'sales_payment', 'payroll')),
  entry_date date not null,
  account_id uuid not null references {{schema}}.accounts (id),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  currency text not null references {{schema}}.currencies (code),
  rate numeric(20, 10) not null check (rate > 0),
  rate_divides boolean not null default false,
  -- The same in the main currency, at that rate. It never changes (FIN-03).
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  to_account_id uuid references {{schema}}.accounts (id),
  to_amount_minor bigint check (to_amount_minor between 1 and 9007199254740991),
  to_currency text references {{schema}}.currencies (code),
  -- What moving it cost, taken from the first account on top of the amount.
  fee_minor bigint check (fee_minor between 1 and 9007199254740991),
  fee_base_minor bigint check (fee_base_minor between 0 and 9007199254740991),
  contact_id uuid references {{schema}}.counterparties (id),
  payroll_run_id uuid references {{schema}}.payroll_runs (id),
  memo text check (length(memo) <= 500),
  reference text check (length(reference) <= 120),
  status text not null default 'posted' check (status in ('posted', 'void')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  -- What was sent, to tell a repeated form from a changed one.
  request text,
  -- The entry this one was written instead of (FIN-12). One entry is corrected once.
  replaces_id uuid unique references {{schema}}.money_entries (id)
    default nullif(current_setting('corex.replaces_id', true), '')::uuid,
  -- Set for work that was done without internet.
  device_id uuid default {{schema}}.work_device(),
  happened_at timestamptz not null default {{schema}}.work_time(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'transfer') = (to_account_id is not null)),
  check ((kind = 'transfer') = (to_amount_minor is not null)),
  check ((kind = 'transfer') = (to_currency is not null)),
  check (kind = 'transfer' or fee_minor is null),
  check ((fee_minor is null) = (fee_base_minor is null)),
  check (to_account_id is distinct from account_id),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index money_entries_date_idx on {{schema}}.money_entries (entry_date desc, created_at desc, id);
create index money_entries_account_idx on {{schema}}.money_entries (account_id, entry_date);
create index money_entries_to_account_idx on {{schema}}.money_entries (to_account_id, entry_date)
  where to_account_id is not null;
create index money_entries_contact_idx on {{schema}}.money_entries (contact_id, entry_date)
  where contact_id is not null;
create index money_entries_person_idx on {{schema}}.money_entries (created_by, entry_date);

-- What the money was for. The parts make the whole amount.
create table {{schema}}.money_entry_parts (
  entry_id uuid not null references {{schema}}.money_entries (id),
  line_no int not null check (line_no > 0),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  memo text check (length(memo) <= 500),
  primary key (entry_id, line_no)
);
create index money_entry_parts_account_idx on {{schema}}.money_entry_parts (account_id);

create table {{schema}}.money_files (
  entry_id uuid not null references {{schema}}.money_entries (id),
  file_id uuid not null references {{schema}}.files (id),
  primary key (entry_id, file_id)
);
create index money_files_file_idx on {{schema}}.money_files (file_id);

-- FIN-05: only a posted entry becomes void, nothing else changes, and nothing is deleted.
create function {{schema}}.money_entry_fixed()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Entries are never deleted. Cancel them instead.' using errcode = '23514';
  end if;
  if old.status = 'void'
    or (to_jsonb(new) - array['status', 'void_reason', 'voided_at', 'voided_by'])
      <> (to_jsonb(old) - array['status', 'void_reason', 'voided_at', 'voided_by']) then
    raise exception 'A saved entry cannot be edited. Cancel it and enter it again.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger money_entries_fixed before update or delete on {{schema}}.money_entries
  for each row execute function {{schema}}.money_entry_fixed();
create trigger money_entry_parts_fixed before update or delete on {{schema}}.money_entry_parts
  for each row execute function {{schema}}.never_change();
create trigger money_files_kept before delete on {{schema}}.money_files
  for each row execute function {{schema}}.never_delete();

-- Internal: an account money can go through. Money that somebody of the staff holds is only
-- given, spent and brought back; customers and salaries are never paid with it.
create function {{schema}}.open_account(p_id uuid, p_staff_money boolean default false)
returns {{schema}}.accounts language plpgsql stable security definer set search_path = '' as $$
declare
  v {{schema}}.accounts;
begin
  select * into v from {{schema}}.accounts where id = p_id;
  if v.id is null then
    raise exception 'Choose an account' using errcode = '23514';
  end if;
  if not v.active then
    raise exception 'The account % is closed', v.name using errcode = '23514';
  end if;
  if v.type = 'staff' and not p_staff_money then
    raise exception 'Choose a cash box, a bank or mobile money' using errcode = '23514';
  end if;
  return v;
end;
$$;

-- How many of a currency were worth 1 of the main one, from two amounts that were exchanged.
create function {{schema}}.implied_rate(p_minor bigint, p_currency text, p_base bigint)
returns numeric language sql stable security definer set search_path = '' as $$
  select greatest(round(
    (p_minor::numeric / 10::numeric ^ {{schema}}.decimals_of(p_currency))
    / (greatest(p_base, 1)::numeric / 10::numeric ^ {{schema}}.decimals_of({{schema}}.main_currency())),
    10), 0.0000000001);
$$;

-- Internal: books a saved entry. `p_kind` is 'converted' for entries from before the ledger.
create function {{schema}}.book_money(p_id uuid, p_kind text default 'normal')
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
      select p.line_no, jsonb_build_object('account', p.account_id, 'currency', e.currency,
        case e.kind when 'in' then 'credit' else 'debit' end, p.amount_minor,
        'rate', e.rate, 'divides', e.rate_divides, 'base', p.base_minor,
        'contact', e.contact_id, 'memo', p.memo)
      from {{schema}}.money_entry_parts p where p.entry_id = p_id
    ) x;
  end if;
  return {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, p_kind, 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);
end;
$$;

-- Money in or out, entered by hand (FIN-01). `p_parts`: [{account, amount, memo}], which make
-- the amount together. The same id with the same details is saved once; with other details it
-- is refused (FIN-02).
create function {{schema}}.record_money(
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
  v_bad record;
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
  select c.type, c.active, c.everyday into v_bad
  from jsonb_array_elements(p_parts) p
  left join {{schema}}.chart_accounts c on c.id = (p ->> 'account')::uuid
  where c.id is null or not c.active or c.type <> case p_kind when 'in' then 'income' else 'cost' end
    -- Staff choose from the everyday list only.
    or (not c.everyday and (select auth.uid()) is not null and not {{schema}}.is_finance_manager())
  limit 1;
  if found then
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
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor, memo)
  select p_id, x.n, (x.p ->> 'account')::uuid, (x.p ->> 'amount')::bigint, b.base,
    nullif(trim(coalesce(x.p ->> 'memo', '')), '')
  from jsonb_array_elements(p_parts) with ordinality as x (p, n)
  join unnest({{schema}}.split_minor(v_base, (
      select array_agg((p ->> 'amount')::numeric order by n)
      from jsonb_array_elements(p_parts) with ordinality as y (p, n)
    ))) with ordinality as b (base, n) on b.n = x.n;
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

-- Money from one account to another (FIN-04). Between two currencies both amounts are entered,
-- as they were counted. The value in the main currency is the side that is in the main
-- currency; when neither is, it follows the rate of the first account.
create function {{schema}}.move_money(
  p_id uuid, p_date date, p_account_id uuid, p_to_account_id uuid, p_amount_minor bigint,
  p_memo text default null, p_rate numeric default null, p_rate_divides boolean default false,
  p_to_amount_minor bigint default null, p_fee_minor bigint default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_date, p_account_id, p_to_account_id, p_amount_minor,
    p_rate, p_rate_divides, p_to_amount_minor, p_fee_minor)::text);
  v_main text := {{schema}}.main_currency();
  v_old {{schema}}.money_entries;
  v_from {{schema}}.accounts;
  v_to {{schema}}.accounts;
  v_rate record;
  v_value numeric;
  v_divides boolean;
  v_base bigint;
  v_fee bigint := nullif(p_fee_minor, 0);
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() then
    raise exception 'Only the Owner or Accountant can move money between accounts' using errcode = '42501';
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
  if coalesce(p_amount_minor, 0) <= 0 or p_to_amount_minor <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if v_fee < 0 then
    raise exception 'The fee cannot be less than zero' using errcode = '23514';
  end if;
  v_from := {{schema}}.open_account(p_account_id, true);
  if p_to_account_id is null or p_to_account_id = p_account_id then
    raise exception 'Choose a different account to move the money to' using errcode = '23514';
  end if;
  v_to := {{schema}}.open_account(p_to_account_id, true);
  if v_to.currency = v_from.currency and p_to_amount_minor <> p_amount_minor then
    raise exception 'In one currency the same amount arrives. Write the difference down as the fee.'
      using errcode = '23514';
  end if;
  if v_to.currency <> v_from.currency and p_to_amount_minor is null then
    raise exception 'Enter how much arrived in %', v_to.currency using errcode = '23514';
  end if;

  perform {{schema}}.hold_month(p_date);
  if v_to.currency <> v_from.currency and v_main in (v_from.currency, v_to.currency) then
    v_base := case v_main when v_from.currency then p_amount_minor else p_to_amount_minor end;
    v_value := case v_main when v_from.currency then 1
      else {{schema}}.implied_rate(p_amount_minor, v_from.currency, v_base) end;
    v_divides := v_main <> v_from.currency;
  else
    v_rate := {{schema}}.rate_on(v_from.currency, p_date, p_rate, p_rate_divides);
    v_value := v_rate.rate;
    v_divides := v_rate.divides;
    v_base := {{schema}}.convert_minor(p_amount_minor, v_from.currency, v_main, v_value, v_divides);
  end if;
  insert into {{schema}}.money_entries (
    id, kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor,
    to_account_id, to_amount_minor, to_currency, fee_minor, fee_base_minor, memo, request
  ) values (
    p_id, 'transfer', p_date, p_account_id, p_amount_minor, v_from.currency, v_value, v_divides, v_base,
    p_to_account_id, coalesce(p_to_amount_minor, p_amount_minor), v_to.currency, v_fee,
    -- The fee is worth as much for each unit as what was moved.
    {{schema}}.check_minor({{schema}}.divide_rounded(v_base::numeric * v_fee, p_amount_minor)),
    nullif(trim(coalesce(p_memo, '')), ''), v_request
  )
  on conflict (id) do nothing;
  if not found then
    return {{schema}}.move_money(p_id, p_date, p_account_id, p_to_account_id, p_amount_minor,
      p_memo, p_rate, p_rate_divides, p_to_amount_minor, p_fee_minor);
  end if;
  perform {{schema}}.book_money(p_id);
  return p_id;
end;
$$;

-- Internal: marks an entry void and books it back (FIN-05).
create function {{schema}}.undo_money(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.money_entries;
  v_booked uuid;
begin
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into e from {{schema}}.money_entries where id = p_id;
  if not found then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(e.entry_date) then e.entry_date else {{schema}}.business_today() end);
  select * into e from {{schema}}.money_entries where id = p_id for update;
  if e.status = 'void' then
    raise exception 'This entry is already cancelled.' using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', trim(p_reason), true);
  update {{schema}}.money_entries set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  perform set_config('corex.audit_reason', '', true);
  select j.id into v_booked from {{schema}}.journal_entries j
  where j.source_kind = 'money' and j.source_id = p_id and j.purpose = 'booking';
  perform {{schema}}.book_reversal(v_booked, trim(p_reason), null, 'reversal');
end;
$$;

create function {{schema}}.cancel_money(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() then
    raise exception 'Only the Owner or Accountant can cancel an entry' using errcode = '42501';
  end if;
  if exists (select 1 from {{schema}}.money_entries where id = p_id and for_kind = 'sales_payment') then
    raise exception 'This is the payment of an invoice. Cancel it on the invoice.' using errcode = '23514';
  end if;
  perform {{schema}}.undo_money(p_id, p_reason);
end;
$$;

-- Accounts and categories ----------------------------------------------------------------------

-- The next free number in a part of the chart.
create function {{schema}}.next_code(p_from int, p_to int)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  select n::text into v from generate_series(p_from, p_to) n
  where not exists (select 1 from {{schema}}.chart_accounts c where c.code = n::text)
  order by n limit 1;
  if v is null then
    raise exception 'There is no free number left in this part of the chart of accounts.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- A cash box, bank or mobile money, with what was in it on the first day.
create function {{schema}}.add_money_account(
  p_id uuid, p_name text, p_type text, p_currency text, p_opening_minor bigint default 0,
  p_opened_on date default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_day date := coalesce(p_opened_on, {{schema}}.business_today());
  v_rate record;
  v_amount bigint := abs(coalesce(p_opening_minor, 0));
begin
  perform {{schema}}.require_office();
  if exists (select 1 from {{schema}}.accounts where id = v_id) then
    return v_id;
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p_currency) then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.chart_accounts c
    where c.type = 'asset' and lower(trim(c.name)) = lower(trim(p_name))) then
    raise exception 'There is already an account named %.', trim(p_name) using errcode = '23505';
  end if;
  if v_amount > 0 then
    perform {{schema}}.hold_month(v_day);
  end if;
  -- One at a time, so two new accounts never get the same number.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.next_code'));
  insert into {{schema}}.chart_accounts (id, code, name, type, section, cash_flow, currency)
  values (v_id, {{schema}}.next_code(1001, 1199), trim(p_name), 'asset', 'money', 'money', p_currency);
  insert into {{schema}}.accounts (id, name, type, currency, opening_balance_minor, opened_on)
  values (v_id, trim(p_name), p_type, p_currency, coalesce(p_opening_minor, 0), v_day);
  update {{schema}}.currencies set used = true where code = p_currency and not used;
  if v_amount > 0 then
    v_rate := {{schema}}.rate_on(p_currency, v_day, p_rate, p_rate_divides);
    perform {{schema}}.book(v_day, 'money_account', v_id, jsonb_build_array(
      jsonb_build_object('account', v_id, 'currency', p_currency, 'rate', v_rate.rate,
        'divides', v_rate.divides, case when p_opening_minor > 0 then 'debit' else 'credit' end, v_amount),
      jsonb_build_object('key', 'opening', 'currency', p_currency, 'rate', v_rate.rate,
        'divides', v_rate.divides, case when p_opening_minor > 0 then 'credit' else 'debit' end, v_amount)
    ), 'Starting balance of ' || trim(p_name), 'opening', 'opening');
  end if;
  return v_id;
end;
$$;

-- Another name, closed or open again. A closed account keeps its history.
create function {{schema}}.change_money_account(p_id uuid, p_name text, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  update {{schema}}.accounts set name = trim(p_name), active = p_active where id = p_id;
  if not found then
    raise exception 'Choose an account' using errcode = '23514';
  end if;
  update {{schema}}.chart_accounts set name = trim(p_name), active = p_active where id = p_id;
end;
$$;

-- A category staff choose from: an account of the chart with the next free number.
create function {{schema}}.add_category(p_name text, p_type text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform {{schema}}.require_office();
  if p_type not in ('income', 'cost') or p_type is null then
    raise exception 'Choose income or cost' using errcode = '23514';
  end if;
  if length(trim(coalesce(p_name, ''))) = 0 then
    raise exception 'Enter the name' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.next_code'));
  select id into v_id from {{schema}}.chart_accounts c
  where c.type = p_type and lower(trim(c.name)) = lower(trim(p_name));
  if found then
    if exists (select 1 from {{schema}}.chart_accounts where id = v_id and everyday and active) then
      raise exception 'There is already a category named %.', trim(p_name) using errcode = '23505';
    end if;
    -- It is in the chart already and only comes back into the lists.
    update {{schema}}.chart_accounts set everyday = true, active = true where id = v_id;
    return v_id;
  end if;
  insert into {{schema}}.chart_accounts (code, name, type, section, everyday)
  values (
    case p_type when 'income' then {{schema}}.next_code(4011, 4799) else {{schema}}.next_code(6501, 6899) end,
    trim(p_name), p_type, case p_type when 'income' then 'sales' else 'running' end, true
  ) returning id into v_id;
  return v_id;
end;
$$;

-- In the lists or not. Accounts the system books to stay in the chart either way.
create function {{schema}}.show_category(p_id uuid, p_shown boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  update {{schema}}.chart_accounts set everyday = p_shown, active = active or p_shown
  where id = p_id and type in ('income', 'cost');
  if not found then
    raise exception 'Choose a category' using errcode = '23514';
  end if;
end;
$$;

-- Selling ----------------------------------------------------------------------------------------

create table {{schema}}.sales_invoices (
  id uuid primary key default gen_random_uuid(),
  -- Given when the invoice is sent, without a gap and never twice (FIN-18).
  number bigint check (number > 0),
  -- The letter of the device that numbered it without internet; empty for the office.
  series text not null default '' check (series ~ '^[A-Z]{0,2}$'),
  -- The number it had before these books, for an invoice that was open on the first day.
  old_number text check (length(trim(old_number)) between 1 and 40),
  contact_id uuid not null references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  status text not null default 'draft'
    check (status in ('draft', 'issued', 'partially_paid', 'paid', 'void')),
  issue_date date,
  due_date date,
  notes text check (length(notes) <= 2000),
  rate numeric(20, 10) check (rate > 0),
  rate_divides boolean not null default false,
  total_minor bigint not null default 0 check (total_minor between 0 and 9007199254740991),
  -- The same in the main currency on the day of the invoice.
  base_minor bigint check (base_minor between 0 and 9007199254740991),
  paid_minor bigint not null default 0,
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  -- Set for work that was done without internet.
  device_id uuid default {{schema}}.work_device(),
  happened_at timestamptz not null default {{schema}}.work_time(),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (due_date is null or issue_date is null or due_date >= issue_date),
  check (paid_minor between 0 and total_minor),
  unique (series, number),
  check ((status = 'draft') = (number is null and old_number is null)),
  check (number is null or old_number is null),
  check (status = 'draft' or (issue_date is not null and rate is not null and base_minor is not null)),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0)),
  check (status not in ('issued', 'partially_paid') or paid_minor < total_minor),
  check (status <> 'paid' or paid_minor = total_minor),
  check (status not in ('draft', 'issued', 'void') or paid_minor = 0)
);
create unique index sales_invoices_old_number_idx on {{schema}}.sales_invoices (contact_id, lower(trim(old_number)))
  where old_number is not null and status <> 'void';
create index sales_invoices_contact_idx on {{schema}}.sales_invoices (contact_id, issue_date);
create index sales_invoices_open_idx on {{schema}}.sales_invoices (due_date)
  where status in ('issued', 'partially_paid');

create table {{schema}}.sales_lines (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references {{schema}}.sales_invoices (id),
  line_no int not null check (line_no > 0),
  description text not null check (length(trim(description)) between 1 and 500),
  quantity numeric(14, 4) not null default 1 check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 9007199254740991),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  -- Where it counts as earned.
  account_id uuid not null references {{schema}}.chart_accounts (id),
  unique (invoice_id, line_no)
);

create table {{schema}}.sales_payments (
  -- The same id as the money that came in.
  id uuid primary key references {{schema}}.money_entries (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  method text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  receipt_id uuid not null unique default gen_random_uuid(),
  receipt_number bigint not null unique check (receipt_number > 0),
  status text not null default 'posted' check (status in ('posted', 'void')),
  void_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index sales_payments_contact_idx on {{schema}}.sales_payments (contact_id);

-- Which payment settles which invoice, and by how much (FIN-20).
create table {{schema}}.allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references {{schema}}.sales_payments (id),
  invoice_id uuid not null references {{schema}}.sales_invoices (id),
  allocated_on date not null,
  -- In the currency of the invoice, and what that part of the invoice was worth when it was sent.
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_at timestamptz not null default now()
);
create index allocations_invoice_idx on {{schema}}.allocations (invoice_id);
create index allocations_payment_idx on {{schema}}.allocations (payment_id);

-- The number the way people say it: 12, B-12 from a device without internet, or the old one.
create function {{schema}}.invoice_number(i {{schema}}.sales_invoices)
returns text language sql stable set search_path = '' as $$
  select coalesce(i.old_number, 'INV-' || case when i.series = '' then '' else i.series || '-' end
    || lpad(i.number::text, greatest(6, length(i.number::text)), '0'));
$$;

-- FIN-19: an invoice that was sent keeps everything except its state and what was paid.
create function {{schema}}.sales_invoice_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'paid_minor', 'void_reason', 'voided_at', 'voided_by'];
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' then
      raise exception 'An invoice that was sent is never deleted. Cancel it instead.' using errcode = '23514';
    end if;
    return old;
  end if;
  if old.status <> 'draft' and (old.status = 'void' or new.status = 'draft'
    or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free)) then
    raise exception 'An invoice that was sent does not change.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger sales_invoices_fixed before update or delete on {{schema}}.sales_invoices
  for each row execute function {{schema}}.sales_invoice_fixed();

create function {{schema}}.sales_line_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.sales_invoices i
    where i.id = case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end
      and i.status <> 'draft') then
    raise exception 'An invoice that was sent does not change.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger sales_lines_fixed before insert or update or delete on {{schema}}.sales_lines
  for each row execute function {{schema}}.sales_line_fixed();

create function {{schema}}.settlement_fixed()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Payments are never deleted. Cancel them instead.' using errcode = '23514';
  end if;
  if old.status = 'void'
    or (to_jsonb(new) - array['status', 'void_reason']) <> (to_jsonb(old) - array['status', 'void_reason']) then
    raise exception 'A saved payment cannot be edited. Cancel it and enter it again.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger sales_payments_fixed before update or delete on {{schema}}.sales_payments
  for each row execute function {{schema}}.settlement_fixed();
create trigger allocations_fixed before update or delete on {{schema}}.allocations
  for each row execute function {{schema}}.settlement_fixed();

create function {{schema}}.require_sales()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.is_finance_manager() then
    raise exception 'Only the Owner or Accountant can do this with invoices' using errcode = '42501';
  end if;
end;
$$;

-- Saves a draft as a whole. `p_lines`: [{description, quantity, price, account}] in the order
-- they are shown; the amount is quantity times price, rounded once (FIN-16).
create function {{schema}}.save_sales_invoice(
  p_id uuid, p_contact_id uuid, p_currency text, p_due_date date, p_notes text, p_lines jsonb
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old {{schema}}.sales_invoices;
begin
  perform {{schema}}.require_sales();
  select * into v_old from {{schema}}.sales_invoices where id = p_id for update;
  if found and v_old.status <> 'draft' then
    raise exception 'An invoice that was sent does not change.' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.counterparties where id = p_contact_id) then
    raise exception 'Choose a customer for the invoice' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p_currency) then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 200 then
    raise exception 'An invoice has at most 200 lines' using errcode = '23514';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_lines) l
    where l ->> 'account' is not null and not exists (
      select 1 from {{schema}}.chart_accounts c
      where c.id = (l ->> 'account')::uuid and c.type = 'income' and c.active)
  ) then
    raise exception 'Choose an income category' using errcode = '23514';
  end if;
  insert into {{schema}}.sales_invoices as i (id, contact_id, currency, due_date, notes)
  values (p_id, p_contact_id, p_currency, p_due_date, nullif(trim(coalesce(p_notes, '')), ''))
  on conflict (id) do update set contact_id = excluded.contact_id, currency = excluded.currency,
    due_date = excluded.due_date, notes = excluded.notes;
  delete from {{schema}}.sales_lines where invoice_id = p_id;
  insert into {{schema}}.sales_lines (
    invoice_id, line_no, description, quantity, unit_price_minor, amount_minor, account_id
  )
  select p_id, x.n, trim(x.l ->> 'description'), (x.l ->> 'quantity')::numeric, (x.l ->> 'price')::bigint,
    {{schema}}.check_minor({{schema}}.divide_rounded((x.l ->> 'quantity')::numeric * (x.l ->> 'price')::bigint, 1)),
    coalesce((x.l ->> 'account')::uuid, {{schema}}.account_for('sales'))
  from jsonb_array_elements(p_lines) with ordinality as x (l, n);
  update {{schema}}.sales_invoices set total_minor = {{schema}}.check_minor(coalesce((
    select sum(amount_minor) from {{schema}}.sales_lines where invoice_id = p_id), 0))
  where id = p_id;
  return p_id;
end;
$$;

-- Internal: customers owe it from now on, and it counts as earned.
create function {{schema}}.book_sales_invoice(p_id uuid, p_kind text default 'normal')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_lines jsonb;
begin
  select * into i from {{schema}}.sales_invoices where id = p_id;
  -- An invoice for nothing has nothing to book.
  if i.total_minor = 0 then
    return null;
  end if;
  select jsonb_build_array(jsonb_build_object('key', 'customers', 'currency', i.currency,
      'debit', i.total_minor, 'rate', i.rate, 'divides', i.rate_divides, 'base', i.base_minor,
      'contact', i.contact_id, 'document', i.id))
    || jsonb_agg(jsonb_build_object('account', x.account_id, 'currency', i.currency,
      'credit', x.amount, 'rate', i.rate, 'divides', i.rate_divides, 'base', b.base,
      'contact', i.contact_id, 'only_billed', true) order by x.n)
    into v_lines
  from (
    select l.account_id, sum(l.amount_minor) as amount, row_number() over (order by min(l.line_no)) as n
    from {{schema}}.sales_lines l where l.invoice_id = p_id
    group by l.account_id having sum(l.amount_minor) > 0
  ) x
  join unnest({{schema}}.split_minor(i.base_minor, (
    select array_agg(y.amount order by y.first) from (
      select sum(l.amount_minor)::numeric as amount, min(l.line_no) as first
      from {{schema}}.sales_lines l where l.invoice_id = p_id
      group by l.account_id having sum(l.amount_minor) > 0
    ) y))) with ordinality as b (base, n) on b.n = x.n;
  return {{schema}}.book(i.issue_date, 'sales_invoice', i.id, v_lines, 'Invoice ' || {{schema}}.invoice_number(i),
    p_kind, 'booking', i.happened_at, null, null, i.device_id, i.created_by);
end;
$$;

-- Internal: a draft gets its number and does not change any more: the next one of the office, or
-- the series and number a device gave it without internet.
create function {{schema}}.number_sales_invoice(
  p_id uuid, p_date date, p_rate numeric, p_rate_divides boolean, p_series text, p_number bigint
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_date date;
  v_rate record;
  v_number bigint;
begin
  perform {{schema}}.require_sales();
  v_date := coalesce(p_date, (select issue_date from {{schema}}.sales_invoices where id = p_id),
    {{schema}}.business_today());
  perform {{schema}}.hold_month(v_date);
  select * into i from {{schema}}.sales_invoices where id = p_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if i.status = 'void' then
    raise exception 'This invoice is cancelled.' using errcode = '23514';
  end if;
  if i.status <> 'draft' then
    return i.number;
  end if;
  if not exists (select 1 from {{schema}}.sales_lines where invoice_id = p_id) then
    raise exception 'An invoice needs at least one line' using errcode = '23514';
  end if;
  if i.due_date < v_date then
    raise exception 'The last day to pay is before the day of the invoice.' using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(i.currency, v_date, p_rate, p_rate_divides);
  v_number := coalesce(p_number, {{schema}}.next_number('sales_invoice'));
  update {{schema}}.sales_invoices set
    number = v_number, series = p_series, issue_date = v_date, rate = v_rate.rate, rate_divides = v_rate.divides,
    base_minor = {{schema}}.convert_minor(i.total_minor, i.currency, {{schema}}.main_currency(),
      v_rate.rate, v_rate.divides),
    status = case when i.total_minor = 0 then 'paid' else 'issued' end
  where id = p_id;
  perform {{schema}}.book_sales_invoice(p_id);
  return v_number;
end;
$$;

-- Sends a draft. Pressed twice, it answers
-- with the same number.
create function {{schema}}.issue_sales_invoice(
  p_id uuid, p_date date default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns bigint language sql security definer set search_path = '' as $$
  select {{schema}}.number_sales_invoice(p_id, p_date, p_rate, p_rate_divides, '', null);
$$;

-- Internal: uses a payment for an invoice and books what that means. Customers owe less by the
-- value the invoice had; the difference to today's rate is a gain or a loss (FIN-17). On paid
-- basis the lines of the invoice count now, each with its part (FIN-31).
create function {{schema}}.settle_invoice(
  p_payment uuid, p_invoice uuid, p_amount_minor bigint, p_kind text default 'normal',
  p_category uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.money_entries;
  i {{schema}}.sales_invoices;
  v_base bigint;
  v_lines jsonb;
  v_entry uuid;
  v_gain bigint;
begin
  select * into e from {{schema}}.money_entries where id = p_payment;
  select * into i from {{schema}}.sales_invoices where id = p_invoice for update;
  -- The rest of the invoice takes the rest of its value, so nothing is left over.
  select case when p_amount_minor = i.total_minor - i.paid_minor then x.rest
    else {{schema}}.divide_rounded(x.rest::numeric * p_amount_minor, i.total_minor - i.paid_minor)::bigint end
    into v_base
  from (select i.base_minor - coalesce(sum(a.base_minor), 0)::bigint as rest
    from {{schema}}.allocations a where a.invoice_id = p_invoice and a.status = 'posted') x;
  insert into {{schema}}.allocations (payment_id, invoice_id, allocated_on, amount_minor, base_minor, created_at)
  values (p_payment, p_invoice, e.entry_date, p_amount_minor, v_base, e.created_at);
  update {{schema}}.sales_invoices set paid_minor = paid_minor + p_amount_minor,
    status = case when paid_minor + p_amount_minor = total_minor then 'paid' else 'partially_paid' end
  where id = p_invoice;

  v_gain := e.base_minor - v_base;
  v_lines := jsonb_build_array(
    jsonb_build_object('account', e.account_id, 'currency', e.currency, 'debit', e.amount_minor,
      'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor),
    jsonb_build_object('key', 'customers', 'currency', i.currency, 'credit', p_amount_minor,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_base, 'contact', i.contact_id,
      'document', i.id));
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain), 'only_billed', true);
  end if;
  -- Entries from before the ledger could name another category than the invoice.
  if p_category is not null then
    v_lines := v_lines || coalesce((
      select jsonb_agg(l) from (
        select jsonb_build_object('account', x.account_id, 'debit', x.base,
          'contact', i.contact_id, 'only_billed', true) as l
        from (
          select l.account_id, s.base
          from {{schema}}.sales_lines l
          join (select z.id, u.base
            from (select array_agg(l2.id order by l2.line_no) as ids,
                {{schema}}.split_minor(v_base, array_agg(l2.amount_minor::numeric order by l2.line_no)) as bases
              from {{schema}}.sales_lines l2 where l2.invoice_id = p_invoice) y,
              unnest(y.ids, y.bases) as u (id, base)
              join {{schema}}.sales_lines z on z.id = u.id) s on s.id = l.id
          where l.account_id <> p_category and s.base > 0
        ) x
        union all
        select jsonb_build_object('account', p_category, 'credit', x.base,
          'contact', i.contact_id, 'only_billed', true)
        from (
          select sum(u.base)::bigint as base
          from (select array_agg(l2.account_id order by l2.line_no) as accounts,
              {{schema}}.split_minor(v_base, array_agg(l2.amount_minor::numeric order by l2.line_no)) as bases
            from {{schema}}.sales_lines l2 where l2.invoice_id = p_invoice) y,
            unnest(y.accounts, y.bases) as u (account_id, base)
          where u.account_id <> p_category
        ) x where x.base > 0
      ) both_sides
    ), '[]'::jsonb);
  end if;
  v_entry := {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, p_kind, 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);

  -- What is still open of every line decides its part, so each line ends at exactly its amount.
  insert into {{schema}}.paid_lines (
    entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_credit_minor, contact_id
  )
  select v_entry, row_number() over (order by p.n), e.entry_date, coalesce(p_category, l.account_id), l.id,
    p.amount, p.base, i.contact_id
  from (
    select u.id, u.n, u.amount, b.base
    from (
      select array_agg(o.id order by o.line_no) as ids,
        {{schema}}.split_minor(p_amount_minor, array_agg(o.rest order by o.line_no)) as amounts
      from (
        select l.id, l.line_no, (l.amount_minor - coalesce((select sum(d.amount_minor)
          from {{schema}}.paid_lines d where d.source_line_id = l.id), 0))::numeric as rest
        from {{schema}}.sales_lines l where l.invoice_id = p_invoice
      ) o
    ) parts,
    unnest(parts.ids, parts.amounts) with ordinality as u (id, amount, n)
    join unnest({{schema}}.split_minor(e.base_minor, parts.amounts::numeric[])) with ordinality as b (base, n)
      on b.n = u.n
  ) p
  join {{schema}}.sales_lines l on l.id = p.id
  where p.amount > 0;
end;
$$;

-- A full or part payment of one invoice, with its receipt. The same id twice is saved once.
create function {{schema}}.record_sales_payment(
  p_id uuid, p_invoice_id uuid, p_amount_minor bigint, p_method text, p_account_id uuid, p_date date,
  p_reference text default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns table (receipt_id uuid, receipt_number bigint, invoice_status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_invoice_id, p_amount_minor, p_account_id, p_date)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  v_old {{schema}}.money_entries;
  i {{schema}}.sales_invoices;
  v_account {{schema}}.accounts;
  v_rate record;
begin
  perform {{schema}}.require_sales();
  perform {{schema}}.hold_month(v_date);
  -- Whoever pays the same invoice waits here.
  select * into i from {{schema}}.sales_invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return query select p.receipt_id, p.receipt_number, i.status from {{schema}}.sales_payments p where p.id = p_id;
    return;
  end if;
  if i.status not in ('issued', 'partially_paid') then
    raise exception '%', case i.status when 'draft' then 'Send the invoice first.'
      when 'paid' then 'This invoice is already paid.' else 'This invoice is cancelled.' end using errcode = '23514';
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if p_amount_minor > i.total_minor - i.paid_minor then
    raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
  end if;
  if v_date < i.issue_date then
    raise exception 'The payment is before the day of the invoice.' using errcode = '23514';
  end if;
  v_account := {{schema}}.open_account(p_account_id);
  if v_account.currency <> i.currency then
    raise exception 'Choose an account in %', i.currency using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(i.currency, v_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
    base_minor, contact_id, memo, reference, request
  ) values (
    p_id, 'in', 'sales_payment', v_date, p_account_id, p_amount_minor, i.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, i.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    i.contact_id, 'Invoice ' || {{schema}}.invoice_number(i), nullif(trim(coalesce(p_reference, '')), ''), v_request
  );
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  select e.id, 1, {{schema}}.account_for('customers'), e.amount_minor, e.base_minor
  from {{schema}}.money_entries e where e.id = p_id;
  insert into {{schema}}.sales_payments (id, contact_id, method, receipt_number)
  values (p_id, i.contact_id, p_method, {{schema}}.next_number('receipt'));
  perform {{schema}}.settle_invoice(p_id, p_invoice_id, p_amount_minor);
  return query select p.receipt_id, p.receipt_number, n.status
    from {{schema}}.sales_payments p, {{schema}}.sales_invoices n
    where p.id = p_id and n.id = p_invoice_id;
end;
$$;

-- Takes a payment back. Its receipt stays, marked as cancelled, and the invoice is open again.
create function {{schema}}.cancel_sales_payment(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date;
  a record;
begin
  perform {{schema}}.require_sales();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select entry_date into v_date from {{schema}}.money_entries where id = p_id and for_kind = 'sales_payment';
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(v_date) then v_date else {{schema}}.business_today() end);
  -- The invoices first and in the same order for everybody, then the payment.
  perform 1 from {{schema}}.sales_invoices i where i.id in
    (select x.invoice_id from {{schema}}.allocations x where x.payment_id = p_id) order by i.id for update;
  perform 1 from {{schema}}.sales_payments where id = p_id and status = 'posted' for update;
  if not found then
    raise exception 'This payment is already cancelled.' using errcode = '23514';
  end if;
  for a in select * from {{schema}}.allocations where payment_id = p_id and status = 'posted' order by invoice_id loop
    update {{schema}}.allocations set status = 'void' where id = a.id;
    update {{schema}}.sales_invoices set paid_minor = paid_minor - a.amount_minor,
      status = case when paid_minor = a.amount_minor then 'issued' else 'partially_paid' end
    where id = a.invoice_id;
  end loop;
  update {{schema}}.sales_payments set status = 'void', void_reason = trim(p_reason) where id = p_id;
  perform {{schema}}.undo_money(p_id, p_reason);
end;
$$;

-- Cancels an invoice nobody has paid. It keeps its number and stays in the list.
create function {{schema}}.cancel_sales_invoice(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_booked uuid;
begin
  perform {{schema}}.require_sales();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into i from {{schema}}.sales_invoices where id = p_id;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if i.status = 'draft' then
    raise exception 'A draft is deleted, not cancelled.' using errcode = '23514';
  end if;
  if i.old_number is not null then
    raise exception 'This invoice belongs to the starting balances and is taken back with them.'
      using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(i.issue_date) then i.issue_date else {{schema}}.business_today() end);
  select * into i from {{schema}}.sales_invoices where id = p_id for update;
  if i.status = 'void' then
    raise exception 'This invoice is already cancelled.' using errcode = '23514';
  end if;
  if i.paid_minor > 0 then
    raise exception 'Cancel the payments of this invoice first.' using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', trim(p_reason), true);
  update {{schema}}.sales_invoices set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  perform set_config('corex.audit_reason', '', true);
  select j.id into v_booked from {{schema}}.journal_entries j
  where j.source_kind = 'sales_invoice' and j.source_id = p_id and j.purpose = 'booking';
  if found then
    perform {{schema}}.book_reversal(v_booked, trim(p_reason), null, 'reversal');
  end if;
end;
$$;

-- A draft that is not needed any more. It never had a number.
create function {{schema}}.delete_sales_draft(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_sales();
  perform 1 from {{schema}}.sales_invoices where id = p_id and status = 'draft' for update;
  if not found then
    raise exception 'Only a draft can be deleted.' using errcode = '23514';
  end if;
  delete from {{schema}}.sales_lines where invoice_id = p_id;
  delete from {{schema}}.sales_invoices where id = p_id;
end;
$$;

-- Payroll -------------------------------------------------------------------------------------------

-- Marks an approved run paid (FIN-06) and records the money that went out, one entry for each
-- currency. `p_accounts` {"USD": "<account id>"}, `p_rates` {"LRD": {"rate": 190, "divides": true}}.
drop function {{schema}}.pay_payroll_run(uuid, date, uuid, jsonb, numeric);
create function {{schema}}.pay_payroll_run(
  p_run_id uuid, p_date date, p_category_id uuid, p_accounts jsonb, p_rates jsonb default '{}'::jsonb
)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_run {{schema}}.payroll_runs%rowtype;
  v_total record;
  v_account {{schema}}.accounts;
  v_rate record;
  v_base bigint;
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
  if not exists (select 1 from {{schema}}.chart_accounts where id = p_category_id and type = 'cost' and active) then
    raise exception 'Choose a cost category' using errcode = '23514';
  end if;
  for v_total in
    select currency, sum(net_minor)::bigint as net, count(*) as people
    from {{schema}}.payslips where payroll_run_id = p_run_id group by currency order by currency
  loop
    if v_total.net = 0 then
      continue;
    end if;
    select * into v_account from {{schema}}.accounts a
    where a.id = nullif(p_accounts ->> v_total.currency, '')::uuid and a.currency = v_total.currency;
    if not found then
      raise exception 'Choose a % account to pay from', v_total.currency using errcode = '23514';
    end if;
    v_account := {{schema}}.open_account(v_account.id);
    v_rate := {{schema}}.rate_on(v_total.currency, p_date,
      (p_rates -> v_total.currency ->> 'rate')::numeric, (p_rates -> v_total.currency ->> 'divides')::boolean);
    v_base := {{schema}}.convert_minor(v_total.net, v_total.currency, {{schema}}.main_currency(),
      v_rate.rate, v_rate.divides);
    insert into {{schema}}.money_entries (
      id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
      base_minor, payroll_run_id, memo
    ) values (
      gen_random_uuid(), 'out', 'payroll', p_date, v_account.id, v_total.net, v_total.currency,
      v_rate.rate, v_rate.divides, v_base, p_run_id,
      'Payroll ' || to_char(v_run.period_month, 'FMMonth YYYY') || ' (' || v_total.people
        || case when v_total.people = 1 then ' payslip)' else ' payslips)' end
    ) returning id into v_id;
    insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
    values (v_id, 1, p_category_id, v_total.net, v_base);
    perform {{schema}}.book_money(v_id);
    v_count := v_count + 1;
  end loop;
  perform set_config('corex.payroll_workflow', 'on', true);
  update {{schema}}.payroll_runs set status = 'paid', paid_at = now() where id = p_run_id;
  perform set_config('corex.payroll_workflow', '', true);
  return v_count;
end;
$$;

-- What the old functions did is done by the ones above --------------------------------------------

drop function {{schema}}.record_invoice_payment(uuid, uuid, bigint, text, uuid, uuid, date, text, numeric);
drop function {{schema}}.void_invoice_payment(uuid, text);
drop function {{schema}}.void_transaction(uuid, text);
drop function {{schema}}.reverse_transaction(uuid, text);
drop function {{schema}}.record_transaction(uuid, text, date, uuid, bigint, uuid, uuid, uuid, numeric, text, uuid);
drop function {{schema}}.rate_to_base(text, date, numeric);
-- The shared invoices are not used by Finance any more.
revoke execute on function {{schema}}.issue_invoice(uuid) from authenticated;
revoke execute on function {{schema}}.void_invoice(uuid, text) from authenticated;

-- Reading ----------------------------------------------------------------------------------------------

-- What was earned and spent between two days, in the main currency, on one of the two bases
-- (FIN-31): 'billed' counts an invoice when it is sent, 'paid' when its money comes in.
-- `p_by` names what to group by: month, account, contact, or several of them. Income and cost
-- are both positive when they are what one expects.
create function {{schema}}.profit_by(p_from date, p_to date, p_basis text, p_by text[])
returns table (month date, account_id uuid, contact_id uuid, type text, amount_minor bigint)
language sql stable security invoker set search_path = '' as $$
  with lines as (
    select l.entry_date, l.account_id, l.contact_id, l.base_debit_minor, l.base_credit_minor
    from {{schema}}.journal_lines l
    where l.entry_date between p_from and p_to and (p_basis = 'billed' or not l.only_billed)
    union all
    select p.entry_date, p.account_id, p.contact_id, p.base_debit_minor, p.base_credit_minor
    from {{schema}}.paid_lines p
    where p_basis = 'paid' and p.entry_date between p_from and p_to
  )
  select
    case when 'month' = any (p_by) then date_trunc('month', l.entry_date)::date end,
    case when 'account' = any (p_by) then l.account_id end,
    case when 'contact' = any (p_by) then l.contact_id end,
    c.type,
    sum(case c.type when 'income' then l.base_credit_minor - l.base_debit_minor
      else l.base_debit_minor - l.base_credit_minor end)::bigint
  from lines l
  join {{schema}}.chart_accounts c on c.id = l.account_id and c.type in ('income', 'cost')
  group by 1, 2, 3, 4
  order by 1, 4, 2, 3;
$$;

-- Everything that went through one cash box, bank or mobile money, in its own currency, with
-- the balance after each line (FIN-84). The first row is the balance before the first day.
create function {{schema}}.account_statement(p_account_id uuid, p_from date, p_to date)
returns table (
  line int, entry_id uuid, entry_date date, kind text, source_kind text, source_id uuid,
  other_side text, contact text, memo text, money_in bigint, money_out bigint, balance bigint
)
language sql stable security invoker set search_path = '' as $$
  with before as (
    select coalesce(sum(l.debit_minor - l.credit_minor), 0)::bigint as balance
    from {{schema}}.journal_lines l where l.account_id = p_account_id and l.entry_date < p_from
  ),
  moves as (
    select e.id, e.entry_date, e.entry_no, e.kind, e.source_kind, e.source_id, e.memo,
      l.debit_minor, l.credit_minor, l.line_no
    from {{schema}}.journal_lines l
    join {{schema}}.journal_entries e on e.id = l.entry_id
    where l.account_id = p_account_id and l.entry_date between p_from and p_to
      and l.debit_minor + l.credit_minor > 0
  )
  select 0, null::uuid, p_from, null, null, null::uuid, null, null, null, 0::bigint, 0::bigint, b.balance
  from before b
  union all
  select (row_number() over w)::int, m.id, m.entry_date, m.kind, m.source_kind, m.source_id,
    (select string_agg(distinct c.name, ', ') from {{schema}}.journal_lines o
      join {{schema}}.chart_accounts c on c.id = o.account_id
      where o.entry_id = m.id and o.account_id <> p_account_id and not o.only_billed),
    (select min(x.name) from {{schema}}.journal_lines o
      join {{schema}}.counterparties x on x.id = o.contact_id where o.entry_id = m.id),
    m.memo, m.debit_minor, m.credit_minor,
    (select b.balance from before b) + (sum(m.debit_minor - m.credit_minor) over w)::bigint
  from moves m
  window w as (order by m.entry_date, m.entry_no, m.line_no rows unbounded preceding)
  order by 1;
$$;

grant execute on function {{schema}}.profit_by(date, date, text, text[]) to authenticated, service_role;
grant execute on function {{schema}}.account_statement(uuid, date, date) to authenticated, service_role;

-- Access ------------------------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['money_entries', 'money_entry_parts', 'money_files', 'sales_invoices',
    'sales_lines', 'sales_payments', 'allocations']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  -- Staff see the money they hold themselves, not what others hold.
  execute 'drop policy accounts_read on {{schema}}.accounts';
  execute 'create policy accounts_read on {{schema}}.accounts for select to authenticated using (
    (select {{schema}}.can_read_books())
    or ((select {{schema}}.is_member()) and (type <> ''staff'' or holder_id = (select auth.uid()))))';
  -- Cash boxes and banks are part of the chart now, so they change through their functions.
  execute 'drop policy accounts_write on {{schema}}.accounts';
  execute 'revoke insert, update, delete on {{schema}}.accounts from authenticated, service_role';
end;
$$;

-- Staff see what they entered themselves (FIN-07).
create policy money_entries_read on {{schema}}.money_entries for select to authenticated
  using ((select {{schema}}.can_read_books())
    or (created_by = (select auth.uid()) and (select {{schema}}.is_member())));
create policy money_entry_parts_read on {{schema}}.money_entry_parts for select to authenticated
  using (exists (select 1 from {{schema}}.money_entries e where e.id = entry_id));
create policy money_files_read on {{schema}}.money_files for select to authenticated
  using (exists (select 1 from {{schema}}.money_entries e where e.id = entry_id));
create policy sales_invoices_read on {{schema}}.sales_invoices for select to authenticated
  using ((select {{schema}}.can_read_books()));
create policy sales_lines_read on {{schema}}.sales_lines for select to authenticated
  using ((select {{schema}}.can_read_books()));
create policy sales_payments_read on {{schema}}.sales_payments for select to authenticated
  using ((select {{schema}}.can_read_books()));
create policy allocations_read on {{schema}}.allocations for select to authenticated
  using ((select {{schema}}.can_read_books()));

do $$
declare
  f text;
begin
  foreach f in array array[
    'record_money(uuid, text, date, uuid, bigint, jsonb, uuid, text, text, numeric, boolean, uuid[])',
    'move_money(uuid, date, uuid, uuid, bigint, text, numeric, boolean, bigint, bigint)',
    'cancel_money(uuid, text)',
    'add_money_account(uuid, text, text, text, bigint, date, numeric, boolean)',
    'change_money_account(uuid, text, boolean)',
    'add_category(text, text)',
    'show_category(uuid, boolean)',
    'save_sales_invoice(uuid, uuid, text, date, text, jsonb)',
    'issue_sales_invoice(uuid, date, numeric, boolean)',
    'record_sales_payment(uuid, uuid, bigint, text, uuid, date, text, numeric, boolean)',
    'cancel_sales_payment(uuid, text)',
    'cancel_sales_invoice(uuid, text)',
    'delete_sales_draft(uuid)',
    'pay_payroll_run(uuid, date, uuid, jsonb, jsonb)'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;

select {{schema}}.enable_audit('{{schema}}.money_entries');
select {{schema}}.enable_audit('{{schema}}.sales_invoices');
select {{schema}}.enable_audit('{{schema}}.sales_lines');
select {{schema}}.enable_audit('{{schema}}.sales_payments');
select {{schema}}.enable_audit('{{schema}}.allocations');
