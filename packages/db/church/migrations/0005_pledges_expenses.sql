-- Corex Church: pledges and expenses (docs/church-plan.md, C5). What is left of a pledge is
-- worked out from the gifts themselves (CHU-12): every gift of that member, for the type and
-- in the currency of the pledge, while the campaign runs. An expense is asked by one person,
-- approved by another, and only then paid (CHU-13). No function adds two currencies (CHU-07).

create table {{schema}}.campaigns (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  name text not null check (length(trim(name)) between 1 and 60),
  -- Gifts of this type pay the pledges. One campaign at a time for each type.
  type_id uuid not null references {{schema}}.giving_types (id),
  starts_on date not null,
  -- The day people promised to be done. Later gifts still count until it is finished.
  ends_on date,
  finished_on date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on),
  check (finished_on is null or finished_on >= starts_on)
);
create unique index campaigns_running_idx on {{schema}}.campaigns (branch_id, type_id)
  where finished_on is null;

create table {{schema}}.pledges (
  id uuid primary key,
  campaign_id uuid not null references {{schema}}.campaigns (id),
  member_id uuid not null references {{schema}}.members (id),
  currency text not null check (currency in ('USD', 'LRD')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  cancelled_at timestamptz,
  cancelled_by uuid,
  reason text check (length(trim(reason)) between 1 and 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((cancelled_at is null) = (reason is null))
);
create unique index pledges_one_idx on {{schema}}.pledges (campaign_id, member_id, currency)
  where cancelled_at is null;
create index pledges_member_idx on {{schema}}.pledges (member_id);

create table {{schema}}.expenses (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  what text not null check (length(trim(what)) between 1 and 80),
  detail text check (length(trim(detail)) between 1 and 300),
  department_id uuid references {{schema}}.departments (id),
  -- The money it is paid from.
  type_id uuid not null references {{schema}}.giving_types (id),
  currency text not null check (currency in ('USD', 'LRD')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  needed_on date,
  status text not null default 'waiting'
    check (status in ('waiting', 'approved', 'refused', 'withdrawn', 'paid', 'cancelled')),
  asked_by uuid not null default auth.uid(),
  asked_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  -- What it really cost: never more than what was approved.
  paid_minor bigint check (paid_minor between 1 and amount_minor),
  paid_on date,
  paid_by uuid,
  method text check (method in ('cash', 'orange_money', 'mtn_momo', 'bank')),
  reference text check (length(trim(reference)) between 1 and 60),
  -- Why it was refused or cancelled.
  reason text check (length(trim(reason)) between 1 and 200),
  cancelled_on date,
  cancelled_by uuid,
  check (status not in ('approved', 'paid', 'cancelled')
    or (decided_by is not null and decided_by <> asked_by)),
  check ((status in ('paid', 'cancelled'))
    = (paid_on is not null and paid_minor is not null and method is not null)),
  check ((status = 'cancelled') = (cancelled_on is not null)),
  check ((status in ('refused', 'cancelled')) = (reason is not null))
);
create index expenses_branch_idx on {{schema}}.expenses (branch_id, status, asked_at desc);

-- Pledges --------------------------------------------------------------------------

create function {{schema}}.require_campaign(p_campaign uuid, p_running boolean)
returns {{schema}}.campaigns language plpgsql volatile security definer set search_path = '' as $$
declare
  v_campaign {{schema}}.campaigns;
begin
  select * into v_campaign from {{schema}}.campaigns where id = p_campaign for update;
  perform {{schema}}.require_branch(v_campaign.branch_id);
  if p_running and v_campaign.finished_on is not null then
    raise exception 'This campaign is finished.' using errcode = 'P0001';
  end if;
  return v_campaign;
end;
$$;

-- Two campaigns of one type never cover the same day, so a gift pays one pledge only.
create function {{schema}}.require_no_overlap(p_campaign uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (
    select 1 from {{schema}}.campaigns a
    join {{schema}}.campaigns b
      on b.branch_id = a.branch_id and b.type_id = a.type_id and b.id <> a.id
        and a.starts_on <= coalesce(b.finished_on, 'infinity')
        and b.starts_on <= coalesce(a.finished_on, 'infinity')
    where a.id = p_campaign) then
    raise exception 'Another campaign uses this type of giving then. Finish it, or choose a later first day.'
      using errcode = 'P0001';
  end if;
end;
$$;

create function {{schema}}.save_campaign(
  p_id uuid, p_branch uuid, p_name text, p_type uuid, p_starts_on date, p_ends_on date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old {{schema}}.campaigns;
begin
  perform {{schema}}.require_role(array['admin', 'treasurer']);
  perform {{schema}}.require_branch(p_branch);
  -- One change of campaigns at a time in a branch, so two cannot overlap.
  perform 1 from {{schema}}.branches where id = p_branch for update;
  if p_starts_on is null or p_starts_on > {{schema}}.today() + 366 then
    raise exception 'Check the first day.' using errcode = 'P0001';
  end if;
  if p_ends_on < p_starts_on then
    raise exception 'The last day is before the first.' using errcode = 'P0001';
  end if;
  select * into v_old from {{schema}}.campaigns where id = p_id;
  if v_old.id is null then
    if not exists (select 1 from {{schema}}.giving_types where id = p_type and active) then
      raise exception 'Choose what it is for.' using errcode = 'P0001';
    end if;
    insert into {{schema}}.campaigns (id, branch_id, name, type_id, starts_on, ends_on)
    values (p_id, p_branch, trim(p_name), p_type, p_starts_on, p_ends_on);
  else
    perform {{schema}}.require_campaign(p_id, true);
    if v_old.branch_id <> p_branch or v_old.type_id <> p_type then
      raise exception 'The type of giving stays as it is.' using errcode = 'P0001';
    end if;
    update {{schema}}.campaigns
    set name = trim(p_name), starts_on = p_starts_on, ends_on = p_ends_on where id = p_id;
  end if;
  perform {{schema}}.require_no_overlap(p_id);
  return p_id;
exception when unique_violation then
  raise exception 'Another campaign uses this type of giving then. Finish it, or choose a later first day.'
    using errcode = 'P0001';
end;
$$;

-- Gifts up to and including today still count; later ones do not.
create function {{schema}}.finish_campaign(p_campaign uuid, p_finish boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_campaign {{schema}}.campaigns;
begin
  perform {{schema}}.require_role(array['admin', 'treasurer']);
  v_campaign := {{schema}}.require_campaign(p_campaign, false);
  if p_finish then
    update {{schema}}.campaigns set finished_on = greatest({{schema}}.today(), starts_on)
    where id = p_campaign and finished_on is null;
  else
    update {{schema}}.campaigns set finished_on = null where id = p_campaign;
    perform {{schema}}.require_no_overlap(p_campaign);
  end if;
exception when unique_violation then
  raise exception 'Another campaign uses this type of giving then. Finish it, or choose a later first day.'
    using errcode = 'P0001';
end;
$$;

-- One promise for each member and currency. Promising again changes the amount; the
-- activity log keeps the old one.
create function {{schema}}.save_pledge(
  p_id uuid, p_campaign uuid, p_member uuid, p_currency text, p_amount bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_campaign {{schema}}.campaigns;
  v_member {{schema}}.members;
begin
  perform {{schema}}.require_role(array['treasurer']);
  v_member := {{schema}}.require_member_row(p_member);
  v_campaign := {{schema}}.require_campaign(p_campaign, true);
  if v_member.branch_id <> v_campaign.branch_id then
    raise exception 'This member belongs to another branch.' using errcode = 'P0001';
  end if;
  perform {{schema}}.require_money(v_campaign.type_id, p_currency, true);
  if p_amount is null or p_amount < 1 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  update {{schema}}.pledges set amount_minor = p_amount
  where campaign_id = p_campaign and member_id = p_member and currency = p_currency
    and cancelled_at is null;
  if not found then
    insert into {{schema}}.pledges (id, campaign_id, member_id, currency, amount_minor)
    values (p_id, p_campaign, p_member, p_currency, p_amount);
  end if;
end;
$$;

create function {{schema}}.cancel_pledge(p_pledge uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_campaign uuid;
begin
  perform {{schema}}.require_role(array['treasurer']);
  select campaign_id into v_campaign from {{schema}}.pledges where id = p_pledge;
  perform {{schema}}.require_campaign(v_campaign, true);
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write why it is cancelled.' using errcode = 'P0001';
  end if;
  update {{schema}}.pledges
  set cancelled_at = now(), cancelled_by = (select auth.uid()), reason = trim(p_reason)
  where id = p_pledge and cancelled_at is null;
end;
$$;

-- Every open promise with what was paid (CHU-12). Only for the functions below.
create function {{schema}}.pledge_progress()
returns table (id uuid, campaign_id uuid, member_id uuid, currency text, promised bigint,
  paid bigint, last_payment date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.campaign_id, p.member_id, p.currency, p.amount_minor,
    coalesce(g.paid, 0)::bigint, g.last_payment
  from {{schema}}.pledges p
  join {{schema}}.campaigns c on c.id = p.campaign_id
  left join lateral (
    select sum(x.now_minor) as paid, max(x.given_on) filter (where x.now_minor > 0) as last_payment
    from (
      select g.given_on, g.amount_minor + coalesce((
          select sum(k.amount_minor) from {{schema}}.corrections k
          where k.gift_id = g.id and k.status = 'approved'), 0) as now_minor
      from {{schema}}.gifts g
      left join {{schema}}.giving_days d on d.id = g.day_id
      where g.member_id = p.member_id and g.branch_id = c.branch_id and g.type_id = c.type_id
        and g.currency = p.currency and g.status = 'confirmed'
        and (g.day_id is null or d.status = 'closed')
        and g.given_on between c.starts_on and coalesce(c.finished_on, 'infinity')) x
  ) g on true
  where p.cancelled_at is null and c.branch_id = any ({{schema}}.my_branches());
$$;

-- Totals without names: what pastors see. One row per currency; a campaign without a
-- promise has one row without a currency.
create function {{schema}}.campaign_list()
returns table (id uuid, branch_id uuid, name text, type_id uuid, type text, starts_on date,
  ends_on date, finished_on date, people int, currency text, promised bigint, paid bigint,
  left_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    with progress as (select * from {{schema}}.pledge_progress())
    select c.id, c.branch_id, c.name, c.type_id, t.name, c.starts_on, c.ends_on, c.finished_on,
      (select count(distinct x.member_id) from progress x where x.campaign_id = c.id)::int,
      p.currency, coalesce(p.promised, 0), coalesce(p.paid, 0), coalesce(p.rest, 0)
    from {{schema}}.campaigns c
    join {{schema}}.giving_types t on t.id = c.type_id
    left join (
      select x.campaign_id, x.currency, sum(x.promised)::bigint as promised,
        sum(x.paid)::bigint as paid, sum(greatest(x.promised - x.paid, 0))::bigint as rest
      from progress x group by x.campaign_id, x.currency) p on p.campaign_id = c.id
    where c.branch_id = any ({{schema}}.my_branches())
    order by c.finished_on desc nulls first, c.created_at, c.id, p.currency desc;
end;
$$;

create function {{schema}}.pledge_list(p_campaign uuid default null, p_member uuid default null)
returns table (id uuid, campaign_id uuid, campaign text, finished boolean, member_id uuid,
  name text, number text, currency text, promised bigint, paid bigint, left_minor bigint,
  last_payment date)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_givers() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select p.id, p.campaign_id, c.name, c.finished_on is not null, p.member_id,
      m.first_name || ' ' || m.last_name, m.number, p.currency, p.promised, p.paid,
      greatest(p.promised - p.paid, 0), p.last_payment
    from {{schema}}.pledge_progress() p
    join {{schema}}.campaigns c on c.id = p.campaign_id
    join {{schema}}.members m on m.id = p.member_id
    where (p_campaign is null or p.campaign_id = p_campaign)
      and (p_member is null or p.member_id = p_member)
    order by m.last_name, m.first_name, p.id;
end;
$$;

-- Expenses -------------------------------------------------------------------------

-- Somebody else who may approve for this branch.
create function {{schema}}.has_other_approver(p_branch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from {{schema}}.memberships m
    where m.status = 'active' and m.user_id <> (select auth.uid())
      and (m.role = 'admin' or (m.role = 'pastor' and exists (
        select 1 from {{schema}}.staff_branches s
        where s.user_id = m.user_id and (s.branch_id = p_branch or s.branch_id is null)))));
$$;

create function {{schema}}.require_expense(p_expense uuid)
returns {{schema}}.expenses language plpgsql volatile security definer set search_path = '' as $$
declare
  v_expense {{schema}}.expenses;
begin
  select * into v_expense from {{schema}}.expenses where id = p_expense for update;
  perform {{schema}}.require_branch(v_expense.branch_id);
  return v_expense;
end;
$$;

create function {{schema}}.ask_expense(
  p_id uuid, p_branch uuid, p_what text, p_detail text, p_department uuid, p_type uuid,
  p_currency text, p_amount bigint, p_needed_on date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'treasurer']);
  perform {{schema}}.require_branch(p_branch);
  -- The same press twice.
  if exists (select 1 from {{schema}}.expenses where id = p_id and asked_by = (select auth.uid())) then
    return p_id;
  end if;
  perform {{schema}}.require_money(p_type, p_currency, false);
  if p_amount is null or p_amount < 1 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  if p_department is not null and not exists (
    select 1 from {{schema}}.departments where id = p_department and branch_id = p_branch) then
    raise exception 'Choose a department of this branch.' using errcode = 'P0001';
  end if;
  if not {{schema}}.has_other_approver(p_branch) then
    raise exception 'Nobody else can approve this. Let the treasurer ask, or add another pastor.'
      using errcode = 'P0001';
  end if;
  insert into {{schema}}.expenses (id, branch_id, what, detail, department_id, type_id, currency,
    amount_minor, needed_on)
  values (p_id, p_branch, trim(p_what), nullif(trim(p_detail), ''), p_department, p_type,
    p_currency, p_amount, p_needed_on);
  return p_id;
end;
$$;

-- Approved or refused by a pastor who did not ask. An approval can still become a refusal
-- until it is paid.
create function {{schema}}.decide_expense(p_expense uuid, p_approve boolean, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_expense {{schema}}.expenses;
begin
  perform {{schema}}.require_role(array['admin', 'pastor']);
  v_expense := {{schema}}.require_expense(p_expense);
  if v_expense.asked_by = (select auth.uid()) then
    raise exception 'Somebody else must decide about what you asked for.' using errcode = 'P0001';
  end if;
  if not (v_expense.status = 'waiting' or (v_expense.status = 'approved' and not p_approve)) then
    raise exception 'This was already decided.' using errcode = 'P0001';
  end if;
  if not p_approve and nullif(trim(p_reason), '') is null then
    raise exception 'Write why it is refused.' using errcode = 'P0001';
  end if;
  update {{schema}}.expenses
  set status = case when p_approve then 'approved' else 'refused' end,
    decided_by = (select auth.uid()), decided_at = now(),
    reason = case when not p_approve then trim(p_reason) end
  where id = p_expense;
end;
$$;

create function {{schema}}.withdraw_expense(p_expense uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_expense {{schema}}.expenses;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'treasurer']);
  v_expense := {{schema}}.require_expense(p_expense);
  if v_expense.asked_by <> (select auth.uid()) then
    raise exception 'Only the person who asked can take this back.' using errcode = 'P0001';
  end if;
  if v_expense.status not in ('waiting', 'approved') then
    raise exception 'This was already decided.' using errcode = 'P0001';
  end if;
  update {{schema}}.expenses set status = 'withdrawn' where id = p_expense;
end;
$$;

create function {{schema}}.pay_expense(
  p_expense uuid, p_amount bigint, p_paid_on date, p_method text, p_reference text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_expense {{schema}}.expenses;
begin
  perform {{schema}}.require_role(array['treasurer']);
  v_expense := {{schema}}.require_expense(p_expense);
  if v_expense.status = 'paid' then
    raise exception 'This was already paid.' using errcode = 'P0001';
  end if;
  if v_expense.status <> 'approved' then
    raise exception 'A pastor must approve this before it is paid.' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount < 1 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  if p_amount > v_expense.amount_minor then
    raise exception 'This is more than what was approved. Ask for the rest as a new expense.'
      using errcode = 'P0001';
  end if;
  -- Not before the approval, so nothing is written down as approved afterwards.
  if p_paid_on is null or p_paid_on > {{schema}}.today()
    or p_paid_on < (v_expense.decided_at at time zone (
      select timezone from {{schema}}.settings))::date then
    raise exception 'The day must be between the approval and today.' using errcode = 'P0001';
  end if;
  update {{schema}}.expenses
  set status = 'paid', paid_minor = p_amount, paid_on = p_paid_on, paid_by = (select auth.uid()),
    method = p_method, reference = nullif(trim(p_reference), '')
  where id = p_expense;
end;
$$;

-- Paid by mistake, or the money came back: a pastor who did not ask cancels it, and it is
-- taken off on that day. The month it was paid in stays as it was.
create function {{schema}}.cancel_expense(p_expense uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_expense {{schema}}.expenses;
begin
  perform {{schema}}.require_role(array['admin', 'pastor']);
  v_expense := {{schema}}.require_expense(p_expense);
  if v_expense.asked_by = (select auth.uid()) or v_expense.paid_by = (select auth.uid()) then
    raise exception 'Somebody else must cancel what you asked for or paid.' using errcode = 'P0001';
  end if;
  if v_expense.status <> 'paid' then
    raise exception 'Only a paid expense can be cancelled.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write why it is cancelled.' using errcode = 'P0001';
  end if;
  update {{schema}}.expenses
  set status = 'cancelled', cancelled_on = {{schema}}.today(),
    cancelled_by = (select auth.uid()), reason = trim(p_reason)
  where id = p_expense;
end;
$$;

-- One expense, those of some days, or the open ones (waiting or to be paid).
create function {{schema}}.expense_list(p_id uuid default null, p_from date default null,
  p_until date default null, p_open boolean default false)
returns table (id uuid, branch_id uuid, what text, detail text, department text, type text,
  currency text, amount_minor bigint, needed_on date, status text, asked_by text, asked_on date,
  asked_at timestamptz, mine boolean, decided_by text, decided_at timestamptz, paid_minor bigint,
  paid_on date, paid_by text, paid_by_me boolean, method text, reference text, reason text,
  cancelled_on date, cancelled_by text, receipts int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select e.id, e.branch_id, e.what, e.detail, d.name, t.name, e.currency, e.amount_minor,
      e.needed_on, e.status, {{schema}}.staff_name(e.asked_by), e.asked_on, e.asked_at,
      e.asked_by = (select auth.uid()), {{schema}}.staff_name(e.decided_by), e.decided_at,
      e.paid_minor, e.paid_on, {{schema}}.staff_name(e.paid_by),
      coalesce(e.paid_by = (select auth.uid()), false), e.method, e.reference, e.reason,
      e.cancelled_on, {{schema}}.staff_name(e.cancelled_by),
      (select count(*) from {{schema}}.files f
        where f.owner_table = 'expenses' and f.owner_id = e.id)::int
    from (
      select x.*, (x.asked_at at time zone (select timezone from {{schema}}.settings))::date
        as asked_on
      from {{schema}}.expenses x where p_id is null or x.id = p_id) e
    join {{schema}}.giving_types t on t.id = e.type_id
    left join {{schema}}.departments d on d.id = e.department_id
    where e.branch_id = any ({{schema}}.my_branches())
      and ((p_from is null and not p_open)
        or (p_open and e.status in ('waiting', 'approved'))
        or e.asked_on between p_from and p_until
        or e.paid_on between p_from and p_until
        or e.cancelled_on between p_from and p_until)
    order by e.asked_at desc, e.id;
end;
$$;

-- Photos of receipts are added, never taken away or changed. The picture is in the church's
-- private bucket; this is where the role is checked before the app keeps or shows one.
create function {{schema}}.add_receipt(p_expense uuid, p_path text, p_size bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_expense {{schema}}.expenses;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'treasurer']);
  v_expense := {{schema}}.require_expense(p_expense);
  if v_expense.asked_by <> (select auth.uid())
    and not {{schema}}.has_role(array['treasurer']) then
    raise exception 'The person who asked or the treasurer adds the receipt.' using errcode = 'P0001';
  end if;
  if v_expense.status not in ('waiting', 'approved', 'paid') then
    raise exception 'This was already decided.' using errcode = 'P0001';
  end if;
  if p_path !~ ('^expenses/' || p_expense || '/[0-9a-f-]{36}[.]jpg$') then
    raise exception 'This photo cannot be kept.' using errcode = 'P0001';
  end if;
  if (select count(*) from {{schema}}.files
    where owner_table = 'expenses' and owner_id = p_expense) >= 6 then
    raise exception 'Six photos are the most for one expense.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.files (bucket_path, owner_table, owner_id, mime_type, size_bytes)
  values (p_path, 'expenses', p_expense, 'image/jpeg', p_size);
end;
$$;

create function {{schema}}.receipt_list(p_expense uuid)
returns table (id uuid, path text, added_by text, added_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select f.id, f.bucket_path, {{schema}}.staff_name(f.uploaded_by), f.created_at
    from {{schema}}.files f
    join {{schema}}.expenses e on e.id = f.owner_id
    where f.owner_table = 'expenses' and f.owner_id = p_expense
      and e.branch_id = any ({{schema}}.my_branches())
    order by f.created_at, f.id;
end;
$$;

-- What went out between two dates: paid on its day, taken off on the day it was cancelled.
create function {{schema}}.expense_totals(p_branch uuid, p_from date, p_until date)
returns table (type_id uuid, type text, currency text, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select x.type_id, t.name, x.currency, sum(x.amount)::bigint
    from (
      select e.branch_id, e.type_id, e.currency, e.paid_minor as amount from {{schema}}.expenses e
      where e.status in ('paid', 'cancelled') and e.paid_on between p_from and p_until
      union all
      select e.branch_id, e.type_id, e.currency, -e.paid_minor from {{schema}}.expenses e
      where e.status = 'cancelled' and e.cancelled_on between p_from and p_until
    ) x
    join {{schema}}.giving_types t on t.id = x.type_id
    where x.branch_id = any ({{schema}}.my_branches())
      and (p_branch is null or x.branch_id = p_branch)
    group by x.type_id, t.name, t.position, x.currency
    order by t.position, t.name, x.currency;
end;
$$;

-- Who may read ---------------------------------------------------------------------

do $$
declare
  t text;
  f record;
begin
  foreach t in array array['campaigns', 'pledges', 'expenses']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'require_campaign', 'require_no_overlap', 'save_campaign', 'finish_campaign', 'save_pledge',
      'cancel_pledge', 'pledge_progress', 'campaign_list', 'pledge_list', 'has_other_approver',
      'require_expense', 'ask_expense', 'decide_expense', 'withdraw_expense', 'pay_expense',
      'cancel_expense', 'expense_list', 'add_receipt', 'receipt_list', 'expense_totals'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    if f.name <> all (array['require_campaign', 'require_no_overlap', 'pledge_progress',
      'has_other_approver', 'require_expense']) then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

-- Who promised what stays out of the head pastor's log, like who gave what (CHU-14).
create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean language sql stable set search_path = '' as $$
  select p_table_name not in ('gifts', 'corrections', 'offering_counts', 'pledges');
$$;
select {{schema}}.enable_audit('{{schema}}.campaigns');
select {{schema}}.enable_audit('{{schema}}.pledges');
select {{schema}}.enable_audit('{{schema}}.expenses');
