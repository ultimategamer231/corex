-- The restaurant, what repairs cost, and things that guests left behind (docs/hotel-plan.md,
-- HOT-05, HOT-10 and HOT-21).
--
-- A bill in the restaurant is an order until it is settled. Then its lines go on a bill: one of
-- its own when it is paid now, or the bill of the guest when it is put on the room. From there
-- on the rules for money are the same as everywhere.

-- Whether a guest may put food and drinks on the room. The front desk can say no.
alter table {{schema}}.bookings add column may_sign boolean not null default true;

create table {{schema}}.menu_items (
  id uuid primary key default gen_random_uuid(),
  -- The part of the menu: Mains, Soft drinks. The parts come in the order of their first line.
  part text not null check (length(trim(part)) between 1 and 40),
  name text not null check (length(trim(name)) between 1 and 80),
  price_minor bigint not null check (price_minor between 0 and 100000000),
  sold_out boolean not null default false,
  active boolean not null default true,
  position int not null
);
create unique index menu_items_name_idx on {{schema}}.menu_items (lower(trim(name))) where active;

create table {{schema}}.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  -- Where the guests sit: Table 4, Bar.
  place text not null check (length(trim(place)) between 1 and 40),
  state text not null default 'open' check (state in ('open', 'billed', 'on_room', 'cancelled')),
  -- Whose room it is on. Only the number of the room is shown afterwards, never a name.
  booking_room_id uuid references {{schema}}.booking_rooms (id),
  room_number text,
  opened_at timestamptz not null,
  -- The hotel's day it belongs to, for the paper.
  day date not null default {{schema}}.today(),
  opened_by uuid,
  settled_at timestamptz,
  settled_by uuid,
  check ((state = 'open') = (settled_at is null)),
  check ((state = 'on_room') = (booking_room_id is not null)
    and (state = 'on_room') = (room_number is not null))
);
create index orders_open_idx on {{schema}}.orders (opened_at) where state = 'open';
create index orders_settled_idx on {{schema}}.orders (settled_at);

-- What was ordered, with the name and the price of that moment. A line is never changed: a
-- mistake is taken back with a reason, and both lines stay (HOT-05).
create table {{schema}}.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references {{schema}}.orders (id),
  item_id uuid not null references {{schema}}.menu_items (id),
  name text not null,
  price_minor bigint not null check (price_minor >= 0),
  count int not null check (count between -99 and 99 and count <> 0),
  added_at timestamptz not null,
  added_by uuid,
  reverses_id uuid unique references {{schema}}.order_items (id),
  reason text check (length(trim(reason)) between 1 and 300),
  check ((reverses_id is null) = (count > 0) and (reverses_id is null) = (reason is null))
);
create index order_items_order_idx on {{schema}}.order_items (order_id);
create index order_items_back_idx on {{schema}}.order_items (added_at) where reverses_id is not null;

create trigger never_changes before update on {{schema}}.order_items
  for each row execute function {{schema}}.never_changes();
create trigger never_deleted before delete on {{schema}}.order_items
  for each row execute function {{schema}}.never_deleted();
create trigger never_deleted before delete on {{schema}}.orders
  for each row execute function {{schema}}.never_deleted();

alter table {{schema}}.bills
  add column order_id uuid unique references {{schema}}.orders (id),
  add constraint bills_order check ((kind = 'order') = (order_id is not null));
alter table {{schema}}.bill_lines
  add column order_id uuid references {{schema}}.orders (id),
  drop constraint bill_lines_kind_check,
  add constraint bill_lines_kind_check check (
    kind in ('night', 'day_use', 'late', 'extra', 'kept', 'discount', 'food')),
  add constraint bill_lines_order check ((kind = 'food') = (order_id is not null));
create index bill_lines_order_idx on {{schema}}.bill_lines (order_id) where order_id is not null;

-- As in 0004, and a line of food that is taken back says from which order it was.
create or replace function {{schema}}.reverse_line(p_line uuid, p_reason text, p_request uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_line {{schema}}.bill_lines;
begin
  select * into v_line from {{schema}}.bill_lines where id = p_line;
  insert into {{schema}}.bill_lines (bill_id, kind, what, booking_room_id, booking_id, night, event_id, extra_id, order_id, amount_minor,
    tax_percent, tax_minor, day, level, request_id, reverses_id, reason, created_at, created_by)
  values (v_line.bill_id, v_line.kind, v_line.what, v_line.booking_room_id, v_line.booking_id, v_line.night, v_line.event_id, v_line.extra_id,
    v_line.order_id, -v_line.amount_minor, v_line.tax_percent, -v_line.tax_minor,
    {{schema}}.book_day(greatest(v_line.day, {{schema}}.today())), v_line.level, p_request, p_line, trim(p_reason), {{schema}}.clock(),
    (select auth.uid()));
  if {{schema}}.over_limit(v_line.bill_id) is not null then
    raise exception 'The discount on this bill would be too large then. Take the discount back first.'
      using errcode = 'P0001';
  end if;
exception when unique_violation then
  raise exception 'This line was already taken back.' using errcode = 'P0001';
end;
$$;

-- Who works here -------------------------------------------------------------------------------------

create function {{schema}}.is_bar()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.has_role(array['admin', 'manager', 'restaurant']);
$$;

create function {{schema}}.require_bar()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'restaurant']);
  perform {{schema}}.require_feature('restaurant');
end;
$$;

-- The menu ---------------------------------------------------------------------------------------------

-- Prices are for the Owner only, as everywhere, so nobody sells cheaper to a friend and changes it back.
create function {{schema}}.save_menu_item(p_id uuid, p_part text, p_name text, p_price bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_feature('restaurant');
  insert into {{schema}}.menu_items (id, part, name, price_minor, position)
  values (coalesce(p_id, gen_random_uuid()), trim(p_part), trim(p_name), p_price,
    {{schema}}.next_number('menu_item'))
  on conflict (id) do update
  set part = excluded.part, name = excluded.name, price_minor = excluded.price_minor;
exception when unique_violation then
  raise exception '% is already on the menu.', trim(p_name) using errcode = 'P0001';
end;
$$;

create function {{schema}}.remove_menu_item(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  update {{schema}}.menu_items set active = false where id = p_id;
end;
$$;

create function {{schema}}.set_sold_out(p_id uuid, p_sold_out boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_bar();
  update {{schema}}.menu_items set sold_out = p_sold_out where id = p_id and active;
end;
$$;

-- Orders ------------------------------------------------------------------------------------------------

create function {{schema}}.order_total(p_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(price_minor * count), 0)::bigint from {{schema}}.order_items where order_id = p_id;
$$;

-- The order, for whoever is changing it. Nobody else can settle it meanwhile.
create function {{schema}}.lock_order(p_id uuid)
returns {{schema}}.orders language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order {{schema}}.orders;
begin
  select * into v_order from {{schema}}.orders where id = p_id for update;
  if v_order.id is null then
    raise exception 'This bill is no longer there.' using errcode = 'P0001';
  end if;
  return v_order;
end;
$$;

create function {{schema}}.require_open(p_order {{schema}}.orders)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_order.state <> 'open' then
    raise exception 'The bill of % is already %.', p_order.place, case p_order.state
      when 'on_room' then 'on room ' || p_order.room_number
      when 'cancelled' then 'cancelled' else 'being paid' end using errcode = 'P0001';
  end if;
end;
$$;

-- Makes a bill for a table, or adds to it: [{"id", "item", "count"}]. Every line has an id of
-- its own, so pressing twice adds it once. Without a place the old one stays.
create function {{schema}}.save_order(p_id uuid, p_place text, p_items jsonb)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order {{schema}}.orders;
  v_item record;
begin
  perform {{schema}}.require_bar();
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 100 then
    raise exception 'This cannot be read.' using errcode = '22023';
  end if;
  if not exists (select 1 from {{schema}}.orders where id = p_id) then
    if nullif(trim(p_place), '') is null then
      raise exception 'Write down the table.' using errcode = 'P0001';
    end if;
    if jsonb_array_length(p_items) = 0 then
      raise exception 'Choose something from the menu.' using errcode = 'P0001';
    end if;
    insert into {{schema}}.orders (id, number, place, opened_at, opened_by)
    values (p_id, 'F-' || (1000 + {{schema}}.next_number('order')), trim(p_place), {{schema}}.clock(),
      (select auth.uid()))
    on conflict (id) do nothing;
  end if;
  v_order := {{schema}}.lock_order(p_id);
  -- The same press again, after the bill was already paid.
  if v_order.state <> 'open' and not exists (select 1 from jsonb_array_elements(p_items) j
    where not exists (select 1 from {{schema}}.order_items x where x.id = (j ->> 'id')::uuid)) then
    return v_order.number;
  end if;
  perform {{schema}}.require_open(v_order);
  if v_order.place <> trim(p_place) and trim(p_place) <> '' then
    update {{schema}}.orders set place = trim(p_place) where id = p_id;
  end if;
  for v_item in
    select (j ->> 'id')::uuid as id, (j ->> 'count')::int as count, m.id as item_id, m.name, m.price_minor, m.sold_out
    from jsonb_array_elements(p_items) with ordinality as x (j, n)
    left join {{schema}}.menu_items m on m.id = (j ->> 'item')::uuid and m.active
    where not exists (select 1 from {{schema}}.order_items o where o.id = (j ->> 'id')::uuid)
    order by n
  loop
    if v_item.item_id is null then
      raise exception 'Something on this bill is no longer on the menu.' using errcode = 'P0001';
    end if;
    if v_item.sold_out then
      raise exception '% is sold out.', v_item.name using errcode = 'P0001';
    end if;
    if coalesce(v_item.count, 0) not between 1 and 99 then
      raise exception 'Enter how many.' using errcode = 'P0001';
    end if;
    insert into {{schema}}.order_items (id, order_id, item_id, name, price_minor, count, added_at, added_by)
    values (coalesce(v_item.id, gen_random_uuid()), p_id, v_item.item_id, v_item.name, v_item.price_minor,
      v_item.count, {{schema}}.clock(), (select auth.uid()));
  end loop;
  return v_order.number;
end;
$$;

-- Off the bill before it is paid. Your own lines of today; everything else for the office, or a
-- waiter could take off what a guest has just paid in cash. The office sees all of them.
create function {{schema}}.take_item_back(p_item uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_item {{schema}}.order_items;
begin
  perform {{schema}}.require_bar();
  select * into v_item from {{schema}}.order_items where id = p_item;
  if v_item.id is null or v_item.reverses_id is not null then
    raise exception 'This line cannot be taken back.' using errcode = 'P0001';
  end if;
  perform {{schema}}.require_open({{schema}}.lock_order(v_item.order_id));
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  if not {{schema}}.is_office() and (v_item.added_by is distinct from (select auth.uid())
    or {{schema}}.day_of(v_item.added_at) <> {{schema}}.today()) then
    raise exception 'Somebody else wrote this down. The Manager can take it off.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.order_items (order_id, item_id, name, price_minor, count, added_at, added_by, reverses_id, reason)
  values (v_item.order_id, v_item.item_id, v_item.name, v_item.price_minor, -v_item.count, {{schema}}.clock(),
    (select auth.uid()), p_item, trim(p_reason));
  -- Nothing is left on it.
  if not exists (select 1 from {{schema}}.order_items a where a.order_id = v_item.order_id and a.reverses_id is null
    and not exists (select 1 from {{schema}}.order_items b where b.reverses_id = a.id)) then
    update {{schema}}.orders set state = 'cancelled', settled_at = {{schema}}.clock(), settled_by = (select auth.uid())
    where id = v_item.order_id;
  end if;
exception when unique_violation then
  raise exception 'This line was already taken back.' using errcode = 'P0001';
end;
$$;

-- The lines of an order on a bill, without what was taken back.
create function {{schema}}.bill_order(p_order uuid, p_bill uuid, p_room uuid)
returns void language sql volatile security definer set search_path = '' as $$
  insert into {{schema}}.bill_lines (bill_id, kind, what, booking_room_id, order_id, amount_minor, day,
    created_at, created_by)
  select p_bill, 'food', case when i.count > 1 then i.count || ' x ' else '' end || i.name, p_room, p_order,
    i.price_minor * i.count, {{schema}}.book_day({{schema}}.today()), {{schema}}.clock(), (select auth.uid())
  from {{schema}}.order_items i
  where i.order_id = p_order and i.reverses_id is null
    and not exists (select 1 from {{schema}}.order_items b where b.reverses_id = i.id)
  order by i.added_at, i.id;
$$;

-- The bill of an order that is paid now. The first payment makes it.
create function {{schema}}.order_bill(p_order {{schema}}.orders)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill uuid;
begin
  if p_order.state = 'billed' then
    return (select id from {{schema}}.bills where order_id = p_order.id);
  end if;
  perform {{schema}}.require_open(p_order);
  if {{schema}}.order_total(p_order.id) = 0 then
    raise exception 'There is nothing to pay on this bill.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.bills (number, kind, order_id, title, detail, currency)
  values (p_order.number, 'order', p_order.id, p_order.place, 'Restaurant',
    coalesce((select base_currency from {{schema}}.settings), 'USD'))
  returning id into v_bill;
  perform {{schema}}.bill_order(p_order.id, v_bill, null);
  update {{schema}}.orders set state = 'billed', settled_at = {{schema}}.clock(), settled_by = (select auth.uid())
  where id = p_order.id;
  return v_bill;
end;
$$;

-- What is left to pay on a bill, with money that somebody still has to find counted as paid.
create function {{schema}}.still_open(p_bill uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select balance - to_check from {{schema}}.bill_state(p_bill);
$$;

-- Money at the table, all of it or a part. Returns the receipt. Only the front desk and the
-- office look into the account of the hotel (HOT-06). Change is given back at the table, so
-- never more than the bill, except the cents that nobody has in Liberian dollars.
create function {{schema}}.pay_order(
  p_payment uuid, p_id uuid, p_method text, p_currency text, p_amount bigint, p_reference text, p_seen boolean)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order {{schema}}.orders;
  v_bill uuid;
  v_open bigint;
  v_cents bigint;
  v_currency text;
  v_receipt text;
begin
  perform {{schema}}.require_bar();
  v_order := {{schema}}.lock_order(p_id);
  select receipt into v_receipt from {{schema}}.bill_payments where id = p_payment;
  if found then
    return v_receipt;
  end if;
  v_bill := {{schema}}.order_bill(v_order);
  v_open := {{schema}}.still_open(v_bill);
  select currency into v_currency from {{schema}}.bills where id = v_bill;
  if v_open <= 0 then
    raise exception 'This bill is already paid.' using errcode = 'P0001';
  end if;
  v_cents := case when p_currency = v_currency then 0 else {{schema}}.counts_for(1000, 'LRD', v_currency) end;
  if {{schema}}.counts_for(p_amount, p_currency, v_currency) > v_open + v_cents then
    raise exception 'The bill is %. Enter that, and give the rest back as change.',
      {{schema}}.money_text(v_open, v_currency) using errcode = 'P0001';
  end if;
  return {{schema}}.write_payment(p_payment, v_bill, p_method, p_currency, p_amount, p_reference,
    coalesce(p_seen, false) and {{schema}}.is_desk(), null, null, v_open);
end;
$$;

-- Rooms where a guest is now who may sign: the number and the last name, nothing else (HOT-10).
create function {{schema}}.signing_rooms()
returns table (stay uuid, room text, last_name text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_bar();
  return query
    select br.id, r.number, regexp_replace(trim(coalesce(br.guest_name, g.name)), '^.*\s', '')
    from {{schema}}.booking_rooms br
    join {{schema}}.rooms r on r.id = br.room_id
    join {{schema}}.bookings b on b.id = br.booking_id
    join {{schema}}.guests g on g.id = b.guest_id
    where br.status = 'in' and b.may_sign
    order by length(r.number), r.number;
end;
$$;

-- On the bill of the guest. Not when the guest has left a second ago: checking out waits for
-- the same lock.
create function {{schema}}.order_to_room(p_id uuid, p_stay uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_order {{schema}}.orders;
  v_stay {{schema}}.booking_rooms;
  v_number text;
begin
  perform {{schema}}.require_bar();
  perform {{schema}}.lock_house();
  v_order := {{schema}}.lock_order(p_id);
  if v_order.state = 'on_room' and v_order.booking_room_id = p_stay then
    return v_order.room_number;
  end if;
  perform {{schema}}.require_open(v_order);
  if {{schema}}.order_total(p_id) = 0 then
    raise exception 'There is nothing to pay on this bill.' using errcode = 'P0001';
  end if;
  select * into v_stay from {{schema}}.booking_rooms where id = p_stay;
  select number into v_number from {{schema}}.rooms where id = v_stay.room_id;
  if v_stay.id is null or v_stay.status <> 'in' then
    raise exception 'The guest of this room has left. Take the money now.' using errcode = 'P0001';
  end if;
  if not (select may_sign from {{schema}}.bookings where id = v_stay.booking_id) then
    raise exception 'The front desk said that room % pays at the table.', v_number using errcode = 'P0001';
  end if;
  perform {{schema}}.bill_order(p_id, ({{schema}}.lock_bill((select id from {{schema}}.bills
    where booking_id = v_stay.booking_id))).id, p_stay);
  update {{schema}}.orders
  set state = 'on_room', booking_room_id = p_stay, room_number = v_number, settled_at = {{schema}}.clock(),
    settled_by = (select auth.uid())
  where id = p_id;
  return v_number;
end;
$$;

-- What one press in the restaurant does, all of it or nothing: the lines, and then on a room,
-- paid, or left open for later.
create function {{schema}}.settle_order(
  p_id uuid, p_place text, p_items jsonb, p_stay uuid, p_payment uuid, p_method text, p_currency text,
  p_amount bigint, p_reference text, p_seen boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_stay is not null then
    -- Rooms first, always, or two people could wait for each other.
    perform {{schema}}.require_bar();
    perform {{schema}}.lock_house();
  end if;
  perform {{schema}}.save_order(p_id, p_place, p_items);
  if p_stay is not null then
    perform {{schema}}.order_to_room(p_id, p_stay);
  elsif p_payment is not null then
    perform {{schema}}.pay_order(p_payment, p_id, p_method, p_currency, p_amount, p_reference, p_seen);
  end if;
end;
$$;

create function {{schema}}.set_may_sign(p_booking uuid, p_may boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.bookings set may_sign = p_may where id = p_booking;
end;
$$;

-- One row for each order, as the lists show it.
create view {{schema}}.order_list with (security_invoker = true) as
select o.id, o.number, o.place, o.state, o.room_number, o.day, o.opened_at, o.opened_by, o.settled_at, o.settled_by,
  b.id as bill_id, b.currency, i.total_minor, i.what,
  case o.state when 'open' then i.total_minor when 'billed' then coalesce(l.minor, 0) - coalesce(p.minor, 0)
    else 0 end as open_minor
from {{schema}}.orders o
left join {{schema}}.bills b on b.order_id = o.id
join lateral (
  select coalesce(sum(x.price_minor * x.count), 0)::bigint as total_minor,
    string_agg(x.count || ' x ' || x.name, ', ' order by x.added_at, x.id) filter (where x.reverses_id is null
      and not exists (select 1 from {{schema}}.order_items y where y.reverses_id = x.id)) as what
  from {{schema}}.order_items x where x.order_id = o.id) i on true
left join lateral (
  select sum(amount_minor)::bigint as minor from {{schema}}.bill_lines x where x.bill_id = b.id) l on true
left join lateral (
  select sum(counts_minor)::bigint as minor from {{schema}}.bill_payments x
  where x.bill_id = b.id and x.state <> 'not_found') p on true;
revoke all on {{schema}}.order_list from anon, authenticated;
grant select on {{schema}}.order_list to authenticated;

-- Without internet (HOT-21) --------------------------------------------------------------------------------

-- What the restaurant keeps on its tablet: the menu, open bills, and the rooms that may sign.
create function {{schema}}.bar_copy()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'currency', coalesce((select base_currency from {{schema}}.settings), 'USD'), 'rate', {{schema}}.current_rate(),
    'menu', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'part', m.part, 'name', m.name,
        'price_minor', m.price_minor, 'sold_out', m.sold_out) order by m.position), '[]')
      from {{schema}}.menu_items m where m.active),
    'signing', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from {{schema}}.signing_rooms() r),
    'orders', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'place', o.place,
        'opened_at', o.opened_at, 'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'item', i.item_id,
            'name', i.name, 'price_minor', i.price_minor, 'count', i.count) order by i.added_at, i.id), '[]')
          from {{schema}}.order_items i where i.order_id = o.id and i.reverses_id is null
            and not exists (select 1 from {{schema}}.order_items b where b.reverses_id = i.id)))
        order by o.opened_at, o.id), '[]')
      from {{schema}}.orders o where o.state = 'open'));
$$;

alter function {{schema}}.desk_copy() rename to house_copy;
create function {{schema}}.desk_copy()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_copy jsonb := {{schema}}.house_copy();
begin
  if not {{schema}}.is_bar() or not {{schema}}.feature_on('restaurant') then
    return v_copy;
  end if;
  if v_copy is null and {{schema}}.has_role(array['restaurant']) then
    v_copy := jsonb_build_object('kind', 'bar', 'day', {{schema}}.today(), 'at', {{schema}}.clock(),
      'timezone', (select timezone from {{schema}}.settings), 'org', (select org_name from {{schema}}.settings),
      'day_starts', (select day_starts from {{schema}}.rules));
  end if;
  return v_copy || jsonb_build_object('bar', {{schema}}.bar_copy());
end;
$$;

-- A bill that was made without internet: {"order", "place", "items": [{"id", "item", "count",
-- "told"}], "pay": {"id", "currency", "amount", "rate"}, "stay"}. The guest has eaten and has
-- been told a price, so that price stays, and the Manager hears about a difference.
create function {{schema}}.do_order(e {{schema}}.desk_entries)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  p jsonb := e.payload;
  v_order {{schema}}.orders;
  v_id uuid := (p ->> 'order')::uuid;
  v_notes text[] := '{}';
  v_note text;
  v_bill uuid;
  v_open bigint;
  v_counts bigint;
  v_rate numeric;
  v_currency text := coalesce((select base_currency from {{schema}}.settings), 'USD');
begin
  perform {{schema}}.require_bar();
  insert into {{schema}}.orders (id, number, place, opened_at, opened_by)
  select v_id, 'F-' || (1000 + {{schema}}.next_number('order')), trim(p ->> 'place'), {{schema}}.clock(),
    (select auth.uid())
  where not exists (select 1 from {{schema}}.orders where id = v_id)
  on conflict (id) do nothing;
  v_order := {{schema}}.lock_order(v_id);
  -- Somebody with internet settled this bill meanwhile: what came after it needs a person.
  perform {{schema}}.require_open(v_order);
  select string_agg(format('%s was sold for %s, the menu says %s.', m.name,
    {{schema}}.money_text((j ->> 'told')::bigint, v_currency), {{schema}}.money_text(m.price_minor, v_currency)), ' ')
  into v_note
  from jsonb_array_elements(p -> 'items') j join {{schema}}.menu_items m on m.id = (j ->> 'item')::uuid
  where m.price_minor <> (j ->> 'told')::bigint;
  v_notes := v_notes || v_note;
  insert into {{schema}}.order_items (id, order_id, item_id, name, price_minor, count, added_at, added_by)
  select (j ->> 'id')::uuid, v_id, m.id, m.name, (j ->> 'told')::bigint, (j ->> 'count')::int,
    {{schema}}.clock(), (select auth.uid())
  from jsonb_array_elements(p -> 'items') j join {{schema}}.menu_items m on m.id = (j ->> 'item')::uuid;

  if p ->> 'stay' is not null then
    begin
      perform {{schema}}.order_to_room(v_id, (p ->> 'stay')::uuid);
    exception when sqlstate 'P0001' then
      -- The food was served, so the bill stays open instead of getting lost.
      v_notes := v_notes || format('%s The bill %s of %s is open in the restaurant, %s.', sqlerrm, v_order.number,
        v_order.place, {{schema}}.money_text({{schema}}.order_total(v_id), v_currency));
    end;
  elsif p -> 'pay' ->> 'amount' is not null then
    v_bill := {{schema}}.order_bill(v_order);
    v_open := {{schema}}.still_open(v_bill);
    -- Only a rate this hotel has set.
    select lrd_per_usd into v_rate from {{schema}}.rates where lrd_per_usd = (p -> 'pay' ->> 'rate')::numeric limit 1;
    v_counts := {{schema}}.counts_for((p -> 'pay' ->> 'amount')::bigint, p -> 'pay' ->> 'currency', v_currency, v_rate);
    if abs(v_counts - v_open) > {{schema}}.counts_for(1000, 'LRD', v_currency, coalesce(v_rate, {{schema}}.current_rate(), 100)) then
      v_notes := v_notes || format('%s was paid for the bill %s of %s.', {{schema}}.money_text(v_counts, v_currency),
        v_order.number, {{schema}}.money_text(v_open, v_currency));
      v_open := null;
    end if;
    perform {{schema}}.write_payment((p -> 'pay' ->> 'id')::uuid, v_bill, 'cash', p -> 'pay' ->> 'currency',
      (p -> 'pay' ->> 'amount')::bigint, null, true, null, v_rate, v_open);
  end if;
  return nullif(array_to_string(v_notes, ' '), '');
end;
$$;

alter function {{schema}}.do_entry({{schema}}.desk_entries) rename to do_desk_entry;
create function {{schema}}.do_entry(e {{schema}}.desk_entries)
returns text language plpgsql volatile security definer set search_path = '' as $$
begin
  if e.kind = 'order' then
    return {{schema}}.do_order(e);
  elsif e.kind = 'found' then
    perform {{schema}}.found_thing(e.id, (e.payload ->> 'room')::uuid, e.payload ->> 'place', e.payload ->> 'what',
      null);
    return null;
  end if;
  return {{schema}}.do_desk_entry(e);
end;
$$;

-- What a repair cost -------------------------------------------------------------------------------------------

-- Who does it. What it cost are the expenses that belong to it (0005).
alter table {{schema}}.repairs
  add column fixer text check (length(trim(fixer)) between 1 and 120);

create function {{schema}}.set_fixer(p_id uuid, p_fixer text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.require_feature('repairs');
  update {{schema}}.repairs set fixer = nullif(trim(p_fixer), '') where id = p_id;
end;
$$;

-- For the office: what every one of these repairs cost until now, in both currencies, never
-- together (HOT-04).
create function {{schema}}.repair_costs(p_ids uuid[])
returns table (repair_id uuid, currency text, amount_minor bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select e.repair_id, e.currency, sum(e.amount_minor)::bigint from {{schema}}.expenses e
    where e.repair_id = any (p_ids) and e.state = 'paid'
    group by 1, 2 having sum(e.amount_minor) <> 0;
end;
$$;

-- Lost and found -------------------------------------------------------------------------------------------------

create table {{schema}}.found_things (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references {{schema}}.rooms (id),
  place text check (length(trim(place)) between 1 and 80),
  what text not null check (length(trim(what)) between 1 and 200),
  -- Where it lies now: the safe, the shelf in the office.
  kept_at text check (length(trim(kept_at)) between 1 and 80),
  found_at timestamptz not null,
  found_by uuid,
  state text not null default 'here' check (state in ('here', 'back', 'gone')),
  -- Who got it back, and the guest if it is one of ours.
  given_to text check (length(trim(given_to)) between 1 and 120),
  guest_id uuid references {{schema}}.guests (id),
  closed_at timestamptz,
  closed_by uuid,
  closed_note text check (length(trim(closed_note)) between 1 and 300),
  check ((room_id is null) <> (place is null)),
  check ((state = 'here') = (closed_at is null)),
  check ((state = 'back') = (given_to is not null)),
  check (state <> 'gone' or closed_note is not null)
);
create index found_things_here_idx on {{schema}}.found_things (found_at) where state = 'here';
create trigger never_deleted before delete on {{schema}}.found_things
  for each row execute function {{schema}}.never_deleted();

create function {{schema}}.found_thing(p_id uuid, p_room uuid, p_place text, p_what text, p_kept_at text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'manager', 'front_desk', 'housekeeper']);
  perform {{schema}}.require_feature('lost_found');
  insert into {{schema}}.found_things (id, room_id, place, what, kept_at, found_at, found_by)
  values (coalesce(p_id, gen_random_uuid()), p_room, case when p_room is null then nullif(trim(p_place), '') end,
    trim(p_what), nullif(trim(p_kept_at), ''), {{schema}}.clock(), (select auth.uid()))
  on conflict (id) do nothing;
end;
$$;

create function {{schema}}.set_kept_at(p_id uuid, p_kept_at text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.found_things set kept_at = nullif(trim(p_kept_at), '') where id = p_id and state = 'here';
end;
$$;

-- The last guests who slept in the room before it was found.
create function {{schema}}.likely_owners(p_ids uuid[])
returns table (thing_id uuid, guest_id uuid, name text, phone text, until_date date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return query
    select f.id, o.id, o.name, o.phone, o.until_date
    from {{schema}}.found_things f
    cross join lateral (
      select g.id, g.name, g.phone, max(br.until_date) as until_date
      from {{schema}}.booking_rooms br
      join {{schema}}.bookings b on b.id = br.booking_id
      join {{schema}}.guests g on g.id = b.guest_id
      where br.room_id = f.room_id and br.status in ('in', 'out') and br.from_date <= {{schema}}.day_of(f.found_at)
      group by g.id, g.name, g.phone order by max(br.until_date) desc, g.id limit 3) o
    where f.id = any (p_ids)
    order by f.id, o.until_date desc, o.id;
end;
$$;

create function {{schema}}.give_back(p_id uuid, p_guest uuid, p_name text, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_name text := coalesce((select name from {{schema}}.guests where id = p_guest), nullif(trim(p_name), ''));
begin
  perform {{schema}}.require_desk();
  if v_name is null then
    raise exception 'Write down who got it.' using errcode = 'P0001';
  end if;
  update {{schema}}.found_things
  set state = 'back', given_to = v_name, guest_id = p_guest, closed_at = {{schema}}.clock(),
    closed_by = (select auth.uid()), closed_note = nullif(trim(p_note), '')
  where id = p_id and state = 'here';
  if not found then
    raise exception 'Somebody has already given this back.' using errcode = 'P0001';
  end if;
end;
$$;

-- Nobody came for it. Only the office decides that something of a guest is given away.
create function {{schema}}.give_away(p_id uuid, p_note text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if nullif(trim(p_note), '') is null then
    raise exception 'Write down what happened to it.' using errcode = 'P0001';
  end if;
  update {{schema}}.found_things
  set state = 'gone', closed_at = {{schema}}.clock(), closed_by = (select auth.uid()), closed_note = trim(p_note)
  where id = p_id and state = 'here';
  if not found then
    raise exception 'Somebody has already given this back.' using errcode = 'P0001';
  end if;
end;
$$;

-- A guest who was forgotten (0003) is forgotten here too.
create function {{schema}}.forget_finder()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.found_things set given_to = 'Removed guest', closed_note = null where guest_id = new.id;
  return null;
end;
$$;
create trigger forget_finder after update on {{schema}}.guests
  for each row when (new.name = 'Removed guest' and new.phone is null) execute function {{schema}}.forget_finder();

-- As in 0007, and the restaurant is not switched off while guests still have to pay.
create or replace function {{schema}}.feature_open_work(p_id text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  n int;
begin
  if p_id = 'booking_deposit' then
    select count(*) into n from {{schema}}.bookings b where b.hold_until > {{schema}}.clock() and b.source = 'online'
      and exists (select 1 from {{schema}}.booking_rooms r where r.booking_id = b.id and r.status = 'booked');
    if n > 0 then
      return case when n = 1 then 'One booking still waits' else n || ' bookings still wait' end
        || ' for the deposit. Finish that first.';
    end if;
  elsif p_id = 'restaurant' then
    select count(*) into n from {{schema}}.order_list where open_minor > 0;
    if n > 0 then
      return case when n = 1 then 'One bill in the restaurant is' else n || ' bills in the restaurant are' end
        || ' not paid yet. Finish that first.';
    end if;
  end if;
  return null;
end;
$$;

-- Who reads what ---------------------------------------------------------------------------------------------------

select {{schema}}.read_only(array['menu_items', 'orders', 'order_items']);
select {{schema}}.private_read_only(array['found_things']);
create policy menu_items_read on {{schema}}.menu_items for select to authenticated using ((select {{schema}}.is_bar()));
-- The front desk looks into the account for money that came in the restaurant.
create policy orders_read on {{schema}}.orders for select to authenticated
  using ((select {{schema}}.is_bar()) or (select {{schema}}.is_desk()));
create policy order_items_read on {{schema}}.order_items for select to authenticated
  using ((select {{schema}}.is_bar()) or (select {{schema}}.is_desk()));
create policy found_things_read on {{schema}}.found_things for select to authenticated
  using ((select {{schema}}.is_desk())
    or state = 'here' and found_by = (select auth.uid()) and (select {{schema}}.has_role(array['housekeeper'])));

-- The restaurant reads its own bills, never the bill of a guest.
create policy bills_bar on {{schema}}.bills for select to authenticated
  using (order_id is not null and (select {{schema}}.is_bar()));
create policy bill_lines_bar on {{schema}}.bill_lines for select to authenticated
  using ((select {{schema}}.is_bar()) and exists (
    select 1 from {{schema}}.bills b where b.id = bill_id and b.order_id is not null));
create policy bill_payments_bar on {{schema}}.bill_payments for select to authenticated
  using ((select {{schema}}.is_bar()) and exists (
    select 1 from {{schema}}.bills b where b.id = bill_id and b.order_id is not null));
create policy rates_bar on {{schema}}.rates for select to authenticated using ((select {{schema}}.is_bar()));
revoke insert, update, delete, truncate on {{schema}}.orders, {{schema}}.order_items from service_role;

select {{schema}}.close_functions(
  array['is_bar', 'save_menu_item', 'remove_menu_item', 'set_sold_out', 'save_order', 'take_item_back', 'pay_order',
    'signing_rooms', 'order_to_room', 'settle_order', 'set_may_sign', 'desk_copy', 'set_fixer', 'repair_costs', 'found_thing',
    'set_kept_at', 'likely_owners', 'give_back', 'give_away'],
  array['require_bar', 'order_total', 'lock_order', 'require_open', 'bill_order', 'order_bill', 'still_open',
    'bar_copy', 'house_copy', 'do_order', 'do_desk_entry', 'do_entry', 'forget_finder', 'feature_open_work',
    'reverse_line']);
