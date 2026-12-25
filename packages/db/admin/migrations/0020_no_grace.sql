-- When a subscription ends (docs/no-grace-plan.md, approved 25 December 2026; rules END-01 to
-- END-12 in docs/SPEC-ADMIN.md 9.8). No grace period and no pause flag any more:
--   * a system is open until the last day that is paid, never less than 7 days after its
--     invoice was sent, and never closed for an invoice that was not sent;
--   * after that day it can only be looked at and exported, for 30 days; then it is closed;
--   * each system asks for its own dates (system_access) and closes itself.
-- Maintenance never closes anything: only support and updates stop.

alter table {{schema}}.subscriptions
  -- Open at least until this day, whatever the invoices say: "Give more days".
  add column keep_open_until date,
  add column keep_open_reason text check (keep_open_reason is null or length(trim(keep_open_reason)) between 3 and 200),
  add constraint subscriptions_keep_open_pair check ((keep_open_until is null) = (keep_open_reason is null));

-- Clients of before this rule were promised 30 days after the renewal date. They keep that
-- for the renewal that comes next; paying it moves the date a year past this day.
update {{schema}}.subscriptions
set keep_open_until = next_renewal_on + 30, keep_open_reason = 'Signed when the Terms gave 30 days'
where purpose = 'managed' and next_renewal_on is not null and ended_at is null;

alter table {{schema}}.invoices add column paid_until date;

alter table {{schema}}.renewal_reminders
  drop constraint renewal_reminders_stage_check,
  add constraint renewal_reminders_stage_check check (stage in ('14d', '3d', '7d', '1d'));

-- When each system last asked for its dates. Not in the activity log: it is every hour.
create table {{schema}}.system_switch (
  deployment_id uuid primary key references {{schema}}.deployments (id) on delete cascade,
  asked_at timestamptz not null default now()
);
alter table {{schema}}.system_switch enable row level security;
create policy system_switch_read on {{schema}}.system_switch
  for select to authenticated using ((select {{schema}}.current_admin_ok()));
revoke insert, update, delete on {{schema}}.system_switch from authenticated;

---------------------------------------------------------------------------------------
-- The dates of every running subscription. paid_end: the last day that is paid. invoice_id:
-- the invoice for the days after it, while that is not paid. open_until is null while nothing
-- was sent for those days: a mistake at Corex never closes a client.
create function {{schema}}.subscription_access(p_today date default null)
returns table (
  subscription_id uuid,
  contract_id uuid,
  paid_end date,
  invoice_id uuid,
  open_until date,
  view_until date
)
language sql
stable
set search_path = ''
as $$
  select x.id, x.contract_id, x.paid_end, x.invoice_id, x.open_until, x.open_until + 30
  from (
    select s.id, s.contract_id, e.paid_end, i.id as invoice_id,
      case
        when s.stops_on is not null and e.paid_end + 1 >= s.stops_on
          then greatest(s.stops_on - 1, s.keep_open_until)
        when i.status in ('issued', 'partially_paid') then greatest(e.paid_end, i.due_date, s.keep_open_until)
        when e.paid_end >= coalesce(p_today, {{schema}}.today_monrovia()) then greatest(e.paid_end, s.keep_open_until)
      end as open_until
    from {{schema}}.subscriptions s
    left join lateral (
      select v.id, v.status, v.due_date, v.renewal_for from {{schema}}.invoices v
      where v.contract_id = s.contract_id and v.kind = 'renewal' and v.status in ('draft', 'issued', 'partially_paid')
        and case s.period when 'month' then v.renewal_until is not null
          else v.renewal_until is null and v.renewal_for = s.next_renewal_on end
      order by v.renewal_for limit 1
    ) i on true
    cross join lateral (
      select least(s.next_renewal_on, case s.period when 'month' then i.renewal_for end) - 1 as paid_end
    ) e
    where s.next_renewal_on is not null and s.ended_at is null and s.paused_at is null
  ) x;
$$;

revoke execute on function {{schema}}.subscription_access(date) from public, anon;
grant execute on function {{schema}}.subscription_access(date) to authenticated, service_role;

-- What one system is told, by the id of its deployment. Null dates: nothing closes it.
-- unpaid: an invoice waits; stopping: the client gave notice.
create function {{schema}}.system_access(p_deployment_id uuid)
returns table (today date, open_until date, view_until date, unpaid boolean, stopping boolean)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := {{schema}}.today_monrovia();
  v_system record;
begin
  select d.environment, d.contract_id, k.plan, s.id as subscription_id,
    s.paused_at is not null or s.ended_at is not null as stopped, s.stops_on is not null as stopping
  into v_system
  from {{schema}}.deployments d
  left join {{schema}}.contracts k on k.id = d.contract_id
  left join {{schema}}.subscriptions s on s.contract_id = d.contract_id
  where d.id = p_deployment_id;
  if not found then
    return;
  end if;
  insert into {{schema}}.system_switch as w (deployment_id) values (p_deployment_id)
  on conflict (deployment_id) do update set asked_at = now() where w.asked_at < now() - interval '10 minutes';

  if v_system.plan is distinct from 'managed' or v_system.environment in ('setup', 'staging') then
    return query select v_today, null::date, null::date, false, false;
  elsif v_system.environment in ('paused', 'ended') or v_system.stopped then
    return query select v_today, v_today - 1, v_today - 1, false, true;
  else
    return query
    select v_today, a.open_until, a.view_until, coalesce(i.status in ('issued', 'partially_paid'), false),
      coalesce(v_system.stopping, false)
    from (select 1) one
    left join {{schema}}.subscription_access() a on a.subscription_id = v_system.subscription_id
    left join {{schema}}.invoices i on i.id = a.invoice_id;
  end if;
end;
$$;

revoke execute on function {{schema}}.system_access(uuid) from public, anon, authenticated;
grant execute on function {{schema}}.system_access(uuid) to service_role;

---------------------------------------------------------------------------------------
-- The owner is the person who was here first. Nothing to set, so nobody can set it.
create function {{schema}}.owner_admin_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from {{schema}}.admins a where a.status = 'active' order by a.created_at, a.id limit 1;
$$;

revoke execute on function {{schema}}.owner_admin_id() from public, anon;
grant execute on function {{schema}}.owner_admin_id() to authenticated, service_role;

-- "Give more days", for money that is on its way. Only the owner, with a reason, and at most
-- 30 days from today. Without a date it is taken back.
create function {{schema}}.give_more_days(p_subscription_id uuid, p_until date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := {{schema}}.today_monrovia();
begin
  perform {{schema}}.require_billing_role();
  if not exists (
    select 1 from {{schema}}.admins a
    where a.id = {{schema}}.owner_admin_id() and a.user_id = (select auth.uid())
  ) then
    raise exception 'Only the owner can give more days' using errcode = '42501';
  end if;
  if p_until is not null and p_until not between v_today and v_today + 30 then
    raise exception 'Choose a day from today to 30 days from now' using errcode = '23514';
  end if;
  if p_until is not null and length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Say why you give more days' using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', coalesce(trim(p_reason), ''), true);
  update {{schema}}.subscriptions
  set keep_open_until = p_until, keep_open_reason = case when p_until is not null then trim(p_reason) end
  where id = p_subscription_id and purpose = 'managed' and ended_at is null and next_renewal_on is not null;
  if not found then
    raise exception 'This subscription was not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke execute on function {{schema}}.give_more_days(uuid, date, text) from public, anon;
grant execute on function {{schema}}.give_more_days(uuid, date, text) to authenticated, service_role;

-- The day changes only through the function above.
create function {{schema}}.subscriptions_keep_open_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select current_user) = 'authenticated' then
    raise exception 'Use "Give more days"' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger subscriptions_keep_open_guard before update on {{schema}}.subscriptions
  for each row when (new.keep_open_until is distinct from old.keep_open_until
    or new.keep_open_reason is distinct from old.keep_open_reason)
  execute function {{schema}}.subscriptions_keep_open_guard();

---------------------------------------------------------------------------------------
-- As in 0019, except: a renewal invoice is due on the last day already paid, and never
-- sooner than a week after it is sent.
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
        when v_invoice.kind = 'renewal' and v_invoice.renewal_for is not null
          then greatest(v_invoice.renewal_for - 1, v_today + 7)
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
-- As in 0019, except the restart for a client who was closed, and paid_until.
create or replace function {{schema}}.refresh_invoice_status(p_invoice_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_invoice {{schema}}.invoices%rowtype;
  v_sub {{schema}}.subscriptions%rowtype;
  v_today date := {{schema}}.today_monrovia();
  v_paid bigint;
  v_next text;
  v_restart boolean := false;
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
  if v_next = 'paid' and v_invoice.status <> 'paid' and v_invoice.kind = 'renewal' then
    select * into v_sub from {{schema}}.subscriptions where contract_id = v_invoice.contract_id for update;
    -- Paid after the system was closed: the period starts today, so nobody pays for days they
    -- could not work. Not for a client who is stopping, nor with a later invoice waiting.
    select a.open_until < v_today into v_restart
    from {{schema}}.subscription_access(v_today) a
    where a.subscription_id = v_sub.id and a.invoice_id = p_invoice_id and v_sub.stops_on is null
      and not exists (
        select 1 from {{schema}}.invoices x
        where x.contract_id = v_invoice.contract_id and x.kind = 'renewal' and x.status <> 'void'
          and x.renewal_for > v_invoice.renewal_for
      );
    v_restart := coalesce(v_restart, false);
  end if;
  if v_next <> v_invoice.status then
    update {{schema}}.invoices set status = v_next, updated_at = now() where id = p_invoice_id;
  end if;
  if v_restart and v_invoice.renewal_until is not null then
    -- The invoice moves with its months; its trigger then works out the next month.
    update {{schema}}.subscriptions
    set billed_from = v_today, anchor_day = extract(day from v_today)::integer, next_renewal_on = v_today
    where id = v_sub.id;
    update {{schema}}.invoices
    set renewal_for = v_today,
        renewal_until = {{schema}}.month_start(v_today, extract(day from v_today)::integer, renewal_months) - 1
    where id = p_invoice_id;
  elsif v_restart then
    update {{schema}}.subscriptions set next_renewal_on = v_today where id = v_sub.id;
    update {{schema}}.invoices set renewal_for = v_today where id = p_invoice_id;
  end if;
  -- PAY-06 for yearly invoices: the date moves a year when the renewal is paid, and back when
  -- that payment is voided.
  if v_invoice.kind = 'renewal' and v_invoice.renewal_until is null
    and (v_next = 'paid') <> v_invoice.renewal_applied then
    update {{schema}}.subscriptions
    set next_renewal_on = (next_renewal_on + case when v_next = 'paid' then interval '1 year' else interval '-1 year' end)::date
    where contract_id = v_invoice.contract_id and next_renewal_on is not null and period = 'year';
    update {{schema}}.invoices set renewal_applied = (v_next = 'paid') where id = p_invoice_id;
  end if;
  -- What the receipt says: "Paid until 11 February 2027".
  if v_invoice.kind = 'renewal' then
    update {{schema}}.invoices i
    set paid_until = case when v_next = 'paid' then coalesce(
      i.renewal_until,
      (select s.next_renewal_on - 1 from {{schema}}.subscriptions s
       where s.contract_id = i.contract_id and s.period = 'year'))
    end
    where i.id = p_invoice_id;
  end if;
  return v_next;
end;
$$;

---------------------------------------------------------------------------------------
-- As in 0019, except the days shown on a draft.
create or replace function {{schema}}.renewal_draft(p_subscription_id uuid, p_months integer default null)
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
    -- Shown on the draft only: issue_invoice() sets the last day already paid, or a week.
    'payment_terms_days', least(greatest(v_from - 1 - v_today, 7), 365),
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

---------------------------------------------------------------------------------------
-- The states, now: view_only and closed (a Managed system), support_off (maintenance), and
-- days_late counted from the last open day.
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
  open_until date,
  view_until date,
  invoice_id uuid,
  invoice_number text,
  invoice_status text,
  invoice_due_on date,
  reminder_7d text,
  reminder_1d text,
  is_sample boolean,
  purpose text,
  period text,
  months_per_invoice integer,
  amount_minor bigint,
  paid_until date,
  days_late integer,
  stops_on date,
  invoice_for date,
  connected_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  with today as (select coalesce(p_today, {{schema}}.today_monrovia()) as d),
  rows as (
    select s.*, c.name as client_name, k.product, t.d as today,
      i.id as invoice_id, i.display_number, i.status as raw_status, i.due_date, i.renewal_for,
      a.open_until, a.view_until, a.paid_end, a.invoice_id is not null as unpaid, sw.asked_at,
      greatest(t.d - a.open_until, 0) as days_late
    from {{schema}}.subscriptions s
    cross join today t
    join {{schema}}.clients c on c.id = s.client_id
    join {{schema}}.contracts k on k.id = s.contract_id
    left join {{schema}}.subscription_access(t.d) a on a.subscription_id = s.id
    left join lateral (
      select max(y.asked_at) as asked_at
      from {{schema}}.deployments d join {{schema}}.system_switch y on y.deployment_id = d.id
      where d.contract_id = s.contract_id
    ) sw on true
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
      when r.stops_on <= r.today and not r.unpaid
        then case r.purpose when 'maintenance' then 'ended' else 'stop_now' end
      when r.open_until < r.today and r.purpose = 'maintenance' then 'support_off'
      when r.view_until < r.today then 'closed'
      when r.open_until < r.today then 'view_only'
      when r.stops_on is not null then 'stopping'
      when r.period = 'month' then case when r.unpaid then 'due_soon' else 'active' end
      when r.next_renewal_on - r.today > 31 then 'active'
      else 'due_soon'
    end,
    r.open_until, r.view_until,
    r.invoice_id, r.display_number,
    case
      when r.raw_status in ('issued', 'partially_paid') and r.due_date < r.today then 'overdue'
      else r.raw_status
    end,
    r.due_date,
    (select x.status from {{schema}}.renewal_reminders x where x.invoice_id = r.invoice_id and x.stage = '7d'),
    (select x.status from {{schema}}.renewal_reminders x where x.invoice_id = r.invoice_id and x.stage = '1d'),
    r.is_sample,
    r.purpose, r.period, r.months_per_invoice,
    r.renewal_amount_minor + {{schema}}.extras_total(r.extras),
    case when r.paid_end >= case r.period when 'month' then r.billed_from else r.starts_on end
      then r.paid_end end,
    coalesce(r.days_late, 0)::integer,
    r.stops_on,
    r.renewal_for,
    r.asked_at
  from rows r
  order by (r.ended_at is not null), (r.paused_at is not null), r.next_renewal_on nulls last, r.client_name;
$$;

revoke execute on function {{schema}}.subscription_overview(date) from public, anon;
grant execute on function {{schema}}.subscription_overview(date) to authenticated, service_role;

---------------------------------------------------------------------------------------
-- "Needs attention", with who closes soon, who is closed, and who is not connected.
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
  -- Overdue invoices. A client whose system is closed for it has an item of their own.
  select 'overdue', o.id,
    case when o.renewal_until is not null
      then o.name || ': monthly invoice ' || (t.d - o.due_date) || ' days overdue'
      when o.kind = 'renewal'
      then o.name || ': renewal ' || (t.d - o.due_date) || ' days overdue'
      else o.name || ': invoice ' || coalesce(o.display_number, '') || ' ' || (t.d - o.due_date) || ' days overdue'
    end,
    'Invoice ' || coalesce(o.display_number, '') || ' · ' || {{schema}}.money_text(o.balance, o.currency)
      || case when s.state = 'support_off' then ' · no support or updates until they pay' else '' end,
    '/invoices/' || o.id,
    ((o.due_date + 1)::timestamp at time zone 'Africa/Monrovia'),
    1
  from overdue o cross join today t
  left join subs s on s.contract_id = o.contract_id and o.kind = 'renewal'
  where coalesce(s.state, '') not in ('view_only', 'closed')
  union all
  -- The last week of a client who has not paid. News again on the last day.
  select 'ending', s.client_id,
    s.client_name || case when s.open_until = t.d then ' closes tonight'
      when s.open_until = t.d + 1 then ' closes tomorrow night'
      else ' closes in ' || (s.open_until - t.d) || ' days' end,
    'Not paid: ' || {{schema}}.money_text(s.amount_minor, s.currency)
      || case when s.open_until <= t.d + 1 then ' · check that the money has not come in' else '' end,
    '/clients/' || s.client_id,
    ((case when s.open_until = t.d then t.d else s.open_until - 7 end)::timestamp at time zone 'Africa/Monrovia'),
    1
  from subs s cross join today t
  where s.state = 'due_soon' and s.purpose = 'managed' and s.open_until between t.d and t.d + 7
    and s.invoice_status in ('issued', 'partially_paid', 'overdue')
  union all
  select s.state, s.client_id,
    s.client_name || case s.state when 'closed' then ' is closed since ' || to_char(s.view_until + 1, 'FMDD Mon')
      else ' can only look since ' || to_char(s.open_until + 1, 'FMDD Mon') end,
    case when s.connected_at is null or s.product = 'website'
        then 'Their system is not connected: close it by hand · '
      when s.state = 'closed' then 'Their data is kept · '
      else 'They can look and export until ' || to_char(s.view_until, 'FMDD Mon') || ' · ' end
      || {{schema}}.money_text(s.amount_minor, s.currency),
    '/clients/' || s.client_id,
    ((case s.state when 'closed' then s.view_until else s.open_until end + 1)::timestamp at time zone 'Africa/Monrovia'),
    2
  from subs s where s.state in ('view_only', 'closed')
  union all
  -- A live system that never asked Corex Admin for its last day cannot close by itself.
  select 'not_connected', d.client_id,
    c.name || ' is not connected',
    'Their system cannot close by itself. Add its COREX_SYSTEM_ID, see Deployment on their page',
    '/clients/' || d.client_id,
    ((coalesce(d.went_live_on, d.created_at::date) + 1)::timestamp at time zone 'Africa/Monrovia'),
    6
  from {{schema}}.deployments d
  join {{schema}}.clients c on c.id = d.client_id
  join {{schema}}.contracts k on k.id = d.contract_id
  left join {{schema}}.system_switch y on y.deployment_id = d.id
  where d.environment = 'live' and k.plan = 'managed' and k.product <> 'website' and y.deployment_id is null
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
  -- Yearly renewals within a month. A system never closes for an invoice that was not sent.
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
    ((s.next_renewal_on - 31)::timestamp at time zone 'Africa/Monrovia'),
    5
  from subs s
  where s.period = 'year' and s.state = 'due_soon' and s.invoice_status is distinct from 'overdue'
    and not exists (select 1 from subs e cross join today t
      where e.subscription_id = s.subscription_id and e.purpose = 'managed'
        and e.open_until <= t.d + 7 and e.invoice_status in ('issued', 'partially_paid'))
  union all
  -- Monthly: an invoice to send, or a month that starts within 8 days without one.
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
      else (s.next_renewal_on - 8)::timestamp at time zone 'Africa/Monrovia' end,
    5
  from subs s cross join today t
  where s.period = 'month' and s.state in ('active', 'due_soon', 'view_only', 'closed', 'support_off', 'stopping', 'stop_now')
    and (s.invoice_status = 'draft'
      or (s.next_renewal_on <= t.d + 8 and s.state in ('active', 'stopping')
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
-- The daily job as in 0019, with the new days.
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
  v_view integer;
  v_closed integer;
  v_closing integer;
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

  -- Invoices for the coming period: so that the client has 30 days (a year)
  -- or 7 days (a month) until the last day already paid.
  -- A client that cannot be invoiced is counted and named; the others still get theirs.
  if {{schema}}.job_rule_on('renewal_invoice') then
    for v_sub in
      select s.id, s.contract_id, s.period, c.name
      from {{schema}}.subscriptions s
      join {{schema}}.clients c on c.id = s.client_id
      where s.paused_at is null and s.ended_at is null
        and s.next_renewal_on <= v_today + case s.period when 'month' then 8 else 31 end
        and (s.stops_on is null or s.next_renewal_on < s.stops_on)
        and not exists (
          select 1 from {{schema}}.invoices i
          where i.kind = 'renewal' and i.contract_id = s.contract_id
            and i.renewal_for = s.next_renewal_on and i.status <> 'void'
        )
      order by s.next_renewal_on
    loop
      -- By the month: nothing new while an invoice is waiting, because its system closes.
      continue when v_sub.period = 'month' and {{schema}}.unpaid_months(v_sub.contract_id) > 0;
      begin
        v_id := {{schema}}.renewal_draft(v_sub.id);
        if p_email then
          perform {{schema}}.issue_invoice(v_id);
        end if;
        v_renewals := v_renewals || jsonb_build_object('invoice_id', v_id, 'sent', p_email);
      exception when others then
        v_failed := v_failed || jsonb_build_object('client', v_sub.name, 'reason', sqlerrm);
      end;
    end loop;
  end if;

  -- Reminders while it is unpaid: 7 days and 1 day before the last day by the year, 1 day
  -- before by the month, whose invoice itself comes 7 days before.
  if {{schema}}.job_rule_on('reminders') then
    for v_inv in
      select i.id, case when i.due_date - v_today <= 1 then '1d' else '7d' end as stage
      from {{schema}}.invoices i
      where i.kind = 'renewal' and i.status in ('issued', 'partially_paid')
        and (i.due_date - v_today between 0 and 1
          or (i.due_date - v_today between 2 and 7 and i.renewal_until is null and i.issue_date <= v_today - 3))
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

  -- Who is closed is worked out from dates; each system closes itself. The run counts them.
  select count(*) filter (where o.state = 'view_only'), count(*) filter (where o.state = 'closed'),
    count(*) filter (where o.state = 'due_soon' and o.purpose = 'managed' and o.open_until = v_today)
  into v_view, v_closed, v_closing
  from {{schema}}.subscription_overview(v_today) o;
  if {{schema}}.job_rule_on('warranty_flag') then
    select count(*) into v_warranty from {{schema}}.deployments
    where warranty_ends_on between v_today and v_today + 45 and environment <> 'ended';
  end if;

  v_summary := jsonb_build_object(
    'renewal_invoices', jsonb_array_length(v_renewals),
    'renewal_invoices_sent', p_email,
    'reminders', jsonb_array_length(v_reminders),
    'closing_tonight', v_closing,
    'view_only', v_view,
    'closed', v_closed,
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
  if v_closing > 0 then v_parts := v_parts || (v_closing || ' closing tonight'); end if;
  if v_view > 0 then v_parts := v_parts || (v_view || ' viewing only'); end if;
  if v_closed > 0 then v_parts := v_parts || (v_closed || ' closed'); end if;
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
