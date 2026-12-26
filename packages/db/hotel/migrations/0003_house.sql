-- The house (docs/hotel-plan.md): checking in and out, rooms under repair, and the
-- housekeeper's list. HOT-10, HOT-13 and HOT-15.

-- Who is in which room -----------------------------------------------------------------------

alter table {{schema}}.booking_rooms
  add column arrived_at timestamptz,
  add column arrived_by uuid,
  -- When the guest should be out: check-out time, a paid late check-out, or the end of day use.
  add column leave_by timestamptz,
  add column left_at timestamptz,
  add column left_by uuid,
  add constraint booking_rooms_here check ((status in ('in', 'out')) = (arrived_at is not null)),
  add constraint booking_rooms_left check ((status = 'out') = (left_at is not null));

-- Two guests are never in one room, whatever a function forgets (HOT-15).
create unique index booking_rooms_one_guest on {{schema}}.booking_rooms (room_id)
  where status = 'in';

-- Problems and rooms under repair --------------------------------------------------------------

create table {{schema}}.repairs (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references {{schema}}.rooms (id),
  -- For what is not a room: the generator, the kitchen, the stairs.
  place text check (length(trim(place)) between 1 and 80),
  what text not null check (length(trim(what)) between 1 and 300),
  reported_at timestamptz not null default now(),
  reported_by uuid,
  -- The nights the room cannot be used. Empty: a problem, but guests can stay.
  from_date date,
  until_date date,
  done_at timestamptz,
  done_by uuid,
  done_note text check (length(trim(done_note)) between 1 and 300),
  check ((room_id is null) <> (place is null)),
  check ((from_date is null) = (until_date is null)),
  check (until_date > from_date),
  check (from_date is null or room_id is not null)
);
create index repairs_open_idx on {{schema}}.repairs (reported_at) where done_at is null;
create index repairs_room_idx on {{schema}}.repairs (room_id);

alter table {{schema}}.room_nights
  add column repair_id uuid references {{schema}}.repairs (id),
  drop constraint room_nights_source,
  add constraint room_nights_source check (
    (kind = 'booking') = (booking_room_id is not null)
    and (kind = 'repair') = (repair_id is not null));
create index room_nights_repair_idx on {{schema}}.room_nights (repair_id)
  where repair_id is not null;

-- Checking in ----------------------------------------------------------------------------------

-- A point in time on the hotel's clock.
create function {{schema}}.at_time(p_day date, p_time time)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select (p_day + p_time) at time zone
    coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia');
$$;

-- The guest of a booking comes in. The caller checked who asks and holds the lock.
create function {{schema}}.let_in(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_state text;
  v_number text;
  v_today date := {{schema}}.today();
begin
  select * into v_room from {{schema}}.booking_rooms where id = p_id for update;
  if v_room.id is null or v_room.status <> 'booked' then
    raise exception 'This booking has changed in the meantime. Open it again.' using errcode = 'P0001';
  end if;
  if v_room.from_date > v_today then
    raise exception 'This booking starts on %. Change the days first.',
      to_char(v_room.from_date, 'FMDy FMDD FMMonth') using errcode = 'P0001';
  end if;
  if not v_room.day_use and v_room.until_date <= v_today
    or v_room.day_use and v_room.from_date < v_today then
    raise exception 'The nights of this booking are over. Make a new one.' using errcode = 'P0001';
  end if;
  select state, number into v_state, v_number from {{schema}}.rooms where id = v_room.room_id for update;
  if exists (select 1 from {{schema}}.booking_rooms where room_id = v_room.room_id and status = 'in') then
    raise exception 'The last guest is still in room %. Check that guest out first, or choose another room.',
      v_number using errcode = 'P0001';
  end if;
  if v_state <> 'clean' then
    raise exception 'Room % is not clean yet. Wait for the housekeeper, or choose another room.', v_number
      using errcode = 'P0001';
  end if;
  update {{schema}}.booking_rooms
  set status = 'in', arrived_at = {{schema}}.clock(), arrived_by = (select auth.uid()),
    leave_by = case when day_use
      then {{schema}}.clock() + make_interval(hours => (select day_use_hours from {{schema}}.rules))
      else {{schema}}.at_time(until_date, (select check_out_until from {{schema}}.rules)) end
  where id = p_id;
  -- The guest is here, so the rooms no longer wait for a deposit.
  update {{schema}}.bookings set hold_until = null where id = v_room.booking_id and hold_until is not null;
end;
$$;

-- One room of a booking, or all of them that should be here by now.
create function {{schema}}.check_in(p_booking uuid, p_room uuid)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_count int := 0;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  for v_id in
    select id from {{schema}}.booking_rooms
    where booking_id = p_booking and status = 'booked'
      and case when p_room is null then from_date <= {{schema}}.today() else id = p_room end
    order by id
  loop
    perform {{schema}}.let_in(v_id);
    v_count := v_count + 1;
  end loop;
  if v_count = 0 then
    raise exception 'This booking has changed in the meantime. Open it again.' using errcode = 'P0001';
  end if;
  return v_count;
end;
$$;

-- A guest at the door without a booking: booked and checked in in one step, or neither.
create function {{schema}}.walk_in(
  p_id uuid, p_guest uuid, p_until date, p_day_use boolean, p_rooms jsonb,
  p_adults int, p_children int, p_note text, p_company uuid default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  select number into v_number from {{schema}}.bookings where id = p_id;
  if found then
    return v_number;
  end if;
  v_number := {{schema}}.add_booking(p_id, p_guest, {{schema}}.today(), p_until, p_day_use, p_rooms,
    p_adults, p_children, 'walk_in', null, p_note, null, p_company);
  perform {{schema}}.check_in(p_id, null);
  return v_number;
end;
$$;

-- Days and rooms of a guest who is here ----------------------------------------------------------

-- After a change of the days, the time to leave follows the last day.
create function {{schema}}.leave_follows_days()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'in' and old.status = 'in' and new.until_date <> old.until_date then
    new.leave_by := {{schema}}.at_time(new.until_date, (select check_out_until from {{schema}}.rules));
  end if;
  return new;
end;
$$;
create trigger leave_follows_days before update on {{schema}}.booking_rooms
  for each row execute function {{schema}}.leave_follows_days();

-- As before (0002), and a guest who is already here moves only into a clean, empty room. The
-- old one is for the housekeeper.
create or replace function {{schema}}.move_room(p_id uuid, p_room uuid, p_new_price boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_today date := {{schema}}.today();
  v_type uuid;
  v_state text;
  v_number text;
  v_nights date[];
begin
  perform {{schema}}.require_desk();
  v_room := {{schema}}.open_booking_room(p_id);
  if p_room = v_room.room_id then
    raise exception 'The guest already has this room.' using errcode = 'P0001';
  end if;
  select type_id, state, number into v_type, v_state, v_number
  from {{schema}}.rooms where id = p_room and active;
  if v_room.status = 'in' then
    if exists (select 1 from {{schema}}.booking_rooms where room_id = p_room and status = 'in') then
      raise exception 'The last guest is still in room %. Choose another room.', v_number
        using errcode = 'P0001';
    end if;
    if v_state <> 'clean' then
      raise exception 'Room % is not clean yet. Choose another room.', v_number using errcode = 'P0001';
    end if;
  end if;
  v_nights := array(select night from {{schema}}.room_nights
    where booking_room_id = p_id and (v_room.status = 'booked' or night >= v_today));
  if cardinality(v_nights) = 0 then
    raise exception 'There is no night left to move. Make the stay longer first.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.room_nights where booking_room_id = p_id and night = any (v_nights);
  perform {{schema}}.take_nights(p_id, p_room, v_nights);
  if v_room.status = 'in' then
    update {{schema}}.rooms set state = 'dirty', state_at = {{schema}}.clock(), state_by = null
    where id = v_room.room_id;
  end if;
  update {{schema}}.booking_rooms set room_id = p_room where id = p_id;
  if p_new_price and v_type <> v_room.type_id and not v_room.day_use then
    perform {{schema}}.new_prices(p_id, v_type, array(
      select n from unnest(v_nights) n where v_room.status = 'booked' or n > v_today));
  end if;
end;
$$;

-- Leaving --------------------------------------------------------------------------------------

-- The room side of a check-out: a guest who leaves early gives the coming nights back and does
-- not pay for them, and the housekeeper gets the room. The caller holds the lock.
create function {{schema}}.let_out(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_until date := {{schema}}.today();
begin
  select * into v_room from {{schema}}.booking_rooms where id = p_id for update;
  if v_room.id is null or v_room.status <> 'in' then
    raise exception 'This guest has already left. Open the page again.' using errcode = 'P0001';
  end if;
  -- In the evening the night has begun, and it is on the bill.
  if {{schema}}.clock() >= {{schema}}.at_time(v_until, (select late_until from {{schema}}.rules)) then
    v_until := v_until + 1;
  end if;
  v_until := greatest(v_room.from_date + 1, least(v_room.until_date, v_until));
  if not v_room.day_use and v_until < v_room.until_date then
    delete from {{schema}}.room_nights where booking_room_id = p_id and night >= v_until;
    delete from {{schema}}.booking_nights where booking_room_id = p_id and night >= v_until;
  end if;
  update {{schema}}.booking_rooms
  set status = 'out', left_at = {{schema}}.clock(), left_by = (select auth.uid()),
    until_date = case when day_use then until_date else least(until_date, v_until) end
  where id = p_id;
  update {{schema}}.rooms set state = 'dirty', state_at = {{schema}}.clock(), state_by = null
  where id = v_room.room_id;
end;
$$;

create function {{schema}}.check_out(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  perform {{schema}}.let_out(p_id);
end;
$$;

-- After day use, or when somebody leaves on the day of arrival, the room stays blocked for that
-- night. Once it is clean, the front desk can sell it again.
create function {{schema}}.free_tonight(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.rooms;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  select * into v_room from {{schema}}.rooms where id = p_room;
  if v_room.state <> 'clean' then
    raise exception 'Room % is not clean yet.', v_room.number using errcode = 'P0001';
  end if;
  delete from {{schema}}.room_nights n
  where n.room_id = p_room and n.night = {{schema}}.today() and exists (
    select 1 from {{schema}}.booking_rooms br where br.id = n.booking_room_id and br.status = 'out');
  if not found then
    raise exception 'Room % is not waiting for this.', v_room.number using errcode = 'P0001';
  end if;
end;
$$;

-- Cleaning -------------------------------------------------------------------------------------

create function {{schema}}.set_room_state(p_room uuid, p_state text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  select number into v_number from {{schema}}.rooms where id = p_room and active for update;
  if v_number is null then
    raise exception 'This room is no longer there.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.booking_rooms where room_id = p_room and status = 'in') then
    raise exception 'The guest is still in room %.', v_number using errcode = 'P0001';
  end if;
  update {{schema}}.rooms
  set state = p_state, state_at = {{schema}}.clock(), state_by = (select auth.uid())
  where id = p_room and state <> p_state;
end;
$$;

-- What the housekeeper sees: rooms and times. No names, no phone numbers, no money (HOT-10).
create function {{schema}}.cleaning_list()
returns table (room_id uuid, number text, type_name text, floor int, state text, mine boolean,
  -- A guest is still inside and leaves today.
  busy boolean,
  -- When the next guest wants the room today. Null: no hurry.
  needed_by time, open_problems int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.today();
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  return query
  select r.id, r.number, t.name, r.floor, r.state, r.state_by is not distinct from (select auth.uid()),
    here.id is not null, next.at,
    (select count(*)::int from {{schema}}.repairs p where p.room_id = r.id and p.done_at is null)
  from {{schema}}.rooms r
  join {{schema}}.room_types t on t.id = r.type_id
  left join {{schema}}.booking_rooms here on here.room_id = r.id and here.status = 'in'
  left join lateral (
    select coalesce(b.arrives_at, (select check_in_from from {{schema}}.rules)) as at
    from {{schema}}.booking_rooms br join {{schema}}.bookings b on b.id = br.booking_id
    where br.room_id = r.id and br.status = 'booked' and br.from_date <= v_today
      and (br.until_date > v_today or br.day_use and br.from_date = v_today)
    limit 1) next on true
  where r.active
    and (here.id is null and r.state <> 'clean'
      or here.id is not null and (here.until_date <= v_today or here.day_use))
  order by next.at nulls last, length(r.number), r.number;
end;
$$;

-- Room numbers for the housekeeper's forms, nothing else about them.
create function {{schema}}.house_rooms()
returns table (id uuid, number text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  return query select r.id, r.number from {{schema}}.rooms r where r.active;
end;
$$;

-- How many rooms this person, or everybody, has cleaned today.
create function {{schema}}.cleaned_today()
returns int language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  return (select count(*)::int from {{schema}}.rooms
    where active and state = 'clean' and state_by is not null
      and {{schema}}.day_of(state_at) = {{schema}}.today());
end;
$$;

-- Repairs --------------------------------------------------------------------------------------

-- Pressing twice, or sending again later, gives one problem.
create function {{schema}}.report_problem(p_id uuid, p_room uuid, p_place text, p_what text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  insert into {{schema}}.repairs (id, room_id, place, what, reported_at, reported_by)
  values (coalesce(p_id, gen_random_uuid()), p_room,
    case when p_room is null then nullif(trim(p_place), '') end, trim(p_what), {{schema}}.clock(),
    (select auth.uid()))
  on conflict (id) do nothing;
end;
$$;

-- Nobody can sleep in the room on these nights. For the office only: a room that is closed
-- earns nothing, so the front desk cannot hide one.
create function {{schema}}.close_room(p_id uuid, p_until date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_repair {{schema}}.repairs;
  v_today date := {{schema}}.today();
  v_nights date[];
  v_number text;
  v_night date;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.lock_house();
  perform {{schema}}.release_holds();
  select * into v_repair from {{schema}}.repairs where id = p_id and done_at is null for update;
  if v_repair.id is null or v_repair.room_id is null then
    raise exception 'This repair has changed in the meantime. Open it again.' using errcode = 'P0001';
  end if;
  if p_until <= v_today or p_until > v_today + 730 then
    raise exception 'Choose the day the room can be used again, after today.' using errcode = 'P0001';
  end if;
  select number into v_number from {{schema}}.rooms where id = v_repair.room_id;
  if exists (select 1 from {{schema}}.booking_rooms where room_id = v_repair.room_id and status = 'in') then
    raise exception 'A guest is in room %. Move the guest first.', v_number using errcode = 'P0001';
  end if;
  delete from {{schema}}.room_nights where repair_id = p_id and night >= p_until;
  v_nights := array(select n from {{schema}}.nights_of(v_today, p_until, false) n
    where not exists (select 1 from {{schema}}.room_nights x where x.repair_id = p_id and x.night = n));
  select min(night) into v_night from {{schema}}.room_nights
  where room_id = v_repair.room_id and night = any (v_nights);
  if v_night is not null then
    raise exception 'Room % is taken on %. Move that guest first.', v_number,
      to_char(v_night, 'FMDy FMDD FMMonth') using errcode = 'P0001';
  end if;
  insert into {{schema}}.room_nights (room_id, night, kind, repair_id)
  select v_repair.room_id, n, 'repair', p_id from unnest(v_nights) n;
  update {{schema}}.repairs
  set from_date = coalesce(from_date, v_today), until_date = p_until where id = p_id;
end;
$$;

-- Repaired: the coming nights are free, and a room that was closed is cleaned first.
create function {{schema}}.finish_repair(p_id uuid, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_repair {{schema}}.repairs;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  select * into v_repair from {{schema}}.repairs where id = p_id and done_at is null for update;
  if v_repair.id is null then
    raise exception 'This repair has changed in the meantime. Open it again.' using errcode = 'P0001';
  end if;
  if v_repair.from_date is not null then
    delete from {{schema}}.room_nights where repair_id = p_id and night >= {{schema}}.today();
    update {{schema}}.rooms set state = 'dirty', state_at = {{schema}}.clock(), state_by = null
    where id = v_repair.room_id;
  end if;
  update {{schema}}.repairs
  set done_at = {{schema}}.clock(), done_by = (select auth.uid()), done_note = nullif(trim(p_note), ''),
    until_date = case when from_date is null then null
      else greatest(from_date + 1, least(until_date, {{schema}}.today())) end
  where id = p_id;
end;
$$;

-- The room board ---------------------------------------------------------------------------------

-- Every room as it is now: who is in it, who comes today, and what stops it from being sold.
create function {{schema}}.room_board()
returns table (id uuid, number text, type_id uuid, type_name text, floor int, state text,
  stay_id uuid, stay_booking uuid, stay_guest text, stay_until date, stay_day_use boolean, leave_by timestamptz,
  next_id uuid, next_booking uuid, next_number text, next_guest text, next_from date, next_until date,
  next_day_use boolean, next_at time, next_waiting boolean,
  repair_id uuid, repair_what text, repair_until date, blocked_tonight boolean, open_problems int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.today();
begin
  perform {{schema}}.require_desk();
  return query
  select r.id, r.number, t.id, t.name, r.floor, r.state,
    s.id, s.booking_id, coalesce(s.guest_name, sg.name), s.until_date, s.day_use, s.leave_by,
    n.id, n.booking_id, n.number, n.guest, n.from_date, n.until_date, n.day_use, n.arrives_at, n.waiting,
    p.id, p.what, p.until_date,
    exists (select 1 from {{schema}}.room_nights x join {{schema}}.booking_rooms o on o.id = x.booking_room_id
      where x.room_id = r.id and x.night = v_today and o.status = 'out'),
    (select count(*)::int from {{schema}}.repairs q where q.room_id = r.id and q.done_at is null)
  from {{schema}}.rooms r
  join {{schema}}.room_types t on t.id = r.type_id
  left join {{schema}}.booking_rooms s on s.room_id = r.id and s.status = 'in'
  left join {{schema}}.bookings sb on sb.id = s.booking_id
  left join {{schema}}.guests sg on sg.id = sb.guest_id
  left join lateral (
    select br.id, br.booking_id, b.number, coalesce(br.guest_name, g.name) as guest, br.from_date,
      br.until_date, br.day_use, b.arrives_at, b.hold_until is not null as waiting
    from {{schema}}.booking_rooms br
    join {{schema}}.bookings b on b.id = br.booking_id
    join {{schema}}.guests g on g.id = b.guest_id
    where br.room_id = r.id and br.status = 'booked' and br.from_date <= v_today
      and (br.until_date > v_today or br.day_use and br.from_date = v_today)
    limit 1) n on true
  left join lateral (
    select q.id, q.what, q.until_date from {{schema}}.repairs q
    join {{schema}}.room_nights x on x.repair_id = q.id and x.night = v_today
    where q.room_id = r.id and q.done_at is null limit 1) p on true
  where r.active
  order by r.floor, length(r.number), r.number;
end;
$$;

-- ID numbers (HOT-13) ----------------------------------------------------------------------------

-- Closed to everybody: one function shows one number, and writes down who opened it.
create table {{schema}}.guest_ids (
  guest_id uuid primary key references {{schema}}.guests (id),
  kind text not null check (kind in ('passport', 'national_id', 'driving_licence', 'voter_card', 'other')),
  number text not null check (length(trim(number)) between 3 and 40),
  saved_at timestamptz not null default now(),
  saved_by uuid
);
alter table {{schema}}.guest_ids enable row level security;
revoke all on {{schema}}.guest_ids from authenticated, service_role;

-- The log says that a number was saved, changed or removed, never the number.
create function {{schema}}.audit_id_number()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into {{schema}}.audit_events (actor_id, action, table_name, record_id)
  values ((select auth.uid()),
    case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'update' end,
    'guest_ids', coalesce(new.guest_id, old.guest_id)::text);
  return coalesce(new, old);
end;
$$;
create trigger audit_row after insert or update or delete on {{schema}}.guest_ids
  for each row execute function {{schema}}.audit_id_number();

create function {{schema}}.save_id(p_guest uuid, p_kind text, p_number text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if nullif(trim(p_number), '') is null then
    delete from {{schema}}.guest_ids where guest_id = p_guest;
    return;
  end if;
  perform {{schema}}.require_feature('id_numbers');
  insert into {{schema}}.guest_ids (guest_id, kind, number, saved_at, saved_by)
  values (p_guest, p_kind, trim(p_number), {{schema}}.clock(), (select auth.uid()))
  on conflict (guest_id) do update
    set kind = excluded.kind, number = excluded.number, saved_at = excluded.saved_at,
      saved_by = excluded.saved_by;
end;
$$;

-- Whether there is one, without opening it.
create function {{schema}}.has_id(p_guest uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return exists (select 1 from {{schema}}.guest_ids where guest_id = p_guest);
end;
$$;

create function {{schema}}.show_id(p_guest uuid)
returns table (kind text, number text) language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  insert into {{schema}}.audit_events (actor_id, action, table_name, record_id)
  select (select auth.uid()), 'view', 'guest_ids', p_guest::text
  from {{schema}}.guest_ids where guest_id = p_guest;
  return query select i.kind, i.number from {{schema}}.guest_ids i where i.guest_id = p_guest;
end;
$$;

-- A guest who asks to be forgotten: the stays and the money stay, without the person.
create function {{schema}}.forget_guest(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if exists (select 1 from {{schema}}.booking_rooms br join {{schema}}.bookings b on b.id = br.booking_id
    where b.guest_id = p_guest and br.status in ('booked', 'in')) then
    raise exception 'This guest has a booking or is here now.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.events where guest_id = p_guest and status = 'booked'
    and ends_at > {{schema}}.clock()) then
    raise exception 'This guest has an event in a hall.' using errcode = 'P0001';
  end if;
  -- The name of an event is often the name of a family (0010_halls.sql).
  update {{schema}}.bills b set title = 'Removed guest'
  from {{schema}}.events e where e.id = b.event_id and e.guest_id = p_guest;
  update {{schema}}.events set name = 'Removed guest', note = null where guest_id = p_guest;
  delete from {{schema}}.guest_ids where guest_id = p_guest;
  delete from {{schema}}.messages where guest_id = p_guest;
  delete from {{schema}}.company_guests where guest_id = p_guest;
  update {{schema}}.booking_rooms br set guest_name = null
  from {{schema}}.bookings b where b.id = br.booking_id and b.guest_id = p_guest;
  update {{schema}}.bookings set note = null where guest_id = p_guest;
  update {{schema}}.guests
  set name = 'Removed guest', phone = null, email = null, note = null, messages_ok = false
  where id = p_guest;
end;
$$;

-- Who reads what -----------------------------------------------------------------------------------

select {{schema}}.read_only(array['repairs']);
create policy repairs_read on {{schema}}.repairs
  for select to authenticated
  using ((select {{schema}}.has_role(array['admin', 'manager', 'front_desk', 'housekeeper'])));

select {{schema}}.close_functions(
  array['check_in', 'walk_in', 'move_room', 'check_out', 'free_tonight', 'set_room_state',
    'cleaning_list', 'house_rooms', 'cleaned_today', 'report_problem', 'close_room', 'finish_repair', 'room_board',
    'save_id', 'has_id', 'show_id', 'forget_guest'],
  array['at_time', 'let_in', 'leave_follows_days', 'let_out', 'audit_id_number']);
