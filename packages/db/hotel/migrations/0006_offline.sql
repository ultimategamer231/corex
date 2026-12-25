-- Work without internet (docs/hotel-plan.md, HOT-12, HOT-21, HOT-22): front desk computers,
-- rooms that are kept for them, and everything they send afterwards.

alter table {{schema}}.rules
  -- Free rooms kept for each front desk computer, for tonight only. Null: one for every 12.
  add column kept_rooms int check (kept_rooms between 0 and 50);

create table {{schema}}.desk_computers (
  id uuid primary key default gen_random_uuid(),
  -- D1, D2: its receipts begin with it.
  number int not null unique,
  name text not null check (length(trim(name)) between 1 and 60),
  -- The computer proves who it is with a secret in a cookie; only the hash is here.
  secret_hash text not null unique check (length(secret_hash) = 64),
  created_at timestamptz not null,
  created_by uuid,
  removed_at timestamptz,
  removed_by uuid
);

-- What each computer said last. It changes every minute, so it is not in the activity log.
create table {{schema}}.desk_signals (
  computer_id uuid primary key references {{schema}}.desk_computers (id),
  seen_at timestamptz not null,
  -- Work on the computer that was not sent yet.
  waiting int not null default 0 check (waiting >= 0),
  -- The copy of today it can work with, and the day it is from. Null: it has none.
  copy_version bigint,
  copy_day date,
  last_receipt int not null default 0,
  check ((copy_version is null) = (copy_day is null))
);

-- Everything that arrived, in the words of the computer or phone. Stored before it is used,
-- so nothing is lost when it cannot be used (HOT-21).
create table {{schema}}.desk_entries (
  id uuid primary key,
  computer_id uuid references {{schema}}.desk_computers (id),
  kind text not null check (kind in ('check_in', 'walk_in', 'payment', 'extra', 'late', 'check_out',
    'clean', 'problem', 'count', 'booking', 'order', 'found')),
  payload jsonb not null,
  happened_at timestamptz not null,
  received_at timestamptz not null,
  user_id uuid not null,
  state text not null default 'attention' check (state in ('done', 'attention', 'settled')),
  applied boolean not null default false,
  -- Why somebody has to look at it.
  problem text,
  -- A booking that was made instead of one that was cancelled meanwhile.
  new_booking uuid references {{schema}}.bookings (id),
  settled_at timestamptz,
  settled_by uuid,
  settled_note text check (length(trim(settled_note)) between 1 and 500),
  check (state <> 'done' or applied),
  check ((state = 'settled') = (settled_at is not null))
);
create index desk_entries_open_idx on {{schema}}.desk_entries (received_at) where state = 'attention';
create index desk_entries_new_idx on {{schema}}.desk_entries ((payload ->> 'booking'))
  where new_booking is not null;

-- A kept night has one of three reasons: walk-in guests of one computer, a change that not
-- every computer has seen yet, or work that arrived and waits for an answer.
alter table {{schema}}.room_nights
  add column computer_id uuid references {{schema}}.desk_computers (id),
  add column version bigint,
  add column entry_id uuid references {{schema}}.desk_entries (id),
  add constraint room_nights_kept check (
    case when kind = 'kept' then num_nonnulls(computer_id, version, entry_id) = 1
      else num_nonnulls(computer_id, version, entry_id) = 0 end);
create index room_nights_kept_idx on {{schema}}.room_nights (night) where kind = 'kept';

-- Which computer asks ----------------------------------------------------------------------------

-- The app sends the secret of the computer with every question of its front desk.
create function {{schema}}.my_computer()
returns uuid language sql stable security definer set search_path = '' as $$
  select c.id from {{schema}}.desk_computers c
  where c.removed_at is null and {{schema}}.is_desk()
    and c.secret_hash = encode(sha256(convert_to(
      nullif(current_setting('request.headers', true), '')::json ->> 'x-corex-desk', 'UTF8')), 'hex');
$$;

-- Computers that could still use what they know about this night.
create function {{schema}}.not_seen_by_all(p_version bigint, p_night date, p_except uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from {{schema}}.desk_computers c
    join {{schema}}.desk_signals s on s.computer_id = c.id
    where c.removed_at is null and c.id is distinct from p_except
      and s.copy_version < p_version and s.copy_day >= p_night - 1);
$$;

-- May the computer that asks now take this kept night? Its own rooms always; a changed one as
-- soon as every other computer has seen the change.
create function {{schema}}.kept_is_open(p_night {{schema}}.room_nights, p_me uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_night.kind = 'kept' and p_night.entry_id is null
    and coalesce(p_night.computer_id = p_me, true)
    and (p_night.computer_id is null or p_me is not null)
    and (p_night.version is null
      or not {{schema}}.not_seen_by_all(p_night.version, p_night.night, p_me));
$$;

-- As in 0002, with the kept rooms.
create or replace function {{schema}}.rooms_free(p_from date, p_until date, p_day_use boolean, p_except uuid)
returns table (room_id uuid) language sql stable security definer set search_path = '' as $$
  with me as materialized (select {{schema}}.my_computer() as id)
  select r.id from {{schema}}.rooms r, me
  where r.active and not exists (
    select 1 from {{schema}}.room_nights n
    where n.room_id = r.id and n.night in (select {{schema}}.nights_of(p_from, p_until, p_day_use))
      and (n.booking_room_id is null or n.booking_room_id is distinct from p_except)
      and not (n.kind = 'kept' and {{schema}}.kept_is_open(n, me.id)));
$$;

create or replace function {{schema}}.take_nights(p_id uuid, p_room uuid, p_nights date[])
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := {{schema}}.my_computer();
  v_number text;
  v_night date;
  v_kept boolean;
begin
  select number into v_number from {{schema}}.rooms where id = p_room and active;
  if v_number is null then
    raise exception 'This room is no longer there.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.room_nights n
  where n.room_id = p_room and n.night = any (p_nights) and n.kind = 'kept'
    and {{schema}}.kept_is_open(n, v_me);
  select night, kind = 'kept' into v_night, v_kept from {{schema}}.room_nights
  where room_id = p_room and night = any (p_nights) order by night limit 1;
  if v_night is null then
    insert into {{schema}}.room_nights (room_id, night, kind, booking_room_id)
    select p_room, n, 'booking', p_id from unnest(p_nights) n;
    return;
  end if;
  if v_kept then
    raise exception 'Room % is kept for the front desk computer. Nothing was saved. Please choose another room.',
      v_number using errcode = 'P0001';
  end if;
  raise exception 'Room % is already taken on %. Nothing was saved. Please choose another room.',
    v_number, to_char(v_night, 'FMDy FMDD FMMonth') using errcode = 'P0001';
exception when unique_violation then
  raise exception 'Room % was given to somebody else a moment ago. Nothing was saved. Please choose another room.',
    v_number using errcode = 'P0001';
end;
$$;

-- Somebody who should arrive now has another room, or does not come: a computer without
-- internet does not know that and could still let the guest into the old room (HOT-12). It
-- stays kept until every computer has seen the change, or the night is over.
create function {{schema}}.keep_old_room()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_version bigint;
begin
  if old.night not between {{schema}}.today() and {{schema}}.today() + 1
    or not exists (select 1 from {{schema}}.booking_rooms
      where id = old.booking_room_id and status = 'booked')
    or not {{schema}}.not_seen_by_all(9223372036854775807, old.night, null) then
    return null;
  end if;
  v_version := {{schema}}.next_number('desk_copy');
  insert into {{schema}}.room_nights (room_id, night, kind, version)
  values (old.room_id, old.night, 'kept', v_version) on conflict do nothing;
  return null;
end;
$$;
create trigger keep_old_room after delete on {{schema}}.room_nights
  for each row when (old.kind = 'booking') execute function {{schema}}.keep_old_room();

-- As in 0002: nights that are only kept do not stop the Owner.
create or replace function {{schema}}.remove_room(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.lock_house();
  if exists (select 1 from {{schema}}.room_nights
      where room_id = p_id and night >= {{schema}}.today() and kind <> 'kept')
    or exists (select 1 from {{schema}}.booking_rooms where room_id = p_id and status = 'in') then
    select number into v_number from {{schema}}.rooms where id = p_id;
    raise exception 'Room % is taken on some coming nights. Move those guests first.', v_number
      using errcode = 'P0001';
  end if;
  update {{schema}}.rooms set active = false where id = p_id;
end;
$$;

-- Why a room that nobody has tonight cannot be given by who asks now.
create function {{schema}}.kept_tonight()
returns table (room_id uuid, why text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return query
    select n.room_id, case
      when n.computer_id is not null then 'Kept for the front desk, D' || c.number
      when n.entry_id is not null then 'Waits for an answer'
      else 'Waits for the front desk computer' end
    from {{schema}}.room_nights n left join {{schema}}.desk_computers c on c.id = n.computer_id
    where n.night = {{schema}}.today() and n.kind = 'kept'
      and not {{schema}}.kept_is_open(n, {{schema}}.my_computer());
end;
$$;

-- Front desk computers ----------------------------------------------------------------------------

create function {{schema}}.add_computer(p_name text, p_secret text)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_number int;
begin
  perform {{schema}}.require_role(array['admin']);
  if length(coalesce(p_secret, '')) < 40 then
    raise exception 'This secret is too short.' using errcode = '22023';
  end if;
  if nullif(trim(p_name), '') is null then
    raise exception 'Enter a name for this computer.' using errcode = 'P0001';
  end if;
  v_number := {{schema}}.next_number('desk_computer');
  insert into {{schema}}.desk_computers (number, name, secret_hash, created_at, created_by)
  values (v_number, trim(p_name), encode(sha256(convert_to(p_secret, 'UTF8')), 'hex'), {{schema}}.clock(),
    (select auth.uid()))
  returning id into v_id;
  insert into {{schema}}.desk_signals (computer_id, seen_at) values (v_id, {{schema}}.clock());
  return v_number;
end;
$$;

-- Stolen, broken or sold: it gets nothing any more, and its rooms are free.
create function {{schema}}.remove_computer(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.lock_house();
  update {{schema}}.desk_computers set removed_at = {{schema}}.clock(), removed_by = (select auth.uid())
  where id = p_id and removed_at is null;
  delete from {{schema}}.room_nights where computer_id = p_id;
end;
$$;

create function {{schema}}.save_kept_rooms(p_count int)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  update {{schema}}.rules set kept_rooms = p_count where id;
end;
$$;

create function {{schema}}.computers()
returns table (id uuid, number int, name text, seen_at timestamptz, waiting int, last_receipt int, mine boolean,
  kept text[],
  -- Receipts that were written without internet and never arrived.
  missing int[])
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return query
    select c.id, c.number, c.name, s.seen_at, s.waiting, s.last_receipt,
      coalesce(c.id = {{schema}}.my_computer(), false),
      array(select r.number from {{schema}}.room_nights n join {{schema}}.rooms r on r.id = n.room_id
        where n.computer_id = c.id and n.night = {{schema}}.today() order by length(r.number), r.number),
      array(select i from generate_series(1, s.last_receipt) i where not exists (
        select 1 from {{schema}}.desk_entries e where e.computer_id = c.id and e.kind = 'payment'
          and e.payload ->> 'receipt' = {{schema}}.desk_receipt(c.number, i)) order by i limit 20)
    from {{schema}}.desk_computers c join {{schema}}.desk_signals s on s.computer_id = c.id
    where c.removed_at is null order by c.number;
end;
$$;

-- The rate a computer without internet used, when it was in force here within the last three days
-- before the money was taken. Null for any other: then the rate of now counts.
create function {{schema}}.told_rate(p_rate numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select r.lrd_per_usd
  from (select lrd_per_usd, set_at, lead(set_at) over (order by set_at, id desc) as until
    from {{schema}}.rates) r
  where r.lrd_per_usd = p_rate and r.set_at <= {{schema}}.clock()
    and coalesce(r.until, 'infinity') > {{schema}}.clock() - interval '3 days'
  limit 1;
$$;

create function {{schema}}.desk_receipt(p_computer int, p_number int)
returns text language sql immutable set search_path = '' as $$
  select 'D' || p_computer || '-' || lpad(p_number::text, greatest(4, length(p_number::text)), '0');
$$;

-- Computers that may still have work to send: it said so, or it has not been heard.
create function {{schema}}.silent_computers()
returns table (number int, name text, seen_at timestamptz, waiting int)
language sql stable security definer set search_path = '' as $$
  select c.number, c.name, s.seen_at, s.waiting
  from {{schema}}.desk_computers c join {{schema}}.desk_signals s on s.computer_id = c.id
  where c.removed_at is null and {{schema}}.is_desk()
    and (s.waiting > 0 or s.seen_at < {{schema}}.clock() - interval '10 minutes')
  order by c.number;
$$;

create function {{schema}}.computers_have_sent()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select 'D' || s.number || ', ' || s.name into v_name from {{schema}}.silent_computers() s limit 1;
  if v_name is not null and new.unsent_note is null then
    raise exception 'The front desk computer % may still have work to send. Connect it to the internet first, or write down why you close the day without it.',
      v_name using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger computers_have_sent before insert on {{schema}}.closed_days
  for each row execute function {{schema}}.computers_have_sent();

-- The copy a computer works with ---------------------------------------------------------------------

-- Keeps the right number of free rooms for a computer, clean ones first, from the type that has
-- the most left. Rooms with a problem are given back.
create function {{schema}}.keep_rooms(p_computer uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.today();
  v_want int := 0;
  v_have int;
  v_changed int;
begin
  perform {{schema}}.lock_house();
  delete from {{schema}}.room_nights n where n.kind = 'kept' and n.entry_id is null
    and (n.night < v_today
      or n.version is not null and not {{schema}}.not_seen_by_all(n.version, n.night, null));
  if {{schema}}.feature_on('offline_walk_ins') then
    select coalesce((select kept_rooms from {{schema}}.rules), ceil(count(*) / 12.0)::int) into v_want
    from {{schema}}.rooms where active;
  end if;
  -- What is too many waits until the computer has seen that it is gone.
  update {{schema}}.room_nights n
  set computer_id = null, version = {{schema}}.next_number('desk_copy')
  where n.computer_id = p_computer and n.room_id not in (
    select k.room_id from {{schema}}.room_nights k join {{schema}}.rooms r on r.id = k.room_id
    where k.computer_id = p_computer and r.active and not exists (
      select 1 from {{schema}}.repairs q where q.room_id = r.id and q.done_at is null)
    order by r.state <> 'clean', length(r.number), r.number limit v_want);
  select count(*) into v_have from {{schema}}.room_nights where computer_id = p_computer;
  if v_have >= v_want then
    return;
  end if;
  with free as (
    select r.id, r.state, r.number, t.price_minor, count(*) over (partition by r.type_id) as of_type
    from {{schema}}.rooms r join {{schema}}.room_types t on t.id = r.type_id
    where r.active
      and not exists (select 1 from {{schema}}.room_nights n where n.room_id = r.id and n.night = v_today)
      and not exists (select 1 from {{schema}}.booking_rooms b where b.room_id = r.id and b.status = 'in')
      and not exists (select 1 from {{schema}}.repairs q where q.room_id = r.id and q.done_at is null))
  insert into {{schema}}.room_nights (room_id, night, kind, computer_id)
  select id, v_today, 'kept', p_computer from free
  order by state <> 'clean', of_type desc, price_minor, length(number), number
  limit v_want - v_have;
  get diagnostics v_changed = row_count;
  if v_changed > 0 then
    perform {{schema}}.next_number('desk_copy');
  end if;
end;
$$;

-- Every minute from a front desk computer: which copy it has stored (null: none), and how much
-- it still has to send (null: as before). The answer says whether the copy is still right.
create function {{schema}}.desk_signal(p_version bigint, p_day date, p_waiting int)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := {{schema}}.my_computer();
  v_now bigint;
begin
  perform {{schema}}.require_desk();
  if v_me is null then
    return null;
  end if;
  select coalesce(max(last_number), 0) into v_now from {{schema}}.counters where kind = 'desk_copy';
  update {{schema}}.desk_signals
  set seen_at = {{schema}}.clock(), waiting = coalesce(greatest(0, p_waiting), waiting),
    copy_version = case when p_day is not null then least(p_version, v_now) end,
    copy_day = case when p_version is not null then least(p_day, {{schema}}.today()) end
  where computer_id = v_me;
  perform {{schema}}.catch_up();
  perform {{schema}}.keep_rooms(v_me);
  return {{schema}}.desk_stamp();
end;
$$;

-- Changes whenever something of today may have changed.
create function {{schema}}.desk_stamp()
returns text language sql stable security definer set search_path = '' as $$
  select concat_ws(' ', {{schema}}.today(),
    (select last_number from {{schema}}.counters where kind = 'desk_copy'),
    (select extract(epoch from max(created_at)) from {{schema}}.audit_events));
$$;

-- What the computer keeps for working without internet: guests who are here or come today or
-- tomorrow with their bills, and names in the two weeks of the calendar. Never an ID number,
-- an email address, a note, or a guest who has left (docs/hotel-plan.md).
create function {{schema}}.desk_copy()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := {{schema}}.my_computer();
  v_today date := {{schema}}.today();
begin
  if {{schema}}.has_role(array['housekeeper']) and v_me is null then
    return jsonb_build_object('kind', 'house', 'day', v_today, 'at', {{schema}}.clock(),
      'timezone', (select timezone from {{schema}}.settings),
      'day_starts', (select day_starts from {{schema}}.rules),
      'cleaning', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from {{schema}}.cleaning_list() c),
      'rooms', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from {{schema}}.house_rooms() r));
  end if;
  if v_me is null then
    return null;
  end if;
  return (
    with stay as (
      select br.*, b.number, b.company_id, b.adults, b.children, b.arrives_at, b.hold_until, coalesce(br.guest_name, g.name) as guest, g.phone
      from {{schema}}.booking_rooms br
      join {{schema}}.bookings b on b.id = br.booking_id
      join {{schema}}.guests g on g.id = b.guest_id
      where br.status = 'in' or br.status = 'booked' and br.from_date <= v_today + 1
        and (br.until_date > v_today or br.day_use and br.from_date >= v_today))
    select jsonb_build_object('kind', 'desk', 'day', v_today, 'at', {{schema}}.clock(),
      'stamp', {{schema}}.desk_stamp(),
      'version', coalesce((select last_number from {{schema}}.counters where kind = 'desk_copy'), 0),
      'timezone', (select timezone from {{schema}}.settings),
      'org', (select org_name from {{schema}}.settings),
      'currency', coalesce((select base_currency from {{schema}}.settings), 'USD'),
      'rules', (select to_jsonb(r) - 'id' from {{schema}}.rules r),
      'computer', (select jsonb_build_object('number', c.number, 'name', c.name, 'last_receipt', s.last_receipt)
        from {{schema}}.desk_computers c join {{schema}}.desk_signals s on s.computer_id = c.id where c.id = v_me),
      'rate', {{schema}}.current_rate(),
      'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'sleeps', t.sleeps,
          'price', {{schema}}.price_of(t.id, v_today)) order by t.price_minor, t.name), '[]')
        from {{schema}}.room_types t where t.active),
      'extras', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'price', x.price_minor)
          order by x.name), '[]') from {{schema}}.extras x where x.active),
      'rooms', (select coalesce(jsonb_agg(to_jsonb(b)), '[]') from {{schema}}.room_board() b),
      'kept', (select coalesce(jsonb_agg(n.room_id), '[]') from {{schema}}.room_nights n
        where n.computer_id = v_me and n.night = v_today),
      'cleaning', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from {{schema}}.cleaning_list() c),
      'stays', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'booking', s.booking_id, 'number', s.number,
          'guest', s.guest, 'phone', s.phone, 'room', s.room_id, 'from', s.from_date, 'until', s.until_date,
          'day_use', s.day_use, 'status', s.status, 'leave_by', s.leave_by, 'arrives_at', s.arrives_at,
          'waiting', s.hold_until is not null,
          'adults', s.adults, 'children', s.children,
          -- What the company of this guest pays is not on the bill of the guest.
          'company', (select jsonb_build_object('name', c.name, 'room', c.pays_room, 'extras', c.pays_extras,
              'food', c.pays_food, 'food_a_day', c.food_a_day_minor, 'food_left', c.food_a_day_minor - {{schema}}.food_today(s.id), 'guest_parts', c.guest_parts)
            from {{schema}}.companies c where c.id = s.company_id),
          -- Day use that lasts too long costs the whole night.
          'night_price', {{schema}}.price_for(s.company_id, s.type_id, s.from_date),
          'nights', (select jsonb_agg(jsonb_build_object('night', n.night, 'price', n.price_minor) order by n.night)
            from {{schema}}.booking_nights n where n.booking_room_id = s.id)) order by s.from_date, s.id), '[]')
        from stay s),
      'bills', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'booking', b.booking_id, 'currency', b.currency,
          'open_rooms', (select count(*) from {{schema}}.booking_rooms o
            where o.booking_id = b.booking_id and o.status in ('booked', 'in')),
          'lines', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'kind', l.kind, 'what', l.what,
              'amount', l.amount_minor, 'stay', l.booking_room_id, 'night', l.night,
              'back', l.reverses_id is not null, 'company', l.bill_id <> b.id) order by l.created_at, l.id), '[]')
            from {{schema}}.bill_lines l where l.bill_id = b.id or l.booking_id = b.booking_id),
          'payments', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'receipt', p.receipt, 'method', p.method,
              'currency', p.currency, 'amount', p.amount_minor, 'counts', p.counts_minor, 'state', p.state,
              'at', p.taken_at) order by p.taken_at, p.id), '[]')
            from {{schema}}.bill_payments p where p.bill_id = b.id))), '[]')
        from {{schema}}.bills b where b.booking_id in (select booking_id from stay)),
      'nights', (select coalesce(jsonb_agg(jsonb_build_object('room', n.room_id, 'night', n.night, 'kind', n.kind,
          'stay', n.booking_room_id, 'status', br.status, 'name', coalesce(br.guest_name, g.name),
          'waiting', b.hold_until is not null) order by n.room_id, n.night), '[]')
        from {{schema}}.room_nights n
        left join {{schema}}.booking_rooms br on br.id = n.booking_room_id
        left join {{schema}}.bookings b on b.id = br.booking_id
        left join {{schema}}.guests g on g.id = b.guest_id
        where n.night between v_today and v_today + 13
          and (n.kind <> 'kept' or n.computer_id = v_me))));
end;
$$;

-- What arrives afterwards ---------------------------------------------------------------------------------

-- The stay an entry is about. A guest who came to the door without internet has no stay yet on
-- the computer, only the booking it made; a booking that was cancelled meanwhile got a new one.
create function {{schema}}.entry_stay(p_entry {{schema}}.desk_entries)
returns {{schema}}.booking_rooms language plpgsql stable security definer set search_path = '' as $$
declare
  v_booking uuid := (p_entry.payload ->> 'booking')::uuid;
  v_stay uuid := (p_entry.payload ->> 'stay')::uuid;
  v_new uuid;
  v_room {{schema}}.booking_rooms;
begin
  select e.new_booking into v_new from {{schema}}.desk_entries e
  where e.new_booking is not null and e.payload ->> 'booking' = v_booking::text
    and e.payload ->> 'stay' is not distinct from v_stay::text
  order by e.received_at desc limit 1;
  if v_new is not null then
    select * into v_room from {{schema}}.booking_rooms where booking_id = v_new;
  elsif v_stay is not null then
    select * into v_room from {{schema}}.booking_rooms where id = v_stay and booking_id = v_booking;
  else
    select * into v_room from {{schema}}.booking_rooms where booking_id = v_booking order by id limit 1;
  end if;
  if v_room.id is null then
    raise exception 'The stay of this guest did not arrive. Look at the other lines first.' using errcode = 'P0001';
  end if;
  return v_room;
end;
$$;

-- The guest slept or stands in this room, whatever anybody thinks about its cleaning.
create function {{schema}}.room_is_used(p_room uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update {{schema}}.rooms set state = 'clean', state_at = {{schema}}.clock(), state_by = null
  where id = p_room and state <> 'clean';
$$;

-- Does the work of one entry, at the time it really happened. Returns what the Manager should
-- know about it, or null. The caller set the clock and stored the entry.
create function {{schema}}.do_entry(e {{schema}}.desk_entries)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  p jsonb := e.payload;
  v_stay {{schema}}.booking_rooms;
  v_bill uuid;
  v_room uuid := (p ->> 'room')::uuid;
  v_number text;
  v_new uuid;
  v_amount bigint;
  v_receipt text;
  v_rate numeric;
  v_late record;
  v_state record;
  v_note text;
begin
  if e.kind in ('clean', 'problem') then
    perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  else
    perform {{schema}}.require_desk();
    perform {{schema}}.lock_house();
  end if;

  if e.kind = 'clean' then
    -- An older word never changes a newer one, and a guest who is inside is not disturbed.
    if exists (select 1 from {{schema}}.rooms where id = v_room and state_at > e.happened_at)
      or exists (select 1 from {{schema}}.booking_rooms where room_id = v_room and status = 'in') then
      return null;
    end if;
    perform {{schema}}.set_room_state(v_room, p ->> 'state');
    return null;
  elsif e.kind = 'problem' then
    perform {{schema}}.report_problem(e.id, v_room, p ->> 'place', p ->> 'what');
    return null;
  elsif e.kind = 'count' then
    perform {{schema}}.count_cash(e.id, (p ->> 'day')::date, p -> 'notes');
    return null;
  elsif e.kind in ('walk_in', 'booking') then
    perform {{schema}}.save_guest((p ->> 'guest')::uuid, p ->> 'name', p ->> 'phone', null, null,
      (p ->> 'messages')::boolean);
    if e.kind = 'booking' then
      perform {{schema}}.add_booking((p ->> 'booking')::uuid, (p ->> 'guest')::uuid, (p ->> 'from')::date,
        (p ->> 'until')::date, false, jsonb_build_array(jsonb_build_object('type', p ->> 'type')),
        (p ->> 'adults')::int, (p ->> 'children')::int, 'phone', null, null, null);
      return null;
    end if;
    perform {{schema}}.room_is_used(v_room);
    perform {{schema}}.walk_in((p ->> 'booking')::uuid, (p ->> 'guest')::uuid, {{schema}}.today() + 1, false,
      jsonb_build_array(jsonb_build_object('room', v_room)), (p ->> 'adults')::int, (p ->> 'children')::int, null);
    select n.price_minor into v_amount from {{schema}}.booking_nights n
    join {{schema}}.booking_rooms br on br.id = n.booking_room_id where br.booking_id = (p ->> 'booking')::uuid;
    if v_amount <> (p ->> 'told')::bigint then
      return format('The guest was told %s for the night, the price is %s now.',
        {{schema}}.money_text((p ->> 'told')::bigint, (select base_currency from {{schema}}.settings)),
        {{schema}}.money_text(v_amount, (select base_currency from {{schema}}.settings)));
    end if;
    return null;
  end if;

  if e.kind = 'check_in' then
    select * into v_stay from {{schema}}.booking_rooms
    where id = (p ->> 'stay')::uuid and booking_id = (p ->> 'booking')::uuid for update;
    if v_stay.id is null then
      raise exception 'This booking is not there.' using errcode = 'P0001';
    end if;
    select number into v_number from {{schema}}.rooms where id = v_room;
    if v_stay.status in ('in', 'out') then
      -- Two people let the same guest in.
      return case when v_stay.room_id <> v_room
        then format('The guest was let into room %s without internet, but has room %s in the system. Ask which one is right.',
          v_number, (select number from {{schema}}.rooms where id = v_stay.room_id)) end;
    end if;
    perform {{schema}}.room_is_used(v_room);
    if v_stay.status = 'booked' then
      if v_stay.room_id <> v_room then
        delete from {{schema}}.room_nights where booking_room_id = v_stay.id;
        perform {{schema}}.take_nights(v_stay.id, v_room,
          array(select {{schema}}.nights_of(v_stay.from_date, v_stay.until_date, v_stay.day_use)));
        update {{schema}}.booking_rooms set room_id = v_room where id = v_stay.id;
        v_note := format('Somebody had given this guest room %s while the computer had no internet. The guest is in room %s, so the system says so too.',
          (select number from {{schema}}.rooms where id = v_stay.room_id), v_number);
      end if;
      perform {{schema}}.let_in(v_stay.id);
      return v_note;
    end if;
    -- Cancelled meanwhile, but the guest is here: a new booking for this night.
    v_new := gen_random_uuid();
    v_note := {{schema}}.walk_in(v_new, (select guest_id from {{schema}}.bookings where id = v_stay.booking_id),
      {{schema}}.today() + 1, v_stay.day_use, jsonb_build_array(jsonb_build_object('room', v_room,
        'guest', v_stay.guest_name)), 1, 0, null);
    update {{schema}}.desk_entries set new_booking = v_new where id = e.id;
    return format('This booking was cancelled while the computer had no internet, but the guest came. The new booking %s holds room %s for one night. Look at the days and at money on the old booking.',
      v_note, v_number);
  end if;

  v_stay := {{schema}}.entry_stay(e);
  select id into v_bill from {{schema}}.bills where booking_id = v_stay.booking_id;

  if e.kind = 'payment' then
    v_rate := {{schema}}.told_rate((p ->> 'rate')::numeric);
    v_receipt := p ->> 'receipt';
    if v_receipt !~ ('^D' || coalesce((select number from {{schema}}.desk_computers where id = e.computer_id)::text, '\d+')
        || '-\d{4,8}$') or v_receipt is null
      or exists (select 1 from {{schema}}.bill_payments where receipt = v_receipt) then
      v_note := format('The receipt %s was already used. This payment has a new number.', coalesce(v_receipt, '-'));
      v_receipt := null;
    end if;
    perform {{schema}}.write_payment(e.id, v_bill, p ->> 'method', p ->> 'currency', (p ->> 'amount')::bigint,
      p ->> 'reference', false, v_receipt, v_rate);
    if v_rate is null and p ->> 'currency' <> (select currency from {{schema}}.bills where id = v_bill) then
      v_note := concat_ws(' ', v_note, 'The computer had an old rate. This payment counts by the rate of now.');
    end if;
    return v_note;
  elsif e.kind = 'extra' then
    perform {{schema}}.add_extra(e.id, v_bill, (p ->> 'extra')::uuid, (p ->> 'count')::int, p ->> 'what',
      (p ->> 'amount')::bigint);
    select amount_minor into v_amount from {{schema}}.bill_lines where id = e.id;
    return case when v_amount <> (p ->> 'told')::bigint then format('The guest was told %s, the bill says %s.',
      {{schema}}.money_text((p ->> 'told')::bigint, (select currency from {{schema}}.bills where id = v_bill)),
      {{schema}}.money_text(v_amount, (select currency from {{schema}}.bills where id = v_bill))) end;
  elsif e.kind = 'late' then
    perform {{schema}}.charge_late(v_stay.id);
    return null;
  end if;

  -- Check-out: the guest is gone, so the room is empty whatever the bill says. What is still
  -- open is for the Manager.
  if v_stay.status = 'out' then
    return null;
  end if;
  perform {{schema}}.lock_bill(v_bill);
  perform {{schema}}.count_nights();
  select * into v_late from {{schema}}.late_fee(v_stay.id);
  if v_late.amount_minor > 0 then
    update {{schema}}.booking_rooms
    set late_free_reason = coalesce(nullif(trim(p ->> 'late_reason'), ''), 'Left without internet')
    where id = v_stay.id;
    if nullif(trim(p ->> 'late_reason'), '') is null then
      v_note := format('%s was not paid: %s.', v_late.what, {{schema}}.money_text(v_late.amount_minor,
        (select currency from {{schema}}.bills where id = v_bill)));
    end if;
  end if;
  perform {{schema}}.let_out(v_stay.id);
  if exists (select 1 from {{schema}}.booking_rooms
    where booking_id = v_stay.booking_id and status in ('booked', 'in')) then
    return v_note;
  end if;
  select * into v_state from {{schema}}.bill_state(v_bill);
  if v_state.balance > 0 then
    update {{schema}}.bills
    set left_open_at = {{schema}}.clock(), left_open_by = (select auth.uid()),
      left_open_reason = 'The guest left while there was no internet', pay_by = {{schema}}.today() + 7
    where id = v_bill;
    v_note := concat_ws(' ', v_note, format('The guest has left and %s is still open on the bill. Something may have been added from another place, or a payment is still to check.',
      {{schema}}.money_text(v_state.balance, (select currency from {{schema}}.bills where id = v_bill))));
  end if;
  return v_note;
end;
$$;

-- Uses a stored entry. What goes wrong is written down and undone, never lost.
create function {{schema}}.try_entry(p_id uuid, p_confirmed boolean)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  e {{schema}}.desk_entries;
  v_note text;
  v_code text;
  v_text text;
  v_tonight date := {{schema}}.today();
begin
  select * into e from {{schema}}.desk_entries where id = p_id for update;
  -- A housekeeper and the restaurant work on their own phone or tablet.
  if e.computer_id is null and not p_confirmed and e.kind not in ('clean', 'problem', 'order', 'found') then
    update {{schema}}.desk_entries
    set problem = 'This came from a computer that is not a front desk computer.' where id = p_id;
    return 'attention';
  end if;
  begin
    perform set_config('corex.clock', e.happened_at::text, true);
    v_note := {{schema}}.do_entry(e);
    set constraints all immediate;
    set constraints all deferred;
  exception
    -- Two people at the same moment: the computer sends it again.
    when deadlock_detected or serialization_failure or lock_not_available or query_canceled then
      raise;
    when others then
      get stacked diagnostics v_code = returned_sqlstate, v_text = message_text;
      update {{schema}}.desk_entries
      set problem = case when v_code in ('P0001', '42501') then v_text else 'This could not be used as it is.' end
      where id = p_id;
      -- Somebody may be in the room, so nobody else gets it before this has an answer.
      if e.kind in ('check_in', 'walk_in') then
        perform {{schema}}.lock_house();
        update {{schema}}.room_nights set computer_id = null, version = null, entry_id = p_id
        where kind = 'kept' and entry_id is null and night = v_tonight and room_id = (e.payload ->> 'room')::uuid;
        insert into {{schema}}.room_nights (room_id, night, kind, entry_id)
        select id, v_tonight, 'kept', p_id from {{schema}}.rooms where id = (e.payload ->> 'room')::uuid
        on conflict do nothing;
      end if;
      return 'attention';
  end;
  perform set_config('corex.clock', '', true);
  update {{schema}}.desk_entries
  set state = case when v_note is null then 'done' else 'attention' end, applied = true, problem = v_note
  where id = p_id;
  return case when v_note is null then 'done' else 'attention' end;
end;
$$;

-- One thing that was done without internet. The computer sends them in order and each one until
-- it has an answer; the same one twice is used once.
create function {{schema}}.desk_apply(p_id uuid, p_kind text, p_at timestamptz, p_payload jsonb)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := {{schema}}.my_computer();
  v_now timestamptz := {{schema}}.clock();
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper', 'restaurant']);
  if p_id is null or jsonb_typeof(p_payload) is distinct from 'object' or pg_column_size(p_payload) > 20000 then
    raise exception 'This cannot be read.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('{{schema}}.entry.' || p_id, 0));
  if exists (select 1 from {{schema}}.desk_entries where id = p_id) then
    return 'exists';
  end if;
  insert into {{schema}}.desk_entries (id, computer_id, kind, payload, happened_at, received_at, user_id)
  values (p_id, v_me, p_kind, p_payload,
    -- A clock that is wrong cannot reach the future or last year.
    greatest(least(coalesce(p_at, v_now), v_now), v_now - interval '30 days'), v_now, (select auth.uid()));
  if v_me is not null and p_kind = 'payment' and p_payload ->> 'receipt' ~ '^D\d{1,4}-\d{4,8}$' then
    update {{schema}}.desk_signals
    set last_receipt = greatest(last_receipt, split_part(p_payload ->> 'receipt', '-', 2)::int)
    where computer_id = v_me
      -- No computer writes a thousand receipts between two that arrive. A number far away would
      -- make the list of missing receipts endless.
      and split_part(p_payload ->> 'receipt', '-', 2)::int <= last_receipt + 1000
      and p_payload ->> 'receipt' like 'D' || (select number from {{schema}}.desk_computers where id = v_me) || '-%';
  end if;
  return {{schema}}.try_entry(p_id, false);
end;
$$;

-- "Needs attention" ------------------------------------------------------------------------------------------

create function {{schema}}.waiting_entry(p_id uuid)
returns {{schema}}.desk_entries language plpgsql volatile security definer set search_path = '' as $$
declare
  e {{schema}}.desk_entries;
begin
  perform {{schema}}.require_office();
  select * into e from {{schema}}.desk_entries where id = p_id and state = 'attention' for update;
  if e.id is null then
    raise exception 'Somebody has already looked at this.' using errcode = 'P0001';
  end if;
  return e;
end;
$$;

-- After the reason is gone, in the name of the person who did it: the receipt and the bill keep
-- who took the money. Somebody who no longer works here cannot act, so then it is the Manager.
create function {{schema}}.retry_entry(p_id uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  e {{schema}}.desk_entries := {{schema}}.waiting_entry(p_id);
  v_claims text := current_setting('request.jwt.claims', true);
  v_result text;
begin
  if e.applied then
    raise exception 'This is already in the system.' using errcode = 'P0001';
  end if;
  perform {{schema}}.lock_house();
  delete from {{schema}}.room_nights where entry_id = p_id;
  if exists (select 1 from {{schema}}.memberships where user_id = e.user_id and status = 'active') then
    perform set_config('request.jwt.claims',
      jsonb_set(coalesce(nullif(v_claims, ''), '{}')::jsonb, '{sub}', to_jsonb(e.user_id))::text, true);
  end if;
  v_result := {{schema}}.try_entry(p_id, true);
  perform set_config('request.jwt.claims', v_claims, true);
  return v_result;
end;
$$;

-- Looked at. What could not be used needs a word about what was done instead.
create function {{schema}}.settle_entry(p_id uuid, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  e {{schema}}.desk_entries := {{schema}}.waiting_entry(p_id);
begin
  if not e.applied and nullif(trim(p_note), '') is null then
    raise exception 'Write down what you did instead.' using errcode = 'P0001';
  end if;
  update {{schema}}.desk_entries
  set state = 'settled', settled_at = {{schema}}.clock(), settled_by = (select auth.uid()),
    settled_note = nullif(trim(p_note), '')
  where id = p_id;
  perform {{schema}}.lock_house();
  delete from {{schema}}.room_nights where entry_id = p_id;
end;
$$;

-- A guest who was forgotten (0003) is forgotten here too.
create function {{schema}}.forget_entries()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.desk_entries set payload = payload - 'name' - 'phone' where payload ->> 'guest' = new.id::text;
  return null;
end;
$$;
create trigger forget_entries after update on {{schema}}.guests
  for each row when (new.name = 'Removed guest' and new.phone is null) execute function {{schema}}.forget_entries();

create trigger never_deleted before delete on {{schema}}.desk_entries
  for each row execute function {{schema}}.never_deleted();

-- Who reads what -----------------------------------------------------------------------------------------------

select {{schema}}.read_only(array['desk_computers']);
revoke all on {{schema}}.desk_computers from authenticated;
alter table {{schema}}.desk_signals enable row level security;
revoke all on {{schema}}.desk_signals from anon, authenticated;
select {{schema}}.private_read_only(array['desk_entries']);
create policy desk_entries_read on {{schema}}.desk_entries for select to authenticated
  using ((select {{schema}}.is_office()) or user_id = (select auth.uid()) and (select {{schema}}.is_member()));
revoke insert, update, delete, truncate on {{schema}}.desk_entries from service_role;

select {{schema}}.close_functions(
  array['kept_tonight', 'add_computer', 'remove_computer', 'save_kept_rooms', 'computers', 'silent_computers',
    'desk_signal', 'desk_copy', 'desk_apply', 'retry_entry', 'settle_entry'],
  array['my_computer', 'not_seen_by_all', 'kept_is_open', 'keep_old_room', 'desk_receipt', 'told_rate', 'computers_have_sent',
    'keep_rooms', 'desk_stamp', 'entry_stay', 'room_is_used', 'do_entry', 'try_entry', 'waiting_entry',
    'forget_entries']);
