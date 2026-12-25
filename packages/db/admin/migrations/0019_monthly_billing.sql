-- Monthly billing and maintenance (docs/monthly-billing-plan.md, approved 25 December 2026;
-- rules BIL-01 to BIL-12 in docs/SPEC-ADMIN.md 9.7).
--   * A subscription is paid by the year (as before) or by the month, for a Managed system
--     or for the maintenance of a bought (Handover) one, with extras on the same invoice.
--   * Yearly: next_renewal_on still moves when the renewal is paid (PAY-06).
--   * Monthly: next_renewal_on is the first day that is not on an invoice yet. It is worked
--     out from the live invoices, so a deleted draft or a voided invoice opens its month
--     again, and one unpaid month does not hold back the next.
-- Also: pausing or ending a system pauses or ends its subscription, and one invoice that
-- cannot be made no longer stops the daily job for every other client.

---------------------------------------------------------------------------------------
-- Day n months after p_from, on day p_anchor of its month or that month's last day. Always
-- counted from the anchor, so a client who started on the 31st goes 31, 28, 31 and not 28.
create function {{schema}}.month_start(p_from date, p_anchor integer, p_n integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select (first + least(p_anchor, (first + interval '1 month')::date - first) - 1)::date
  from (select (date_trunc('month', p_from::timestamp) + make_interval(months => p_n))::date as first) m;
$$;

-- Extras: [{name, quantity, unit_amount_minor}], the amount for one of the client's periods.
create function {{schema}}.valid_extras(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case when jsonb_typeof(p) is distinct from 'array' then false
    else jsonb_array_length(p) <= 10 and not exists (
      select 1 from jsonb_array_elements(p) e
      where jsonb_typeof(e) is distinct from 'object'
        or length(trim(coalesce(e ->> 'name', ''))) not between 1 and 120
        or coalesce(e ->> 'quantity', '') !~ '^[1-9][0-9]{0,2}$'
        or coalesce(e ->> 'unit_amount_minor', '') !~ '^[1-9][0-9]{0,11}$'
    ) end;
$$;

create function {{schema}}.extras_total(p jsonb)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum((e ->> 'quantity')::bigint * (e ->> 'unit_amount_minor')::bigint), 0)::bigint
  from jsonb_array_elements(p) e;
$$;

grant execute on function {{schema}}.month_start(date, integer, integer) to authenticated, service_role;
grant execute on function {{schema}}.valid_extras(jsonb) to authenticated, service_role;
grant execute on function {{schema}}.extras_total(jsonb) to authenticated, service_role;

---------------------------------------------------------------------------------------
alter table {{schema}}.subscriptions
  add column purpose text not null default 'managed' check (purpose in ('managed', 'maintenance')),
  add column period text not null default 'year' check (period in ('year', 'month')),
  add column months_per_invoice integer not null default 1 check (months_per_invoice in (1, 3, 6, 12)),
  add column extras jsonb not null default '[]'::jsonb check ({{schema}}.valid_extras(extras)),
  -- Monthly only: the first month Admin invoices, and the day of the month it starts on.
  add column billed_from date,
  add column anchor_day integer check (anchor_day between 1 and 31),
  -- A client who wants to stop: when they said so, and the first day that is not billed.
  add column notice_on date,
  add column stops_on date,
  add constraint subscriptions_notice_pair check ((notice_on is null) = (stops_on is null)),
  add constraint subscriptions_month_schedule check (
    (period = 'month' and next_renewal_on is not null) = (billed_from is not null)
    and (billed_from is null) = (anchor_day is null)
  ),
  drop constraint subscriptions_renewal_after_start,
  add constraint subscriptions_renewal_after_start check (
    next_renewal_on is null or starts_on is null or next_renewal_on > starts_on
    or (next_renewal_on = starts_on and (period = 'month' or purpose = 'maintenance'))
  );

-- What a monthly invoice covers. Both are empty on yearly and all other invoices.
alter table {{schema}}.invoices
  add column renewal_months integer check (renewal_months between 1 and 12),
  add column renewal_until date,
  add constraint invoices_monthly_fields check (
    (renewal_months is null) = (renewal_until is null)
    and (renewal_until is null or (kind = 'renewal' and renewal_until > renewal_for))
  );
create index invoices_monthly_idx on {{schema}}.invoices (contract_id, renewal_for)
  where renewal_until is not null;

alter table {{schema}}.renewal_reminders
  drop constraint renewal_reminders_stage_check,
  add constraint renewal_reminders_stage_check check (stage in ('14d', '3d', 'late'));

alter table {{schema}}.price_list_items
  add column monthly_minor bigint check (monthly_minor is null or monthly_minor >= 0),
  add column setup_minor bigint check (setup_minor is null or setup_minor >= 0),
  drop constraint price_list_items_has_price,
  add constraint price_list_items_has_price check (
    coalesce(managed_year1_minor, renewal_minor, handover_minor, monthly_minor, setup_minor) is not null
  );

---------------------------------------------------------------------------------------
-- The first day a monthly client is not invoiced for yet: walk the live invoices from
-- billed_from. The only place that moves a monthly date, whatever happened to an invoice.
create function {{schema}}.refresh_next_month(p_contract_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub {{schema}}.subscriptions%rowtype;
  v_day date;
  v_until date;
begin
  select * into v_sub from {{schema}}.subscriptions
  where contract_id = p_contract_id and period = 'month' and billed_from is not null
  for update;
  if not found then
    return;
  end if;
  v_day := v_sub.billed_from;
  loop
    select i.renewal_until into v_until from {{schema}}.invoices i
    where i.contract_id = p_contract_id and i.kind = 'renewal' and i.status <> 'void'
      and i.renewal_until is not null and i.renewal_for = v_day;
    exit when not found;
    v_day := v_until + 1;
  end loop;
  if v_day is distinct from v_sub.next_renewal_on then
    update {{schema}}.subscriptions set next_renewal_on = v_day where id = v_sub.id;
  end if;
end;
$$;

create function {{schema}}.invoices_refresh_month()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' and old.renewal_until is not null then
    perform {{schema}}.refresh_next_month(old.contract_id);
  end if;
  if tg_op <> 'DELETE' and new.renewal_until is not null
    and (tg_op = 'INSERT' or old.renewal_until is null or new.contract_id is distinct from old.contract_id) then
    perform {{schema}}.refresh_next_month(new.contract_id);
  end if;
  return null;
end;
$$;

create trigger invoices_refresh_month
  after insert or delete or update of status, contract_id, renewal_for, renewal_until on {{schema}}.invoices
  for each row execute function {{schema}}.invoices_refresh_month();

-- Months on invoices that are not paid, drafts included (someone has to look at those too).
create function {{schema}}.unpaid_months(p_contract_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(i.renewal_months), 0)::integer from {{schema}}.invoices i
  where i.contract_id = p_contract_id and i.renewal_months is not null
    and i.status in ('draft', 'issued', 'partially_paid');
$$;

revoke execute on function {{schema}}.refresh_next_month(uuid) from public, anon, authenticated;
revoke execute on function {{schema}}.invoices_refresh_month() from public, anon, authenticated;
revoke execute on function {{schema}}.unpaid_months(uuid) from public, anon, authenticated;

---------------------------------------------------------------------------------------
-- PAY-06 for yearly invoices only: a monthly date never depends on a payment.
create or replace function {{schema}}.refresh_invoice_status(p_invoice_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice {{schema}}.invoices%rowtype;
  v_paid bigint;
  v_next text;
begin
  select * into v_invoice from {{schema}}.invoices where id = p_invoice_id;
  if v_invoice.status in ('draft', 'void') then
    return v_invoice.status;
  end if;
  select b.paid_minor into v_paid from {{schema}}.invoice_balances b where b.invoice_id = p_invoice_id;
  v_next := case
    when v_paid = 0 then 'issued'
    when v_paid >= v_invoice.total_minor then 'paid'
    else 'partially_paid'
  end;
  if v_next <> v_invoice.status then
    update {{schema}}.invoices set status = v_next, updated_at = now() where id = p_invoice_id;
  end if;
  if v_invoice.kind = 'renewal' and v_invoice.renewal_until is null
    and (v_next = 'paid') <> v_invoice.renewal_applied then
    update {{schema}}.subscriptions
    set next_renewal_on = (next_renewal_on + case when v_next = 'paid' then interval '1 year' else interval '-1 year' end)::date
    where contract_id = v_invoice.contract_id and next_renewal_on is not null and period = 'year';
    update {{schema}}.invoices set renewal_applied = (v_next = 'paid') where id = p_invoice_id;
  end if;
  return v_next;
end;
$$;

-- A monthly invoice is due on the day its first month starts, or today when that has passed.
create or replace function {{schema}}.issue_invoice(p_invoice_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice {{schema}}.invoices%rowtype;
  v_number bigint;
  v_today date := {{schema}}.today_monrovia();
begin
  perform {{schema}}.require_billing_role();
  select * into v_invoice from {{schema}}.invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_invoice.status <> 'draft' then
    raise exception 'Only a draft invoice can be sent' using errcode = '23514';
  end if;
  if v_invoice.total_minor <= 0 then
    raise exception 'An invoice needs a total above zero' using errcode = '23514';
  end if;
  v_number := {{schema}}.next_document_number('invoice');
  update {{schema}}.invoices
  set number = v_number,
      display_number = {{schema}}.next_display_number('invoice', v_today),
      status = 'issued',
      issue_date = v_today,
      due_date = case
        when v_invoice.renewal_until is not null then greatest(v_invoice.renewal_for, v_today)
        else v_today + coalesce(
          v_invoice.payment_terms_days,
          {{schema}}.billing_setting('payment_terms_days', '7')::integer
        )
      end,
      sent_at = now(),
      updated_at = now()
  where id = p_invoice_id;
  return v_number;
end;
$$;

---------------------------------------------------------------------------------------
-- The draft for a subscription's next period. The daily job and "Create the next invoice"
-- both use it, so their invoices are the same. p_months: this invoice only.
create function {{schema}}.renewal_draft(p_subscription_id uuid, p_months integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sub {{schema}}.subscriptions%rowtype;
  v_product text;
  v_today date := {{schema}}.today_monrovia();
  v_from date;
  v_until date;
  v_months integer := 1;
  v_n integer;
  v_limit date;
  v_details text;
  v_id uuid;
begin
  select * into v_sub from {{schema}}.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'Subscription not found' using errcode = 'P0002';
  end if;
  v_from := v_sub.next_renewal_on;
  if v_from is null then
    raise exception 'The subscription starts when the client goes live' using errcode = '23514';
  end if;
  if v_sub.ended_at is not null then
    raise exception 'This subscription has ended' using errcode = '23514';
  end if;
  if v_sub.stops_on is not null and v_from >= v_sub.stops_on then
    raise exception 'This client is stopping, and every period until then has its invoice' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.invoices i
    where i.contract_id = v_sub.contract_id and i.kind = 'renewal'
      and i.renewal_for = v_from and i.status <> 'void'
  ) then
    raise exception 'This renewal period already has an invoice' using errcode = '23514';
  end if;

  if v_sub.period = 'month' then
    v_months := coalesce(p_months, v_sub.months_per_invoice);
    if v_months not in (1, 3, 6, 12) then
      raise exception 'An invoice covers 1, 3, 6 or 12 months' using errcode = '23514';
    end if;
    v_n := (extract(year from v_from) - extract(year from v_sub.billed_from))::integer * 12
      + (extract(month from v_from) - extract(month from v_sub.billed_from))::integer;
    -- Never past the day the client stops, nor into a month that has its own invoice.
    select least(v_sub.stops_on, min(i.renewal_for)) into v_limit
    from {{schema}}.invoices i
    where i.contract_id = v_sub.contract_id and i.kind = 'renewal' and i.status <> 'void'
      and i.renewal_until is not null and i.renewal_for > v_from;
    while v_months > 1
      and {{schema}}.month_start(v_sub.billed_from, v_sub.anchor_day, v_n + v_months) > v_limit loop
      v_months := v_months - 1;
    end loop;
    v_until := {{schema}}.month_start(v_sub.billed_from, v_sub.anchor_day, v_n + v_months) - 1;
  else
    v_until := (v_from + interval '1 year' - interval '1 day')::date;
  end if;

  select k.product into v_product from {{schema}}.contracts k where k.id = v_sub.contract_id;
  v_details := {{schema}}.product_label(v_product) || ', '
    || to_char(v_from, 'FMDD Mon YYYY') || ' to ' || to_char(v_until, 'FMDD Mon YYYY');

  v_id := {{schema}}.save_invoice_draft(null, jsonb_build_object(
    'client_id', v_sub.client_id,
    'kind', 'renewal',
    'contract_id', v_sub.contract_id,
    'renewal_for', v_from,
    'currency', v_sub.currency,
    -- Yearly: due on the renewal date, and never sooner than a week after it is drafted.
    -- Monthly: shown on the draft only; issue_invoice() sets the day the month starts.
    'payment_terms_days', least(greatest(v_from - v_today, case v_sub.period when 'month' then 0 else 7 end), 365),
    'lines', jsonb_build_array(jsonb_build_object(
      'description', case v_sub.purpose
        when 'maintenance' then case v_sub.period when 'month' then 'Monthly maintenance' else 'Yearly maintenance' end
        else case v_sub.period when 'month' then 'Monthly payment' else 'Yearly renewal' end end,
      'details', v_details,
      'quantity', v_months,
      'unit_amount_minor', v_sub.renewal_amount_minor
    )) || coalesce((
      select jsonb_agg(jsonb_build_object(
        'description', trim(e ->> 'name'),
        'details', case v_sub.period when 'month' then 'Per month' else 'Per year' end,
        'quantity', (e ->> 'quantity')::integer * v_months,
        'unit_amount_minor', (e ->> 'unit_amount_minor')::bigint
      ) order by o)
      from jsonb_array_elements(v_sub.extras) with ordinality as x(e, o)
    ), '[]'::jsonb)
  ));
  if v_sub.period = 'month' then
    update {{schema}}.invoices set renewal_months = v_months, renewal_until = v_until where id = v_id;
  end if;
  return v_id;
end;
$$;

revoke execute on function {{schema}}.renewal_draft(uuid, integer) from public, anon, authenticated;

create function {{schema}}.create_renewal_draft(p_subscription_id uuid, p_months integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_billing_role();
  return {{schema}}.renewal_draft(p_subscription_id, p_months);
end;
$$;

revoke execute on function {{schema}}.create_renewal_draft(uuid, integer) from public, anon;
grant execute on function {{schema}}.create_renewal_draft(uuid, integer) to authenticated, service_role;

---------------------------------------------------------------------------------------
-- Where a monthly schedule begins: the first day itself, or, when that was entered long
-- after the fact, the month that is running now. Earlier months are never invoiced late.
create function {{schema}}.first_month(p_starts_on date)
returns date
language sql
stable
set search_path = ''
as $$
  select max(d) from (
    select {{schema}}.month_start(p_starts_on, extract(day from p_starts_on)::integer, n) as d
    from generate_series(0, greatest(0,
      (extract(year from {{schema}}.today_monrovia()) - extract(year from p_starts_on))::integer * 12
      + (extract(month from {{schema}}.today_monrovia()) - extract(month from p_starts_on))::integer)) n
  ) x
  where d <= greatest({{schema}}.today_monrovia(), p_starts_on);
$$;

grant execute on function {{schema}}.first_month(date) to authenticated, service_role;

-- Going live starts the subscription: a yearly one renews a year later, a monthly one is due
-- the same day, and maintenance begins the day after the warranty. Pausing or ending the
-- system does the same to its subscription. Time spent paused is not billed by the month.
create or replace function {{schema}}.deployments_start_subscription()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_sub {{schema}}.subscriptions%rowtype;
  v_today date := {{schema}}.today_monrovia();
  v_start date;
begin
  select * into v_sub from {{schema}}.subscriptions where contract_id = new.contract_id for update;
  if not found then
    return new;
  end if;

  if v_sub.starts_on is null and new.went_live_on is not null then
    v_start := case v_sub.purpose
      when 'maintenance' then coalesce(new.warranty_ends_on, new.went_live_on + 60) + 1
      else new.went_live_on end;
    if v_sub.period = 'month' then
      update {{schema}}.subscriptions
      set starts_on = v_start,
          billed_from = {{schema}}.first_month(v_start),
          anchor_day = extract(day from v_start)::integer,
          next_renewal_on = {{schema}}.first_month(v_start)
      where id = v_sub.id;
    else
      update {{schema}}.subscriptions
      set starts_on = v_start,
          next_renewal_on = case v_sub.purpose
            when 'maintenance' then v_start else (v_start + interval '1 year')::date end
      where id = v_sub.id;
    end if;
  end if;

  if tg_op = 'UPDATE' and new.environment is distinct from old.environment then
    if new.environment = 'paused' then
      update {{schema}}.subscriptions set paused_at = coalesce(paused_at, now()) where id = v_sub.id;
    elsif new.environment = 'ended' then
      update {{schema}}.subscriptions set ended_at = coalesce(ended_at, now()) where id = v_sub.id;
    elsif new.environment = 'live' and old.environment in ('paused', 'ended') then
      update {{schema}}.subscriptions
      set paused_at = null, ended_at = null, notice_on = null, stops_on = null
      where id = v_sub.id;
      -- Back after a pause: a new month starts today, unless the current one is invoiced.
      if v_sub.period = 'month' and v_sub.next_renewal_on < v_today
        and (coalesce(v_sub.paused_at, v_sub.ended_at) at time zone 'Africa/Monrovia')::date < v_today then
        update {{schema}}.subscriptions
        set billed_from = v_today, anchor_day = extract(day from v_today)::integer, next_renewal_on = v_today
        where id = v_sub.id;
      end if;
    end if;
  end if;
  return new;
end;
$$;

-- Also for a system that is ended before it ever went live.
drop trigger deployments_start_subscription on {{schema}}.deployments;
create trigger deployments_start_subscription
  after insert or update on {{schema}}.deployments
  for each row when (new.contract_id is not null)
  execute function {{schema}}.deployments_start_subscription();

---------------------------------------------------------------------------------------
-- LEAD-06, now with `billing_period` ('year' unless given) and `extras`. By the month the
-- contract amount is the setup, paid in full before the work begins.
create or replace function {{schema}}.create_client(p_lead_id uuid, p jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_lead {{schema}}.leads%rowtype;
  v_client uuid;
  v_contract uuid;
  v_plan text := p ->> 'plan';
  v_currency text := p ->> 'currency';
  v_period text := coalesce(p ->> 'billing_period', 'year');
begin
  if p_lead_id is not null then
    select * into v_lead from {{schema}}.leads where id = p_lead_id for update;
    if not found then
      raise exception 'This lead was not found' using errcode = 'P0002';
    end if;
    if v_lead.converted_client_id is not null then
      raise exception 'This lead was already converted' using errcode = '23514';
    end if;
  end if;

  insert into {{schema}}.clients (name, country, city, address, source_lead_id)
  values (p ->> 'name', p ->> 'country', p ->> 'city', p ->> 'address', p_lead_id)
  returning id into v_client;

  insert into {{schema}}.client_contacts (client_id, name, title, email, phone, is_primary, is_billing)
  values (
    v_client, p ->> 'contact_name', p ->> 'contact_title', p ->> 'contact_email',
    p ->> 'contact_phone', true, true
  );

  insert into {{schema}}.contracts (client_id, product, plan, total_minor, currency, signed_on, milestone_scheme)
  values (
    v_client, p ->> 'product', v_plan, (p ->> 'total_minor')::bigint, v_currency,
    (p ->> 'signed_on')::date,
    case when v_plan = 'managed' and v_period = 'month' then '{100}'::integer[]
      else coalesce(
        (select array_agg(x::integer order by o) from jsonb_array_elements_text(p -> 'milestone_scheme') with ordinality as s(x, o)),
        '{50,30,20}'
      ) end
  )
  returning id into v_contract;

  insert into {{schema}}.deployments (client_id, contract_id, target_go_live, hosting_cost_minor_per_month, hosting_cost_currency)
  values (
    v_client, v_contract, (p ->> 'target_go_live')::date,
    (p ->> 'hosting_cost_minor')::bigint,
    case when p ->> 'hosting_cost_minor' is not null then coalesce(p ->> 'hosting_cost_currency', 'USD') end
  );

  if v_plan = 'managed' then
    if p ->> 'renewal_minor' is null then
      raise exception 'A Managed plan needs a % amount', case v_period when 'month' then 'monthly' else 'yearly renewal' end
        using errcode = '23514';
    end if;
    insert into {{schema}}.subscriptions (client_id, contract_id, renewal_amount_minor, currency, period, extras)
    values (v_client, v_contract, (p ->> 'renewal_minor')::bigint, v_currency, v_period,
      coalesce(nullif(p -> 'extras', 'null'::jsonb), '[]'::jsonb));
  end if;

  if p_lead_id is not null then
    update {{schema}}.leads set converted_client_id = v_client, stage = 'won' where id = p_lead_id;
  end if;
  return v_client;
end;
$$;

---------------------------------------------------------------------------------------
-- Changes how a client pays. `p`: period, amount_minor, months_per_invoice, extras and
-- next_on (left out or null keeps the date). Runs with the caller's access.
create function {{schema}}.save_subscription(p_subscription_id uuid, p jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_sub {{schema}}.subscriptions%rowtype;
  v_period text := p ->> 'period';
  v_next date;
  v_moved boolean;
begin
  select * into v_sub from {{schema}}.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'This subscription was not found' using errcode = 'P0002';
  end if;
  v_next := coalesce((p ->> 'next_on')::date, v_sub.next_renewal_on);
  v_moved := v_next is distinct from v_sub.next_renewal_on;

  if v_sub.starts_on is null and v_moved then
    raise exception 'The dates start when the client goes live' using errcode = '23514';
  end if;
  if v_period <> v_sub.period and exists (
    select 1 from {{schema}}.invoices i
    where i.contract_id = v_sub.contract_id and i.kind = 'renewal'
      and i.status in ('draft', 'issued', 'partially_paid')
  ) then
    raise exception 'This client has an open invoice. It must be paid, voided or deleted before you change between yearly and monthly'
      using errcode = '23514';
  end if;
  -- From month to year before anything was invoiced: the year that is running is the first.
  if v_period = 'year' and v_sub.period = 'month' and not v_moved
    and v_sub.purpose = 'managed' and v_next = v_sub.starts_on then
    v_next := (v_next + interval '1 year')::date;
  end if;
  if v_next < v_sub.starts_on then
    raise exception 'The date cannot be before the start, %', to_char(v_sub.starts_on, 'FMDD Mon YYYY')
      using errcode = '23514';
  end if;
  if v_period = 'month' and v_moved and exists (
    select 1 from {{schema}}.invoices i
    where i.contract_id = v_sub.contract_id and i.kind = 'renewal' and i.status <> 'void'
      and i.renewal_until >= v_next
  ) then
    raise exception 'Those days are already on an invoice. Void that invoice first, or choose a later date'
      using errcode = '23514';
  end if;
  if v_sub.stops_on is not null and (v_moved or v_period <> v_sub.period) then
    raise exception 'This client is stopping. Take that back first' using errcode = '23514';
  end if;

  update {{schema}}.subscriptions
  set period = v_period,
      renewal_amount_minor = (p ->> 'amount_minor')::bigint,
      months_per_invoice = case v_period when 'month'
        then coalesce((p ->> 'months_per_invoice')::integer, v_sub.months_per_invoice) else 1 end,
      extras = coalesce(nullif(p -> 'extras', 'null'::jsonb), v_sub.extras),
      next_renewal_on = v_next,
      billed_from = case
        when v_period = 'year' or v_next is null then null
        when v_moved or v_sub.period = 'year' then v_next
        else v_sub.billed_from end,
      anchor_day = case
        when v_period = 'year' or v_next is null then null
        when v_moved or v_sub.period = 'year' then extract(day from v_next)::integer
        else v_sub.anchor_day end
  where id = v_sub.id;
end;
$$;

-- Maintenance for a client who bought the system: from the day after the warranty (or
-- p_starts_on), only when the client wants it. An ended one can be started again.
create function {{schema}}.add_maintenance(
  p_contract_id uuid, p_period text, p_amount_minor bigint, p_starts_on date default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_contract {{schema}}.contracts%rowtype;
  v_live record;
  v_start date;
  v_first date;
  v_id uuid;
begin
  select * into v_contract from {{schema}}.contracts where id = p_contract_id;
  if not found then
    raise exception 'This contract was not found' using errcode = 'P0002';
  end if;
  if v_contract.plan <> 'handover' then
    raise exception 'Maintenance is for Handover clients; a Managed plan includes it' using errcode = '23514';
  end if;
  if exists (
    select 1 from {{schema}}.subscriptions s
    where s.contract_id = p_contract_id and s.ended_at is null
      and (s.stops_on is null or s.stops_on > {{schema}}.today_monrovia())
  ) then
    raise exception 'This client already has maintenance' using errcode = '23514';
  end if;
  select d.went_live_on, d.warranty_ends_on into v_live from {{schema}}.deployments d
  where d.contract_id = p_contract_id and d.went_live_on is not null
  order by d.created_at desc limit 1;
  if v_live.went_live_on is null and p_starts_on is not null then
    raise exception 'The date is set when the client goes live' using errcode = '23514';
  end if;
  if v_live.went_live_on is not null then
    v_start := coalesce(p_starts_on, greatest(
      coalesce(v_live.warranty_ends_on, v_live.went_live_on + 60) + 1, {{schema}}.today_monrovia()));
    if v_start <= coalesce(v_live.warranty_ends_on, v_live.went_live_on) then
      raise exception 'The warranty is free until %', to_char(v_live.warranty_ends_on, 'FMDD Mon YYYY')
        using errcode = '23514';
    end if;
    v_first := case p_period when 'month' then {{schema}}.first_month(v_start) else v_start end;
  end if;
  insert into {{schema}}.subscriptions as s (
    client_id, contract_id, purpose, period, renewal_amount_minor, currency,
    starts_on, next_renewal_on, billed_from, anchor_day
  )
  values (
    v_contract.client_id, p_contract_id, 'maintenance', p_period, p_amount_minor, v_contract.currency,
    v_start, v_first,
    case p_period when 'month' then v_first end,
    case p_period when 'month' then extract(day from v_start)::integer end
  )
  on conflict (contract_id) do update
  set purpose = 'maintenance', period = excluded.period, renewal_amount_minor = excluded.renewal_amount_minor,
      currency = excluded.currency, starts_on = excluded.starts_on, next_renewal_on = excluded.next_renewal_on,
      billed_from = excluded.billed_from, anchor_day = excluded.anchor_day, months_per_invoice = 1,
      extras = '[]'::jsonb, paused_at = null, ended_at = null, notice_on = null, stops_on = null
  returning s.id into v_id;
  return v_id;
end;
$$;

-- A client wants to stop (BIL-09). By the month: 30 days' notice, then to the end of the
-- month that has started, and never before the last day already invoiced. By the year: when
-- the year they paid for ends. Not started yet: it ends at once. Returns the first free day.
create function {{schema}}.stop_subscription(p_subscription_id uuid, p_notice_on date)
returns date
language plpgsql
set search_path = ''
as $$
declare
  v_sub {{schema}}.subscriptions%rowtype;
  v_today date := {{schema}}.today_monrovia();
  v_stop date;
  v_invoiced date;
  v_n integer := 0;
begin
  select * into v_sub from {{schema}}.subscriptions where id = p_subscription_id for update;
  if not found then
    raise exception 'This subscription was not found' using errcode = 'P0002';
  end if;
  if v_sub.ended_at is not null then
    raise exception 'This subscription has ended' using errcode = '23514';
  end if;
  if p_notice_on is null or p_notice_on > v_today or p_notice_on < v_today - 365 then
    raise exception 'Enter the day the client told you, today or earlier' using errcode = '23514';
  end if;
  if v_sub.next_renewal_on is null then
    update {{schema}}.subscriptions set ended_at = now() where id = v_sub.id;
    return v_today;
  end if;
  if v_sub.period = 'month' then
    v_stop := v_sub.billed_from;
    while v_stop < p_notice_on + 30 loop
      v_n := v_n + 1;
      v_stop := {{schema}}.month_start(v_sub.billed_from, v_sub.anchor_day, v_n);
    end loop;
    select max(i.renewal_until) + 1 into v_invoiced from {{schema}}.invoices i
    where i.contract_id = v_sub.contract_id and i.kind = 'renewal' and i.status <> 'void';
    v_stop := greatest(v_stop, v_invoiced);
  else
    v_stop := greatest(v_sub.next_renewal_on, v_today);
  end if;
  update {{schema}}.subscriptions set notice_on = p_notice_on, stops_on = v_stop where id = v_sub.id;
  return v_stop;
end;
$$;

-- The client stays after all.
create function {{schema}}.keep_subscription(p_subscription_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update {{schema}}.subscriptions set notice_on = null, stops_on = null
  where id = p_subscription_id and stops_on is not null and ended_at is null;
  if not found then
    raise exception 'This client is not stopping' using errcode = '23514';
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['save_subscription(uuid, jsonb)', 'add_maintenance(uuid, text, bigint, date)',
    'stop_subscription(uuid, date)', 'keep_subscription(uuid)']
  loop
    execute format('revoke execute on function {{schema}}.%s from public, anon', f);
    execute format('grant execute on function {{schema}}.%s to authenticated, service_role', f);
  end loop;
end;
$$;

---------------------------------------------------------------------------------------
-- As before for yearly subscriptions, with the monthly states:
--   grace: a sent invoice is past its due date; pause_flag: for 14 days or more;
--   due_soon: an invoice is waiting; stopping, stop_now: the client gave notice.
drop function {{schema}}.subscription_overview(date);
create function {{schema}}.subscription_overview(p_today date default null)
returns table (
  subscription_id uuid,
  client_id uuid,
  client_name text,
  contract_id uuid,
  product text,
  renewal_amount_minor bigint,
  currency text,
  next_renewal_on date,
  days_to_renewal integer,
  state text,
  pause_flag_on date,
  invoice_id uuid,
  invoice_number text,
  invoice_status text,
  invoice_due_on date,
  reminder_14d text,
  reminder_3d text,
  is_sample boolean,
  purpose text,
  period text,
  months_per_invoice integer,
  amount_minor bigint,
  paid_until date,
  days_late integer,
  unpaid_months integer,
  stops_on date,
  invoice_for date,
  reminder_late text
)
language sql
stable
set search_path = ''
as $$
  with today as (select coalesce(p_today, {{schema}}.today_monrovia()) as d),
  rows as (
    select s.*, c.name as client_name, k.product, t.d as today,
      i.id as invoice_id, i.display_number, i.status as raw_status, i.due_date, i.renewal_for,
      o.first_open, coalesce(o.unpaid_months, 0) as unpaid_months, o.oldest_due,
      case s.period when 'month' then greatest(t.d - o.oldest_due, 0)
        else greatest(t.d - s.next_renewal_on, 0) end as days_late
    from {{schema}}.subscriptions s
    cross join today t
    join {{schema}}.clients c on c.id = s.client_id
    join {{schema}}.contracts k on k.id = s.contract_id
    left join lateral (
      select min(x.renewal_for) as first_open, sum(x.renewal_months)::integer as unpaid_months,
        min(x.due_date) filter (where x.status <> 'draft') as oldest_due
      from {{schema}}.invoices x
      where s.period = 'month' and x.contract_id = s.contract_id and x.renewal_until is not null
        and x.status in ('draft', 'issued', 'partially_paid')
    ) o on true
    -- Yearly: the invoice for the coming renewal. Monthly: the oldest open one, else the last.
    left join lateral (
      select x.* from {{schema}}.invoices x
      where x.contract_id = s.contract_id and x.kind = 'renewal' and x.status <> 'void'
        and case s.period when 'month' then x.renewal_until is not null
          else x.renewal_until is null and x.renewal_for = s.next_renewal_on end
      order by (x.status = 'paid'), case when x.status <> 'paid' then x.renewal_for end, x.renewal_for desc
      limit 1
    ) i on true
  )
  select
    r.id, r.client_id, r.client_name, r.contract_id, r.product, r.renewal_amount_minor, r.currency,
    r.next_renewal_on,
    (r.next_renewal_on - r.today)::integer,
    case
      when r.ended_at is not null then 'ended'
      when r.paused_at is not null then 'paused'
      when r.next_renewal_on is null then 'starts_at_go_live'
      when r.period = 'month' and r.days_late >= 14 and {{schema}}.job_rule_on('pause_flag') then 'pause_flag'
      when r.period = 'month' and r.days_late > 0 then 'grace'
      when r.stops_on <= r.today then case r.purpose when 'maintenance' then 'ended' else 'stop_now' end
      when r.stops_on is not null then 'stopping'
      when r.period = 'month' and r.unpaid_months > 0 then 'due_soon'
      when r.period = 'month' then 'active'
      when r.next_renewal_on - r.today > 30 then 'active'
      when r.next_renewal_on >= r.today then 'due_soon'
      when r.days_late >= 30 and {{schema}}.job_rule_on('pause_flag') then 'pause_flag'
      else 'grace'
    end,
    case when r.period = 'month' then r.oldest_due + 14
      when r.next_renewal_on is not null then r.next_renewal_on + 30 end,
    r.invoice_id, r.display_number,
    case
      when r.raw_status in ('issued', 'partially_paid') and r.due_date < r.today then 'overdue'
      else r.raw_status
    end,
    r.due_date,
    (select x.status from {{schema}}.renewal_reminders x where x.invoice_id = r.invoice_id and x.stage = '14d'),
    (select x.status from {{schema}}.renewal_reminders x where x.invoice_id = r.invoice_id and x.stage = '3d'),
    r.is_sample,
    r.purpose, r.period, r.months_per_invoice,
    r.renewal_amount_minor + {{schema}}.extras_total(r.extras),
    case
      when r.period = 'month' and least(r.next_renewal_on, r.first_open) > r.billed_from
        then least(r.next_renewal_on, r.first_open) - 1
      when r.period = 'year' and r.next_renewal_on > r.starts_on then r.next_renewal_on - 1
    end,
    coalesce(r.days_late, 0)::integer,
    r.unpaid_months,
    r.stops_on,
    r.renewal_for,
    (select x.status from {{schema}}.renewal_reminders x where x.invoice_id = r.invoice_id and x.stage = 'late')
  from rows r
  order by (r.ended_at is not null), (r.paused_at is not null), r.next_renewal_on nulls last, r.client_name;
$$;

revoke execute on function {{schema}}.subscription_overview(date) from public, anon;
grant execute on function {{schema}}.subscription_overview(date) to authenticated, service_role;

---------------------------------------------------------------------------------------
-- "Needs attention" (SPEC-ADMIN.md 7), with monthly clients and clients who gave notice.
create or replace function {{schema}}.attention_items(p_today date default null)
returns table (
  kind text,
  record_id uuid,
  title text,
  detail text,
  href text,
  since timestamptz,
  sort_order integer
)
language sql
stable
set search_path = ''
as $$
  with today as (select coalesce(p_today, {{schema}}.today_monrovia()) as d),
  overdue as (
    select i.id, i.kind, i.display_number, i.due_date, i.contract_id, i.renewal_for, i.renewal_until, c.name,
      i.total_minor - b.paid_minor as balance, i.currency
    from {{schema}}.invoices i
    join {{schema}}.invoice_balances b on b.invoice_id = i.id
    join {{schema}}.clients c on c.id = i.party_id
    cross join today t
    where i.status in ('issued', 'partially_paid') and i.due_date < t.d
  ),
  subs as (select * from {{schema}}.subscription_overview(p_today)),
  new_leads as (
    select count(*)::integer as n, max(l.created_at) as latest,
      string_agg(l.organization, ', ' order by l.created_at desc) as names
    from {{schema}}.leads l where l.stage = 'new'
  )
  -- Overdue invoices; a renewal also names its pause date.
  select 'overdue', o.id,
    case when o.renewal_until is not null
      then o.name || ': monthly invoice ' || (t.d - o.due_date) || ' days overdue'
      when o.kind = 'renewal'
      then o.name || ': renewal ' || (t.d - o.due_date) || ' days overdue'
      else o.name || ': invoice ' || coalesce(o.display_number, '') || ' ' || (t.d - o.due_date) || ' days overdue'
    end,
    'Invoice ' || coalesce(o.display_number, '') || ' · ' || {{schema}}.money_text(o.balance, o.currency)
      || case when o.kind = 'renewal' and o.renewal_for is not null and {{schema}}.job_rule_on('pause_flag')
           then ' · pause flag on ' || to_char(
             case when o.renewal_until is not null then o.due_date + 14 else o.renewal_for + 30 end, 'FMDD Mon')
           else '' end,
    '/invoices/' || o.id,
    ((o.due_date + 1)::timestamp at time zone 'Africa/Monrovia'),
    1
  from overdue o cross join today t
  union all
  -- 30 days past the renewal date: an admin exports the data and pauses by hand.
  select 'pause_flag', s.client_id,
    case when s.period = 'month'
      then 'Pause flag: ' || s.client_name || ' is ' || s.days_late || ' days late'
      else 'Pause flag: ' || s.client_name || ' is ' || (-s.days_to_renewal) || ' days past renewal' end,
    case
      when s.purpose = 'maintenance' then 'Their maintenance is not paid. Call them before you do more work'
      when s.period = 'month' then 'Call them. You may pause the system, after you export their data'
      else 'Export their data, send it to them, then pause the system by hand' end
      || case when s.period = 'month' and s.unpaid_months >= 2
           then ' · no new invoices until they pay or you decide' else '' end,
    '/clients/' || s.client_id,
    (s.pause_flag_on::timestamp at time zone 'Africa/Monrovia'),
    2
  from subs s where s.state = 'pause_flag'
  union all
  -- Follow-ups due today or tomorrow (and any already missed).
  select 'follow_up', l.id,
    coalesce(nullif(l.next_step, ''), 'Follow up') || ': ' || l.name || ', ' || l.organization,
    case
      when l.follow_up_on < t.d then 'Follow-up was due ' || to_char(l.follow_up_on, 'FMDD Mon')
      when l.follow_up_on = t.d then 'Follow-up due today'
      else 'Follow-up due tomorrow, ' || to_char(l.follow_up_on, 'FMDD Mon')
    end,
    '/leads/' || l.id,
    (((l.follow_up_on - 1))::timestamp at time zone 'Africa/Monrovia'),
    3
  from {{schema}}.leads l cross join today t
  where l.follow_up_on <= t.d + 1 and l.stage in ('new', 'contacted', 'demo_booked', 'quoted')
  union all
  -- New leads nobody has contacted, as one item.
  select 'new_leads', null::uuid,
    case when n.n = 1 then '1 new lead not contacted yet' else n.n || ' new leads not contacted yet' end,
    left(n.names, 120),
    '/leads?stage=new',
    n.latest,
    4
  from new_leads n where n.n > 0
  union all
  -- Renewals within 30 days, and renewals past their date without an overdue invoice.
  select 'renewal', s.client_id,
    case when s.days_to_renewal >= 0
      then s.client_name || case s.purpose when 'maintenance' then ': maintenance due in ' else ' renews in ' end
        || s.days_to_renewal || ' days'
      else s.client_name || ' renewal was due ' || to_char(s.next_renewal_on, 'FMDD Mon')
    end,
    case
      when s.invoice_id is null then 'No renewal invoice yet · ' || {{schema}}.money_text(s.amount_minor, s.currency)
      when s.invoice_status = 'draft' then 'Renewal invoice ready to send · ' || {{schema}}.money_text(s.amount_minor, s.currency)
      when s.invoice_status = 'paid' then 'Renewal invoice paid'
      else 'Renewal invoice sent · ' || {{schema}}.money_text(s.amount_minor, s.currency)
        || coalesce(' due ' || to_char(s.invoice_due_on, 'FMDD Mon'), '')
    end,
    case when s.invoice_id is not null then '/invoices/' || s.invoice_id else '/subscriptions' end,
    ((s.next_renewal_on - 30)::timestamp at time zone 'Africa/Monrovia'),
    5
  from subs s
  where s.period = 'year' and s.state in ('due_soon', 'grace')
    and not (s.state = 'grace' and s.invoice_status = 'overdue')
  union all
  -- Monthly: an invoice to send, or a month that starts within 7 days without one.
  select 'renewal', s.client_id,
    s.client_name || case when s.invoice_status = 'draft'
      then ': invoice for ' || to_char(s.invoice_for, 'FMDD Mon') || ' ready to send'
      else ': no invoice yet for ' || to_char(s.next_renewal_on, 'FMDD Mon') end,
    case s.purpose when 'maintenance' then 'Monthly maintenance · ' else 'Monthly payment · ' end
      || {{schema}}.money_text(s.amount_minor, s.currency) || ' a month',
    case when s.invoice_status = 'draft' then '/invoices/' || s.invoice_id else '/clients/' || s.client_id end,
    -- A draft is news from the moment it was made, whatever month it is for.
    case when s.invoice_status = 'draft'
      then (select i.created_at from {{schema}}.invoices i where i.id = s.invoice_id)
      else (s.next_renewal_on - 7)::timestamp at time zone 'Africa/Monrovia' end,
    5
  from subs s cross join today t
  where s.period = 'month' and s.state in ('active', 'due_soon', 'grace', 'pause_flag', 'stopping', 'stop_now')
    and (s.invoice_status = 'draft'
      or (s.next_renewal_on <= t.d + 7 and s.unpaid_months < 2
        and (s.stops_on is null or s.next_renewal_on < s.stops_on)))
  union all
  -- A client who gave notice: a week before the last day, and until the system is ended.
  select 'stopping', s.client_id,
    s.client_name || case when s.state = 'stop_now' then ' has stopped' else ' stops on ' || to_char(s.stops_on, 'FMDD Mon') end,
    case when s.purpose = 'maintenance' then 'Their maintenance ends. There are no more invoices'
      when s.state = 'stop_now' then 'Send them their data, then set the system to Ended'
      else 'Export their data and send it to them. There are no more invoices' end,
    '/clients/' || s.client_id,
    ((s.stops_on - 7)::timestamp at time zone 'Africa/Monrovia'),
    2
  from subs s cross join today t
  where s.state = 'stop_now' or (s.state = 'stopping' and s.stops_on <= t.d + 7)
  union all
  -- Handover warranties ending within 45 days.
  select 'warranty', d.client_id,
    c.name || ' warranty ends ' || to_char(d.warranty_ends_on, 'FMDD Mon'),
    case when m.id is null then 'Handover plan · offer maintenance before it ends'
      else 'Handover plan · maintenance is arranged' end,
    '/clients/' || d.client_id,
    ((d.warranty_ends_on - 45)::timestamp at time zone 'Africa/Monrovia'),
    6
  from {{schema}}.deployments d
  join {{schema}}.clients c on c.id = d.client_id
  left join {{schema}}.subscriptions m
    on m.contract_id = d.contract_id and m.purpose = 'maintenance' and m.ended_at is null
  cross join today t
  where d.warranty_ends_on between t.d and t.d + 45
    and d.environment not in ('ended')
    and {{schema}}.job_rule_on('warranty_flag')
  order by 7, 6;
$$;


---------------------------------------------------------------------------------------
-- The daily job (SPEC-ADMIN.md 10), as in 0007 with the monthly rules.
create or replace function {{schema}}.daily_job(p_email boolean default false, p_trigger text default 'schedule')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := {{schema}}.today_monrovia();
  v_run uuid;
  v_sub record;
  v_inv record;
  v_id uuid;
  v_rid uuid;
  v_renewals jsonb := '[]'::jsonb;
  v_reminders jsonb := '[]'::jsonb;
  v_grace integer;
  v_pause integer := 0;
  v_warranty integer := 0;
  v_summary jsonb;
  v_parts text[] := '{}';
  v_failed jsonb := '[]'::jsonb;
begin
  if (select auth.uid()) is not null then
    raise exception 'Only the scheduled job runs this' using errcode = '42501';
  end if;
  if p_trigger not in ('schedule', 'manual') then
    raise exception 'Unknown trigger' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.daily_job'));
  insert into {{schema}}.job_runs (run_on, trigger) values (v_today, p_trigger) returning id into v_run;

  -- Invoices for the coming period: 30 days before a yearly renewal, 7 days before a month.
  -- A client that cannot be invoiced is counted and named; the others still get theirs.
  if {{schema}}.job_rule_on('renewal_invoice') then
    for v_sub in
      select s.id, s.contract_id, s.period, c.name
      from {{schema}}.subscriptions s
      join {{schema}}.clients c on c.id = s.client_id
      where s.paused_at is null and s.ended_at is null
        and s.next_renewal_on <= v_today + case s.period when 'month' then 7 else 30 end
        and (s.stops_on is null or s.next_renewal_on < s.stops_on)
        and not exists (
          select 1 from {{schema}}.invoices i
          where i.kind = 'renewal' and i.contract_id = s.contract_id
            and i.renewal_for = s.next_renewal_on and i.status <> 'void'
        )
      order by s.next_renewal_on
    loop
      -- More than once only for a monthly client whose earlier month is missing too. Two
      -- months unpaid stop it (BIL-07), so there are never more than two rounds.
      loop
        exit when v_sub.period = 'month' and ({{schema}}.unpaid_months(v_sub.contract_id) >= 2 or not exists (
          select 1 from {{schema}}.subscriptions s
          where s.id = v_sub.id and s.next_renewal_on <= v_today + 7
            and (s.stops_on is null or s.next_renewal_on < s.stops_on)
        ));
        begin
          v_id := {{schema}}.renewal_draft(v_sub.id);
          if p_email then
            perform {{schema}}.issue_invoice(v_id);
          end if;
          v_renewals := v_renewals || jsonb_build_object('invoice_id', v_id, 'sent', p_email);
        exception when others then
          v_failed := v_failed || jsonb_build_object('client', v_sub.name, 'reason', sqlerrm);
          exit;
        end;
        exit when v_sub.period = 'year';
      end loop;
    end loop;
  end if;

  -- Yearly: reminders 14 and 3 days before the renewal invoice is due, while unpaid.
  -- Monthly: one reminder when it is 3 days late (BIL-06).
  if {{schema}}.job_rule_on('reminders') then
    for v_inv in
      select i.id, case when i.renewal_until is not null then 'late'
        when i.due_date - v_today <= 3 then '3d' else '14d' end as stage
      from {{schema}}.invoices i
      where i.kind = 'renewal' and i.status in ('issued', 'partially_paid')
        and i.due_date is not null
        and case when i.renewal_until is not null then v_today - i.due_date between 3 and 13
          else i.due_date - v_today between 0 and 14 end
    loop
      v_rid := null;
      insert into {{schema}}.renewal_reminders (invoice_id, stage, status)
      values (v_inv.id, v_inv.stage, case when p_email then 'queued' else 'skipped_disabled' end)
      on conflict (invoice_id, stage) do nothing
      returning id into v_rid;
      if v_rid is not null then
        v_reminders := v_reminders || jsonb_build_object(
          'reminder_id', v_rid, 'invoice_id', v_inv.id, 'stage', v_inv.stage, 'queued', p_email);
      end if;
    end loop;
  end if;

  -- Grace, pause flags and warranties are worked out from dates; the run counts them.
  select count(*) filter (where state = 'grace'), count(*) filter (where state = 'pause_flag')
  into v_grace, v_pause
  from {{schema}}.subscription_overview(v_today);
  if {{schema}}.job_rule_on('warranty_flag') then
    select count(*) into v_warranty from {{schema}}.deployments
    where warranty_ends_on between v_today and v_today + 45 and environment <> 'ended';
  end if;

  v_summary := jsonb_build_object(
    'renewal_invoices', jsonb_array_length(v_renewals),
    'renewal_invoices_sent', p_email,
    'reminders', jsonb_array_length(v_reminders),
    'grace', v_grace,
    'pause_flags', v_pause,
    'warranties', v_warranty,
    'not_made', v_failed
  );
  if jsonb_array_length(v_renewals) > 0 then
    v_parts := v_parts || (jsonb_array_length(v_renewals) || ' renewal invoice'
      || case when jsonb_array_length(v_renewals) = 1 then '' else 's' end
      || case when p_email then ' sent' else ' drafted' end);
  end if;
  if jsonb_array_length(v_reminders) > 0 then
    v_parts := v_parts || (jsonb_array_length(v_reminders) || ' reminder'
      || case when jsonb_array_length(v_reminders) = 1 then '' else 's' end
      || case when p_email then ' queued' else ' due (email is off)' end);
  end if;
  if jsonb_array_length(v_failed) > 0 then
    v_parts := v_parts || ('no invoice could be made for '
      || (select string_agg(distinct x ->> 'client', ', ') from jsonb_array_elements(v_failed) x));
  end if;
  if v_grace > 0 then v_parts := v_parts || (v_grace || ' in grace period'); end if;
  if v_pause > 0 then
    v_parts := v_parts || (v_pause || ' pause flag' || case when v_pause = 1 then '' else 's' end);
  end if;
  if v_warranty > 0 then
    v_parts := v_parts || (v_warranty || ' warrant' || case when v_warranty = 1 then 'y' else 'ies' end
      || ' ending soon');
  end if;

  update {{schema}}.job_runs set finished_at = now(), summary = v_summary where id = v_run;
  perform {{schema}}.log_event(
    'system', 'daily_job',
    'Daily job ran: ' || coalesce(nullif(array_to_string(v_parts, ', '), ''), 'nothing to do'),
    null, 'system', 'job_runs', v_run::text, v_summary
  );
  return jsonb_build_object(
    'run_id', v_run, 'renewals', v_renewals, 'reminders', v_reminders, 'summary', v_summary);
end;
$$;
