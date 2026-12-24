-- Corex Church: giving (docs/church-plan.md, C4). Cash is counted by two people and belongs
-- to a day that is closed; envelopes say whose part of that cash was. Mobile money and bank
-- payments stand on their own and count once the treasurer has checked them. Money that
-- counts changes only through a correction that a second person approves.
-- Every amount has its currency, and no function here adds two currencies (CHU-07).

create table {{schema}}.giving_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index giving_types_name_idx on {{schema}}.giving_types (lower(trim(name)));
insert into {{schema}}.giving_types (name, position)
values ('Tithes', 1), ('Offering', 2), ('Thanksgiving', 3), ('Building fund', 4);

create table {{schema}}.giving_days (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references {{schema}}.branches (id),
  held_on date not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_at timestamptz,
  closed_by uuid,
  -- The two people whose counts agreed.
  counted_by uuid,
  counted_again_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (branch_id, held_on),
  check ((status = 'closed') = (closed_at is not null)),
  check (status = 'open' or counted_by <> counted_again_by)
);

-- Every count anybody made, also the ones they did again. Nobody reads this table: what a
-- person may know of it comes from count_state (CHU-08).
create table {{schema}}.offering_counts (
  id bigint generated always as identity primary key,
  day_id uuid not null references {{schema}}.giving_days (id),
  counted_by uuid not null default auth.uid(),
  -- {"<type>:<currency>": minor units}, without zeros. jsonb compares by content.
  lines jsonb not null check (jsonb_typeof(lines) = 'object' and lines <> '{}'),
  counted_at timestamptz not null default now()
);
create index offering_counts_day_idx on {{schema}}.offering_counts (day_id, counted_by, id desc);

-- What a closed day holds. Written once, by close_day (CHU-09).
create table {{schema}}.day_totals (
  day_id uuid not null references {{schema}}.giving_days (id),
  type_id uuid not null references {{schema}}.giving_types (id),
  currency text not null check (currency in ('USD', 'LRD')),
  amount_minor bigint not null check (amount_minor > 0),
  primary key (day_id, type_id, currency)
);

create table {{schema}}.gifts (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  -- Cash only: the day whose count holds it.
  day_id uuid references {{schema}}.giving_days (id),
  member_id uuid references {{schema}}.members (id),
  -- For somebody who is not a member.
  giver text check (length(trim(giver)) between 1 and 120),
  type_id uuid not null references {{schema}}.giving_types (id),
  currency text not null check (currency in ('USD', 'LRD')),
  amount_minor bigint not null check (amount_minor between 1 and 1000000000000),
  method text not null check (method in ('cash', 'orange_money', 'mtn_momo', 'bank')),
  reference text check (length(trim(reference)) between 3 and 60),
  given_on date not null,
  status text not null check (status in ('waiting', 'confirmed', 'rejected', 'cancelled')),
  -- Why it was rejected or cancelled.
  reason text check (length(trim(reason)) between 1 and 200),
  -- The member said they sent it, from their own page.
  from_member boolean not null default false,
  -- Corrections took all of it away: it was somebody else's, and can be written down again.
  emptied boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  check ((method = 'cash') = (day_id is not null)),
  check (member_id is null or giver is null),
  check (method <> 'cash' or member_id is not null or giver is not null),
  check (method = 'cash' or status <> 'confirmed' or reference is not null),
  check ((status in ('rejected', 'cancelled')) = (reason is not null))
);
create index gifts_day_idx on {{schema}}.gifts (day_id) where day_id is not null;
create index gifts_member_idx on {{schema}}.gifts (member_id, given_on desc)
  where member_id is not null;
create index gifts_branch_idx on {{schema}}.gifts (branch_id, given_on desc);

-- Letters and digits only, in capitals: "pp 2312.8841" and "PP23128841" are one payment.
create function {{schema}}.plain_reference(p_reference text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(upper(p_reference), '[^A-Z0-9]', '', 'g');
$$;
-- One payment counts once (CHU-11). Rejecting it, or correcting it to nothing, frees the
-- reference for the right entry.
create unique index gifts_reference_idx on {{schema}}.gifts ({{schema}}.plain_reference(reference))
  where reference is not null and status in ('waiting', 'confirmed') and not emptied;

-- A change to money that counts: asked by the treasurer, approved by a pastor (CHU-09). It
-- counts on the day it is approved, so a report of an earlier period never changes.
create table {{schema}}.corrections (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  day_id uuid references {{schema}}.giving_days (id),
  -- The gift that was wrong. Without one, `member_id` or `giver` name an envelope that was
  -- left out, or nobody: then only the counted total was wrong.
  gift_id uuid references {{schema}}.gifts (id),
  member_id uuid references {{schema}}.members (id),
  giver text check (length(trim(giver)) between 1 and 120),
  type_id uuid not null references {{schema}}.giving_types (id),
  currency text not null check (currency in ('USD', 'LRD')),
  -- Less than nothing takes away.
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 1000000000000),
  -- False: only whose it was changes, the counted total was right.
  changes_total boolean not null,
  reason text not null check (length(trim(reason)) between 3 and 200),
  status text not null default 'waiting'
    check (status in ('waiting', 'approved', 'refused', 'withdrawn')),
  asked_by uuid not null default auth.uid(),
  asked_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  counts_on date,
  check (day_id is not null or gift_id is not null),
  check (status <> 'approved' or (decided_by <> asked_by and counts_on is not null)),
  check (gift_id is null or (member_id is null and giver is null)),
  check (member_id is null or giver is null),
  check (changes_total or gift_id is not null or member_id is not null or giver is not null)
);
create index corrections_branch_idx on {{schema}}.corrections (branch_id, status, asked_at desc);
create index corrections_day_idx on {{schema}}.corrections (day_id) where day_id is not null;
create index corrections_gift_idx on {{schema}}.corrections (gift_id) where gift_id is not null;

-- Whether pastors see who gave what, and everybody who changed that (CHU-14). The last row
-- counts; no row means closed.
create table {{schema}}.giving_name_access (
  id bigint generated always as identity primary key,
  opened boolean not null,
  changed_by uuid not null default auth.uid(),
  changed_at timestamptz not null default now()
);

-- Who may do what ------------------------------------------------------------------

create function {{schema}}.giving_names_open()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select opened from {{schema}}.giving_name_access order by id desc limit 1), false);
$$;

-- May see who gave what (CHU-14).
create function {{schema}}.sees_givers()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.has_role(array['treasurer'])
    or ({{schema}}.has_role(array['admin', 'pastor']) and {{schema}}.giving_names_open());
$$;

-- May see how much was given, without names.
create function {{schema}}.sees_giving()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.has_role(array['admin', 'pastor', 'treasurer']);
$$;

create function {{schema}}.set_giving_names(p_open boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if p_open is distinct from {{schema}}.giving_names_open() then
    insert into {{schema}}.giving_name_access (opened) values (p_open);
  end if;
end;
$$;

create function {{schema}}.staff_name(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select display_name from {{schema}}.memberships where user_id = p_user order by role limit 1;
$$;

-- For the notice on the treasurer's page and the pastor's settings.
create function {{schema}}.giving_names_state()
returns table (opened boolean, changed_by text, changed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select a.opened, {{schema}}.staff_name(a.changed_by), a.changed_at
    from {{schema}}.giving_name_access a order by a.id desc limit 1;
end;
$$;

create function {{schema}}.save_giving_type(p_id uuid, p_name text, p_active boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  perform {{schema}}.require_role(array['admin']);
  insert into {{schema}}.giving_types (id, name, position, active)
  values (v_id, trim(p_name),
    (select coalesce(max(position), 0) + 1 from {{schema}}.giving_types), p_active)
  on conflict (id) do update set name = excluded.name, active = excluded.active;
  if not exists (select 1 from {{schema}}.giving_types where active) then
    raise exception 'Keep at least one type of giving.' using errcode = 'P0001';
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'There is already a type with this name.' using errcode = 'P0001';
end;
$$;

-- Days and counting ----------------------------------------------------------------

create function {{schema}}.require_counter()
returns void language plpgsql stable set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'treasurer']);
end;
$$;

-- A day of the caller's own branches, locked: everything about one day happens in order.
create function {{schema}}.require_day(p_day uuid, p_open boolean)
returns {{schema}}.giving_days language plpgsql volatile security definer set search_path = '' as $$
declare
  v_day {{schema}}.giving_days;
begin
  select * into v_day from {{schema}}.giving_days where id = p_day for update;
  perform {{schema}}.require_branch(v_day.branch_id);
  if p_open and v_day.status <> 'open' then
    raise exception 'This day is closed. Ask for a correction instead.' using errcode = 'P0001';
  end if;
  return v_day;
end;
$$;

create function {{schema}}.open_day(p_branch uuid, p_on date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform {{schema}}.require_counter();
  perform {{schema}}.require_branch(p_branch);
  if p_on is null or p_on > {{schema}}.today() or p_on < {{schema}}.today() - 3660 then
    raise exception 'Check the date.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.giving_days (branch_id, held_on) values (p_branch, p_on)
  on conflict (branch_id, held_on) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from {{schema}}.giving_days where branch_id = p_branch and held_on = p_on;
  end if;
  return v_id;
end;
$$;

-- A day opened by mistake. One with a count or an envelope stays, also a cancelled one.
create function {{schema}}.remove_day(p_day uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['treasurer']);
  perform {{schema}}.require_day(p_day, true);
  if exists (select 1 from {{schema}}.gifts where day_id = p_day)
    or exists (select 1 from {{schema}}.offering_counts where day_id = p_day) then
    raise exception 'Money was written down for this day, so it stays.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.giving_days where id = p_day;
end;
$$;

-- `p_lines`: [{"type": uuid, "currency": "LRD", "amount": minor units}, ...]
create function {{schema}}.submit_count(p_day uuid, p_lines jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_lines jsonb;
begin
  perform {{schema}}.require_counter();
  perform {{schema}}.require_day(p_day, true);
  if exists (
    select 1 from jsonb_to_recordset(p_lines) as l (type uuid, currency text, amount bigint)
    where l.amount is null or l.amount < 0 or l.amount > 1000000000000
      or l.currency is null
      or not l.currency = any (select unnest(enabled_currencies) from {{schema}}.settings)
      or not exists (select 1 from {{schema}}.giving_types t where t.id = l.type)) then
    raise exception 'Check the amounts.' using errcode = 'P0001';
  end if;
  select jsonb_object_agg(k, amount) into v_lines
  from (
    select l.type || ':' || l.currency as k, sum(l.amount) as amount
    from jsonb_to_recordset(p_lines) as l (type uuid, currency text, amount bigint)
    group by 1 having sum(l.amount) > 0) x;
  if v_lines is null then
    raise exception 'Enter what you counted.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.offering_counts (day_id, lines) values (p_day, v_lines);
end;
$$;

-- The last count of each person.
create function {{schema}}.current_counts(p_day uuid)
returns table (counted_by uuid, lines jsonb, counted_at timestamptz, times int)
language sql stable security definer set search_path = '' as $$
  select distinct on (c.counted_by) c.counted_by, c.lines, c.counted_at,
    (count(*) over (partition by c.counted_by))::int
  from {{schema}}.offering_counts c where c.day_id = p_day
  order by c.counted_by, c.id desc;
$$;

-- Two different people with the same count (CHU-08); the first pair when there are more.
create function {{schema}}.agreed_count(p_day uuid)
returns table (first_by uuid, second_by uuid, lines jsonb)
language sql stable security definer set search_path = '' as $$
  select a.counted_by, b.counted_by, a.lines
  from {{schema}}.current_counts(p_day) a
  join {{schema}}.current_counts(p_day) b
    on a.lines = b.lines and (a.counted_at, a.counted_by) < (b.counted_at, b.counted_by)
  order by b.counted_at, a.counted_at limit 1;
$$;

-- What the caller may know about the counting. Another person's amounts are never told, only
-- which lines are not the same: somebody could otherwise send zeros, read the first count
-- and copy it. When two agree, there is nothing left to hide.
create function {{schema}}.count_state(p_day uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_day {{schema}}.giving_days;
  v_me uuid := (select auth.uid());
  v_mine jsonb;
  v_agreed jsonb;
begin
  perform {{schema}}.require_counter();
  select * into v_day from {{schema}}.giving_days where id = p_day;
  perform {{schema}}.require_branch(v_day.branch_id);
  select c.lines into v_mine from {{schema}}.current_counts(p_day) c where c.counted_by = v_me;
  select a.lines into v_agreed from {{schema}}.agreed_count(p_day) a;
  return jsonb_build_object(
    'mine', v_mine,
    'agreed', v_agreed is not null,
    -- The secretary knows the total only of an offering they counted themselves.
    'total', case when {{schema}}.sees_giving() or v_mine = v_agreed then v_agreed end,
    'counts', coalesce((
      select jsonb_agg(jsonb_build_object('name', {{schema}}.staff_name(c.counted_by),
        'me', c.counted_by = v_me, 'at', c.counted_at, 'times', c.times) order by c.counted_at)
      from {{schema}}.current_counts(p_day) c), '[]'),
    'different', case when v_agreed is null then coalesce((
      select jsonb_agg(k order by k) from (
        select distinct k from {{schema}}.current_counts(p_day) c, jsonb_object_keys(c.lines) k
      ) keys
      where (select count(distinct coalesce(c.lines -> k, '0'))
             from {{schema}}.current_counts(p_day) c) > 1), '[]') else '[]' end);
end;
$$;

-- Two people agreed, and the envelopes fit in what was counted: the day never changes again.
create function {{schema}}.close_day(p_day uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_first uuid;
  v_second uuid;
  v_lines jsonb;
  v_over text;
begin
  perform {{schema}}.require_role(array['treasurer']);
  perform {{schema}}.require_day(p_day, true);
  select first_by, second_by, lines into v_first, v_second, v_lines
  from {{schema}}.agreed_count(p_day);
  if v_lines is null then
    raise exception 'Two people must count, and their counts must be the same.'
      using errcode = 'P0001';
  end if;
  insert into {{schema}}.day_totals (day_id, type_id, currency, amount_minor)
  select p_day, split_part(key, ':', 1)::uuid, split_part(key, ':', 2), value::bigint
  from jsonb_each_text(v_lines);
  select string_agg(t.name || ' in ' || case g.currency when 'LRD' then 'Liberian' else 'US' end
    || ' dollars', ', ' order by t.position, g.currency) into v_over
  from (
    select type_id, currency, sum(amount_minor) as amount from {{schema}}.gifts
    where day_id = p_day and status = 'confirmed' group by type_id, currency) g
  join {{schema}}.giving_types t on t.id = g.type_id
  left join {{schema}}.day_totals d
    on d.day_id = p_day and d.type_id = g.type_id and d.currency = g.currency
  where g.amount > coalesce(d.amount_minor, 0);
  if v_over is not null then
    raise exception 'The envelopes are more than what was counted: %.', v_over
      using errcode = 'P0001';
  end if;
  update {{schema}}.giving_days
  set status = 'closed', closed_at = now(), closed_by = (select auth.uid()),
    counted_by = v_first, counted_again_by = v_second
  where id = p_day;
end;
$$;

-- Gifts ----------------------------------------------------------------------------

-- `p_old`: about a day in the past, so also a type or currency that is no longer used.
create function {{schema}}.require_money(p_type uuid, p_currency text, p_old boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from {{schema}}.giving_types where id = p_type and (active or p_old)) then
    raise exception 'Choose what it is for.' using errcode = 'P0001';
  end if;
  if not coalesce(p_currency = any (
    select unnest(enabled_currencies) from {{schema}}.settings), false)
    and not (p_old and coalesce(p_currency in ('USD', 'LRD'), false)) then
    raise exception 'Choose the currency.' using errcode = 'P0001';
  end if;
end;
$$;

-- An envelope (cash: `p_on` is the day it was counted) or a payment. A payment waits until
-- it was seen in the church's own account; `p_checked` when the treasurer just saw it there.
create function {{schema}}.add_gift(
  p_id uuid, p_branch uuid, p_on date, p_member uuid, p_giver text, p_type uuid,
  p_currency text, p_amount bigint, p_method text, p_reference text, p_checked boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old {{schema}}.gifts;
  v_day uuid;
  v_cash boolean := p_method = 'cash';
  v_reference text := case when p_method <> 'cash' then nullif(trim(p_reference), '') end;
  v_giver text := case when p_member is null then nullif(trim(p_giver), '') end;
begin
  perform {{schema}}.require_role(array['treasurer']);
  perform {{schema}}.require_branch(p_branch);
  -- The same press twice.
  select * into v_old from {{schema}}.gifts where id = p_id;
  if found then
    if (v_old.branch_id, v_old.type_id, v_old.currency, v_old.amount_minor, v_old.method)
        is distinct from (p_branch, p_type, p_currency, p_amount, p_method)
      or v_old.member_id is distinct from p_member then
      raise exception 'This was saved already with other details.' using errcode = 'P0001';
    end if;
    return p_id;
  end if;
  perform {{schema}}.require_money(p_type, p_currency, false);
  if p_amount is null or p_amount < 1 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  if p_on is null or p_on > {{schema}}.today() or p_on < {{schema}}.today() - 3660 then
    raise exception 'Check the date.' using errcode = 'P0001';
  end if;
  if p_member is not null then
    perform {{schema}}.require_member_row(p_member);
  elsif v_giver is null and v_cash then
    raise exception 'Choose the member, or write a name.' using errcode = 'P0001';
  end if;
  if v_cash then
    v_day := {{schema}}.open_day(p_branch, p_on);
    perform {{schema}}.require_day(v_day, true);
  elsif p_checked and v_reference is null then
    raise exception 'Enter the number of the payment.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.gifts (id, branch_id, day_id, member_id, giver, type_id, currency,
    amount_minor, method, reference, given_on, status, decided_by, decided_at)
  values (p_id, p_branch, v_day, p_member, v_giver, p_type, p_currency, p_amount, p_method,
    v_reference, p_on, case when v_cash or p_checked then 'confirmed' else 'waiting' end,
    case when p_checked and not v_cash then (select auth.uid()) end,
    case when p_checked and not v_cash then now() end);
  return p_id;
exception when unique_violation then
  raise exception 'A payment with this number was already written down.' using errcode = 'P0001';
end;
$$;

create function {{schema}}.require_gift(p_gift uuid)
returns {{schema}}.gifts language plpgsql volatile security definer set search_path = '' as $$
declare
  v_gift {{schema}}.gifts;
begin
  select * into v_gift from {{schema}}.gifts where id = p_gift for update;
  perform {{schema}}.require_branch(v_gift.branch_id);
  return v_gift;
end;
$$;

-- The treasurer looked in the church's account (CHU-11).
create function {{schema}}.check_gift(p_gift uuid, p_found boolean, p_reference text, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_gift {{schema}}.gifts;
  v_reference text;
begin
  perform {{schema}}.require_role(array['treasurer']);
  v_gift := {{schema}}.require_gift(p_gift);
  if v_gift.status <> 'waiting' then
    if (v_gift.status = 'confirmed') = p_found then
      return;
    end if;
    raise exception 'This payment was already decided.' using errcode = 'P0001';
  end if;
  v_reference := coalesce(nullif(trim(p_reference), ''), v_gift.reference);
  if p_found and v_reference is null then
    raise exception 'Enter the number of the payment.' using errcode = 'P0001';
  end if;
  if not p_found and nullif(trim(p_reason), '') is null then
    raise exception 'Write why it is rejected.' using errcode = 'P0001';
  end if;
  update {{schema}}.gifts
  set status = case when p_found then 'confirmed' else 'rejected' end, reference = v_reference,
    reason = case when not p_found then trim(p_reason) end,
    decided_by = (select auth.uid()), decided_at = now()
  where id = p_gift;
exception when unique_violation then
  raise exception 'A payment with this number was already written down.' using errcode = 'P0001';
end;
$$;

-- An envelope written down wrong, while the day is open. It stays in the list (CHU-10).
create function {{schema}}.cancel_gift(p_gift uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_gift {{schema}}.gifts;
  v_day uuid;
begin
  perform {{schema}}.require_role(array['treasurer']);
  -- The day first, as everywhere, so closing and cancelling never wait for each other.
  select day_id into v_day from {{schema}}.gifts where id = p_gift;
  if v_day is not null then
    perform {{schema}}.require_day(v_day, true);
  end if;
  v_gift := {{schema}}.require_gift(p_gift);
  if v_gift.status = 'cancelled' then
    return;
  end if;
  if v_gift.day_id is null then
    raise exception 'A checked payment changes only through a correction.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write why it is cancelled.' using errcode = 'P0001';
  end if;
  update {{schema}}.gifts
  set status = 'cancelled', reason = trim(p_reason), decided_by = (select auth.uid()),
    decided_at = now()
  where id = p_gift;
end;
$$;

-- Corrections ----------------------------------------------------------------------

-- What a gift is worth after its approved corrections.
create function {{schema}}.gift_now(p_gift uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select g.amount_minor + coalesce((
    select sum(c.amount_minor) from {{schema}}.corrections c
    where c.gift_id = g.id and c.status = 'approved'), 0)::bigint
  from {{schema}}.gifts g where g.id = p_gift;
$$;

-- The counted total of a closed day for one type and currency, after corrections.
create function {{schema}}.day_now(p_day uuid, p_type uuid, p_currency text)
returns bigint language sql stable security definer set search_path = '' as $$
  select (coalesce((
      select d.amount_minor from {{schema}}.day_totals d
      where d.day_id = p_day and d.type_id = p_type and d.currency = p_currency), 0)
    + coalesce((
      select sum(c.amount_minor) from {{schema}}.corrections c
      where c.day_id = p_day and c.type_id = p_type and c.currency = p_currency
        and c.status = 'approved' and c.changes_total), 0))::bigint;
$$;

-- The envelopes of a closed day for one type and currency, after corrections.
create function {{schema}}.envelopes_now(p_day uuid, p_type uuid, p_currency text)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum({{schema}}.gift_now(g.id)), 0)::bigint from {{schema}}.gifts g
  where g.day_id = p_day and g.type_id = p_type and g.currency = p_currency
    and g.status = 'confirmed';
$$;

-- Refuses a correction that would leave less than nothing, or envelopes that no longer fit.
create function {{schema}}.require_possible(c {{schema}}.corrections)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if c.gift_id is not null and {{schema}}.gift_now(c.gift_id) + c.amount_minor < 0 then
    raise exception 'This takes away more than the gift.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.gifts where id = c.gift_id and emptied) then
    raise exception 'All of this was taken away already. Write it down again instead.'
      using errcode = 'P0001';
  end if;
  if c.day_id is null then
    return;
  end if;
  if {{schema}}.day_now(c.day_id, c.type_id, c.currency)
      + (case when c.changes_total then c.amount_minor else 0 end)
    < {{schema}}.envelopes_now(c.day_id, c.type_id, c.currency)
      + (case when c.gift_id is not null or c.member_id is not null or c.giver is not null
        then c.amount_minor else 0 end) then
    raise exception 'The envelopes would be more than what was counted.' using errcode = 'P0001';
  end if;
end;
$$;

-- `p_gift`: that gift was wrong by `p_amount`; its type and currency are used. Otherwise
-- `p_day`, `p_type` and `p_currency` say where, and a name says whose envelope was left out.
create function {{schema}}.ask_correction(
  p_id uuid, p_day uuid, p_gift uuid, p_member uuid, p_giver text, p_type uuid,
  p_currency text, p_amount bigint, p_changes_total boolean, p_reason text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_new {{schema}}.corrections;
  v_gift {{schema}}.gifts;
  v_day {{schema}}.giving_days;
begin
  perform {{schema}}.require_role(array['treasurer']);
  if exists (select 1 from {{schema}}.corrections where id = p_id and asked_by = (select auth.uid())) then
    return p_id;
  end if;
  if p_gift is not null then
    select day_id into v_gift.day_id from {{schema}}.gifts where id = p_gift;
    if v_gift.day_id is not null then
      v_day := {{schema}}.require_day(v_gift.day_id, false);
    end if;
    v_gift := {{schema}}.require_gift(p_gift);
    if v_gift.status <> 'confirmed' then
      raise exception 'This gift does not count, so there is nothing to correct.'
        using errcode = 'P0001';
    end if;
  else
    -- The member first, as when an envelope is added.
    if p_member is not null then
      perform {{schema}}.require_member_row(p_member);
    end if;
    v_day := {{schema}}.require_day(p_day, false);
    perform {{schema}}.require_money(p_type, p_currency, true);
  end if;
  if v_day.id is not null and v_day.status <> 'closed' then
    raise exception 'This day is still open: change it there.' using errcode = 'P0001';
  end if;
  if coalesce(length(trim(p_reason)), 0) < 3 then
    raise exception 'Write what went wrong.' using errcode = 'P0001';
  end if;
  if coalesce(p_amount, 0) = 0 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.corrections (id, branch_id, day_id, gift_id, member_id, giver, type_id,
    currency, amount_minor, changes_total, reason)
  values (p_id, coalesce(v_gift.branch_id, v_day.branch_id), v_day.id, p_gift,
    case when p_gift is null then p_member end,
    case when p_gift is null and p_member is null then nullif(trim(p_giver), '') end,
    coalesce(v_gift.type_id, p_type), coalesce(v_gift.currency, p_currency), p_amount,
    -- A payment outside a count is its own total.
    v_day.id is null or p_changes_total, trim(p_reason))
  returning * into v_new;
  if v_new.gift_id is null and (v_new.member_id is not null or v_new.giver is not null)
    and p_amount < 0 then
    raise exception 'An envelope that was left out has an amount above zero.'
      using errcode = 'P0001';
  end if;
  perform {{schema}}.require_possible(v_new);
  return p_id;
end;
$$;

-- Approved by a pastor, never by whoever asked. The one who asked may take it back.
create function {{schema}}.decide_correction(p_correction uuid, p_approve boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_c {{schema}}.corrections;
  v_me uuid := (select auth.uid());
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'treasurer']);
  select * into v_c from {{schema}}.corrections where id = p_correction;
  perform {{schema}}.require_branch(v_c.branch_id);
  if v_c.day_id is not null then
    perform {{schema}}.require_day(v_c.day_id, false);
  end if;
  if v_c.gift_id is not null then
    perform {{schema}}.require_gift(v_c.gift_id);
  end if;
  select * into v_c from {{schema}}.corrections where id = p_correction for update;
  if v_c.asked_by = v_me and p_approve then
    raise exception 'Somebody else must approve what you asked for.' using errcode = 'P0001';
  end if;
  if v_c.asked_by <> v_me then
    perform {{schema}}.require_role(array['admin', 'pastor']);
  end if;
  if v_c.status <> 'waiting' then
    raise exception 'This correction was already decided.' using errcode = 'P0001';
  end if;
  if p_approve then
    perform {{schema}}.require_possible(v_c);
  end if;
  update {{schema}}.corrections
  set status = case when p_approve then 'approved' when asked_by = v_me then 'withdrawn'
      else 'refused' end,
    decided_by = v_me, decided_at = now(),
    counts_on = case when p_approve then {{schema}}.today() end
  where id = p_correction;
  if p_approve and v_c.gift_id is not null and {{schema}}.gift_now(v_c.gift_id) = 0 then
    update {{schema}}.gifts set emptied = true where id = v_c.gift_id;
  end if;
  -- The envelope that was left out, with the id of its correction.
  if p_approve and v_c.gift_id is null and (v_c.member_id is not null or v_c.giver is not null) then
    insert into {{schema}}.gifts (id, branch_id, day_id, member_id, giver, type_id, currency,
      amount_minor, method, given_on, status, created_by)
    select v_c.id, v_c.branch_id, v_c.day_id, v_c.member_id, v_c.giver, v_c.type_id, v_c.currency,
      v_c.amount_minor, 'cash', d.held_on, 'confirmed', v_c.asked_by
    from {{schema}}.giving_days d where d.id = v_c.day_id;
  end if;
end;
$$;

-- Reading --------------------------------------------------------------------------

-- The name and number above what a member gave, for the same people as `member_names`.
create function {{schema}}.member_name(p_member uuid)
returns table (name text, number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_counter();
  return query
    select m.first_name || ' ' || m.last_name, m.number from {{schema}}.members m
    where m.id = p_member and m.branch_id = any ({{schema}}.my_branches());
end;
$$;

-- Who gave what, the newest first. Every filter may be left out. `counts` is false while the
-- day is open or the payment was not checked.
create function {{schema}}.gift_list(
  p_branch uuid default null, p_day uuid default null, p_member uuid default null,
  p_status text default null, p_method text default null)
returns table (id uuid, branch_id uuid, day_id uuid, given_on date, member_id uuid, name text,
  number text, type_id uuid, type text, currency text, amount_minor bigint, now_minor bigint,
  method text, reference text, status text, counts boolean, reason text, from_member boolean,
  written_by text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_givers() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select g.id, g.branch_id, g.day_id, g.given_on, g.member_id,
      coalesce(m.first_name || ' ' || m.last_name, g.giver), m.number, g.type_id, t.name,
      g.currency, g.amount_minor, (g.amount_minor + coalesce(c.change, 0))::bigint, g.method,
      g.reference, g.status,
      g.status = 'confirmed' and coalesce(d.status = 'closed', true), g.reason, g.from_member, {{schema}}.staff_name(g.created_by), g.created_at
    from {{schema}}.gifts g
    join {{schema}}.giving_types t on t.id = g.type_id
    left join {{schema}}.members m on m.id = g.member_id
    left join {{schema}}.giving_days d on d.id = g.day_id
    left join (
      select x.gift_id, sum(x.amount_minor) as change from {{schema}}.corrections x
      where x.status = 'approved' and x.gift_id is not null group by x.gift_id
    ) c on c.gift_id = g.id
    where g.branch_id = any ({{schema}}.my_branches())
      and (p_branch is null or g.branch_id = p_branch)
      and (p_day is null or g.day_id = p_day)
      and (p_member is null or g.member_id = p_member)
      and (p_status is null or g.status = p_status)
      and (p_method is null or g.method = p_method)
    order by g.given_on desc, g.created_at desc, g.id;
end;
$$;

-- Without the name for whoever may not see it: a pastor approves "an envelope", not whose.
create function {{schema}}.correction_list(p_branch uuid default null, p_day uuid default null)
returns table (id uuid, branch_id uuid, day_id uuid, about date, kind text, name text, type text,
  currency text, amount_minor bigint, changes_total boolean, reason text, status text,
  asked_by text, asked_at timestamptz, mine boolean, decided_by text, decided_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select c.id, c.branch_id, c.day_id, coalesce(d.held_on, g.given_on),
      case when c.gift_id is not null and c.day_id is null then 'payment'
        when c.gift_id is not null then 'envelope'
        when c.member_id is not null or c.giver is not null then 'left_out'
        else 'count' end,
      case when {{schema}}.sees_givers()
        then coalesce(m.first_name || ' ' || m.last_name, c.giver, g.giver) end,
      t.name, c.currency, c.amount_minor, c.changes_total, c.reason, c.status,
      {{schema}}.staff_name(c.asked_by), c.asked_at, c.asked_by = (select auth.uid()),
      {{schema}}.staff_name(c.decided_by), c.decided_at
    from {{schema}}.corrections c
    join {{schema}}.giving_types t on t.id = c.type_id
    left join {{schema}}.giving_days d on d.id = c.day_id
    left join {{schema}}.gifts g on g.id = c.gift_id
    left join {{schema}}.members m on m.id = coalesce(c.member_id, g.member_id)
    where c.branch_id = any ({{schema}}.my_branches())
      and (p_branch is null or c.branch_id = p_branch)
      and (p_day is null or c.day_id = p_day)
    order by c.asked_at desc, c.id;
end;
$$;

-- What came in between two dates, per type, currency and way of paying. Closed days, checked
-- payments and approved corrections only; nothing that is still open or waiting.
create function {{schema}}.giving_totals(p_branch uuid, p_from date, p_until date)
returns table (type_id uuid, type text, currency text, method text, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_giving() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select x.type_id, t.name, x.currency, x.method, sum(x.amount)::bigint
    from (
      select d.branch_id, dt.type_id, dt.currency, 'cash' as method, dt.amount_minor as amount
      from {{schema}}.day_totals dt join {{schema}}.giving_days d on d.id = dt.day_id
      where d.held_on between p_from and p_until
      union all
      select g.branch_id, g.type_id, g.currency, g.method, g.amount_minor from {{schema}}.gifts g
      where g.day_id is null and g.status = 'confirmed' and g.given_on between p_from and p_until
      union all
      select c.branch_id, c.type_id, c.currency, coalesce(g.method, 'cash'), c.amount_minor
      from {{schema}}.corrections c left join {{schema}}.gifts g on g.id = c.gift_id
      where c.status = 'approved' and c.changes_total and c.counts_on between p_from and p_until
    ) x
    join {{schema}}.giving_types t on t.id = x.type_id
    where x.branch_id = any ({{schema}}.my_branches())
      and (p_branch is null or x.branch_id = p_branch)
    group by x.type_id, t.name, t.position, x.currency, x.method
    order by t.position, t.name, x.currency, x.method;
end;
$$;

-- How many people came that day, for whoever counts: the treasurer reads no attendance.
create function {{schema}}.people_on(p_branch uuid, p_on date)
returns table (services text, people int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_counter();
  perform {{schema}}.require_branch(p_branch);
  return query
    select string_agg(x.name, ', ' order by x.starts_at), coalesce(sum(x.people), 0)::int
    from (
      select s.name, s.starts_at,
        (select count(*) from {{schema}}.attendance a where a.service_id = s.id)
          + (select count(*) from {{schema}}.guests g where g.service_id = s.id) as people
      from {{schema}}.services s
      where s.branch_id = p_branch and s.service_date = p_on and not s.cancelled) x
    where x.people > 0;
end;
$$;

-- Who may read ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['giving_types', 'giving_days', 'offering_counts', 'day_totals',
    'gifts', 'corrections', 'giving_name_access']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke insert, update, delete on {{schema}}.%I from authenticated', t);
  end loop;
  -- Only through the functions above.
  foreach t in array array['offering_counts', 'gifts', 'corrections', 'giving_name_access']
  loop
    execute format('revoke select on {{schema}}.%I from authenticated', t);
  end loop;
end;
$$;

create policy giving_types_read on {{schema}}.giving_types
  for select to authenticated using ((select {{schema}}.is_member()));
create policy giving_days_read on {{schema}}.giving_days
  for select to authenticated
  using ((select {{schema}}.has_role(array['admin', 'pastor', 'secretary', 'treasurer']))
    and branch_id = any ((select {{schema}}.my_branches())::uuid[]));
create policy day_totals_read on {{schema}}.day_totals
  for select to authenticated
  using ((select {{schema}}.sees_giving())
    and day_id in (select id from {{schema}}.giving_days));

do $$
declare
  f record;
begin
  -- Functions of this file: closed for everybody, then opened one by one.
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'plain_reference', 'giving_names_open', 'sees_givers', 'sees_giving', 'set_giving_names',
      'staff_name', 'giving_names_state', 'save_giving_type', 'require_counter', 'require_day',
      'open_day', 'remove_day', 'submit_count', 'current_counts', 'agreed_count', 'count_state',
      'close_day', 'require_money', 'add_gift', 'require_gift', 'check_gift', 'cancel_gift',
      'gift_now', 'day_now', 'envelopes_now', 'require_possible', 'ask_correction',
      'decide_correction', 'gift_list', 'correction_list', 'giving_totals', 'people_on', 'member_name'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    if f.name = any (array['sees_giving', 'set_giving_names', 'giving_names_state',
      'save_giving_type', 'open_day', 'remove_day', 'submit_count', 'count_state', 'close_day',
      'add_gift', 'check_gift', 'cancel_gift', 'ask_correction', 'decide_correction', 'gift_list',
      'correction_list', 'giving_totals', 'people_on', 'member_name']) then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

-- The activity log -----------------------------------------------------------------

-- Everything is written down, but the head pastor's log leaves out who gave what (CHU-14)
-- and what somebody counted (CHU-08).
create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean language sql stable set search_path = '' as $$
  select p_table_name not in ('gifts', 'corrections', 'offering_counts');
$$;
select {{schema}}.enable_audit('{{schema}}.giving_types');
select {{schema}}.enable_audit('{{schema}}.giving_days');
select {{schema}}.enable_audit('{{schema}}.offering_counts');
select {{schema}}.enable_audit('{{schema}}.gifts');
select {{schema}}.enable_audit('{{schema}}.corrections');
select {{schema}}.enable_audit('{{schema}}.giving_name_access');
