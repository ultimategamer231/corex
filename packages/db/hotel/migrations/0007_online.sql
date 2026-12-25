-- The booking page (docs/hotel-plan.md, H7): guests book from a phone, without an account.
-- It shows free room types and prices and nothing else (HOT-11), and a booking opens only on
-- the phone that made it or with a link that works once (HOT-18). The online_* functions are
-- for the server only; the browser never reaches them.

-- What the hotel offers ------------------------------------------------------------------------

alter table {{schema}}.rules
  -- How far ahead, and for how long, guests can book by themselves.
  add column online_days int not null default 365 check (online_days between 1 and 730),
  add column online_nights int not null default 30 check (online_nights between 1 and 366),
  -- An unpaid room is held this long.
  add column online_hold_hours int not null default 12 check (online_hold_hours between 1 and 72),
  -- Where the deposit is sent: "Mobile money +231 77 000 0000, Corex Guesthouse".
  add column online_pay_to text check (length(trim(online_pay_to)) between 3 and 120),
  -- What guests should know, in a few lines.
  add column online_note text check (length(trim(online_note)) between 1 and 500);

alter table {{schema}}.room_types add column online boolean not null default true;

create function {{schema}}.save_online(
  p_days int, p_nights int, p_hold_hours int, p_pay_to text, p_note text, p_types uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if p_days not between 1 and 730 or p_nights not between 1 and 366 or p_hold_hours not between 1 and 72 then
    raise exception 'Check the numbers.' using errcode = 'P0001';
  end if;
  update {{schema}}.rules
  set online_days = p_days, online_nights = p_nights, online_hold_hours = p_hold_hours,
    online_pay_to = nullif(trim(p_pay_to), ''), online_note = nullif(trim(p_note), '')
  where id;
  update {{schema}}.room_types set online = id = any (coalesce(p_types, '{}'))
  where online is distinct from (id = any (coalesce(p_types, '{}')));
end;
$$;

-- The deposit is asked for when the feature is on and the hotel said where to send it.
create function {{schema}}.deposit_wanted()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.feature_on('booking_deposit') and online_pay_to is not null from {{schema}}.rules;
$$;

-- The same in Liberian dollars at the rate of the moment, rounded up to whole dollars; null
-- when the hotel has no rate, or counts in Liberian dollars anyway.
create function {{schema}}.in_lrd(p_minor bigint)
returns bigint language sql stable security definer set search_path = '' as $$
  select case when s.base_currency = 'USD' and {{schema}}.current_rate() is not null
    then ceil({{schema}}.counts_for(p_minor, 'USD', 'LRD') / 100.0) * 100 end::bigint
  from {{schema}}.settings s;
$$;

-- Which phone may open a booking ------------------------------------------------------------------

-- The phone keeps a random secret; here is only its hash.
create table {{schema}}.guest_phones (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references {{schema}}.bookings (id),
  device_hash text not null check (length(device_hash) = 64),
  created_at timestamptz not null default now(),
  unique (booking_id, device_hash)
);
create index guest_phones_device_idx on {{schema}}.guest_phones (device_hash);

-- A link the front desk sends to the guest. It works once (HOT-18), for seven days.
create table {{schema}}.guest_links (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references {{schema}}.bookings (id),
  link_hash text not null unique check (length(link_hash) = 64),
  ends_at timestamptz not null,
  used_at timestamptz,
  made_by uuid,
  made_at timestamptz not null default now()
);
create index guest_links_booking_idx on {{schema}}.guest_links (booking_id);

create function {{schema}}.make_guest_link(p_booking uuid, p_hash text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.require_feature('online_booking');
  if not exists (select 1 from {{schema}}.booking_rooms
    where booking_id = p_booking and status in ('booked', 'in')) then
    raise exception 'This booking is over.' using errcode = 'P0001';
  end if;
  -- A new link ends the one before.
  update {{schema}}.guest_links set ends_at = {{schema}}.clock()
  where booking_id = p_booking and used_at is null and ends_at > {{schema}}.clock();
  insert into {{schema}}.guest_links (booking_id, link_hash, ends_at, made_by, made_at)
  values (p_booking, p_hash, {{schema}}.clock() + interval '7 days', (select auth.uid()), {{schema}}.clock());
end;
$$;

-- Whoever books on the page is a new guest at first: the page never tells whether somebody is
-- known. The front desk sees the same phone number and puts the two together.
create function {{schema}}.same_guest(p_booking uuid, p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old uuid;
begin
  perform {{schema}}.require_desk();
  select guest_id into v_old from {{schema}}.bookings where id = p_booking for update;
  if v_old is null or v_old = p_guest or not exists (
    select 1 from {{schema}}.guests a join {{schema}}.guests b on b.phone = a.phone
    where a.id = v_old and b.id = p_guest) then
    raise exception 'These guests do not have the same phone number.' using errcode = 'P0001';
  end if;
  update {{schema}}.bookings set guest_id = p_guest where id = p_booking;
  update {{schema}}.events set guest_id = p_guest where guest_id = v_old
    and not exists (select 1 from {{schema}}.bookings b where b.guest_id = v_old);
  update {{schema}}.messages m set guest_id = p_guest where guest_id = v_old
    and (ref_id = p_booking or not exists (select 1 from {{schema}}.bookings b where b.guest_id = v_old));
  insert into {{schema}}.company_guests (company_id, guest_id)
  select company_id, p_guest from {{schema}}.company_guests where guest_id = v_old
  on conflict do nothing;
  delete from {{schema}}.company_guests where guest_id = v_old
    and not exists (select 1 from {{schema}}.bookings b where b.guest_id = v_old);
  delete from {{schema}}.guests g where g.id = v_old
    and not exists (select 1 from {{schema}}.bookings b where b.guest_id = v_old)
    and not exists (select 1 from {{schema}}.guest_ids i where i.guest_id = v_old);
end;
$$;

-- The guest's side: for the server only ----------------------------------------------------------------

create table {{schema}}.online_tries (
  id text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 1
);
alter table {{schema}}.online_tries enable row level security;
revoke all on {{schema}}.online_tries from anon, authenticated;

-- True while `p_key` stays within the limit of its window.
create function {{schema}}.online_within_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hits integer;
begin
  if random() < 0.01 then
    delete from {{schema}}.online_tries where window_start < now() - interval '2 days';
  end if;
  insert into {{schema}}.online_tries as t (id) values (p_key)
  on conflict (id) do update set
    hits = case when t.window_start < now() - make_interval(secs => p_window_seconds)
      then 1 else t.hits + 1 end,
    window_start = case when t.window_start < now() - make_interval(secs => p_window_seconds)
      then now() else t.window_start end
  returning t.hits into v_hits;
  return v_hits <= p_limit;
end;
$$;

-- Everything the page shows before days are chosen.
create function {{schema}}.online_welcome()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'org_name', s.org_name, 'phone', s.phone, 'address', s.address, 'timezone', s.timezone,
    'currency', s.base_currency,
    'open', {{schema}}.feature_on('online_booking') and exists (
      select 1 from {{schema}}.room_types t join {{schema}}.rooms x on x.type_id = t.id
      where t.active and t.online and x.active),
    'today', {{schema}}.today(), 'last_day', {{schema}}.today() + r.online_days, 'nights', r.online_nights,
    'sleeps', (select max(sleeps) from {{schema}}.room_types where active and online),
    'check_in_from', r.check_in_from, 'check_out_until', r.check_out_until,
    'free_cancel_days', r.free_cancel_days, 'hold_hours', r.online_hold_hours, 'note', r.online_note,
    'pay_to', case when {{schema}}.deposit_wanted() then r.online_pay_to end)
  from {{schema}}.settings s cross join {{schema}}.rules r;
$$;

create function {{schema}}.check_online_dates(p_from date, p_until date, p_adults int, p_children int)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_rules {{schema}}.rules;
begin
  perform {{schema}}.require_feature('online_booking');
  perform {{schema}}.check_dates(p_from, p_until, false);
  select * into v_rules from {{schema}}.rules;
  if p_from > {{schema}}.today() + v_rules.online_days then
    raise exception 'You can book up to % days ahead here. Call us for a later stay.', v_rules.online_days
      using errcode = 'P0001';
  end if;
  if p_until - p_from > v_rules.online_nights then
    raise exception 'You can book up to % nights here. Call us for a longer stay.', v_rules.online_nights
      using errcode = 'P0001';
  end if;
  if coalesce(p_adults, 0) not between 1 and 20 or coalesce(p_children, 0) not between 0 and 20 then
    raise exception 'Say how many people come.' using errcode = 'P0001';
  end if;
end;
$$;

-- Free room types for these days, with the whole price. Never a room number, and never how
-- many are free when it is more than three (HOT-11).
create function {{schema}}.online_rooms(p_from date, p_until date, p_adults int, p_children int)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.check_online_dates(p_from, p_until, p_adults, p_children);
  if exists (select 1 from {{schema}}.bookings where hold_until < {{schema}}.clock()) then
    perform {{schema}}.lock_house();
    perform {{schema}}.release_holds();
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'detail', x.detail, 'sleeps', x.sleeps,
        'total_minor', x.total, 'deposit_minor', x.first,
        'deposit_lrd', {{schema}}.in_lrd(x.first), 'left', case when x.free <= 3 then x.free end)
      order by x.total, x.name)
    from (
      select t.id, t.name, t.detail, t.sleeps, count(*)::int as free,
        {{schema}}.price_of(t.id, p_from) as first,
        (select sum({{schema}}.price_of(t.id, n))::bigint from {{schema}}.nights_of(p_from, p_until, false) n) as total
      from {{schema}}.room_types t
      join {{schema}}.rooms r on r.type_id = t.id
      join {{schema}}.rooms_free(p_from, p_until, false, null) f on f.room_id = r.id
      where t.active and t.online and t.sleeps >= p_adults + coalesce(p_children, 0)
      group by t.id) x), '[]');
end;
$$;

-- The first night of every room of a booking.
create function {{schema}}.first_nights(p_booking uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum((select n.price_minor from {{schema}}.booking_nights n
    where n.booking_room_id = r.id order by n.night limit 1)), 0)::bigint
  from {{schema}}.booking_rooms r where r.booking_id = p_booking;
$$;

-- What a guest says was sent for the deposit. It counts when staff found it (HOT-06).
create function {{schema}}.deposit_sent(p_booking uuid, p_reference text, p_currency text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill {{schema}}.bills;
  v_amount bigint := {{schema}}.first_nights(p_booking);
begin
  select * into v_bill from {{schema}}.bills where booking_id = p_booking;
  if p_currency is null or p_currency not in ('USD', 'LRD') then
    raise exception 'Say which money you sent.' using errcode = 'P0001';
  end if;
  if p_currency <> v_bill.currency then
    v_amount := {{schema}}.in_lrd(v_amount);
    if v_amount is null then
      raise exception 'Please send the deposit in the money of the price.' using errcode = 'P0001';
    end if;
  end if;
  perform {{schema}}.write_payment(null, v_bill.id, 'mobile_money', p_currency, v_amount, p_reference, false);
end;
$$;

-- A guest books. The phone sends the same id again when the answer got lost.
create function {{schema}}.online_book(
  p_id uuid, p_device text, p_type uuid, p_from date, p_until date, p_adults int, p_children int,
  p_name text, p_phone text, p_messages boolean, p_note text, p_reference text, p_currency text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_number text;
  v_guest uuid;
  v_wanted boolean := {{schema}}.deposit_wanted();
  v_rules {{schema}}.rules;
begin
  perform {{schema}}.lock_house();
  select b.number into v_number from {{schema}}.bookings b
  join {{schema}}.guest_phones p on p.booking_id = b.id and p.device_hash = p_device where b.id = p_id;
  if found then
    return v_number;
  end if;
  perform {{schema}}.check_online_dates(p_from, p_until, p_adults, p_children);
  if not exists (select 1 from {{schema}}.room_types where id = p_type and active and online
    and sleeps >= p_adults + coalesce(p_children, 0)) then
    raise exception 'Choose a room for this number of people.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 or p_phone is null then
    raise exception 'Enter your name and phone number.' using errcode = 'P0001';
  end if;
  perform {{schema}}.release_holds();
  select * into v_rules from {{schema}}.rules;
  -- Rooms that nobody pays for are lost for others: two for each phone, and only a part of the
  -- house for all of them together.
  if (select count(distinct b.id) from {{schema}}.bookings b
      join {{schema}}.booking_rooms r on r.booking_id = b.id and r.status = 'booked'
      join {{schema}}.guests g on g.id = b.guest_id
      join {{schema}}.bills x on x.booking_id = b.id
      where b.source = 'online' and (select paid from {{schema}}.bill_state(x.id)) = 0
        and (g.phone = p_phone or exists (select 1 from {{schema}}.guest_phones p
          where p.booking_id = b.id and p.device_hash = p_device))) >= 2 then
    raise exception 'You already have two bookings that are not paid yet. Please call us for more rooms.'
      using errcode = 'P0001';
  end if;
  if (select count(distinct b.id) from {{schema}}.bookings b
      join {{schema}}.booking_rooms r on r.booking_id = b.id and r.status = 'booked'
      join {{schema}}.bills x on x.booking_id = b.id
      where b.source = 'online' and b.created_at > {{schema}}.clock() - interval '1 day'
        and (select paid from {{schema}}.bill_state(x.id)) = 0)
    >= (select greatest(4, ceil(count(*) / 3.0)) from {{schema}}.rooms where active) then
    raise exception 'Many people are booking right now. Please call us.' using errcode = 'P0001';
  end if;
  -- The same person on the same phone is one guest; everybody else is new until the front desk
  -- has looked.
  select g.id into v_guest from {{schema}}.guests g
  join {{schema}}.bookings b on b.guest_id = g.id and b.source = 'online'
  join {{schema}}.guest_phones p on p.booking_id = b.id and p.device_hash = p_device
  where g.phone = p_phone and lower(g.name) = lower(trim(p_name)) limit 1;
  if v_guest is null then
    insert into {{schema}}.guests (name, phone, messages_ok)
    values (left(trim(p_name), 120), p_phone, coalesce(p_messages, false)) returning id into v_guest;
  end if;
  v_number := {{schema}}.booking_number();
  insert into {{schema}}.bookings (id, number, guest_id, source, adults, children, note, hold_until, created_at)
  values (p_id, v_number, v_guest, 'online', p_adults, coalesce(p_children, 0),
    nullif(left(trim(p_note), 500), ''),
    case when v_wanted then {{schema}}.clock() + make_interval(hours => v_rules.online_hold_hours) end,
    {{schema}}.clock());
  perform {{schema}}.give_rooms(p_id, p_from, p_until, false,
    jsonb_build_array(jsonb_build_object('type', p_type)));
  insert into {{schema}}.guest_phones (booking_id, device_hash) values (p_id, p_device);
  if v_wanted and nullif(trim(p_reference), '') is not null then
    perform {{schema}}.deposit_sent(p_id, p_reference, p_currency);
  end if;
  return v_number;
end;
$$;

-- The bookings of this phone, with what the guest may know: no room number, nobody else.
create function {{schema}}.online_mine(p_device text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.bookings where hold_until < {{schema}}.clock()) then
    perform {{schema}}.lock_house();
    perform {{schema}}.release_holds();
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', k.id, 'number', k.number, 'name', k.guest_name, 'types', k.types, 'rooms', k.rooms,
        'from', k.from_date, 'until', k.until_date, 'day_use', k.day_use, 'status', k.status,
        'total_minor', k.total_minor, 'currency', b.currency,
        'paid_minor', b.paid_minor, 'to_check_minor', b.to_check_minor,
        'to_pay_minor', greatest(b.balance_minor + b.coming_minor, 0),
        'back_minor', case when k.status in ('cancelled', 'no_show') then greatest(-b.balance_minor, 0) else 0 end,
        'deposit_minor', {{schema}}.first_nights(k.id),
        'deposit_lrd', {{schema}}.in_lrd({{schema}}.first_nights(k.id)),
        'hold_until', k.hold_until,
        -- Also after the page was switched off: who waits still knows where to send it.
        'pay_to', case when k.hold_until is not null then r.online_pay_to end,
        'not_found', b.to_check_minor = 0 and exists (select 1 from {{schema}}.bill_payments p
          where p.bill_id = b.id and p.state = 'not_found'),
        'free_until', k.from_date - r.free_cancel_days,
        'free_now', {{schema}}.today() <= k.from_date - r.free_cancel_days)
      order by k.status in ('booked', 'in') desc, k.from_date, k.number)
    from {{schema}}.guest_phones p
    join {{schema}}.booking_list k on k.id = p.booking_id
    join {{schema}}.bill_list b on b.booking_id = k.id
    cross join {{schema}}.rules r
    where p.device_hash = p_device and k.until_date >= {{schema}}.today() - 30), '[]');
end;
$$;

-- The booking of this phone, or the sentence that it is not there. Tells nothing more.
create function {{schema}}.require_phone(p_device text, p_booking uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from {{schema}}.guest_phones
    where booking_id = p_booking and device_hash = p_device) then
    raise exception 'This booking is not on this phone.' using errcode = 'P0001';
  end if;
end;
$$;

create function {{schema}}.online_pay(p_device text, p_booking uuid, p_reference text, p_currency text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill uuid;
begin
  perform {{schema}}.require_phone(p_device, p_booking);
  perform {{schema}}.lock_house();
  perform {{schema}}.release_holds();
  if not exists (select 1 from {{schema}}.bookings b
    join {{schema}}.booking_rooms r on r.booking_id = b.id and r.status = 'booked'
    where b.id = p_booking and b.hold_until is not null) then
    raise exception 'This booking does not wait for a deposit.' using errcode = 'P0001';
  end if;
  select id into v_bill from {{schema}}.bills where booking_id = p_booking for update;
  if exists (select 1 from {{schema}}.bill_payments where bill_id = v_bill and state = 'to_check') then
    raise exception 'We are still looking for the money you sent.' using errcode = 'P0001';
  end if;
  -- A made-up number would hold the room for ever.
  if (select count(*) from {{schema}}.bill_payments where bill_id = v_bill and state = 'not_found') >= 3 then
    raise exception 'We could not find your money three times. Please call us.' using errcode = 'P0001';
  end if;
  perform {{schema}}.deposit_sent(p_booking, p_reference, p_currency);
end;
$$;

-- Free until some days before; later the deposit is kept (end_rooms and keep_deposit).
create function {{schema}}.online_cancel(p_device text, p_booking uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  perform {{schema}}.require_phone(p_device, p_booking);
  perform {{schema}}.lock_house();
  perform {{schema}}.release_holds();
  if exists (select 1 from {{schema}}.booking_rooms where booking_id = p_booking and status = 'in') then
    raise exception 'You are already here. Please ask at the front desk.' using errcode = 'P0001';
  end if;
  v_ids := array(select id from {{schema}}.booking_rooms where booking_id = p_booking and status = 'booked');
  if cardinality(v_ids) = 0 then
    raise exception 'This booking is over.' using errcode = 'P0001';
  end if;
  perform {{schema}}.end_rooms(v_ids, 'cancelled', 'Cancelled by the guest on the booking page');
end;
$$;

-- Opening the page does not use the link up, because WhatsApp opens it for a preview.
create function {{schema}}.online_link(p_link text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from {{schema}}.guest_links
    where link_hash = p_link and used_at is null and ends_at > {{schema}}.clock());
$$;

-- The guest pressed the button: from now on this phone has the booking, and only this one.
create function {{schema}}.online_open(p_link text, p_device text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_booking uuid;
begin
  update {{schema}}.guest_links set used_at = {{schema}}.clock()
  where link_hash = p_link and used_at is null and ends_at > {{schema}}.clock()
  returning booking_id into v_booking;
  if v_booking is null then
    raise exception 'This link was already used or is too old. Ask us for a new one.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.guest_phones where booking_id = v_booking and device_hash <> p_device;
  insert into {{schema}}.guest_phones (booking_id, device_hash) values (v_booking, p_device)
  on conflict do nothing;
end;
$$;

-- What is still open in a feature, in words for the Owner.
create or replace function {{schema}}.feature_open_work(p_id text)
returns text language sql stable security definer set search_path = '' as $$
  select case when p_id = 'booking_deposit' and n > 0 then
    case when n = 1 then 'One booking still waits' else n || ' bookings still wait' end
      || ' for the deposit. Finish that first.' end
  from (select count(*) as n from {{schema}}.bookings b where b.hold_until > {{schema}}.clock() and b.source = 'online'
    and exists (select 1 from {{schema}}.booking_rooms r where r.booking_id = b.id and r.status = 'booked')) x;
$$;

-- Who reads what -------------------------------------------------------------------------------------------

select {{schema}}.read_only(array['guest_phones', 'guest_links']);
-- Nobody reads the hashes: no policy, and no right to ask.
revoke select on {{schema}}.guest_phones, {{schema}}.guest_links from authenticated;

select {{schema}}.close_functions(
  array['save_online', 'make_guest_link', 'same_guest'],
  array['deposit_wanted', 'in_lrd', 'check_online_dates', 'first_nights', 'deposit_sent', 'require_phone',
    'feature_open_work', 'online_within_limit', 'online_welcome', 'online_rooms', 'online_book', 'online_mine',
    'online_pay', 'online_cancel', 'online_link', 'online_open']);
