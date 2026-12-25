-- Corex Hotel (docs/hotel-plan.md): the rules of the house, features, room types, rooms,
-- prices and seasons. Staff write through the functions below, so the rules (HOT-01 to
-- HOT-22) cannot be skipped. Guests have no sign-in.
-- Roles: admin (the Owner), manager, front_desk, housekeeper, restaurant.

-- The rules of the house ---------------------------------------------------------------

create table {{schema}}.rules (
  id boolean primary key default true check (id),
  -- The hotel's day begins here: a guest who arrives earlier pays for the night before.
  day_starts time not null default '06:00' check (day_starts between '00:00' and '11:00'),
  check_in_from time not null default '14:00',
  check_out_until time not null default '12:00',
  late_until time not null default '18:00',
  -- Leaving after check_out_until and before late_until costs this part of a night.
  late_percent int not null default 50 check (late_percent between 0 and 100),
  day_use_hours int not null default 6 check (day_use_hours between 1 and 12),
  free_cancel_days int not null default 2 check (free_cancel_days between 0 and 60),
  -- Nights with the weekend price: 0 is Sunday, 5 and 6 are Friday and Saturday.
  weekend_days int[] not null default '{5,6}'
    check (weekend_days <@ array[0, 1, 2, 3, 4, 5, 6]),
  -- How much each role may decide alone (HOT-16).
  front_discount_percent int not null default 5 check (front_discount_percent between 0 and 100),
  manager_discount_percent int not null default 20
    check (manager_discount_percent between 0 and 100),
  manager_expense_usd_minor bigint not null default 20000 check (manager_expense_usd_minor >= 0),
  manager_expense_lrd_minor bigint not null default 4000000 check (manager_expense_lrd_minor >= 0),
  -- Tax on rooms is off until the hotel sets a rate with its accountant (HOT-17).
  tax_name text not null default 'Tax' check (length(trim(tax_name)) between 1 and 30),
  tax_percent numeric(5, 2) not null default 0 check (tax_percent >= 0 and tax_percent < 100),
  check (day_starts < check_out_until and check_out_until < late_until)
);
insert into {{schema}}.rules default values;

-- What the hotel bought, and what it switched on -----------------------------------------

create table {{schema}}.features (
  id text primary key,
  -- Only Corex changes this, with the service role (`pnpm hotel:features`).
  bought boolean not null default false,
  enabled boolean not null default true,
  needs text references {{schema}}.features (id)
);
insert into {{schema}}.features (id, bought, enabled, needs) values
  ('online_booking', false, true, null),
  ('booking_deposit', false, true, 'online_booking'),
  ('whatsapp', false, true, null),
  ('sms', false, true, null),
  ('offline_walk_ins', true, true, null),
  ('id_numbers', true, false, null),
  ('restaurant', false, true, null),
  ('repairs', false, true, null),
  ('lost_found', false, true, null),
  ('companies', false, true, null),
  ('halls', false, true, null);

create function {{schema}}.feature_on(p_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_feature {{schema}}.features;
begin
  select * into v_feature from {{schema}}.features where id = p_id;
  if not found then
    raise exception 'Unknown feature %', p_id using errcode = '22023';
  end if;
  return v_feature.bought and v_feature.enabled
    and (v_feature.needs is null or {{schema}}.feature_on(v_feature.needs));
end;
$$;

create function {{schema}}.require_feature(p_id text)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.feature_on(p_id) then
    raise exception 'This feature is switched off.' using errcode = 'P0001';
  end if;
end;
$$;

-- What is still open in a feature, in words for the Owner, or null. Later migrations
-- replace this function as the parts are added.
create function {{schema}}.feature_open_work(p_id text)
returns text language sql stable security definer set search_path = '' as $$
  select null::text;
$$;

-- Time -----------------------------------------------------------------------------------

-- Every rule about time asks this function. Work that was done without internet is written
-- down with the time it really happened: desk_apply() sets it for its own transaction. Nobody
-- can set it from outside, because the API runs functions only.
create function {{schema}}.clock()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(current_setting('corex.clock', true), '')::timestamptz, now());
$$;

create function {{schema}}.local_time(p_at timestamptz)
returns timestamp language sql stable security definer set search_path = '' as $$
  select p_at at time zone coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia');
$$;

-- The hotel's day of a moment: 03:00 on Saturday still belongs to Friday.
create function {{schema}}.day_of(p_at timestamptz)
returns date language sql stable security definer set search_path = '' as $$
  select ({{schema}}.local_time(p_at) - (select day_starts from {{schema}}.rules)::interval)::date;
$$;

create function {{schema}}.today()
returns date language sql stable security definer set search_path = '' as $$
  select {{schema}}.day_of({{schema}}.clock());
$$;

-- Who may ------------------------------------------------------------------------------------

create function {{schema}}.is_office()
returns boolean language sql stable set search_path = '' as $$
  select {{schema}}.has_role(array['admin', 'manager']);
$$;

create function {{schema}}.is_desk()
returns boolean language sql stable set search_path = '' as $$
  select {{schema}}.has_role(array['admin', 'manager', 'front_desk']);
$$;

create function {{schema}}.require_role(p_roles text[])
returns void language plpgsql stable set search_path = '' as $$
begin
  if not {{schema}}.has_role(p_roles) then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
end;
$$;

create function {{schema}}.require_office()
returns void language sql stable set search_path = '' as $$
  select {{schema}}.require_role(array['admin', 'manager']);
$$;

create function {{schema}}.require_desk()
returns void language sql stable set search_path = '' as $$
  select {{schema}}.require_role(array['admin', 'manager', 'front_desk']);
$$;

-- Nobody changes their own access: a Manager's limits and the rules about two people
-- would mean nothing, and an Owner could lock the hotel out.
create function {{schema}}.memberships_not_own()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id = (select auth.uid())
    and (tg_op = 'INSERT' or new.role is distinct from old.role
      or new.status is distinct from old.status or new.user_id is distinct from old.user_id) then
    raise exception 'You cannot change your own role. Ask another Owner or Corex.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger memberships_not_own before insert or update on {{schema}}.memberships
  for each row execute function {{schema}}.memberships_not_own();

create function {{schema}}.set_feature(p_id text, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_feature {{schema}}.features;
  v_open text;
begin
  perform {{schema}}.require_role(array['admin']);
  if p_on is null then
    raise exception 'Choose on or off.' using errcode = 'P0001';
  end if;
  select * into v_feature from {{schema}}.features where id = p_id for update;
  if not found then
    raise exception 'Choose a feature from the list.' using errcode = 'P0001';
  end if;
  if not v_feature.bought then
    raise exception 'This feature is not part of your system yet. Ask Corex to add it.'
      using errcode = 'P0001';
  end if;
  if p_on and v_feature.needs is not null and not {{schema}}.feature_on(v_feature.needs) then
    raise exception 'Switch on the feature it needs first.' using errcode = 'P0001';
  end if;
  if not p_on then
    v_open := {{schema}}.feature_open_work(p_id);
    if v_open is not null then
      raise exception '%', v_open using errcode = 'P0001';
    end if;
  end if;
  update {{schema}}.features set enabled = p_on where id = p_id;
end;
$$;

create function {{schema}}.save_times(
  p_day_starts time, p_check_in_from time, p_check_out_until time, p_late_until time,
  p_late_percent int, p_day_use_hours int, p_free_cancel_days int, p_weekend_days int[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if not (p_day_starts < p_check_out_until and p_check_out_until < p_late_until) then
    raise exception 'The times must follow each other: the day starts, check-out, late check-out.'
      using errcode = 'P0001';
  end if;
  update {{schema}}.rules
  set day_starts = p_day_starts, check_in_from = p_check_in_from,
    check_out_until = p_check_out_until, late_until = p_late_until,
    late_percent = p_late_percent, day_use_hours = p_day_use_hours,
    free_cancel_days = p_free_cancel_days, weekend_days = coalesce(p_weekend_days, '{}')
  where id;
end;
$$;

create function {{schema}}.save_limits(
  p_front_discount int, p_manager_discount int, p_expense_usd bigint, p_expense_lrd bigint,
  p_tax_name text, p_tax_percent numeric)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if p_front_discount > p_manager_discount then
    raise exception 'The front desk cannot give more than the Manager.' using errcode = 'P0001';
  end if;
  update {{schema}}.rules
  set front_discount_percent = p_front_discount, manager_discount_percent = p_manager_discount,
    manager_expense_usd_minor = p_expense_usd, manager_expense_lrd_minor = p_expense_lrd,
    tax_name = coalesce(nullif(trim(p_tax_name), ''), 'Tax'), tax_percent = p_tax_percent
  where id;
end;
$$;

-- Room types, rooms and prices ------------------------------------------------------------

-- Prices are in the hotel's own currency (settings.base_currency).
create table {{schema}}.room_types (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  -- For the booking page, in one line.
  detail text check (length(trim(detail)) between 1 and 200),
  sleeps int not null default 2 check (sleeps between 1 and 20),
  price_minor bigint not null check (price_minor > 0 and price_minor <= 100000000),
  weekend_minor bigint not null check (weekend_minor > 0 and weekend_minor <= 100000000),
  -- No price: this type is not given for some hours.
  day_use_minor bigint check (day_use_minor > 0 and day_use_minor <= 100000000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index room_types_name_idx on {{schema}}.room_types (lower(trim(name))) where active;

create table {{schema}}.rooms (
  id uuid primary key default gen_random_uuid(),
  number text not null check (number ~ '^[A-Za-z0-9][A-Za-z0-9 -]{0,9}$'),
  type_id uuid not null references {{schema}}.room_types (id),
  -- 0 is the ground floor.
  floor int not null default 0 check (floor between 0 and 60),
  state text not null default 'clean' check (state in ('clean', 'dirty', 'cleaning')),
  state_at timestamptz not null default now(),
  state_by uuid,
  active boolean not null default true,
  created_at timestamptz not null default {{schema}}.clock()
);
create unique index rooms_number_idx on {{schema}}.rooms (lower(number)) where active;
create index rooms_type_idx on {{schema}}.rooms (type_id);

-- A season changes the price of every night in it, and wins over the weekend price.
create table {{schema}}.seasons (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  from_date date not null,
  until_date date not null,
  percent int not null check (percent between -90 and 300 and percent <> 0),
  created_at timestamptz not null default now(),
  check (until_date >= from_date)
);

-- The price of one night by today's list. A booking keeps what it was told (HOT-02).
create function {{schema}}.price_of(p_type uuid, p_night date)
returns bigint language sql stable security definer set search_path = '' as $$
  select case
    when s.percent is not null then greatest(round(t.price_minor * (100 + s.percent) / 100.0), 1)
    when extract(dow from p_night)::int = any (r.weekend_days) then t.weekend_minor
    else t.price_minor end::bigint
  from {{schema}}.room_types t
  cross join {{schema}}.rules r
  left join {{schema}}.seasons s on p_night between s.from_date and s.until_date
  where t.id = p_type;
$$;

create function {{schema}}.save_room_type(
  p_id uuid, p_name text, p_detail text, p_sleeps int, p_price bigint, p_weekend bigint,
  p_day_use bigint)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  perform {{schema}}.require_role(array['admin']);
  insert into {{schema}}.room_types (id, name, detail, sleeps, price_minor, weekend_minor, day_use_minor)
  values (v_id, trim(p_name), nullif(trim(p_detail), ''), p_sleeps, p_price,
    coalesce(p_weekend, p_price), p_day_use)
  on conflict (id) do update
    set name = excluded.name, detail = excluded.detail, sleeps = excluded.sleeps,
      price_minor = excluded.price_minor, weekend_minor = excluded.weekend_minor,
      day_use_minor = excluded.day_use_minor;
  return v_id;
exception when unique_violation then
  raise exception 'There is already a room type with this name.' using errcode = 'P0001';
end;
$$;

-- A whole floor at once. All or none, so nobody has to find out which ones are missing.
create function {{schema}}.add_rooms(p_type uuid, p_floor int, p_numbers text[])
returns int language plpgsql volatile security definer set search_path = '' as $$
declare
  v_taken text;
  v_count int;
begin
  perform {{schema}}.require_role(array['admin']);
  if coalesce(cardinality(p_numbers), 0) = 0 or cardinality(p_numbers) > 100 then
    raise exception 'Add between 1 and 100 rooms at once.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from {{schema}}.room_types where id = p_type and active) then
    raise exception 'Choose a room type.' using errcode = 'P0001';
  end if;
  select string_agg(distinct r.number, ', ' order by r.number) into v_taken
  from {{schema}}.rooms r
  where r.active and lower(r.number) in (select lower(trim(n)) from unnest(p_numbers) n);
  if v_taken is not null then
    raise exception 'These rooms exist already: %. Nothing was added.', v_taken
      using errcode = 'P0001';
  end if;
  insert into {{schema}}.rooms (number, type_id, floor)
  select trim(n), p_type, p_floor from unnest(p_numbers) n;
  get diagnostics v_count = row_count;
  return v_count;
exception when unique_violation then
  raise exception 'A room number is there twice. Nothing was added.' using errcode = 'P0001';
end;
$$;

create function {{schema}}.save_room(p_id uuid, p_number text, p_type uuid, p_floor int)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if not exists (select 1 from {{schema}}.room_types where id = p_type and active) then
    raise exception 'Choose a room type.' using errcode = 'P0001';
  end if;
  update {{schema}}.rooms set number = trim(p_number), type_id = p_type, floor = p_floor
  where id = p_id and active;
  if not found then
    raise exception 'This room is no longer there.' using errcode = 'P0001';
  end if;
exception when unique_violation then
  raise exception 'There is already a room with this number.' using errcode = 'P0001';
end;
$$;

-- A room leaves the hotel for good. Repairs are something else (0003). The migration with
-- the bookings replaces this function, so that no guest is forgotten.
create function {{schema}}.remove_room(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  update {{schema}}.rooms set active = false where id = p_id;
end;
$$;

create function {{schema}}.remove_room_type(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform 1 from {{schema}}.room_types where id = p_id for update;
  if exists (select 1 from {{schema}}.rooms where type_id = p_id and active) then
    raise exception 'Some rooms still have this type. Change them first.' using errcode = 'P0001';
  end if;
  update {{schema}}.room_types set active = false where id = p_id;
end;
$$;

-- Two seasons never cover the same night, so every night has one price.
create function {{schema}}.save_season(
  p_id uuid, p_name text, p_from date, p_until date, p_percent int)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_other text;
begin
  perform {{schema}}.require_role(array['admin']);
  perform pg_advisory_xact_lock(hashtextextended('{{schema}}.seasons', 0));
  if p_until < p_from then
    raise exception 'The last night is before the first one.' using errcode = 'P0001';
  end if;
  select s.name into v_other from {{schema}}.seasons s
  where s.id <> v_id and s.from_date <= p_until and s.until_date >= p_from limit 1;
  if v_other is not null then
    raise exception 'These dates meet the season %. Change one of them.', v_other
      using errcode = 'P0001';
  end if;
  insert into {{schema}}.seasons (id, name, from_date, until_date, percent)
  values (v_id, trim(p_name), p_from, p_until, p_percent)
  on conflict (id) do update
    set name = excluded.name, from_date = excluded.from_date, until_date = excluded.until_date,
      percent = excluded.percent;
  return v_id;
end;
$$;

create function {{schema}}.remove_season(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  delete from {{schema}}.seasons where id = p_id;
end;
$$;

-- Who reads what (HOT-10) --------------------------------------------------------------------

-- The housekeeper and the restaurant read none of these: they get lists of their own.
alter table {{schema}}.rules enable row level security;
alter table {{schema}}.features enable row level security;
alter table {{schema}}.room_types enable row level security;
alter table {{schema}}.rooms enable row level security;
alter table {{schema}}.seasons enable row level security;

create policy rules_read on {{schema}}.rules
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy features_read on {{schema}}.features
  for select to authenticated using ((select {{schema}}.is_member()));
create policy room_types_read on {{schema}}.room_types
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy rooms_read on {{schema}}.rooms
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy seasons_read on {{schema}}.seasons
  for select to authenticated using ((select {{schema}}.is_desk()));
-- Names of colleagues, for "recorded by".
create policy memberships_colleagues_read on {{schema}}.memberships
  for select to authenticated using ((select {{schema}}.is_desk()));

-- Tables: reading only, and only what the policies allow. Called at the end of every hotel
-- migration for its own tables.
create function {{schema}}.read_only(p_tables text[])
returns void language plpgsql volatile set search_path = '' as $$
declare
  v_table text;
begin
  foreach v_table in array p_tables loop
    execute format('alter table {{schema}}.%I enable row level security', v_table);
    execute format('revoke all on {{schema}}.%I from anon, authenticated', v_table);
    execute format('grant select on {{schema}}.%I to authenticated', v_table);
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || v_table);
  end loop;
end;
$$;

-- Functions: nothing for the public. `p_staff` may be called by staff (they check the role
-- inside), `p_inner` only by other functions.
create function {{schema}}.close_functions(p_staff text[], p_inner text[])
returns void language plpgsql volatile set search_path = '' as $$
declare
  f record;
  v_missing text;
begin
  select string_agg(n, ', ') into v_missing from unnest(p_staff || p_inner) n
  where not exists (
    select 1 from pg_catalog.pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = n);
  if v_missing is not null then
    raise exception 'No such function: %', v_missing;
  end if;
  for f in
    select p.oid::regprocedure as signature, p.proname::text as name
    from pg_catalog.pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (p_staff || p_inner)
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if f.name = any (p_staff) then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end;
$$;

select {{schema}}.read_only(array['rules', 'features', 'room_types', 'rooms', 'seasons']);
select {{schema}}.close_functions(
  array['feature_on', 'today', 'is_office', 'is_desk', 'set_feature', 'save_times', 'save_limits',
    'save_room_type', 'add_rooms', 'save_room', 'remove_room', 'remove_room_type',
    'save_season', 'remove_season'],
  array['price_of', 'require_feature', 'feature_open_work', 'clock', 'local_time', 'day_of', 'require_role',
    'require_office', 'require_desk', 'memberships_not_own', 'read_only', 'close_functions']);
