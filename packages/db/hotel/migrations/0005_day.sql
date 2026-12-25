-- The cash box, closing the day and expenses (docs/hotel-plan.md, HOT-07, HOT-09 and HOT-16).
--
-- The box is a list of everything that went in or out. A count takes all of it that was not
-- counted yet, so nothing can fall between two counts and nothing is counted twice.

create table {{schema}}.expenses (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('fuel', 'power', 'water', 'repairs', 'food', 'cleaning', 'wages', 'other')),
  what text not null check (length(trim(what)) between 1 and 200),
  detail text check (length(trim(detail)) between 1 and 500),
  amount_minor bigint not null check (amount_minor <> 0),
  currency text not null check (currency in ('USD', 'LRD')),
  method text not null check (method in ('cash', 'mobile_money', 'bank')),
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'refused', 'paid')),
  asked_at timestamptz not null default now(),
  asked_by uuid not null,
  asked_day date not null,
  decided_at timestamptz,
  decided_by uuid,
  -- Whether a Manager or the Owner said yes; the limit counts what Managers allowed.
  decided_level int check (decided_level in (1, 2)),
  decided_note text check (length(trim(decided_note)) between 1 and 300),
  paid_at timestamptz,
  paid_by uuid,
  -- The day it was paid, and belongs to.
  day date,
  reverses_id uuid unique references {{schema}}.expenses (id),
  -- What a repair cost is the sum of its expenses, so nothing is written down twice.
  repair_id uuid references {{schema}}.repairs (id),
  check ((state = 'waiting') = (decided_at is null)),
  check ((state = 'paid') = (paid_at is not null) and (state = 'paid') = (day is not null)),
  check ((reverses_id is null) = (amount_minor > 0)),
  -- Two people, also for somebody with two roles (HOT-07).
  constraint expenses_two_people check (decided_by is distinct from asked_by or reverses_id is not null)
);
create index expenses_day_idx on {{schema}}.expenses (day);
create index expenses_repair_idx on {{schema}}.expenses (repair_id) where repair_id is not null;
create index expenses_open_idx on {{schema}}.expenses (asked_at) where state in ('waiting', 'approved');

create table {{schema}}.cash_counts (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  state text not null default 'waiting' check (state in ('waiting', 'closed', 'again')),
  -- How many of each note: {"USD": {"100": 2}, "LRD": {"1000": 52}}, and coins in cents.
  notes jsonb not null,
  usd_minor bigint not null check (usd_minor >= 0),
  lrd_minor bigint not null check (lrd_minor >= 0),
  -- What the system expected at that moment.
  usd_start bigint not null,
  lrd_start bigint not null,
  usd_expected bigint not null,
  lrd_expected bigint not null,
  counted_at timestamptz not null,
  counted_by uuid not null,
  -- Why there is a difference.
  note text check (length(trim(note)) between 1 and 500)
);
create unique index cash_counts_one_waiting on {{schema}}.cash_counts ((true)) where state = 'waiting';
create index cash_counts_day_idx on {{schema}}.cash_counts (day);

create table {{schema}}.closed_days (
  day date primary key,
  -- The first day it closes; more than one when a day was left out.
  from_day date not null,
  count_id uuid not null unique references {{schema}}.cash_counts (id),
  -- What stays in the box for the next day.
  usd_left bigint not null check (usd_left >= 0),
  lrd_left bigint not null check (lrd_left >= 0),
  -- What was received and spent on those days, as it was at that moment.
  sheet jsonb not null,
  note text check (length(trim(note)) between 1 and 500),
  -- Closed although a front desk computer may still have work to send, and why (HOT-22).
  unsent_note text check (length(trim(unsent_note)) between 1 and 500),
  closed_at timestamptz not null,
  closed_by uuid not null,
  check (from_day <= day)
);

-- Everything that goes in or out of the box, with the count that saw it.
create table {{schema}}.box_moves (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('payment', 'refund', 'correction', 'expense', 'put_in', 'taken_out')),
  currency text not null check (currency in ('USD', 'LRD')),
  amount_minor bigint not null check (amount_minor <> 0),
  payment_id uuid unique references {{schema}}.bill_payments (id),
  expense_id uuid unique references {{schema}}.expenses (id),
  reason text check (length(trim(reason)) between 1 and 300),
  count_id uuid references {{schema}}.cash_counts (id),
  day date not null,
  moved_at timestamptz not null,
  moved_by uuid
);
create index box_moves_open_idx on {{schema}}.box_moves (currency) where count_id is null;
create index box_moves_count_idx on {{schema}}.box_moves (count_id);

create trigger never_deleted before delete on {{schema}}.expenses
  for each row execute function {{schema}}.never_deleted();
create trigger never_deleted before delete on {{schema}}.cash_counts
  for each row execute function {{schema}}.never_deleted();
create trigger never_deleted before delete on {{schema}}.closed_days
  for each row execute function {{schema}}.never_deleted();
create trigger never_changes before update on {{schema}}.closed_days
  for each row execute function {{schema}}.never_changes();
create trigger never_deleted before delete on {{schema}}.box_moves
  for each row execute function {{schema}}.never_deleted();

-- A closed day never changes (HOT-09) --------------------------------------------------------------

-- Closing takes this lock alone; everything that writes money shares it. So money is either
-- there before the day closes, or it goes to the next day.
create function {{schema}}.day_key()
returns bigint language sql immutable set search_path = '' as $$
  select hashtextextended('{{schema}}.day', 0);
$$;

create function {{schema}}.last_closed()
returns date language sql stable security definer set search_path = '' as $$
  select max(day) from {{schema}}.closed_days;
$$;

create or replace function {{schema}}.book_day(p_day date)
returns date language plpgsql volatile security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock_shared({{schema}}.day_key());
  return greatest(p_day, {{schema}}.last_closed() + 1);
end;
$$;

create function {{schema}}.day_is_open()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_day date := case tg_table_name when 'bill_payments' then (to_jsonb(new) ->> 'counted_day')::date
    else (to_jsonb(new) ->> 'day')::date end;
begin
  if v_day <= {{schema}}.last_closed() and (tg_op = 'INSERT'
    or v_day is distinct from (to_jsonb(old) ->> tg_argv[0])::date) then
    raise exception 'The day of % is closed. This belongs to a new day.', to_char(v_day, 'FMDD FMMonth')
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger day_is_open before insert on {{schema}}.bill_lines
  for each row execute function {{schema}}.day_is_open('day');
create trigger day_is_open before insert or update on {{schema}}.bill_payments
  for each row execute function {{schema}}.day_is_open('counted_day');
create trigger day_is_open before insert or update on {{schema}}.expenses
  for each row execute function {{schema}}.day_is_open('day');
create trigger day_is_open before insert on {{schema}}.box_moves
  for each row execute function {{schema}}.day_is_open('day');

-- The box ---------------------------------------------------------------------------------------------

create function {{schema}}.cash_to_box()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into {{schema}}.box_moves (kind, currency, amount_minor, payment_id, day, moved_at, moved_by)
  values (new.kind, new.currency, new.amount_minor, new.id, new.counted_day, new.taken_at, new.taken_by);
  return null;
end;
$$;
create trigger cash_to_box after insert on {{schema}}.bill_payments
  for each row when (new.method = 'cash') execute function {{schema}}.cash_to_box();

-- Change for the box, money that goes to the bank: with a name and a reason.
create function {{schema}}.move_cash(p_id uuid, p_currency text, p_amount bigint, p_in boolean, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if coalesce(p_amount, 0) not between 1 and 10000000000 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.box_moves (id, kind, currency, amount_minor, reason, day, moved_at, moved_by)
  values (coalesce(p_id, gen_random_uuid()), case when p_in then 'put_in' else 'taken_out' end, p_currency,
    case when p_in then p_amount else -p_amount end, trim(p_reason), {{schema}}.book_day({{schema}}.today()),
    {{schema}}.clock(), (select auth.uid()))
  on conflict (id) do nothing;
end;
$$;

-- The notes that exist, and what they are worth together, in cents.
create function {{schema}}.notes_worth(p_notes jsonb, p_currency text)
returns bigint language plpgsql immutable set search_path = '' as $$
declare
  v_key text;
  v_value text;
  v_sum bigint := 0;
begin
  for v_key, v_value in select key, value from jsonb_each_text(coalesce(p_notes -> p_currency, '{}')) loop
    if v_value !~ '^\d{1,7}$' or not (v_key = 'coins'
      or v_key = any (case p_currency when 'USD' then array['100', '50', '20', '10', '5', '2', '1']
        else array['1000', '500', '100', '50', '20', '10', '5'] end)) then
      raise exception 'Enter how many notes there are, in whole numbers.' using errcode = 'P0001';
    end if;
    v_sum := v_sum + case when v_key = 'coins' then v_value::bigint else v_key::bigint * 100 * v_value::bigint end;
  end loop;
  return v_sum;
end;
$$;

-- The person at the box counts first. Only then the system says what it expected. In the
-- morning the day before can still be counted: money of today that is in the box by then is
-- expected in it too, but belongs to today.
create function {{schema}}.count_cash(p_id uuid, p_day date, p_notes jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_old uuid;
  v_start record;
  v_sum record;
begin
  perform {{schema}}.require_desk();
  perform pg_advisory_xact_lock({{schema}}.day_key());
  if exists (select 1 from {{schema}}.cash_counts where id = v_id) then
    return v_id;
  end if;
  if p_day <= {{schema}}.last_closed() then
    raise exception 'This day is already closed.' using errcode = 'P0001';
  end if;
  if p_day is null or p_day > {{schema}}.today() then
    raise exception 'Choose today or a day before.' using errcode = 'P0001';
  end if;
  update {{schema}}.cash_counts set state = 'again' where state = 'waiting' returning id into v_old;
  select coalesce(max(usd_left), 0) as usd, coalesce(max(lrd_left), 0) as lrd into v_start
  from {{schema}}.closed_days where day = {{schema}}.last_closed();
  insert into {{schema}}.cash_counts (id, day, notes, usd_minor, lrd_minor, usd_start, lrd_start, usd_expected,
    lrd_expected, counted_at, counted_by)
  values (v_id, p_day, p_notes, {{schema}}.notes_worth(p_notes, 'USD'),
    {{schema}}.notes_worth(p_notes, 'LRD'), v_start.usd, v_start.lrd, 0, 0, {{schema}}.clock(), (select auth.uid()));
  update {{schema}}.box_moves set count_id = v_id 
  where count_id is null and moved_at <= {{schema}}.clock() or count_id = v_old;
  select coalesce(sum(amount_minor) filter (where currency = 'USD'), 0) as usd,
    coalesce(sum(amount_minor) filter (where currency = 'LRD'), 0) as lrd into v_sum
  from {{schema}}.box_moves where count_id = v_id;
  update {{schema}}.cash_counts
  set usd_expected = v_start.usd + v_sum.usd, lrd_expected = v_start.lrd + v_sum.lrd where id = v_id;
  return v_id;
end;
$$;

-- Why the box has more or less than expected. The person who counted, or the office.
create function {{schema}}.explain_count(p_id uuid, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.cash_counts set note = nullif(trim(p_note), '')
  where id = p_id and state = 'waiting' and (counted_by = (select auth.uid()) or (select {{schema}}.is_office()));
  if not found then
    raise exception 'This count is no longer waiting.' using errcode = 'P0001';
  end if;
end;
$$;

-- What was received and spent, by day, way and currency. Never the two currencies together.
create function {{schema}}.takings(p_from date, p_to date)
returns table (day date, part text, method text, currency text, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select p.counted_day, case when p.kind = 'refund' then 'refund' else 'received' end, p.method, p.currency,
      sum(p.amount_minor)::bigint
    from {{schema}}.bill_payments p where p.counted_day between p_from and p_to
    group by 1, 2, 3, 4
    union all
    select e.day, 'expense', e.method, e.currency, sum(e.amount_minor)::bigint
    from {{schema}}.expenses e where e.day between p_from and p_to
    group by 1, 2, 3, 4;
end;
$$;

-- Somebody else than the person who counted closes the day. From then on it never changes.
create function {{schema}}.close_day(
  p_count uuid, p_usd_out bigint, p_lrd_out bigint, p_note text, p_unsent text default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_count {{schema}}.cash_counts;
  v_from date;
begin
  perform {{schema}}.require_office();
  perform pg_advisory_xact_lock({{schema}}.day_key());
  select * into v_count from {{schema}}.cash_counts where id = p_count for update;
  if v_count.id is null or v_count.state <> 'waiting' then
    raise exception 'This count is no longer waiting. Somebody closed the day or counted again.'
      using errcode = 'P0001';
  end if;
  if v_count.counted_by = (select auth.uid()) then
    raise exception 'You counted the cash yourself, so somebody else has to close the day.' using errcode = 'P0001';
  end if;
  if (v_count.usd_minor <> v_count.usd_expected or v_count.lrd_minor <> v_count.lrd_expected)
    and v_count.note is null and nullif(trim(p_note), '') is null then
    raise exception 'The count is not what was expected. Write down why first.' using errcode = 'P0001';
  end if;
  if coalesce(p_usd_out, 0) not between 0 and v_count.usd_minor
    or coalesce(p_lrd_out, 0) not between 0 and v_count.lrd_minor then
    raise exception 'You cannot take out more than what was counted.' using errcode = 'P0001';
  end if;
  v_from := coalesce({{schema}}.last_closed() + 1, least(v_count.day,
    (select min(b.day) from {{schema}}.box_moves b), (select min(l.day) from {{schema}}.bill_lines l)));
  update {{schema}}.cash_counts set state = 'closed' where id = p_count;
  insert into {{schema}}.closed_days (day, from_day, count_id, usd_left, lrd_left, sheet, note, unsent_note,
    closed_at, closed_by)
  values (v_count.day, v_from, p_count, v_count.usd_minor - coalesce(p_usd_out, 0),
    v_count.lrd_minor - coalesce(p_lrd_out, 0),
    (select coalesce(jsonb_agg(jsonb_build_object('part', t.part, 'method', t.method, 'currency', t.currency,
        'amount', t.amount)), '[]')
      from (select part, method, currency, sum(amount_minor)::bigint as amount
        from {{schema}}.takings(v_from, v_count.day) group by 1, 2, 3 order by 1, 2, 3) t),
    nullif(trim(p_note), ''), nullif(trim(p_unsent), ''), {{schema}}.clock(), (select auth.uid()));
end;
$$;

-- How the count of a day came together: what was expected is only shown after a count.
create function {{schema}}.count_sheet(p_id uuid)
returns table (kind text, currency text, amount_minor bigint, times bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return query
    select m.kind, m.currency, sum(m.amount_minor)::bigint, count(*) from {{schema}}.box_moves m
    where m.count_id = p_id group by 1, 2 order by 1, 2;
end;
$$;

-- Expenses ---------------------------------------------------------------------------------------------

create function {{schema}}.ask_expense(
  p_id uuid, p_kind text, p_what text, p_detail text, p_amount bigint, p_currency text, p_method text,
  p_repair uuid default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if coalesce(p_amount, 0) not between 1 and 10000000000 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.expenses (id, kind, what, detail, amount_minor, currency, method, asked_at, asked_by, asked_day,
    repair_id)
  values (coalesce(p_id, gen_random_uuid()), p_kind, trim(p_what), nullif(trim(p_detail), ''), p_amount, p_currency,
    p_method, {{schema}}.clock(), (select auth.uid()), {{schema}}.today(), p_repair)
  on conflict (id) do nothing;
end;
$$;

-- A Manager says yes up to the limit the Owner set. What the same person asks for on one day
-- counts together, so a large expense cannot be cut into small ones (HOT-16). What the Owner
-- asks for has no limit: the Manager is only the second person.
create function {{schema}}.decide_expense(p_id uuid, p_approve boolean, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row {{schema}}.expenses;
  v_limit bigint;
  v_before bigint;
begin
  perform {{schema}}.require_office();
  -- One decision at a time, or two halves could be approved at once.
  perform pg_advisory_xact_lock(hashtextextended('{{schema}}.expenses', 0));
  select * into v_row from {{schema}}.expenses where id = p_id for update;
  if v_row.id is null or v_row.state <> 'waiting' then
    raise exception 'Somebody has already decided this.' using errcode = 'P0001';
  end if;
  if v_row.asked_by = (select auth.uid()) then
    raise exception 'You asked for this yourself, so somebody else has to decide.' using errcode = 'P0001';
  end if;
  if not p_approve and nullif(trim(p_note), '') is null then
    raise exception 'Write down why not.' using errcode = 'P0001';
  end if;
  if p_approve and {{schema}}.my_level() < 2 and not exists (select 1 from {{schema}}.memberships m
    where m.user_id = v_row.asked_by and m.role = 'admin' and m.status = 'active') then
    select case v_row.currency when 'USD' then manager_expense_usd_minor else manager_expense_lrd_minor end
    into v_limit from {{schema}}.rules;
    select coalesce(sum(amount_minor), 0) into v_before from {{schema}}.expenses
    where asked_by = v_row.asked_by and asked_day = v_row.asked_day and currency = v_row.currency
      and decided_level = 1 and state in ('approved', 'paid') and reverses_id is null;
    if v_before + v_row.amount_minor > v_limit then
      raise exception 'A Manager can allow % for one person on one day. The Owner decides about this one.',
        {{schema}}.money_text(v_limit, v_row.currency) using errcode = 'P0001';
    end if;
  end if;
  update {{schema}}.expenses
  set state = case when p_approve then 'approved' else 'refused' end, decided_at = {{schema}}.clock(),
    decided_by = (select auth.uid()), decided_level = case when p_approve then {{schema}}.my_level() end,
    decided_note = nullif(trim(p_note), '')
  where id = p_id;
end;
$$;

create function {{schema}}.pay_expense(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row {{schema}}.expenses;
  v_day date;
begin
  perform {{schema}}.require_desk();
  v_day := {{schema}}.book_day({{schema}}.today());
  update {{schema}}.expenses
  set state = 'paid', paid_at = {{schema}}.clock(), paid_by = (select auth.uid()), day = v_day
  where id = p_id and state = 'approved' returning * into v_row;
  if v_row.id is null then
    raise exception 'Only an expense that was approved can be paid, and only once.' using errcode = 'P0001';
  end if;
  if v_row.method = 'cash' then
    insert into {{schema}}.box_moves (kind, currency, amount_minor, expense_id, day, moved_at, moved_by)
    values ('expense', v_row.currency, -v_row.amount_minor, p_id, v_day, {{schema}}.clock(), (select auth.uid()));
  end if;
end;
$$;

-- Written down wrong, or the money came back: a second line, today.
create function {{schema}}.correct_expense(p_id uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row {{schema}}.expenses;
  v_new uuid := gen_random_uuid();
  v_day date;
  v_me uuid := (select auth.uid());
begin
  perform {{schema}}.require_office();
  v_day := {{schema}}.book_day({{schema}}.today());
  select * into v_row from {{schema}}.expenses where id = p_id for update;
  if v_row.id is null or v_row.state <> 'paid' or v_row.reverses_id is not null then
    raise exception 'Only an expense that was paid can be taken back.' using errcode = 'P0001';
  end if;
  if v_row.paid_by = v_me then
    raise exception 'You paid this yourself, so somebody else has to take it back.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.expenses (id, kind, what, detail, amount_minor, currency, method, state, asked_at, asked_by,
    asked_day, decided_at, decided_by, paid_at, paid_by, day, reverses_id, repair_id)
  values (v_new, v_row.kind, v_row.what, trim(p_reason), -v_row.amount_minor, v_row.currency, v_row.method, 'paid',
    {{schema}}.clock(), v_me, {{schema}}.today(), {{schema}}.clock(), v_me, {{schema}}.clock(), v_me, v_day, p_id,
    v_row.repair_id);
  if v_row.method = 'cash' then
    insert into {{schema}}.box_moves (kind, currency, amount_minor, expense_id, day, moved_at, moved_by)
    values ('expense', v_row.currency, v_row.amount_minor, v_new, v_day, {{schema}}.clock(), v_me);
  end if;
exception when unique_violation then
  raise exception 'This expense was already taken back.' using errcode = 'P0001';
end;
$$;

-- Nothing about an expense changes afterwards, except the next step.
create function {{schema}}.expense_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  c_steps constant text[] := array['state', 'decided_at', 'decided_by', 'decided_level', 'decided_note', 'paid_at',
    'paid_by', 'day'];
begin
  if to_jsonb(new) - c_steps is distinct from to_jsonb(old) - c_steps
    or (old.state, new.state) not in (('waiting', 'approved'), ('waiting', 'refused'), ('approved', 'paid')) then
    raise exception 'An expense never changes. Take it back instead, and both lines stay.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger expense_guard before update on {{schema}}.expenses
  for each row execute function {{schema}}.expense_guard();

-- For the dashboards -------------------------------------------------------------------------------------

-- For every night: rooms that are taken, under repair, and all there are now.
create function {{schema}}.occupancy(p_from date, p_to date)
returns table (night date, taken int, repair int, rooms int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select d::date, count(distinct n.room_id) filter (where n.kind = 'booking')::int,
      count(distinct n.room_id) filter (where n.kind = 'repair')::int,
      (select count(*)::int from {{schema}}.rooms where active)
    from generate_series(p_from, least(p_to, p_from + 400), interval '1 day') d
    left join {{schema}}.room_nights n on n.night = d::date
    group by d order by d;
end;
$$;

-- Who signed in today, and what they did.
create function {{schema}}.at_work()
returns table (name text, roles text[], since timestamptz, cleaned bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select min(m.display_name), array_agg(distinct m.role order by m.role), min(a.first_at),
      (select count(*) from {{schema}}.rooms c where c.active and c.state = 'clean'
        and c.state_by = m.user_id and {{schema}}.day_of(c.state_at) = {{schema}}.today())
    from (select e.actor_id, min(e.created_at) as first_at from {{schema}}.audit_events e
      where e.action = 'login' and e.created_at >= {{schema}}.at_time({{schema}}.today(),
        (select day_starts from {{schema}}.rules))
      group by 1) a
    join {{schema}}.memberships m on m.user_id = a.actor_id and m.status = 'active'
    group by m.user_id order by min(a.first_at);
end;
$$;

-- Who reads what ------------------------------------------------------------------------------------------

select {{schema}}.read_only(array['expenses', 'cash_counts', 'closed_days', 'box_moves']);
create policy expenses_read on {{schema}}.expenses for select to authenticated using ((select {{schema}}.is_desk()));
create policy cash_counts_read on {{schema}}.cash_counts for select to authenticated using ((select {{schema}}.is_desk()));
create policy closed_days_read on {{schema}}.closed_days for select to authenticated using ((select {{schema}}.is_desk()));
-- What is in the box now is asked for by counting it, also by the office.
create policy box_moves_read on {{schema}}.box_moves for select to authenticated
  using (count_id is not null and (select {{schema}}.is_office()));
revoke insert, update, delete, truncate on {{schema}}.expenses, {{schema}}.cash_counts, {{schema}}.closed_days,
  {{schema}}.box_moves from service_role;

select {{schema}}.close_functions(
  array['move_cash', 'count_cash', 'explain_count', 'takings', 'close_day', 'count_sheet', 'ask_expense',
    'decide_expense', 'pay_expense', 'correct_expense', 'occupancy', 'at_work'],
  array['day_key', 'last_closed', 'book_day', 'day_is_open', 'cash_to_box', 'notes_worth', 'expense_guard']);
