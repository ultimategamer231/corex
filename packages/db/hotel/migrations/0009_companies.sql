-- Company accounts: agreed prices, who may stay, what the company pays, and one invoice for
-- each month (docs/hotel-plan.md, H9; HOT-02, HOT-04, HOT-05, HOT-06 and HOT-07).
--
-- The invoice of a month is a bill like every other one. What the company pays goes on it at the
-- moment it happens, and never on the bill of the guest. So the guest leaves with a bill that is
-- right, and nothing is moved or added up afterwards.

-- The invoice this belongs on. Once an invoice was sent, nothing new goes on it: what is written
-- down later is for the month of today.
create function {{schema}}.company_bill(p_company uuid, p_day date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_day);
  v_bill {{schema}}.bills;
begin
  loop
    -- Waits for somebody who sends this invoice right now.
    select * into v_bill from {{schema}}.bills where company_id = p_company and month = v_month for share;
    if v_bill.id is not null and v_bill.sent_at is null then
      return v_bill.id;
    elsif v_bill.id is not null then
      v_month := greatest(v_month + interval '1 month', date_trunc('month', {{schema}}.today()));
    else
      insert into {{schema}}.bills (number, kind, company_id, month, title, detail, currency)
      select 'C-' || (1000 + {{schema}}.next_number('company')), 'company', c.id, v_month, c.name,
        to_char(v_month, 'FMMonth YYYY'), coalesce((select base_currency from {{schema}}.settings), 'USD')
      from {{schema}}.companies c where c.id = p_company
      on conflict (company_id, month) do nothing;
    end if;
  end loop;
end;
$$;

-- As in 0004, and the invoice of the company for what the company pays.
create or replace function {{schema}}.stay_bill(p_booking uuid, p_kind text, p_day date, p_extra uuid default null)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_company {{schema}}.companies;
begin
  select c.* into v_company from {{schema}}.companies c
  join {{schema}}.bookings b on b.company_id = c.id where b.id = p_booking;
  if p_kind in ('night', 'day_use', 'late') and v_company.pays_room
    or p_kind = 'extra' and p_extra = any (v_company.pays_extras) then
    return {{schema}}.company_bill(v_company.id, p_day);
  end if;
  return (select id from {{schema}}.bills where booking_id = p_booking);
end;
$$;

-- What the company has paid for the food of this guest today.
create function {{schema}}.food_today(p_stay uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum(l.amount_minor), 0)::bigint from {{schema}}.bill_lines l
  where l.booking_room_id = p_stay and l.booking_id is not null and l.kind = 'food'
    and l.day = {{schema}}.today();
$$;

-- As in 0008. What the company does not pay, because of the part of the menu or the amount for
-- one day, stays on the bill of the guest. The caller holds the lock on the house.
create or replace function {{schema}}.bill_order(p_order uuid, p_bill uuid, p_room uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_booking uuid := (select booking_id from {{schema}}.booking_rooms where id = p_room);
  v_company {{schema}}.companies;
  v_item record;
  v_left bigint;
  v_theirs bigint;
begin
  select c.* into v_company from {{schema}}.companies c
  join {{schema}}.bookings b on b.company_id = c.id where b.id = v_booking and c.pays_food;
  v_left := coalesce(v_company.food_a_day_minor - {{schema}}.food_today(p_room), 9000000000000);
  for v_item in
    select case when i.count > 1 then i.count || ' x ' else '' end || i.name as what,
      i.price_minor * i.count as amount, m.part
    from {{schema}}.order_items i join {{schema}}.menu_items m on m.id = i.item_id
    where i.order_id = p_order and i.reverses_id is null
      and not exists (select 1 from {{schema}}.order_items b where b.reverses_id = i.id)
    order by i.added_at, i.id
  loop
    v_theirs := case when v_company.id is null or v_item.part = any (v_company.guest_parts) then 0
      else greatest(0, least(v_left, v_item.amount)) end;
    v_left := v_left - v_theirs;
    insert into {{schema}}.bill_lines (bill_id, kind, what, booking_room_id, booking_id, order_id, amount_minor, day,
      created_at, created_by)
    select x.bill, 'food', x.what, p_room, x.booking, p_order, x.amount, {{schema}}.book_day({{schema}}.today()),
      {{schema}}.clock(), (select auth.uid())
    from (values
      (case when v_theirs > 0 then {{schema}}.company_bill(v_company.id, {{schema}}.today()) end,
        v_item.what || case when v_theirs < v_item.amount then ', a part' else '' end, v_booking, v_theirs),
      (p_bill, v_item.what || case when v_theirs > 0 then ', the rest' else '' end, null,
        v_item.amount - v_theirs)) x (bill, what, booking, amount)
    where x.bill is not null and (x.amount > 0 or v_item.amount = 0 and x.booking is null);
  end loop;
end;
$$;

-- The account --------------------------------------------------------------------------------------------

create function {{schema}}.save_company(
  p_id uuid, p_name text, p_contact text, p_phone text, p_email text, p_address text, p_note text, p_pay_days int)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('companies');
  if coalesce(p_pay_days, -1) not between 0 and 180 then
    raise exception 'Enter how many days the company has to pay, up to 180.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.companies (id, name, contact, phone, email, address, note, pay_days, created_at)
  values (coalesce(p_id, gen_random_uuid()), trim(p_name), nullif(trim(p_contact), ''), nullif(trim(p_phone), ''),
    nullif(trim(p_email), ''), nullif(trim(p_address), ''), nullif(trim(p_note), ''), p_pay_days, {{schema}}.clock())
  on conflict (id) do update
  set name = excluded.name, contact = excluded.contact, phone = excluded.phone, email = excluded.email,
    address = excluded.address, note = excluded.note, pay_days = excluded.pay_days
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception '% already has an account.', trim(p_name) using errcode = 'P0001';
end;
$$;

-- From now on: what is already on a bill stays there.
create function {{schema}}.save_company_pays(
  p_id uuid, p_room boolean, p_food boolean, p_food_a_day bigint, p_guest_parts text[], p_extras uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('companies');
  -- Nights that are over belong where they belonged at the time.
  perform {{schema}}.lock_house();
  perform {{schema}}.count_nights();
  update {{schema}}.companies
  set pays_room = coalesce(p_room, false), pays_food = coalesce(p_food, false),
    food_a_day_minor = case when p_food then p_food_a_day end,
    guest_parts = case when p_food then coalesce(p_guest_parts, '{}') else '{}' end,
    pays_extras = coalesce((select array_agg(x.id) from {{schema}}.extras x where x.id = any (p_extras)), '{}')
  where id = p_id;
end;
$$;

-- Prices are for the Owner. Bookings that were made keep theirs (HOT-02).
create function {{schema}}.save_company_price(p_company uuid, p_type uuid, p_price bigint, p_until date)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_feature('companies');
  if p_price is null then
    delete from {{schema}}.company_prices where company_id = p_company and type_id = p_type;
    return;
  end if;
  if p_until < {{schema}}.today() then
    raise exception 'This day is over. Choose today or later.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.company_prices (company_id, type_id, price_minor, until_date)
  values (p_company, p_type, p_price, p_until)
  on conflict (company_id, type_id) do update
  set price_minor = excluded.price_minor, until_date = excluded.until_date;
end;
$$;

create function {{schema}}.set_company_guest(p_company uuid, p_guest uuid, p_may boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('companies');
  if p_may then
    insert into {{schema}}.company_guests (company_id, guest_id) values (p_company, p_guest) on conflict do nothing;
  else
    -- Somebody who is here now stays at the cost of the company until leaving.
    delete from {{schema}}.company_guests where company_id = p_company and guest_id = p_guest;
  end if;
end;
$$;

-- What a company still owes, with its guests who are here or come: null when all is done.
create function {{schema}}.company_open(p_company uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_name text := (select name from {{schema}}.companies where id = p_company);
begin
  if exists (select 1 from {{schema}}.bookings b join {{schema}}.booking_rooms r on r.booking_id = b.id
    where b.company_id = p_company and r.status in ('booked', 'in')) then
    return format('Guests of %s are here or have a booking.', v_name);
  end if;
  if (select sum(s.balance) from {{schema}}.bills b cross join lateral {{schema}}.bill_state(b.id) s
    where b.company_id = p_company) <> 0 then
    return format('%s has not paid everything yet, or has paid too much.', v_name);
  end if;
  return null;
end;
$$;

create function {{schema}}.close_company(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform {{schema}}.lock_house();
  if {{schema}}.company_open(p_id) is not null then
    raise exception '%', {{schema}}.company_open(p_id) using errcode = 'P0001';
  end if;
  update {{schema}}.companies set active = false where id = p_id;
end;
$$;

-- A booking ----------------------------------------------------------------------------------------------

-- Later than at booking: the company said yes, or the guest pays after all. What is on a bill
-- stays there. Nights that are not on one yet get the price that was agreed with the company, or
-- the one of the list.
create function {{schema}}.set_booking_company(p_booking uuid, p_company uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old uuid;
  v_room {{schema}}.booking_rooms;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  perform {{schema}}.release_holds();
  perform {{schema}}.count_nights();
  select company_id into v_old from {{schema}}.bookings where id = p_booking for update;
  if v_old is not distinct from p_company then
    return;
  end if;
  if not exists (select 1 from {{schema}}.booking_rooms where booking_id = p_booking and status in ('booked', 'in')) then
    raise exception 'This booking is over.' using errcode = 'P0001';
  end if;
  if p_company is not null then
    perform {{schema}}.require_feature('companies');
    if not (select active from {{schema}}.companies where id = p_company) then
      raise exception 'This company has no account any more.' using errcode = 'P0001';
    end if;
  end if;
  update {{schema}}.bookings set company_id = p_company where id = p_booking;
  perform {{schema}}.check_company(p_booking);
  for v_room in
    select * from {{schema}}.booking_rooms where booking_id = p_booking and status in ('booked', 'in') and not day_use
  loop
    perform {{schema}}.new_prices(v_room.id, v_room.type_id, array(
      select n.night from {{schema}}.booking_nights n where n.booking_room_id = v_room.id
        and not exists (select 1 from {{schema}}.bill_lines l
          where l.booking_room_id = v_room.id and l.kind = 'night' and l.night = n.night)));
  end loop;
end;
$$;

-- The guests of a company who are here or come, with what the company pays for them so far.
create function {{schema}}.company_stays(p_company uuid)
returns table (stay uuid, booking uuid, guest text, room text, type_name text, from_date date, until_date date,
  status text, so_far bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return query
    select r.id, b.id, coalesce(r.guest_name, g.name), m.number, t.name, r.from_date, r.until_date, r.status,
      coalesce((select sum(l.amount_minor) from {{schema}}.bill_lines l
        where l.booking_id = b.id and (l.booking_room_id = r.id or l.booking_room_id is null)), 0)::bigint
    from {{schema}}.bookings b
    join {{schema}}.guests g on g.id = b.guest_id
    join {{schema}}.booking_rooms r on r.booking_id = b.id
    join {{schema}}.rooms m on m.id = r.room_id
    join {{schema}}.room_types t on t.id = r.type_id
    where b.company_id = p_company and r.status in ('booked', 'in')
    order by r.status desc, r.from_date, m.number
    limit 200;
end;
$$;

-- Invoices -----------------------------------------------------------------------------------------------

-- The month is over and the paper goes to the company. The days to pay start now.
create function {{schema}}.send_invoice(p_bill uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_bill {{schema}}.bills;
begin
  perform {{schema}}.require_office();
  -- The last nights of the month first.
  perform {{schema}}.lock_house();
  perform {{schema}}.count_nights();
  v_bill := {{schema}}.lock_bill(p_bill);
  if v_bill.kind <> 'company' then
    raise exception 'This is not the invoice of a company.' using errcode = 'P0001';
  end if;
  if v_bill.sent_at is not null then
    return;
  end if;
  if v_bill.month + interval '1 month' > {{schema}}.today() then
    raise exception '% is not over yet. The invoice is ready on the first day of the next month.', v_bill.detail
      using errcode = 'P0001';
  end if;
  update {{schema}}.bills
  set sent_at = {{schema}}.clock(), sent_by = (select auth.uid()),
    due = {{schema}}.today() + (select pay_days from {{schema}}.companies where id = v_bill.company_id)
  where id = p_bill;
end;
$$;

-- One payment of a company, for its oldest invoices first. What is left over waits on the
-- newest one. Returns the first receipt.
create function {{schema}}.pay_company(
  p_id uuid, p_company uuid, p_method text, p_currency text, p_amount bigint, p_reference text, p_seen boolean)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_receipt text;
  v_first text;
  v_ids uuid[];
  v_bill {{schema}}.bills;
  v_left bigint := p_amount;
  v_open bigint;
  v_part bigint;
  v_id uuid := p_id;
begin
  perform {{schema}}.require_desk();
  if p_id is null or coalesce(p_amount, 0) not between 1 and 10000000000 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  perform {{schema}}.company_bill(p_company, {{schema}}.today())
  where not exists (select 1 from {{schema}}.bills where company_id = p_company);
  -- All of them, always from the oldest on, so two payments at once wait for each other.
  for v_bill in
    select * from {{schema}}.bills where company_id = p_company order by month for update
  loop
    v_ids := v_ids || v_bill.id;
  end loop;
  select receipt into v_receipt from {{schema}}.bill_payments where id = p_id;
  if found then
    return v_receipt;
  end if;
  -- Paid already, or nothing on it: only the newest one takes what is left over.
  v_ids := array(select b.id from {{schema}}.bills b where b.id = any (v_ids)
    and ({{schema}}.still_open(b.id) > 0 or b.id = v_ids[cardinality(v_ids)]) order by b.month);
  for i in 1 .. cardinality(v_ids) loop
    exit when v_left <= 0;
    select * into v_bill from {{schema}}.bills where id = v_ids[i];
    v_open := {{schema}}.still_open(v_bill.id);
    v_part := v_left;
    if i < cardinality(v_ids) then
      v_part := {{schema}}.counts_for(v_open, v_bill.currency, p_currency);
      if {{schema}}.counts_for(v_part, p_currency, v_bill.currency) < v_open then
        v_part := v_part + 1;
      end if;
      v_part := least(v_part, v_left);
    end if;
    v_receipt := {{schema}}.write_payment(v_id, v_bill.id, p_method, p_currency, v_part, p_reference, p_seen,
      null, null, case when i < cardinality(v_ids) then v_open end,
      case when v_id is distinct from p_id then p_id end,
      case when v_id = p_id and v_part < p_amount then p_amount end);
    v_first := coalesce(v_first, v_receipt);
    v_left := v_left - v_part;
    v_id := gen_random_uuid();
  end loop;
  return v_first;
end;
$$;

-- One row for each invoice, as the page of the company shows it.
create view {{schema}}.company_invoices with (security_invoker = true) as
select b.id, b.company_id, b.number, b.month, b.detail, b.currency, b.sent_at, b.due,
  l.nights, l.rooms_minor, l.meals_minor, l.other_minor, l.total_minor,
  l.total_minor - p.paid_minor as balance_minor, l.total_minor - p.paid_minor - p.to_check_minor as open_minor
from {{schema}}.bills b
join lateral (
  select (count(*) filter (where kind = 'night' and reverses_id is null)
      - count(*) filter (where kind = 'night' and reverses_id is not null))::int as nights,
    coalesce(sum(amount_minor) filter (where kind in ('night', 'day_use', 'late')), 0)::bigint as rooms_minor,
    coalesce(sum(amount_minor) filter (where kind = 'food'), 0)::bigint as meals_minor,
    coalesce(sum(amount_minor) filter (where kind in ('extra', 'discount')), 0)::bigint as other_minor,
    coalesce(sum(amount_minor), 0)::bigint as total_minor
  from {{schema}}.bill_lines x where x.bill_id = b.id) l on true
join lateral (
  select coalesce(sum(counts_minor) filter (where state = 'counted'), 0)::bigint as paid_minor,
    coalesce(sum(counts_minor) filter (where state = 'to_check'), 0)::bigint as to_check_minor
  from {{schema}}.bill_payments x where x.bill_id = b.id) p on true
where b.kind = 'company';
revoke all on {{schema}}.company_invoices from anon, authenticated;
grant select on {{schema}}.company_invoices to authenticated;

-- One row for each company.
create view {{schema}}.company_list with (security_invoker = true) as
select c.*,
  (select count(*)::int from {{schema}}.bookings b join {{schema}}.booking_rooms r on r.booking_id = b.id
    where b.company_id = c.id and r.status = 'in') as here,
  i.owed_minor, i.running_minor, i.ready,
  -- What was paid ahead covers a later invoice.
  case when i.owed_minor > 0 then i.late else 0 end as late, i.currency
from {{schema}}.companies c
join lateral (
  -- Sent and not paid; not sent yet; months that are over and wait to be sent; past the last day.
  select coalesce(sum(x.balance_minor) filter (where x.sent_at is not null), 0)::bigint as owed_minor,
    coalesce(sum(x.balance_minor) filter (where x.sent_at is null), 0)::bigint as running_minor,
    (count(*) filter (where x.sent_at is null and x.month + interval '1 month' <= {{schema}}.today()))::int as ready,
    (count(*) filter (where x.open_minor > 0 and x.due < {{schema}}.today()))::int as late,
    coalesce(max(x.currency), (select base_currency from {{schema}}.settings), 'USD') as currency
  from {{schema}}.company_invoices x where x.company_id = c.id) i on true;
revoke all on {{schema}}.company_list from anon, authenticated;
grant select on {{schema}}.company_list to authenticated;

-- As in 0008, with companies. ---------------------------------------------------------------------------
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
  elsif p_id = 'companies' then
    return (select {{schema}}.company_open(c.id) || ' Finish that first.' from {{schema}}.companies c
      where {{schema}}.company_open(c.id) is not null order by c.name limit 1);
  end if;
  return null;
end;
$$;

select {{schema}}.close_functions(
  array['save_company', 'save_company_pays', 'save_company_price', 'set_company_guest', 'close_company',
    'set_booking_company', 'company_stays', 'send_invoice', 'pay_company'],
  array['company_bill', 'stay_bill', 'food_today', 'bill_order', 'company_open', 'feature_open_work']);
