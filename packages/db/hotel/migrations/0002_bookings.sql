-- Guests and bookings (docs/hotel-plan.md, HOT-01 and HOT-02).
--
-- `room_nights` is the only list of rooms that are taken: bookings, stays, day use, repairs
-- and rooms kept for the front desk computer all write there, and its primary key is room
-- and night together. PostgreSQL refuses a second row, whatever the screens do.

-- Guests ---------------------------------------------------------------------------------

create table {{schema}}.guests (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  email text check (length(email) between 3 and 200),
  -- What the front desk should know: a room on the ground floor, a baby bed.
  note text check (length(trim(note)) between 1 and 500),
  -- Agreed to receive messages (HOT-19).
  messages_ok boolean not null default false,
  created_at timestamptz not null default now()
);
create index guests_name_idx on {{schema}}.guests (lower(name));
create index guests_phone_idx on {{schema}}.guests (phone) where phone is not null;

-- Companies whose people stay here: what they pay themselves, and by when. Who may stay for them
-- and which prices were agreed. The rules are in 0009_companies.sql.
create table {{schema}}.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  contact text check (length(trim(contact)) between 1 and 120),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  email text check (length(email) between 3 and 200),
  address text check (length(trim(address)) between 1 and 300),
  note text check (length(trim(note)) between 1 and 500),
  pays_room boolean not null default true,
  pays_food boolean not null default false,
  -- For one guest on one day. Null: whatever they eat.
  food_a_day_minor bigint check (food_a_day_minor between 1 and 100000000),
  -- Parts of the menu the guests pay themselves, for example the beer.
  guest_parts text[] not null default '{}',
  -- The extras the company pays, from the list of the hotel.
  pays_extras uuid[] not null default '{}',
  pay_days int not null default 30 check (pay_days between 0 and 180),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index companies_name_idx on {{schema}}.companies (lower(trim(name))) where active;

create table {{schema}}.company_guests (
  company_id uuid not null references {{schema}}.companies (id),
  guest_id uuid not null references {{schema}}.guests (id),
  primary key (company_id, guest_id)
);
create index company_guests_guest_idx on {{schema}}.company_guests (guest_id);

-- One price for every night, whatever the season says.
create table {{schema}}.company_prices (
  company_id uuid not null references {{schema}}.companies (id),
  type_id uuid not null references {{schema}}.room_types (id),
  price_minor bigint not null check (price_minor between 1 and 100000000),
  -- The last night with this price. Null: until somebody changes it.
  until_date date,
  primary key (company_id, type_id)
);

-- Bookings -------------------------------------------------------------------------------

create table {{schema}}.bookings (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  guest_id uuid not null references {{schema}}.guests (id),
  company_id uuid references {{schema}}.companies (id),
  source text not null check (source in ('desk', 'phone', 'whatsapp', 'walk_in', 'online')),
  adults int not null default 1 check (adults between 1 and 200),
  children int not null default 0 check (children between 0 and 200),
  -- When the guest expects to arrive.
  arrives_at time,
  note text check (length(trim(note)) between 1 and 500),
  -- Without the deposit by then, the rooms are free again. Null: nothing to wait for.
  hold_until timestamptz,
  created_at timestamptz not null default {{schema}}.clock(),
  created_by uuid
);
create index bookings_guest_idx on {{schema}}.bookings (guest_id);
create index bookings_company_idx on {{schema}}.bookings (company_id) where company_id is not null;
create index bookings_hold_idx on {{schema}}.bookings (hold_until) where hold_until is not null;

-- One room of a booking. The room can change; the nights and their prices are agreed.
create table {{schema}}.booking_rooms (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references {{schema}}.bookings (id),
  type_id uuid not null references {{schema}}.room_types (id),
  room_id uuid not null references {{schema}}.rooms (id),
  -- Who sleeps there, when it is not the guest of the booking.
  guest_name text check (length(trim(guest_name)) between 1 and 120),
  day_use boolean not null default false,
  from_date date not null,
  -- The day of leaving; the night before it is the last one. Day use: the same day.
  until_date date not null,
  status text not null default 'booked'
    check (status in ('booked', 'in', 'out', 'cancelled', 'no_show')),
  ended_at timestamptz,
  ended_by uuid,
  reason text check (length(trim(reason)) between 1 and 300),
  -- Cancelled after the last free day, or never came: the deposit is kept.
  late_cancel boolean not null default false,
  check (case when day_use then until_date = from_date else until_date > from_date end),
  check (until_date - from_date <= 366)
);
create index booking_rooms_booking_idx on {{schema}}.booking_rooms (booking_id);
create index booking_rooms_room_idx on {{schema}}.booking_rooms (room_id, from_date);
create index booking_rooms_dates_idx on {{schema}}.booking_rooms (from_date, until_date);

-- The price agreed for each night. It never changes with the price list (HOT-02).
create table {{schema}}.booking_nights (
  booking_room_id uuid not null references {{schema}}.booking_rooms (id),
  night date not null,
  price_minor bigint not null check (price_minor >= 0),
  primary key (booking_room_id, night)
);

create table {{schema}}.room_nights (
  room_id uuid not null references {{schema}}.rooms (id),
  night date not null,
  kind text not null check (kind in ('booking', 'repair', 'kept')),
  booking_room_id uuid references {{schema}}.booking_rooms (id),
  primary key (room_id, night),
  constraint room_nights_source check ((kind = 'booking') = (booking_room_id is not null))
);
create index room_nights_booking_idx on {{schema}}.room_nights (booking_room_id)
  where booking_room_id is not null;
create index room_nights_night_idx on {{schema}}.room_nights (night);

-- The second guard: when a change is saved, every open booking has exactly its own nights,
-- all with an agreed price, and the coming ones in its own room.
create function {{schema}}.nights_must_match()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_room {{schema}}.booking_rooms;
  v_nights date[];
  v_held date[];
  v_priced date[];
  v_last uuid;
begin
  if tg_table_name = 'booking_rooms' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.booking_room_id;
  else
    v_id := new.booking_room_id;
  end if;
  if v_id is null then
    return null;
  end if;
  select * into v_room from {{schema}}.booking_rooms where id = v_id;
  select array_agg(night order by night) into v_held
  from {{schema}}.room_nights where booking_room_id = v_id;
  if v_room.status in ('cancelled', 'no_show') then
    if v_held is not null then
      raise exception 'Booking room % is over but still holds nights', v_id;
    end if;
    return null;
  end if;
  v_nights := case when v_room.day_use then array[v_room.from_date]
    else array(select d::date from generate_series(v_room.from_date, v_room.until_date - 1, '1 day') d)
    end;
  select array_agg(night order by night) into v_priced
  from {{schema}}.booking_nights where booking_room_id = v_id;
  if v_priced is distinct from v_nights then
    raise exception 'Booking room % has nights without a price', v_id;
  end if;
  if v_room.status = 'out' then
    -- Somebody who left early gave the coming nights back.
    if not coalesce(v_held, '{}') <@ v_nights then
      raise exception 'Booking room % holds nights of somebody else', v_id;
    end if;
    return null;
  end if;
  select room_id into v_last from {{schema}}.room_nights
  where booking_room_id = v_id order by night desc limit 1;
  if v_held is distinct from v_nights or v_last is distinct from v_room.room_id then
    raise exception 'Booking room % does not hold its own nights', v_id;
  end if;
  return null;
end;
$$;
create constraint trigger nights_match after insert or update on {{schema}}.booking_rooms
  deferrable initially deferred for each row execute function {{schema}}.nights_must_match();
create constraint trigger nights_match after insert or update or delete on {{schema}}.booking_nights
  deferrable initially deferred for each row execute function {{schema}}.nights_must_match();
create constraint trigger nights_match after insert or update or delete on {{schema}}.room_nights
  deferrable initially deferred for each row execute function {{schema}}.nights_must_match();

-- An agreed price is never edited; a shorter stay removes its row. A longer stay adds rows.
create function {{schema}}.never_changes()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception '% never changes', tg_table_name using errcode = 'P0001';
end;
$$;

-- Giving rooms -----------------------------------------------------------------------------

-- Whatever gives, moves or frees a room takes this lock first, so two people take turns and
-- nobody waits for two locks in a different order. The primary key is the last guard.
create function {{schema}}.lock_house()
returns void language sql volatile security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('{{schema}}.house', 0));
$$;

create function {{schema}}.nights_of(p_from date, p_until date, p_day_use boolean)
returns setof date language sql immutable set search_path = '' as $$
  select d::date from generate_series(p_from, case when p_day_use then p_from else p_until - 1 end,
    interval '1 day') d;
$$;

-- Rooms free on every one of these nights. Later migrations add the kept rooms.
create function {{schema}}.rooms_free(p_from date, p_until date, p_day_use boolean, p_except uuid)
returns table (room_id uuid) language sql stable security definer set search_path = '' as $$
  select r.id from {{schema}}.rooms r
  where r.active and not exists (
    select 1 from {{schema}}.room_nights n
    where n.room_id = r.id and n.booking_room_id is distinct from p_except
      and n.night in (select {{schema}}.nights_of(p_from, p_until, p_day_use)));
$$;

-- Writes the nights of a booking room. The caller holds the lock.
create function {{schema}}.take_nights(p_id uuid, p_room uuid, p_nights date[])
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
  v_night date;
begin
  select number into v_number from {{schema}}.rooms where id = p_room and active;
  if v_number is null then
    raise exception 'This room is no longer there.' using errcode = 'P0001';
  end if;
  select min(night) into v_night from {{schema}}.room_nights
  where room_id = p_room and night = any (p_nights);
  if v_night is null then
    insert into {{schema}}.room_nights (room_id, night, kind, booking_room_id)
    select p_room, n, 'booking', p_id from unnest(p_nights) n;
    return;
  end if;
  raise exception 'Room % is already taken on %. Nothing was saved. Please choose another room.',
    v_number, to_char(v_night, 'FMDy FMDD FMMonth') using errcode = 'P0001';
exception when unique_violation then
  raise exception 'Room % was given to somebody else a moment ago. Nothing was saved. Please choose another room.',
    v_number using errcode = 'P0001';
end;
$$;

-- The price of a night for the guests of a company: the agreed one, or the one of the list.
create function {{schema}}.price_for(p_company uuid, p_type uuid, p_night date)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce((select price_minor from {{schema}}.company_prices
    where company_id = p_company and type_id = p_type and p_night <= coalesce(until_date, p_night)),
    {{schema}}.price_of(p_type, p_night));
$$;

-- Only people a company named stay at its cost, in every room of the booking. Anybody else
-- pays their own bill until the company says yes.
create function {{schema}}.check_company(p_booking uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_company {{schema}}.companies;
  v_name text;
begin
  select c.* into v_company from {{schema}}.companies c
  join {{schema}}.bookings b on b.company_id = c.id where b.id = p_booking;
  if v_company.id is null then
    return;
  end if;
  select g.name into v_name from {{schema}}.bookings b join {{schema}}.guests g on g.id = b.guest_id
  where b.id = p_booking and not exists (select 1 from {{schema}}.company_guests x
    where x.company_id = v_company.id and x.guest_id = b.guest_id);
  if v_name is null then
    select r.guest_name into v_name from {{schema}}.booking_rooms r
    where r.booking_id = p_booking and r.status in ('booked', 'in') and r.guest_name is not null
      and not exists (select 1 from {{schema}}.company_guests x join {{schema}}.guests g on g.id = x.guest_id
        where x.company_id = v_company.id and lower(trim(g.name)) = lower(trim(r.guest_name)))
    limit 1;
  end if;
  if v_name is not null then
    raise exception '% is not on the list of %. The Manager can add the name, or the guest pays.',
      v_name, v_company.name using errcode = 'P0001';
  end if;
end;
$$;

-- What the front desk can offer: free rooms and the whole price, for each type.
create function {{schema}}.offers(p_from date, p_until date, p_day_use boolean, p_company uuid default null)
returns table (type_id uuid, name text, detail text, sleeps int, free int, total_minor bigint,
  rooms jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if p_from is null or p_until is null or p_until - p_from > 366
    or (not p_day_use and p_until <= p_from) then
    return;
  end if;
  return query
  select t.id, t.name, t.detail, t.sleeps, count(f.id)::int,
    case when p_day_use then t.day_use_minor else (
      select sum({{schema}}.price_for(p_company, t.id, n))::bigint
      from {{schema}}.nights_of(p_from, p_until, false) n) end,
    coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'number', f.number, 'state', f.state)
      order by f.number) filter (where f.id is not null), '[]')
  from {{schema}}.room_types t
  left join (
    select r.id, r.number, r.state, r.type_id from {{schema}}.rooms r
    join {{schema}}.rooms_free(p_from, p_until, p_day_use, null) x on x.room_id = r.id
  ) f on f.type_id = t.id
  where t.active
  group by t.id
  order by t.price_minor, t.name;
end;
$$;

-- Guests ---------------------------------------------------------------------------------

create function {{schema}}.save_guest(
  p_id uuid, p_name text, p_phone text, p_email text, p_note text, p_messages boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  perform {{schema}}.require_desk();
  insert into {{schema}}.guests (id, name, phone, email, note, messages_ok)
  values (v_id, trim(p_name), nullif(p_phone, ''), nullif(trim(p_email), ''),
    nullif(trim(p_note), ''), coalesce(p_messages, false))
  on conflict (id) do update
    set name = excluded.name, phone = excluded.phone, email = excluded.email,
      note = excluded.note, messages_ok = excluded.messages_ok;
  return v_id;
end;
$$;

-- Bookings -------------------------------------------------------------------------------

-- Numbers without holes: a number is used only when what it is for is saved.
create table {{schema}}.counters (
  kind text primary key,
  last_number bigint not null default 0
);
alter table {{schema}}.counters enable row level security;
revoke all on {{schema}}.counters from authenticated;

create function {{schema}}.next_number(p_kind text)
returns bigint language sql volatile security definer set search_path = '' as $$
  insert into {{schema}}.counters as c (kind, last_number) values (p_kind, 1)
  on conflict (kind) do update set last_number = c.last_number + 1
  returning last_number;
$$;

-- The initials of the hotel and a number: CG-1043 for Corex Guesthouse.
create function {{schema}}.booking_number()
returns text language sql volatile security definer set search_path = '' as $$
  select coalesce((
      select nullif(string_agg(upper(left(w, 1)), '' order by i), '')
      from (select w, i from regexp_split_to_table(
        regexp_replace((select org_name from {{schema}}.settings), '[^A-Za-z ]', '', 'g'), '\s+')
        with ordinality t (w, i) where w <> '' limit 3) x), 'H')
    || '-' || (1000 + {{schema}}.next_number('booking'));
$$;

-- Rooms whose deposit never came are free again. Asked for by every function that gives
-- rooms, so no clock has to run. Later migrations look at payments first.
create function {{schema}}.release_holds()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  select array_agg(br.id) into v_ids
  from {{schema}}.bookings b join {{schema}}.booking_rooms br on br.booking_id = b.id
  where b.hold_until < {{schema}}.clock() and br.status = 'booked';
  if v_ids is null then
    return;
  end if;
  delete from {{schema}}.room_nights where booking_room_id = any (v_ids);
  update {{schema}}.booking_rooms
  set status = 'cancelled', ended_at = {{schema}}.clock(), reason = 'The deposit did not come in time'
  where id = any (v_ids);
end;
$$;

-- Every page asks for this first: what time has done since somebody last looked. Later
-- migrations add the nights that belong on a bill by now.
create function {{schema}}.catch_up()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if exists (select 1 from {{schema}}.bookings b join {{schema}}.booking_rooms br on br.booking_id = b.id
    where b.hold_until < {{schema}}.clock() and br.status = 'booked') then
    perform {{schema}}.lock_house();
    perform {{schema}}.release_holds();
  end if;
end;
$$;

-- Gives rooms to a booking: one row of p_rooms for each room, {"type": id, "room": id or
-- null, "guest": name or null}. Without a room, the system takes one that leaves the fewest
-- holes in the calendar. The caller checked who asks and holds the lock.
create function {{schema}}.give_rooms(
  p_booking uuid, p_from date, p_until date, p_day_use boolean, p_rooms jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_type {{schema}}.room_types;
  v_room uuid;
  v_id uuid;
  v_price bigint;
  v_nights date[] := array(select {{schema}}.nights_of(p_from, p_until, p_day_use));
  v_company uuid := (select company_id from {{schema}}.bookings where id = p_booking);
begin
  if jsonb_typeof(p_rooms) is distinct from 'array' or jsonb_array_length(p_rooms) not between 1 and 60 then
    raise exception 'Choose at least one room.' using errcode = 'P0001';
  end if;
  -- Rooms somebody chose come first, so the system does not take them for another row.
  for v_item in
    select value from jsonb_array_elements(p_rooms) with ordinality x (value, i)
    order by (value ->> 'room') is null, i
  loop
    v_room := nullif(v_item ->> 'room', '')::uuid;
    if v_room is not null then
      select t.* into v_type from {{schema}}.rooms r join {{schema}}.room_types t on t.id = r.type_id
      where r.id = v_room and r.active;
    else
      select * into v_type from {{schema}}.room_types where id = (v_item ->> 'type')::uuid and active;
    end if;
    if v_type.id is null then
      raise exception 'This room type is no longer there.' using errcode = 'P0001';
    end if;
    if p_day_use and v_type.day_use_minor is null then
      raise exception '% has no price for day use.', v_type.name using errcode = 'P0001';
    end if;
    if v_room is null then
      select r.id into v_room
      from {{schema}}.rooms r join {{schema}}.rooms_free(p_from, p_until, p_day_use, null) f on f.room_id = r.id
      where r.type_id = v_type.id
      order by (p_from = {{schema}}.today() and r.state <> 'clean'),
        not exists (select 1 from {{schema}}.room_nights n where n.room_id = r.id and n.night = p_from - 1),
        not exists (select 1 from {{schema}}.room_nights n where n.room_id = r.id and n.night = p_until),
        length(r.number), r.number
      limit 1;
      if v_room is null then
        raise exception 'Not enough free rooms: % is full on some of these nights. Nothing was saved.', v_type.name
          using errcode = 'P0001';
      end if;
    end if;
    insert into {{schema}}.booking_rooms (booking_id, type_id, room_id, guest_name, day_use, from_date, until_date)
    values (p_booking, v_type.id, v_room, nullif(trim(v_item ->> 'guest'), ''), p_day_use, p_from,
      case when p_day_use then p_from else p_until end)
    returning id into v_id;
    perform {{schema}}.take_nights(v_id, v_room, v_nights);
    insert into {{schema}}.booking_nights (booking_room_id, night, price_minor)
    select v_id, n, case when p_day_use then v_type.day_use_minor else {{schema}}.price_for(v_company, v_type.id, n) end
    from unnest(v_nights) n;
  end loop;
  perform {{schema}}.check_company(p_booking);
end;
$$;

create function {{schema}}.check_dates(p_from date, p_until date, p_day_use boolean)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_from is null or (not p_day_use and p_until is null) then
    raise exception 'Choose the days.' using errcode = 'P0001';
  end if;
  if p_from < {{schema}}.today() then
    raise exception 'This day is over. Choose today or later.' using errcode = 'P0001';
  end if;
  if not p_day_use and p_until <= p_from then
    raise exception 'The guest leaves before arriving. Check the days.' using errcode = 'P0001';
  end if;
  if not p_day_use and p_until - p_from > 366 then
    raise exception 'A booking is for one year at most.' using errcode = 'P0001';
  end if;
  if p_from > {{schema}}.today() + 730 then
    raise exception 'You can book up to two years ahead.' using errcode = 'P0001';
  end if;
end;
$$;

-- The screen makes the id, so pressing twice or sending again gives one booking.
create function {{schema}}.add_booking(
  p_id uuid, p_guest uuid, p_from date, p_until date, p_day_use boolean, p_rooms jsonb,
  p_adults int, p_children int, p_source text, p_arrives time, p_note text, p_hold_hours int,
  p_company uuid default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
begin
  perform {{schema}}.require_desk();
  if p_source not in ('desk', 'phone', 'whatsapp', 'walk_in') then
    raise exception 'Choose how the guest booked.' using errcode = 'P0001';
  end if;
  perform {{schema}}.lock_house();
  select number into v_number from {{schema}}.bookings where id = p_id;
  if found then
    return v_number;
  end if;
  if p_company is not null then
    perform {{schema}}.require_feature('companies');
    if not (select active from {{schema}}.companies where id = p_company) then
      raise exception 'This company has no account any more.' using errcode = 'P0001';
    end if;
  end if;
  perform {{schema}}.check_dates(p_from, p_until, p_day_use);
  perform {{schema}}.release_holds();
  v_number := {{schema}}.booking_number();
  insert into {{schema}}.bookings (id, number, guest_id, company_id, source, adults, children, arrives_at, note,
    hold_until, created_by)
  values (coalesce(p_id, gen_random_uuid()), v_number, p_guest, p_company, p_source, coalesce(p_adults, 1),
    coalesce(p_children, 0), p_arrives, nullif(trim(p_note), ''),
    case when p_hold_hours between 1 and 720
      then {{schema}}.clock() + make_interval(hours => p_hold_hours) end,
    (select auth.uid()));
  perform {{schema}}.give_rooms((select id from {{schema}}.bookings where number = v_number),
    p_from, p_until, p_day_use, p_rooms);
  return v_number;
end;
$$;

create function {{schema}}.save_booking_details(
  p_id uuid, p_adults int, p_children int, p_arrives time, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.bookings
  set adults = p_adults, children = p_children, arrives_at = p_arrives, note = nullif(trim(p_note), '')
  where id = p_id;
end;
$$;

create function {{schema}}.save_room_guest(p_id uuid, p_name text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.booking_rooms set guest_name = nullif(trim(p_name), '') where id = p_id;
  perform {{schema}}.check_company((select booking_id from {{schema}}.booking_rooms where id = p_id));
end;
$$;

-- One more room for a booking that is still open.
create function {{schema}}.add_room_to_booking(
  p_booking uuid, p_from date, p_until date, p_type uuid, p_room uuid, p_guest text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  perform {{schema}}.check_dates(p_from, p_until, false);
  perform {{schema}}.release_holds();
  if not exists (select 1 from {{schema}}.booking_rooms
    where booking_id = p_booking and status in ('booked', 'in')) then
    raise exception 'This booking is over. Make a new one.' using errcode = 'P0001';
  end if;
  perform {{schema}}.give_rooms(p_booking, p_from, p_until, false,
    jsonb_build_array(jsonb_build_object('type', p_type, 'room', p_room, 'guest', p_guest)));
end;
$$;

-- A room of a booking that may still change, locked.
create function {{schema}}.open_booking_room(p_id uuid)
returns {{schema}}.booking_rooms language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
begin
  perform {{schema}}.lock_house();
  perform {{schema}}.release_holds();
  select * into v_room from {{schema}}.booking_rooms where id = p_id for update;
  if v_room.id is null or v_room.status not in ('booked', 'in') then
    raise exception 'This booking has changed in the meantime. Open it again.' using errcode = 'P0001';
  end if;
  return v_room;
end;
$$;

-- Longer, shorter or other days. Nights that stay keep their agreed price; new ones get the
-- price of today (HOT-02).
create function {{schema}}.change_dates(p_id uuid, p_from date, p_until date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_today date := {{schema}}.today();
  v_new date[];
begin
  perform {{schema}}.require_desk();
  v_room := {{schema}}.open_booking_room(p_id);
  if v_room.day_use then
    raise exception 'Day use is for one day. Cancel it and make a new booking.' using errcode = 'P0001';
  end if;
  if v_room.status = 'in' then
    if p_from <> v_room.from_date then
      raise exception 'The guest is already here, so the first day stays.' using errcode = 'P0001';
    end if;
    if p_until < greatest(v_today, v_room.from_date + 1) then
      raise exception 'These nights are already over.' using errcode = 'P0001';
    end if;
  else
    perform {{schema}}.check_dates(p_from, p_until, false);
  end if;
  if p_until - p_from > 366 then
    raise exception 'A booking is for one year at most.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.room_nights where booking_room_id = p_id and (night < p_from or night >= p_until);
  delete from {{schema}}.booking_nights where booking_room_id = p_id and (night < p_from or night >= p_until);
  v_new := array(select n from {{schema}}.nights_of(p_from, p_until, false) n
    where not exists (select 1 from {{schema}}.booking_nights b where b.booking_room_id = p_id and b.night = n));
  update {{schema}}.booking_rooms set from_date = p_from, until_date = p_until where id = p_id;
  perform {{schema}}.take_nights(p_id, v_room.room_id, v_new);
  insert into {{schema}}.booking_nights (booking_room_id, night, price_minor)
  select p_id, n, {{schema}}.price_for((select company_id from {{schema}}.bookings where id = v_room.booking_id),
    v_room.type_id, n) from unnest(v_new) n;
end;
$$;

-- Another room for the coming nights. The agreed price stays, or the guest takes the new
-- type at today's price for every night that is not on the bill yet.
create function {{schema}}.move_room(p_id uuid, p_room uuid, p_new_price boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_today date := {{schema}}.today();
  v_type uuid;
  v_nights date[];
begin
  perform {{schema}}.require_desk();
  v_room := {{schema}}.open_booking_room(p_id);
  if p_room = v_room.room_id then
    raise exception 'The guest already has this room.' using errcode = 'P0001';
  end if;
  select type_id into v_type from {{schema}}.rooms where id = p_room and active;
  v_nights := array(select night from {{schema}}.room_nights
    where booking_room_id = p_id and (v_room.status = 'booked' or night >= v_today));
  if cardinality(v_nights) = 0 then
    raise exception 'There is no night left to move.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.room_nights where booking_room_id = p_id and night = any (v_nights);
  perform {{schema}}.take_nights(p_id, p_room, v_nights);
  update {{schema}}.booking_rooms set room_id = p_room where id = p_id;
  if p_new_price and v_type <> v_room.type_id and not v_room.day_use then
    perform {{schema}}.new_prices(p_id, v_type, array(
      select n from unnest(v_nights) n where v_room.status = 'booked' or n > v_today));
  end if;
end;
$$;

-- The guest agreed to another type: these nights get today's price of that type.
create function {{schema}}.new_prices(p_id uuid, p_type uuid, p_nights date[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from {{schema}}.booking_nights where booking_room_id = p_id and night = any (p_nights);
  insert into {{schema}}.booking_nights (booking_room_id, night, price_minor)
  select p_id, n, {{schema}}.price_for((select b.company_id from {{schema}}.bookings b
    join {{schema}}.booking_rooms r on r.booking_id = b.id where r.id = p_id), p_type, n) from unnest(p_nights) n;
  update {{schema}}.booking_rooms set type_id = p_type where id = p_id;
end;
$$;

-- Ends rooms that nobody has slept in. The caller checked who asks and holds the lock.
create function {{schema}}.end_rooms(p_ids uuid[], p_status text, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  delete from {{schema}}.room_nights where booking_room_id = any (p_ids);
  update {{schema}}.booking_rooms
  set status = p_status, ended_at = {{schema}}.clock(), ended_by = (select auth.uid()),
    reason = nullif(trim(p_reason), ''),
    late_cancel = p_status = 'no_show'
      or {{schema}}.today() > from_date - (select free_cancel_days from {{schema}}.rules)
  where id = any (p_ids);
end;
$$;

-- The whole booking, or one room of it.
create function {{schema}}.cancel_booking(p_booking uuid, p_room uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  perform {{schema}}.require_desk();
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  perform {{schema}}.lock_house();
  perform {{schema}}.release_holds();
  if exists (select 1 from {{schema}}.booking_rooms
    where booking_id = p_booking and id = coalesce(p_room, id) and status = 'in') then
    raise exception 'A guest of this booking is already here. Check the guest out instead.'
      using errcode = 'P0001';
  end if;
  v_ids := array(select id from {{schema}}.booking_rooms
    where booking_id = p_booking and id = coalesce(p_room, id) and status = 'booked');
  if cardinality(v_ids) = 0 then
    raise exception 'This booking has changed in the meantime. Open it again.' using errcode = 'P0001';
  end if;
  perform {{schema}}.end_rooms(v_ids, 'cancelled', p_reason);
end;
$$;

-- The guest did not come: the coming nights are free for others.
create function {{schema}}.mark_no_show(p_booking uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  v_ids := array(select id from {{schema}}.booking_rooms
    where booking_id = p_booking and status = 'booked' and from_date <= {{schema}}.today());
  if cardinality(v_ids) = 0 then
    raise exception 'Nobody of this booking should be here yet.' using errcode = 'P0001';
  end if;
  perform {{schema}}.end_rooms(v_ids, 'no_show', null);
end;
$$;

-- A room leaves the hotel for good: only when nobody has it, now or later.
create or replace function {{schema}}.remove_room(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.lock_house();
  if exists (select 1 from {{schema}}.room_nights where room_id = p_id and night >= {{schema}}.today())
    or exists (select 1 from {{schema}}.booking_rooms where room_id = p_id and status = 'in') then
    select number into v_number from {{schema}}.rooms where id = p_id;
    raise exception 'Room % is taken on some coming nights. Move those guests first.', v_number
      using errcode = 'P0001';
  end if;
  update {{schema}}.rooms set active = false where id = p_id;
end;
$$;

-- One row for each booking, as the lists show it. Reads with the rights of who asks.
create view {{schema}}.booking_list with (security_invoker = true) as
select b.id, b.number, b.source, b.adults, b.children, b.arrives_at, b.note, b.hold_until, b.created_at,
  g.id as guest_id, g.name as guest_name, g.phone as guest_phone,
  r.from_date, r.until_date, r.day_use, r.rooms, r.room_numbers, r.types, r.status, r.total_minor,
  c.id as company_id, c.name as company_name
from {{schema}}.bookings b
join {{schema}}.guests g on g.id = b.guest_id
left join {{schema}}.companies c on c.id = b.company_id
join lateral (
  select min(br.from_date) as from_date, max(br.until_date) as until_date, bool_or(br.day_use) as day_use,
    count(*)::int as rooms,
    string_agg(rm.number, ', ' order by length(rm.number), rm.number) as room_numbers,
    (select string_agg(distinct t.name, ', ') from {{schema}}.booking_rooms x
      join {{schema}}.room_types t on t.id = x.type_id where x.booking_id = b.id) as types,
    case when bool_or(br.status = 'in') then 'in'
      when bool_or(br.status = 'booked') then 'booked'
      when bool_or(br.status = 'out') then 'out'
      when bool_or(br.status = 'no_show') then 'no_show'
      else 'cancelled' end as status,
    (select coalesce(sum(n.price_minor), 0)::bigint from {{schema}}.booking_nights n
      join {{schema}}.booking_rooms x on x.id = n.booking_room_id
      where x.booking_id = b.id and x.status not in ('cancelled', 'no_show')) as total_minor
  from {{schema}}.booking_rooms br join {{schema}}.rooms rm on rm.id = br.room_id
  where br.booking_id = b.id
) r on true;
revoke all on {{schema}}.booking_list from anon, authenticated;
grant select on {{schema}}.booking_list to authenticated;

-- Activity log -----------------------------------------------------------------------------

-- The log is never changed, so it must not hold what a guest may ask to have removed: it says
-- that a detail changed, without the detail (CORE-03, privacy).
create function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['name', 'phone', 'email', 'note', 'guest_name', 'payload',
    'contact', 'address', 'title', 'body', 'given_to'];
  v_before jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - v_private end;
  v_after jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - v_private end;
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(old) = to_jsonb(new) then
      return new;
    end if;
    v_after := v_after || jsonb_build_object('details_changed',
      (to_jsonb(old) - array(select jsonb_object_keys(v_before)))
        is distinct from (to_jsonb(new) - array(select jsonb_object_keys(v_before))));
  end if;
  insert into {{schema}}.audit_events (actor_id, action, table_name, record_id, before, after)
  values ((select auth.uid()),
    case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'update' end,
    tg_table_name, coalesce(v_after ->> 'id', v_before ->> 'id'), v_before, v_after);
  return coalesce(new, old);
end;
$$;

-- As read_only(), for tables with details of people.
create function {{schema}}.private_read_only(p_tables text[])
returns void language plpgsql volatile set search_path = '' as $$
declare
  v_table text;
begin
  perform {{schema}}.read_only(p_tables);
  foreach v_table in array p_tables loop
    execute format('drop trigger audit_row on {{schema}}.%I', v_table);
    execute format('create trigger audit_row after insert or update or delete on {{schema}}.%I
      for each row execute function {{schema}}.audit_private_row()', v_table);
  end loop;
end;
$$;

-- Who reads what ---------------------------------------------------------------------------

select {{schema}}.private_read_only(array['guests', 'bookings', 'booking_rooms', 'companies']);
select {{schema}}.read_only(array['booking_nights', 'room_nights', 'company_guests', 'company_prices']);
create policy companies_read on {{schema}}.companies for select to authenticated using ((select {{schema}}.is_desk()));
create policy company_guests_read on {{schema}}.company_guests
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy company_prices_read on {{schema}}.company_prices
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy guests_read on {{schema}}.guests
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy bookings_read on {{schema}}.bookings
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy booking_rooms_read on {{schema}}.booking_rooms
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy booking_nights_read on {{schema}}.booking_nights
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy room_nights_read on {{schema}}.room_nights
  for select to authenticated using ((select {{schema}}.is_desk()));

-- Not even the server writes here itself: only the functions above.
revoke insert, update, delete, truncate on {{schema}}.room_nights, {{schema}}.booking_nights
  from service_role;
create trigger never_changes before update on {{schema}}.booking_nights
  for each row execute function {{schema}}.never_changes();

select {{schema}}.close_functions(
  array['offers', 'save_guest', 'catch_up', 'add_booking', 'save_booking_details',
    'save_room_guest', 'add_room_to_booking', 'change_dates', 'move_room', 'cancel_booking',
    'mark_no_show', 'remove_room'],
  array['nights_must_match', 'never_changes', 'lock_house', 'nights_of', 'rooms_free', 'take_nights',
    'next_number', 'booking_number', 'release_holds', 'give_rooms', 'check_dates', 'open_booking_room', 'new_prices',
    'end_rooms', 'price_for', 'check_company', 'audit_private_row', 'private_read_only']);
