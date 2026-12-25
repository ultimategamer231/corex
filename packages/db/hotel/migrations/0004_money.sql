-- Bills and payments (docs/hotel-plan.md, HOT-03 to HOT-08, HOT-16 and HOT-17).
--
-- Nothing here is ever edited or deleted. A mistake is taken back with a second line that
-- points to the first, and both stay. Bills are in the currency of the hotel; a payment in the
-- other one keeps its own amount, the rate and what it counts for.

-- Rate of the day ----------------------------------------------------------------------------------

create table {{schema}}.rates (
  id uuid primary key default gen_random_uuid(),
  -- Liberian dollars for one US dollar.
  lrd_per_usd numeric(10, 2) not null check (lrd_per_usd between 1 and 100000),
  set_at timestamptz not null default now(),
  set_by uuid
);
create index rates_set_idx on {{schema}}.rates (set_at desc);

-- What can be added to a bill with one press: laundry, breakfast, airport.
create table {{schema}}.extras (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  price_minor bigint not null check (price_minor between 0 and 100000000),
  active boolean not null default true
);
create unique index extras_name_idx on {{schema}}.extras (lower(trim(name))) where active;

-- Bills --------------------------------------------------------------------------------------------

create table {{schema}}.bills (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  booking_id uuid unique references {{schema}}.bookings (id),
  -- Not only stays have a bill: also a table in the restaurant, an event, a company's month.
  kind text not null default 'stay' check (kind in ('stay', 'order', 'event', 'company')),
  -- Whose bill it is when there is no booking: "Table 4".
  title text check (length(trim(title)) between 1 and 160),
  detail text check (length(trim(detail)) between 1 and 200),
  -- The invoice of a company for one month (0009_companies.sql).
  company_id uuid references {{schema}}.companies (id),
  month date check (extract(day from month) = 1),
  -- From then on nothing new goes on it, and the company has until this day to pay.
  sent_at timestamptz,
  sent_by uuid,
  due date,
  currency text not null check (currency in ('USD', 'LRD')),
  created_at timestamptz not null default now(),
  -- The guest left before everything was paid: who allowed it, why, and when it will be paid.
  left_open_at timestamptz,
  left_open_by uuid,
  left_open_reason text check (length(trim(left_open_reason)) between 1 and 300),
  pay_by date,
  check ((kind = 'stay') = (booking_id is not null) and (kind = 'stay') = (title is null)),
  unique (company_id, month),
  check ((kind = 'company') = (company_id is not null) and (kind = 'company') = (month is not null)),
  check ((sent_at is null) = (due is null) and (sent_at is null or kind = 'company')),
  check ((left_open_at is null) = (left_open_reason is null)
    and (left_open_at is null) = (pay_by is null))
);

create table {{schema}}.requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('refund', 'discount', 'cancel_line')),
  bill_id uuid not null references {{schema}}.bills (id),
  line_id uuid,
  -- In the currency of the bill.
  amount_minor bigint not null check (amount_minor > 0),
  -- How the money goes back.
  method text check (method in ('cash', 'mobile_money', 'bank')),
  currency text check (currency in ('USD', 'LRD')),
  reason text not null check (length(trim(reason)) between 1 and 300),
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'refused')),
  asked_at timestamptz not null default now(),
  asked_by uuid not null,
  decided_at timestamptz,
  decided_by uuid,
  decided_note text check (length(trim(decided_note)) between 1 and 300),
  check ((state = 'waiting') = (decided_at is null)),
  check ((kind = 'refund') = (method is not null and currency is not null)),
  check ((kind = 'cancel_line') = (line_id is not null)),
  -- Two people, also for somebody with two roles (HOT-07).
  constraint requests_two_people check (decided_by is distinct from asked_by)
);
create index requests_waiting_idx on {{schema}}.requests (asked_at) where state = 'waiting';
create index requests_bill_idx on {{schema}}.requests (bill_id);

create table {{schema}}.bill_lines (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references {{schema}}.bills (id),
  kind text not null check (kind in ('night', 'day_use', 'late', 'extra', 'kept', 'discount')),
  what text not null check (length(trim(what)) between 1 and 200),
  booking_room_id uuid references {{schema}}.booking_rooms (id),
  -- Whose stay it was, for a line on the invoice of a company.
  booking_id uuid references {{schema}}.bookings (id),
  night date,
  -- What belongs to an event in a hall (0010_halls.sql).
  event_id uuid,
  extra_id uuid references {{schema}}.extras (id),
  -- What the guest pays, with the tax inside. Discounts and lines taken back are below zero.
  amount_minor bigint not null,
  tax_percent numeric(5, 2) not null default 0,
  tax_minor bigint not null default 0,
  -- The hotel's day the line belongs to.
  day date not null,
  -- Who could allow a discount: 0 front desk, 1 Manager, 2 Owner (HOT-16).
  level int check (level between 0 and 2),
  request_id uuid references {{schema}}.requests (id),
  -- This line takes that one back.
  reverses_id uuid unique references {{schema}}.bill_lines (id),
  reason text check (length(trim(reason)) between 1 and 300),
  created_at timestamptz not null default now(),
  created_by uuid,
  check ((kind = 'night') = (night is not null)),
  check ((kind = 'discount') = (level is not null)),
  check (reverses_id is null or reason is not null)
);
create index bill_lines_bill_idx on {{schema}}.bill_lines (bill_id);
create index bill_lines_day_idx on {{schema}}.bill_lines (day);
create index bill_lines_booking_idx on {{schema}}.bill_lines (booking_id) where booking_id is not null;
-- A night is on the bill once, however often the counting runs, and one that was taken back
-- does not return by itself (HOT-03).
create unique index bill_lines_one_night on {{schema}}.bill_lines (booking_room_id, night)
  where kind = 'night' and reverses_id is null;

create table {{schema}}.bill_payments (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references {{schema}}.bills (id),
  receipt text not null unique,
  kind text not null check (kind in ('payment', 'refund', 'correction')),
  method text not null check (method in ('cash', 'mobile_money', 'bank')),
  -- What was handed over, in its own currency (HOT-04).
  currency text not null check (currency in ('USD', 'LRD')),
  amount_minor bigint not null check (amount_minor <> 0),
  -- Only when it is not the currency of the bill.
  lrd_per_usd numeric(10, 2),
  -- What it counts for on the bill.
  counts_minor bigint not null,
  reference text check (length(trim(reference)) between 1 and 60),
  -- The same without spaces, signs and small letters: works once in the whole hotel (HOT-06).
  reference_key text,
  state text not null default 'counted' check (state in ('counted', 'to_check', 'not_found')),
  checked_at timestamptz,
  checked_by uuid,
  day date not null,
  -- The day whose takings it belongs to: for mobile money, the day somebody found it.
  counted_day date,
  request_id uuid references {{schema}}.requests (id),
  -- One payment of a company for several invoices: the first row has the reference and the
  -- whole amount, and what happens to it happens to the others.
  part_of uuid references {{schema}}.bill_payments (id),
  whole_minor bigint check (whole_minor > amount_minor),
  reverses_id uuid unique references {{schema}}.bill_payments (id),
  reason text check (length(trim(reason)) between 1 and 300),
  taken_at timestamptz not null default now(),
  taken_by uuid,
  check (method = 'cash' or reference is not null or kind <> 'payment'),
  check (state = 'counted' or method <> 'cash'),
  check ((state = 'counted') = (counted_day is not null)),
  check ((kind = 'payment') = (amount_minor > 0))
);
create index bill_payments_bill_idx on {{schema}}.bill_payments (bill_id);
create index bill_payments_part_idx on {{schema}}.bill_payments (part_of) where part_of is not null;
create index bill_payments_day_idx on {{schema}}.bill_payments (counted_day);
create unique index bill_payments_reference on {{schema}}.bill_payments (reference_key)
  where reference_key is not null and state <> 'not_found';

-- Never deleted, never edited (HOT-05), whoever asks, also the server itself.
create function {{schema}}.never_deleted()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Nothing on a bill can be deleted. Take it back instead, and both lines stay.'
    using errcode = 'P0001';
end;
$$;
create trigger never_changes before update on {{schema}}.bill_lines
  for each row execute function {{schema}}.never_changes();
create trigger never_deleted before delete on {{schema}}.bill_lines
  for each row execute function {{schema}}.never_deleted();
create trigger never_deleted before delete on {{schema}}.bill_payments
  for each row execute function {{schema}}.never_deleted();
create trigger never_deleted before delete on {{schema}}.bills
  for each row execute function {{schema}}.never_deleted();
create trigger never_deleted before delete on {{schema}}.requests
  for each row execute function {{schema}}.never_deleted();
create trigger never_changes before update on {{schema}}.rates
  for each row execute function {{schema}}.never_changes();
create trigger never_deleted before delete on {{schema}}.rates
  for each row execute function {{schema}}.never_deleted();

-- A payment changes once: from "to check" to found or not found. A payment that was taken back
-- gives its reference free, so it can be written on the right bill.
create function {{schema}}.payment_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_same jsonb := to_jsonb(new) - array['state', 'counted_day', 'checked_at', 'checked_by', 'reference_key'];
begin
  if v_same is distinct from to_jsonb(old) - array['state', 'counted_day', 'checked_at', 'checked_by', 'reference_key']
    or new.state <> old.state and old.state <> 'to_check'
    or new.state = old.state and new.counted_day is distinct from old.counted_day
    or new.reference_key is distinct from old.reference_key and (new.reference_key is not null
      or not exists (select 1 from {{schema}}.bill_payments where reverses_id = old.id)) then
    raise exception 'A payment never changes. Take it back instead, and both lines stay.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger payment_guard before update on {{schema}}.bill_payments
  for each row execute function {{schema}}.payment_guard();

-- The day money belongs to. The next migration moves it on when that day is closed.
create function {{schema}}.book_day(p_day date)
returns date language sql volatile security definer set search_path = '' as $$
  select p_day;
$$;

-- Every booking has a bill from the start, also for its deposit.
create function {{schema}}.open_bill()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into {{schema}}.bills (number, booking_id, currency)
  values (new.number, new.id, coalesce((select base_currency from {{schema}}.settings), 'USD'));
  return new;
end;
$$;
create trigger open_bill after insert on {{schema}}.bookings
  for each row execute function {{schema}}.open_bill();

create function {{schema}}.bill_state(p_bill uuid)
returns table (charged bigint, discounts bigint, tax bigint, paid bigint, to_check bigint, balance bigint)
language sql stable security definer set search_path = '' as $$
  select l.charged, l.discounts, l.tax, p.paid, p.to_check, l.charged + l.discounts - p.paid
  from (
    select coalesce(sum(amount_minor) filter (where kind <> 'discount'), 0)::bigint as charged,
      coalesce(sum(amount_minor) filter (where kind = 'discount'), 0)::bigint as discounts,
      coalesce(sum(tax_minor), 0)::bigint as tax
    from {{schema}}.bill_lines where bill_id = p_bill) l,
  (
    select coalesce(sum(counts_minor) filter (where state = 'counted'), 0)::bigint as paid,
      coalesce(sum(counts_minor) filter (where state = 'to_check'), 0)::bigint as to_check
    from {{schema}}.bill_payments where bill_id = p_bill) p;
$$;

create function {{schema}}.lock_bill(p_bill uuid)
returns {{schema}}.bills language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill {{schema}}.bills;
begin
  select * into v_bill from {{schema}}.bills where id = p_bill for update;
  if v_bill.id is null then
    raise exception 'This bill is no longer there.' using errcode = 'P0001';
  end if;
  return v_bill;
end;
$$;

-- "US$39.50" for messages.
create function {{schema}}.money_text(p_minor bigint, p_currency text)
returns text language sql immutable set search_path = '' as $$
  select case p_currency when 'USD' then 'US$' else 'L$' end || to_char(p_minor / 100.0, 'FM999,999,999,990.00');
$$;

-- Whose bill something of a stay belongs on: the guest's. Companies come in 0009_companies.sql.
create function {{schema}}.stay_bill(p_booking uuid, p_kind text, p_day date, p_extra uuid default null)
returns uuid language sql volatile security definer set search_path = '' as $$
  select id from {{schema}}.bills where booking_id = p_booking;
$$;

-- The one way a line gets on a bill. The tax is inside the price, at the rate of now (HOT-17).
-- The day of a line that is not a night. Replaced in 0010: what belongs to an event in a hall
-- counts on the day of the event.
create function {{schema}}.line_day(p_bill uuid, p_kind text, p_event uuid)
returns date language sql stable security definer set search_path = '' as $$
  select {{schema}}.today();
$$;

create function {{schema}}.write_line(
  p_id uuid, p_bill uuid, p_kind text, p_what text, p_amount bigint, p_room uuid default null,
  p_night date default null, p_extra uuid default null, p_level int default null,
  p_request uuid default null, p_booking uuid default null, p_event uuid default null)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_percent numeric := case when p_kind in ('night', 'day_use', 'late')
      or p_kind = 'discount' and (select kind from {{schema}}.bills where id = p_bill) in ('stay', 'company')
    then (select tax_percent from {{schema}}.rules) else 0 end;
begin
  insert into {{schema}}.bill_lines (id, bill_id, kind, what, booking_room_id, booking_id, night, event_id, extra_id,
    amount_minor, tax_percent, tax_minor, day, level, request_id, created_at, created_by)
  values (coalesce(p_id, gen_random_uuid()), p_bill, p_kind, p_what, p_room,
    -- On the bill of the guest it is clear whose stay it is.
    case when (select booking_id from {{schema}}.bills where id = p_bill) is null then
      coalesce(p_booking, (select booking_id from {{schema}}.booking_rooms where id = p_room)) end,
    p_night, p_event, p_extra, p_amount,
    v_percent, round(p_amount * v_percent / (100 + v_percent)),
    {{schema}}.book_day(coalesce(p_night, {{schema}}.line_day(p_bill, p_kind, p_event))), p_level, p_request,
    {{schema}}.clock(), (select auth.uid()))
  on conflict do nothing;
end;
$$;

-- Nights by themselves (HOT-03) -----------------------------------------------------------------------

-- The first night belongs on the bill at check-in, every other one from the evening on: until
-- then the guest may still leave and pay for a late check-out only. Nothing is ever added
-- after the last night that was agreed.
create function {{schema}}.count_nights()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row record;
begin
  for v_row in
    select br.id, br.booking_id, n.night, n.price_minor, r.number
    from {{schema}}.booking_rooms br
    join {{schema}}.booking_nights n on n.booking_room_id = br.id
    join {{schema}}.rooms r on r.id = coalesce((select x.room_id from {{schema}}.room_nights x
      where x.booking_room_id = br.id and x.night = n.night), br.room_id)
    where br.status = 'in' and not br.day_use
      and (n.night = br.from_date or {{schema}}.clock()
        >= {{schema}}.at_time(n.night, (select late_until from {{schema}}.rules)))
      and not exists (select 1 from {{schema}}.bill_lines l
        where l.booking_room_id = br.id and l.night = n.night and l.kind = 'night')
    order by br.id, n.night
  loop
    perform {{schema}}.write_line(null, {{schema}}.stay_bill(v_row.booking_id, 'night', v_row.night), 'night',
      'Night in room ' || v_row.number, v_row.price_minor, v_row.id, v_row.night);
  end loop;
end;
$$;

-- As before, with the nights that belong on a bill by now.
create or replace function {{schema}}.catch_up()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if exists (select 1 from {{schema}}.bookings b join {{schema}}.booking_rooms br on br.booking_id = b.id
    where b.hold_until < {{schema}}.clock() and br.status = 'booked') then
    perform {{schema}}.lock_house();
    perform {{schema}}.release_holds();
  end if;
  perform {{schema}}.count_nights();
end;
$$;

-- A night that is on the bill cannot be taken out of the stay behind its back.
create function {{schema}}.night_is_charged()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.bill_lines l
    where l.booking_room_id = old.booking_room_id and l.night = old.night and l.kind = 'night'
      and not exists (select 1 from {{schema}}.bill_lines r where r.reverses_id = l.id)) then
    raise exception 'The night of % is already on the bill.', to_char(old.night, 'FMDy FMDD FMMonth')
      using errcode = 'P0001';
  end if;
  return old;
end;
$$;
create trigger night_is_charged before delete on {{schema}}.booking_nights
  for each row execute function {{schema}}.night_is_charged();

-- Cancelled late or never came: the deposit is kept, up to the first night. Without a deposit
-- nothing is asked for. Also runs when the money is found only afterwards.
create function {{schema}}.keep_deposit(p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_bill uuid;
  v_price bigint;
  v_state record;
begin
  select * into v_room from {{schema}}.booking_rooms where id = p_room;
  if v_room.status not in ('cancelled', 'no_show') or not v_room.late_cancel
    or exists (select 1 from {{schema}}.bill_lines where booking_room_id = p_room and kind = 'kept') then
    return;
  end if;
  select id into v_bill from {{schema}}.bills where booking_id = v_room.booking_id for update;
  select price_minor into v_price from {{schema}}.booking_nights
  where booking_room_id = p_room order by night limit 1;
  select * into v_state from {{schema}}.bill_state(v_bill);
  if v_state.balance < 0 then
    perform {{schema}}.write_line(null, v_bill, 'kept', case v_room.status
      when 'no_show' then 'Deposit kept, the guest did not come'
      else 'Deposit kept, cancelled late' end, least(-v_state.balance, v_price), p_room);
  end if;
end;
$$;

-- What checking in and cancelling mean for the bill, whichever function did it.
create function {{schema}}.room_money()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_bill uuid;
begin
  if new.status = old.status then
    return null;
  end if;
  select id into v_bill from {{schema}}.bills where booking_id = new.booking_id for update;
  if new.status = 'in' and new.day_use then
    perform {{schema}}.write_line(null, {{schema}}.stay_bill(new.booking_id, 'day_use', new.from_date), 'day_use', 'Day use of room '
      || (select number from {{schema}}.rooms where id = new.room_id),
      (select price_minor from {{schema}}.booking_nights where booking_room_id = new.id order by night limit 1),
      new.id);
  elsif new.status = 'in' then
    perform {{schema}}.count_nights();
  else
    perform {{schema}}.keep_deposit(new.id);
  end if;
  return null;
end;
$$;
create trigger room_money after update on {{schema}}.booking_rooms
  for each row execute function {{schema}}.room_money();

-- Payments ---------------------------------------------------------------------------------------------

create function {{schema}}.current_rate()
returns numeric language sql stable security definer set search_path = '' as $$
  select lrd_per_usd from {{schema}}.rates order by set_at desc, id limit 1;
$$;

create function {{schema}}.set_rate(p_rate numeric)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  insert into {{schema}}.rates (lrd_per_usd, set_at, set_by)
  values (p_rate, {{schema}}.clock(), (select auth.uid()));
end;
$$;

-- What an amount in one currency counts for in the other, by the rate of now.
create function {{schema}}.counts_for(
  p_amount bigint, p_from text, p_to text, p_rate numeric default null)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  v_rate numeric := coalesce(p_rate, {{schema}}.current_rate());
begin
  if p_from = p_to then
    return p_amount;
  end if;
  if v_rate is null then
    raise exception 'The Manager sets the rate of the day first.' using errcode = 'P0001';
  end if;
  return case when p_from = 'LRD' then round(p_amount / v_rate) else round(p_amount * v_rate) end;
end;
$$;

create function {{schema}}.reference_key(p_reference text)
returns text language sql immutable set search_path = '' as $$
  select nullif(upper(regexp_replace(p_reference, '[^A-Za-z0-9]', '', 'g')), '');
$$;

create function {{schema}}.next_receipt()
returns text language sql volatile security definer set search_path = '' as $$
  select 'R-' || (1000 + {{schema}}.next_number('receipt'));
$$;

-- After money was found or taken: the rooms no longer wait for a deposit.
create function {{schema}}.deposit_came(p_bill uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update {{schema}}.bookings set hold_until = null
  where hold_until is not null and id = (select booking_id from {{schema}}.bills where id = p_bill);
$$;

-- Money from a guest. Cash counts at once. Mobile money and bank count when somebody has seen
-- it in the account (HOT-06). The caller checked who asks. A receipt that was written without
-- internet brings its own number and the rate that is printed on it (HOT-21).
create function {{schema}}.write_payment(
  p_id uuid, p_bill uuid, p_method text, p_currency text, p_amount bigint, p_reference text,
  p_seen boolean, p_receipt text default null, p_rate numeric default null,
  -- What it counts for at most: nobody pays L$3,231.90, so a few cents too much stay out.
  p_most bigint default null,
  -- The rest of a payment that another row has the reference of.
  p_part_of uuid default null, p_whole bigint default null)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill {{schema}}.bills;
  v_key text := {{schema}}.reference_key(p_reference);
  v_seen boolean := p_method = 'cash' or coalesce(p_seen, false);
  v_receipt text;
  v_old text;
  v_day date;
begin
  v_bill := {{schema}}.lock_bill(p_bill);
  select receipt into v_receipt from {{schema}}.bill_payments where id = p_id;
  if found then
    return v_receipt;
  end if;
  if coalesce(p_amount, 0) not between 1 and 10000000000 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  if p_part_of is not null then
    v_key := null;
  elsif p_method <> 'cash' and length(coalesce(v_key, '')) < 4 then
    raise exception '%', case p_method when 'bank' then 'Enter the number of the transfer.' else 'Enter the number in the money message.' end
      using errcode = 'P0001';
  end if;
  select receipt into v_old from {{schema}}.bill_payments
  where reference_key = v_key and state <> 'not_found' and p_method <> 'cash';
  if v_old is not null then
    raise exception 'This number was already used, for receipt %.', v_old using errcode = 'P0001';
  end if;
  v_receipt := coalesce(p_receipt, {{schema}}.next_receipt());
  v_day := {{schema}}.book_day({{schema}}.today());
  insert into {{schema}}.bill_payments (id, bill_id, receipt, kind, method, currency, amount_minor, lrd_per_usd,
    counts_minor, reference, reference_key, state, checked_at, checked_by, day, counted_day, taken_at, taken_by,
    part_of, whole_minor)
  values (coalesce(p_id, gen_random_uuid()), p_bill, v_receipt, 'payment', p_method, p_currency, p_amount,
    case when p_currency <> v_bill.currency then coalesce(p_rate, {{schema}}.current_rate()) end,
    least({{schema}}.counts_for(p_amount, p_currency, v_bill.currency, p_rate), p_most),
    case when p_method <> 'cash' then trim(p_reference) end,
    case when p_method <> 'cash' then v_key end,
    case when v_seen then 'counted' else 'to_check' end,
    case when v_seen and p_method <> 'cash' then {{schema}}.clock() end,
    case when v_seen and p_method <> 'cash' then (select auth.uid()) end,
    v_day, case when v_seen then v_day end, {{schema}}.clock(), (select auth.uid()), p_part_of, p_whole);
  if v_seen then
    perform {{schema}}.deposit_came(p_bill);
  end if;
  return v_receipt;
exception when unique_violation then
  raise exception 'This number was already used for another payment.' using errcode = 'P0001';
end;
$$;

create function {{schema}}.take_payment(
  p_id uuid, p_bill uuid, p_method text, p_currency text, p_amount bigint, p_reference text,
  p_seen boolean)
returns text language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return {{schema}}.write_payment(p_id, p_bill, p_method, p_currency, p_amount, p_reference, p_seen);
end;
$$;

-- The bills a payment is for: one, or several invoices of a company, always in the same order.
create function {{schema}}.lock_bills_of(p_whole uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill uuid;
begin
  for v_bill in
    select distinct bill_id from {{schema}}.bill_payments where id = p_whole or part_of = p_whole order by bill_id
  loop
    perform {{schema}}.lock_bill(v_bill);
  end loop;
  if v_bill is null then
    raise exception 'This payment is no longer there.' using errcode = 'P0001';
  end if;
end;
$$;

-- Somebody looked in the account: the money is there, or it is not.
create function {{schema}}.check_payment(p_id uuid, p_found boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill uuid;
  v_whole uuid;
begin
  perform {{schema}}.require_desk();
  select bill_id, coalesce(part_of, id) into v_bill, v_whole from {{schema}}.bill_payments where id = p_id;
  perform {{schema}}.lock_bills_of(v_whole);
  update {{schema}}.bill_payments
  set state = case when p_found then 'counted' else 'not_found' end,
    counted_day = case when p_found then {{schema}}.book_day({{schema}}.today()) end,
    checked_at = {{schema}}.clock(), checked_by = (select auth.uid())
  where (id = v_whole or part_of = v_whole) and state = 'to_check';
  if not found then
    raise exception 'Somebody has already checked this payment.' using errcode = 'P0001';
  end if;
  if p_found then
    perform {{schema}}.deposit_came(v_bill);
    -- The guest had cancelled late before anybody looked.
    perform {{schema}}.keep_deposit(r.id) from {{schema}}.booking_rooms r
    where r.booking_id = (select booking_id from {{schema}}.bills where id = v_bill)
      and r.status in ('cancelled', 'no_show');
  else
    -- The guest gets time to send it properly.
    update {{schema}}.bookings
    set hold_until = greatest(hold_until, {{schema}}.clock() + interval '12 hours')
    where hold_until is not null and id = (select booking_id from {{schema}}.bills where id = v_bill);
  end if;
end;
$$;

-- Written down wrong: a second line takes the payment back. Never by the person who took it.
create function {{schema}}.correct_payment(p_id uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pay {{schema}}.bill_payments;
  v_state record;
  v_day date := {{schema}}.book_day({{schema}}.today());
begin
  perform {{schema}}.require_office();
  select * into v_pay from {{schema}}.bill_payments where id = p_id;
  if v_pay.id is null or v_pay.kind <> 'payment' or v_pay.state <> 'counted' then
    raise exception 'Only a payment that counts can be taken back.' using errcode = 'P0001';
  end if;
  perform {{schema}}.lock_bills_of(coalesce(v_pay.part_of, p_id));
  if v_pay.taken_by is not distinct from (select auth.uid()) then
    raise exception 'You took this payment yourself, so somebody else has to take it back.'
      using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.bill_payments where reverses_id = p_id) then
    raise exception 'This payment was already taken back.' using errcode = 'P0001';
  end if;
  -- A payment for several invoices was one payment, so all of it is taken back.
  for v_pay in
    select * from {{schema}}.bill_payments
    where id = coalesce(v_pay.part_of, p_id) or part_of = coalesce(v_pay.part_of, p_id) order by receipt
  loop
    select * into v_state from {{schema}}.bill_state(v_pay.bill_id);
    if v_state.paid < v_pay.counts_minor then
      raise exception 'Part of this money was already given back to the guest.' using errcode = 'P0001';
    end if;
    insert into {{schema}}.bill_payments (bill_id, receipt, kind, method, currency, amount_minor, lrd_per_usd,
      counts_minor, reference, day, counted_day, reverses_id, reason, taken_at, taken_by)
    values (v_pay.bill_id, {{schema}}.next_receipt(), 'correction', v_pay.method, v_pay.currency,
      -v_pay.amount_minor, v_pay.lrd_per_usd, -v_pay.counts_minor, v_pay.reference,
      v_day, v_day, v_pay.id, trim(p_reason), {{schema}}.clock(), (select auth.uid()));
    update {{schema}}.bill_payments set reference_key = null where id = v_pay.id and reference_key is not null;
  end loop;
end;
$$;

-- Extras -----------------------------------------------------------------------------------------------

create function {{schema}}.save_extra(p_id uuid, p_name text, p_price bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  insert into {{schema}}.extras (id, name, price_minor) values (coalesce(p_id, gen_random_uuid()), trim(p_name), p_price)
  on conflict (id) do update set name = excluded.name, price_minor = excluded.price_minor;
exception when unique_violation then
  raise exception '% is already on the list.', trim(p_name) using errcode = 'P0001';
end;
$$;

create function {{schema}}.remove_extra(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  update {{schema}}.extras set active = false where id = p_id;
end;
$$;

-- Something from the list at its price, or something else at an amount of its own.
create function {{schema}}.add_extra(
  p_id uuid, p_bill uuid, p_extra uuid, p_count int, p_what text, p_amount bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill {{schema}}.bills;
  v_extra {{schema}}.extras;
  v_what text;
  v_amount bigint;
begin
  perform {{schema}}.require_desk();
  v_bill := {{schema}}.lock_bill(p_bill);
  if v_bill.kind = 'company' then
    perform {{schema}}.require_office();
    if v_bill.sent_at is not null then
      raise exception 'This invoice was already sent. Add it to the next one.' using errcode = 'P0001';
    end if;
  elsif not {{schema}}.is_office() and not exists (select 1 from {{schema}}.booking_rooms
    where booking_id = v_bill.booking_id and status in ('booked', 'in')) then
    raise exception 'This stay is over. Only the Manager or the Owner can add to its bill.'
      using errcode = 'P0001';
  end if;
  if coalesce(p_count, 1) not between 1 and 999 then
    raise exception 'Enter how many.' using errcode = 'P0001';
  end if;
  if p_extra is not null then
    select * into v_extra from {{schema}}.extras where id = p_extra and active;
    if v_extra.id is null then
      raise exception 'This is no longer on the list.' using errcode = 'P0001';
    end if;
    v_what := v_extra.name;
    v_amount := v_extra.price_minor;
  else
    v_what := nullif(trim(p_what), '');
    v_amount := p_amount;
  end if;
  if v_what is null or coalesce(v_amount, 0) not between 1 and 100000000 then
    raise exception 'Write down what it is and the amount.' using errcode = 'P0001';
  end if;
  -- What the company of the guest pays goes on its invoice.
  perform {{schema}}.write_line(p_id, case when v_bill.booking_id is null then p_bill
      else {{schema}}.stay_bill(v_bill.booking_id, 'extra', {{schema}}.today(), p_extra) end, 'extra',
    case when coalesce(p_count, 1) > 1 then p_count || ' x ' else '' end || v_what,
    v_amount * coalesce(p_count, 1), null, null, p_extra, null, null, v_bill.booking_id);
end;
$$;

-- Discounts, lines taken back and refunds (HOT-07, HOT-16) -------------------------------------------------

create function {{schema}}.my_level()
returns int language sql stable security definer set search_path = '' as $$
  select case when {{schema}}.has_role(array['admin']) then 2 when {{schema}}.has_role(array['manager']) then 1
    else 0 end;
$$;

-- All discounts of a bill together stay inside the limits, so three small ones cannot pass as
-- one large one, and neither can a charge that is added first and taken back afterwards.
-- Null: fine. Otherwise the level that is over its limit.
create function {{schema}}.over_limit(p_bill uuid)
returns int language sql stable security definer set search_path = '' as $$
  select case
    when -s.front * 100 > s.charged * r.front_discount_percent then 0
    when -(s.front + s.manager) * 100 > s.charged * r.manager_discount_percent then 1
    when -s.discounts > s.charged then 2 end
  from {{schema}}.rules r, (
    select coalesce(sum(amount_minor) filter (where kind <> 'discount'), 0) as charged,
      coalesce(sum(amount_minor) filter (where kind = 'discount'), 0) as discounts,
      coalesce(sum(amount_minor) filter (where level = 0), 0) as front,
      coalesce(sum(amount_minor) filter (where level = 1), 0) as manager
    from {{schema}}.bill_lines where bill_id = p_bill) s;
$$;

-- Gives the discount when it is inside the limit of this person, otherwise asks for it.
create function {{schema}}.give_discount(p_id uuid, p_bill uuid, p_amount bigint, p_reason text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_state record;
begin
  perform {{schema}}.require_desk();
  if ({{schema}}.lock_bill(p_bill)).kind = 'company' then
    -- A few percent of a whole month is no small discount.
    perform {{schema}}.require_office();
  end if;
  if exists (select 1 from {{schema}}.bill_lines where id = p_id) then
    return 'given';
  end if;
  if exists (select 1 from {{schema}}.requests where id = p_id) then
    return 'asked';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  select * into v_state from {{schema}}.bill_state(p_bill);
  if coalesce(p_amount, 0) < 1 or p_amount > v_state.charged + v_state.discounts then
    raise exception 'A discount is never more than what is on the bill, %.',
      {{schema}}.money_text(v_state.charged + v_state.discounts, (select currency from {{schema}}.bills where id = p_bill))
      using errcode = 'P0001';
  end if;
  begin
    perform {{schema}}.write_line(p_id, p_bill, 'discount', trim(p_reason), -p_amount, null, null, null,
      {{schema}}.my_level());
    if {{schema}}.over_limit(p_bill) is not null then
      raise exception using errcode = 'P0002';
    end if;
    return 'given';
  exception when sqlstate 'P0002' then
    -- The line above is undone; somebody with a higher limit decides.
    insert into {{schema}}.requests (id, kind, bill_id, amount_minor, reason, asked_at, asked_by)
    values (coalesce(p_id, gen_random_uuid()), 'discount', p_bill, p_amount, trim(p_reason),
      {{schema}}.clock(), (select auth.uid()));
    return 'asked';
  end;
end;
$$;

-- The second line that takes the first one back.
create function {{schema}}.reverse_line(p_line uuid, p_reason text, p_request uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_line {{schema}}.bill_lines;
begin
  select * into v_line from {{schema}}.bill_lines where id = p_line;
  insert into {{schema}}.bill_lines (bill_id, kind, what, booking_room_id, booking_id, night, event_id, extra_id, amount_minor,
    tax_percent, tax_minor, day, level, request_id, reverses_id, reason, created_at, created_by)
  values (v_line.bill_id, v_line.kind, v_line.what, v_line.booking_room_id, v_line.booking_id, v_line.night, v_line.event_id, v_line.extra_id,
    -v_line.amount_minor, v_line.tax_percent, -v_line.tax_minor, {{schema}}.book_day(greatest(v_line.day, {{schema}}.today())),
    v_line.level, p_request, p_line, trim(p_reason), {{schema}}.clock(), (select auth.uid()));
  if {{schema}}.over_limit(v_line.bill_id) is not null then
    raise exception 'The discount on this bill would be too large then. Take the discount back first.'
      using errcode = 'P0001';
  end if;
exception when unique_violation then
  raise exception 'This line was already taken back.' using errcode = 'P0001';
end;
$$;

-- Alone: a discount, an extra you added yourself today, and everything for the Owner. For the
-- rest two people are needed, because it is money off the bill.
create function {{schema}}.cancel_line(p_id uuid, p_line uuid, p_reason text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_line {{schema}}.bill_lines;
begin
  perform {{schema}}.require_desk();
  select * into v_line from {{schema}}.bill_lines where id = p_line;
  if v_line.id is null or v_line.reverses_id is not null then
    raise exception 'This line cannot be taken back.' using errcode = 'P0001';
  end if;
  perform {{schema}}.lock_bill(v_line.bill_id);
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.bill_lines where reverses_id = p_line) then
    raise exception 'This line was already taken back.' using errcode = 'P0001';
  end if;
  if v_line.kind = 'discount' or {{schema}}.my_level() = 2
    or v_line.kind = 'extra' and v_line.created_by = (select auth.uid()) and {{schema}}.day_of(v_line.created_at) = {{schema}}.today() then
    perform {{schema}}.reverse_line(p_line, p_reason, null);
    return 'done';
  end if;
  if exists (select 1 from {{schema}}.requests where line_id = p_line and state = 'waiting') then
    raise exception 'Somebody has already asked for this.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.requests (id, kind, bill_id, line_id, amount_minor, reason, asked_at, asked_by)
  values (coalesce(p_id, gen_random_uuid()), 'cancel_line', v_line.bill_id, p_line, v_line.amount_minor,
    trim(p_reason), {{schema}}.clock(), (select auth.uid()));
  return 'asked';
end;
$$;

-- What can still be given back: what was paid, less what others have already asked for.
create function {{schema}}.refundable(p_bill uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select (select paid from {{schema}}.bill_state(p_bill))
    - coalesce((select sum(amount_minor) from {{schema}}.requests
      where bill_id = p_bill and kind = 'refund' and state = 'waiting'), 0)::bigint;
$$;

create function {{schema}}.ask_refund(
  p_id uuid, p_bill uuid, p_amount bigint, p_method text, p_currency text, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill {{schema}}.bills;
begin
  perform {{schema}}.require_desk();
  v_bill := {{schema}}.lock_bill(p_bill);
  if exists (select 1 from {{schema}}.requests where id = p_id) then
    return;
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  if coalesce(p_amount, 0) < 1 or p_amount > {{schema}}.refundable(p_bill) then
    raise exception 'You can give back % at most: what the guest has paid.',
      {{schema}}.money_text(greatest({{schema}}.refundable(p_bill), 0), v_bill.currency) using errcode = 'P0001';
  end if;
  insert into {{schema}}.requests (id, kind, bill_id, amount_minor, method, currency, reason, asked_at, asked_by)
  values (coalesce(p_id, gen_random_uuid()), 'refund', p_bill, p_amount, p_method, p_currency, trim(p_reason),
    {{schema}}.clock(), (select auth.uid()));
end;
$$;

-- The second person. Returns the receipt of a refund.
create function {{schema}}.decide_request(p_id uuid, p_approve boolean, p_note text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_req {{schema}}.requests;
  v_bill {{schema}}.bills;
  v_state record;
  v_receipt text;
  v_day date := {{schema}}.book_day({{schema}}.today());
begin
  perform {{schema}}.require_office();
  select * into v_req from {{schema}}.requests where id = p_id;
  v_bill := {{schema}}.lock_bill(v_req.bill_id);
  select * into v_req from {{schema}}.requests where id = p_id for update;
  if v_req.state <> 'waiting' then
    raise exception 'Somebody has already decided this.' using errcode = 'P0001';
  end if;
  if v_req.asked_by = (select auth.uid()) then
    raise exception 'You asked for this yourself, so somebody else has to decide.' using errcode = 'P0001';
  end if;
  if not p_approve and nullif(trim(p_note), '') is null then
    raise exception 'Write down why not.' using errcode = 'P0001';
  end if;
  update {{schema}}.requests
  set state = case when p_approve then 'approved' else 'refused' end, decided_at = {{schema}}.clock(),
    decided_by = (select auth.uid()), decided_note = nullif(trim(p_note), '')
  where id = p_id;
  if not p_approve then
    return null;
  end if;
  if v_req.kind = 'discount' then
    perform {{schema}}.write_line(null, v_req.bill_id, 'discount', v_req.reason, -v_req.amount_minor, null, null,
      null, {{schema}}.my_level(), p_id);
    if {{schema}}.over_limit(v_req.bill_id) is not null then
      raise exception '%', case when {{schema}}.my_level() = 1
        then 'This is more than a Manager can allow. Only the Owner can decide.'
        else 'The discount is more than what is on the bill.' end using errcode = 'P0001';
    end if;
    return null;
  elsif v_req.kind = 'cancel_line' then
    perform {{schema}}.reverse_line(v_req.line_id, v_req.reason, p_id);
    return null;
  end if;
  select * into v_state from {{schema}}.bill_state(v_req.bill_id);
  if v_req.amount_minor > v_state.paid then
    raise exception 'This is more than what the guest has paid.' using errcode = 'P0001';
  end if;
  v_receipt := {{schema}}.next_receipt();
  insert into {{schema}}.bill_payments (bill_id, receipt, kind, method, currency, amount_minor, lrd_per_usd,
    counts_minor, day, counted_day, request_id, reason, taken_at, taken_by)
  values (v_req.bill_id, v_receipt, 'refund', v_req.method, v_req.currency,
    -{{schema}}.counts_for(v_req.amount_minor, v_bill.currency, v_req.currency),
    case when v_req.currency <> v_bill.currency then {{schema}}.current_rate() end,
    -v_req.amount_minor, v_day, v_day, p_id, v_req.reason, {{schema}}.clock(),
    v_req.asked_by);
  return v_receipt;
end;
$$;

-- Leaving (HOT-08) ------------------------------------------------------------------------------------------

-- What staying longer costs now. The front desk sees it and decides; nothing is charged in silence.
create function {{schema}}.late_fee(p_id uuid)
returns table (amount_minor bigint, what text) language plpgsql stable security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_rules {{schema}}.rules;
  v_now timestamptz := {{schema}}.clock();
  v_today date := {{schema}}.today();
  v_price bigint;
  v_nights int;
  v_percent int;
  v_paid bigint;
begin
  perform {{schema}}.require_desk();
  select * into v_room from {{schema}}.booking_rooms where id = p_id and status = 'in';
  if v_room.id is null then
    return;
  end if;
  select * into v_rules from {{schema}}.rules;
  select n.price_minor into v_price from {{schema}}.booking_nights n
  where n.booking_room_id = p_id and n.night <= greatest(v_today, v_room.from_date) order by n.night desc limit 1;
  select coalesce(sum(l.amount_minor), 0) into v_paid from {{schema}}.bill_lines l
  where l.booking_room_id = p_id and l.kind = 'late';
  if v_room.day_use then
    if v_now > v_room.leave_by then
      amount_minor := greatest(0, {{schema}}.price_for(
        (select company_id from {{schema}}.bookings where id = v_room.booking_id), v_room.type_id, v_room.from_date) - v_price - v_paid);
      what := 'Stayed longer than day use';
    end if;
  elsif v_room.from_date < v_today or v_room.until_date <= v_today then
    v_nights := greatest(0, v_today - v_room.until_date);
    v_percent := case
      when v_now <= {{schema}}.at_time(v_today, v_rules.check_out_until) then 0
      when v_now < {{schema}}.at_time(v_today, v_rules.late_until) then v_rules.late_percent
      -- From the evening on, a night that was agreed is on the bill itself.
      when v_room.until_date > v_today then 0
      else 100 end;
    amount_minor := greatest(0, v_price * v_nights + round(v_price * v_percent / 100.0) - v_paid);
    what := case when v_nights > 0 then 'Stayed ' || v_nights || case v_nights when 1 then ' night' else ' nights' end
        || ' longer' else 'Late check-out' end || ', until '
      || to_char({{schema}}.local_time(v_now), 'HH24:MI');
  end if;
  if amount_minor > 0 then
    return next;
  end if;
end;
$$;

-- Agreed before noon: the guest pays for a late check-out and is not reminded before then.
create function {{schema}}.allow_late(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_room {{schema}}.booking_rooms;
  v_rules {{schema}}.rules;
  v_price bigint;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  select * into v_rules from {{schema}}.rules;
  select * into v_room from {{schema}}.booking_rooms where id = p_id and status = 'in' for update;
  if v_room.id is null or v_room.day_use or v_room.until_date <> {{schema}}.today()
    or {{schema}}.clock() >= {{schema}}.at_time(v_room.until_date, v_rules.late_until) then
    raise exception 'A late check-out is for a guest who leaves today, before %.', to_char(v_rules.late_until, 'HH24:MI')
      using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.bill_lines l where l.booking_room_id = p_id and l.kind = 'late'
    and l.reverses_id is null and not exists (select 1 from {{schema}}.bill_lines r where r.reverses_id = l.id)) then
    raise exception 'The late check-out is already on the bill.' using errcode = 'P0001';
  end if;
  select price_minor into v_price from {{schema}}.booking_nights
  where booking_room_id = p_id order by night desc limit 1;
  perform {{schema}}.write_line(null, {{schema}}.stay_bill(v_room.booking_id, 'late', {{schema}}.today()), 'late',
    'Late check-out, until ' || to_char(v_rules.late_until, 'HH24:MI'),
    round(v_price * v_rules.late_percent / 100.0)::bigint, p_id);
  update {{schema}}.booking_rooms
  set leave_by = {{schema}}.at_time(until_date, v_rules.late_until) where id = p_id;
end;
$$;

-- What late_fee() says, on the bill. The guest pays it before leaving.
create function {{schema}}.charge_late(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill uuid;
  v_late record;
begin
  perform {{schema}}.require_desk();
  select b.id into v_bill from {{schema}}.bills b
  join {{schema}}.booking_rooms r on r.booking_id = b.booking_id where r.id = p_id;
  perform {{schema}}.lock_bill(v_bill);
  perform {{schema}}.count_nights();
  select * into v_late from {{schema}}.late_fee(p_id);
  if v_late.amount_minor > 0 then
    perform {{schema}}.write_line(null, {{schema}}.stay_bill(
      (select booking_id from {{schema}}.bills where id = v_bill), 'late', {{schema}}.today()), 'late', v_late.what, v_late.amount_minor, p_id);
  end if;
end;
$$;

alter table {{schema}}.booking_rooms
  -- Stayed longer without paying for it, and why.
  add column late_free_reason text check (length(trim(late_free_reason)) between 1 and 300);

drop function {{schema}}.check_out(uuid);
-- Nobody leaves with an open bill unless the Manager or the Owner writes down why and when it
-- will be paid. A booking of several rooms has one bill: it is looked at when the last room
-- leaves.
create function {{schema}}.check_out(
  p_id uuid, p_late_reason text, p_open_reason text, p_pay_by date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_booking uuid;
  v_bill {{schema}}.bills;
  v_state record;
  v_late record;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  select booking_id into v_booking from {{schema}}.booking_rooms where id = p_id;
  select * into v_bill from {{schema}}.bills where booking_id = v_booking for update;
  perform {{schema}}.count_nights();
  select * into v_late from {{schema}}.late_fee(p_id);
  if v_late.amount_minor > 0 then
    if nullif(trim(p_late_reason), '') is null then
      raise exception '%: add % to the bill, or write down why it is free.', v_late.what,
        {{schema}}.money_text(v_late.amount_minor, v_bill.currency) using errcode = 'P0001';
    end if;
    update {{schema}}.booking_rooms set late_free_reason = trim(p_late_reason) where id = p_id;
  end if;
  perform {{schema}}.let_out(p_id);
  if exists (select 1 from {{schema}}.booking_rooms
    where booking_id = v_booking and status in ('booked', 'in')) then
    return;
  end if;
  select * into v_state from {{schema}}.bill_state(v_bill.id);
  if v_state.balance <= 0 then
    return;
  end if;
  if nullif(trim(p_open_reason), '') is null or p_pay_by is null then
    raise exception '% is not paid. Take the payment first, or the Manager or the Owner writes down why.',
      {{schema}}.money_text(v_state.balance, v_bill.currency) using errcode = 'P0001';
  end if;
  perform {{schema}}.require_office();
  if p_pay_by < {{schema}}.today() then
    raise exception 'Choose the day the guest will pay, today or later.' using errcode = 'P0001';
  end if;
  update {{schema}}.bills
  set left_open_at = {{schema}}.clock(), left_open_by = (select auth.uid()),
    left_open_reason = trim(p_open_reason), pay_by = p_pay_by
  where id = v_bill.id;
end;
$$;

-- As in 0002: rooms wait as long as a payment for them is still being checked.
create or replace function {{schema}}.release_holds()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  select array_agg(br.id) into v_ids
  from {{schema}}.bookings b join {{schema}}.booking_rooms br on br.booking_id = b.id
  where b.hold_until < {{schema}}.clock() and br.status = 'booked'
    and not exists (select 1 from {{schema}}.bills x join {{schema}}.bill_payments p on p.bill_id = x.id
      where x.booking_id = b.id and p.state = 'to_check');
  if v_ids is null then
    return;
  end if;
  delete from {{schema}}.room_nights where booking_room_id = any (v_ids);
  update {{schema}}.booking_rooms
  set status = 'cancelled', ended_at = {{schema}}.clock(), reason = 'The deposit did not come in time'
  where id = any (v_ids);
end;
$$;

-- One row for each bill, as the lists show it ----------------------------------------------------------------

create view {{schema}}.bill_list with (security_invoker = true) as
select b.id, b.number, b.kind, b.detail, b.currency, b.booking_id, k.guest_id,
  coalesce(k.guest_name, b.title) as guest_name, k.guest_phone, k.room_numbers,
  k.from_date, k.until_date, coalesce(k.status, 'other') as status, l.charged_minor, l.discount_minor, l.tax_minor, p.paid_minor, p.to_check_minor,
  l.charged_minor + l.discount_minor - p.paid_minor as balance_minor,
  -- What nobody has paid or sent yet.
  l.charged_minor + l.discount_minor - p.paid_minor - p.to_check_minor as open_minor,
  b.left_open_at, b.left_open_by, b.left_open_reason, b.pay_by,
  b.company_id, b.month, b.sent_at, b.sent_by, b.due, k.company_name,
  -- Nights that are agreed and not on the bill yet. What the company pays is on no bill of the guest.
  (select coalesce(sum(n.price_minor), 0)::bigint from {{schema}}.booking_nights n
    join {{schema}}.booking_rooms r on r.id = n.booking_room_id
    where not coalesce((select c.pays_room from {{schema}}.companies c where c.id = k.company_id), false)
      and r.booking_id = b.booking_id and r.status in ('booked', 'in') and not exists (
      select 1 from {{schema}}.bill_lines x where x.booking_room_id = r.id
        and (x.night = n.night or x.kind = 'day_use'))) as coming_minor
from {{schema}}.bills b
left join {{schema}}.booking_list k on k.id = b.booking_id
join lateral (
  select coalesce(sum(amount_minor) filter (where kind <> 'discount'), 0)::bigint as charged_minor,
    coalesce(sum(amount_minor) filter (where kind = 'discount'), 0)::bigint as discount_minor,
    coalesce(sum(x.tax_minor), 0)::bigint as tax_minor
  from {{schema}}.bill_lines x where x.bill_id = b.id) l on true
join lateral (
  select coalesce(sum(counts_minor) filter (where state = 'counted'), 0)::bigint as paid_minor,
    coalesce(sum(counts_minor) filter (where state = 'to_check'), 0)::bigint as to_check_minor
  from {{schema}}.bill_payments x where x.bill_id = b.id) p on true;
revoke all on {{schema}}.bill_list from anon, authenticated;
grant select on {{schema}}.bill_list to authenticated;

-- Who reads what ------------------------------------------------------------------------------------------------

select {{schema}}.private_read_only(array['bills']);
select {{schema}}.read_only(array['rates', 'extras', 'requests', 'bill_lines', 'bill_payments']);
create policy rates_read on {{schema}}.rates for select to authenticated using ((select {{schema}}.is_desk()));
create policy extras_read on {{schema}}.extras for select to authenticated using ((select {{schema}}.is_desk()));
create policy bills_read on {{schema}}.bills for select to authenticated using ((select {{schema}}.is_desk()));
create policy requests_read on {{schema}}.requests for select to authenticated using ((select {{schema}}.is_desk()));
create policy bill_lines_read on {{schema}}.bill_lines for select to authenticated using ((select {{schema}}.is_desk()));
create policy bill_payments_read on {{schema}}.bill_payments
  for select to authenticated using ((select {{schema}}.is_desk()));
revoke insert, update, delete, truncate on {{schema}}.bills, {{schema}}.bill_lines, {{schema}}.bill_payments,
  {{schema}}.requests, {{schema}}.rates from service_role;

select {{schema}}.close_functions(
  array['catch_up', 'set_rate', 'take_payment', 'check_payment', 'correct_payment', 'save_extra', 'remove_extra',
    'add_extra', 'give_discount', 'cancel_line', 'ask_refund', 'decide_request', 'late_fee', 'charge_late', 'allow_late', 'check_out'],
  array['never_deleted', 'payment_guard', 'book_day', 'open_bill', 'bill_state', 'lock_bill', 'money_text',
    'stay_bill', 'lock_bills_of', 'line_day', 'write_line', 'count_nights', 'night_is_charged', 'keep_deposit', 'room_money', 'current_rate', 'counts_for', 'reference_key',
    'next_receipt', 'deposit_came', 'write_payment', 'my_level', 'over_limit', 'reverse_line', 'refundable']);
