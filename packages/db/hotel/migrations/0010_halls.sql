-- Halls and events: by the hour or by the day, with the time for setting up and clearing,
-- packages, deposits and rooms for the event (docs/hotel-plan.md, H10; HOT-14).
--
-- As with rooms, everything that takes a hall is a row in one table: a hall and half an hour.
-- The primary key is both together, so two events can never have the same half hour.

create table {{schema}}.halls (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  people int not null check (people between 1 and 5000),
  hour_minor bigint check (hour_minor between 0 and 100000000),
  day_minor bigint check (day_minor between 0 and 100000000),
  -- For every day the hall is blocked before or after the event itself.
  setup_minor bigint not null default 0 check (setup_minor between 0 and 100000000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (hour_minor is not null or day_minor is not null)
);
create unique index halls_name_idx on {{schema}}.halls (lower(trim(name))) where active;

-- A buffet for every guest, or a sound system for the event.
create table {{schema}}.event_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  per_guest boolean not null default false,
  price_minor bigint not null check (price_minor between 0 and 100000000),
  active boolean not null default true
);
create unique index event_packages_name_idx on {{schema}}.event_packages (lower(trim(name))) where active;

create table {{schema}}.events (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  name text not null check (length(trim(name)) between 1 and 120),
  -- Who arranges it with the hotel, and who gets the bill unless a company pays.
  guest_id uuid not null references {{schema}}.guests (id),
  company_id uuid references {{schema}}.companies (id),
  hall_id uuid not null references {{schema}}.halls (id),
  -- The hall is blocked from the setting up until it is clear again.
  setup_from timestamptz not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  clear_until timestamptz not null,
  people int not null check (people between 1 and 5000),
  -- The prices that were agreed. They stay, whatever the list says later (HOT-02).
  price_by text not null check (price_by in ('hour', 'day')),
  price_minor bigint not null,
  setup_minor bigint not null,
  tables text check (length(trim(tables)) between 1 and 200),
  food_at time,
  note text check (length(trim(note)) between 1 and 500),
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  -- Until then the hall waits for a deposit.
  hold_until timestamptz,
  -- When everything is to be paid.
  pay_by date,
  reason text check (length(trim(reason)) between 1 and 300),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  check (setup_from <= starts_at and starts_at < ends_at and ends_at <= clear_until),
  check (clear_until <= setup_from + interval '14 days'),
  check ((status = 'cancelled') = (ended_at is not null)),
  check (company_id is null or hold_until is null)
);
create index events_time_idx on {{schema}}.events (starts_at);
create index events_guest_idx on {{schema}}.events (guest_id);
create index events_company_idx on {{schema}}.events (company_id) where company_id is not null;

-- What was chosen for an event, with the name and the price of that moment.
create table {{schema}}.event_choices (
  event_id uuid not null references {{schema}}.events (id),
  package_id uuid not null references {{schema}}.event_packages (id),
  name text not null,
  per_guest boolean not null,
  price_minor bigint not null,
  count int not null default 1 check (count between 1 and 999),
  primary key (event_id, package_id)
);

create table {{schema}}.hall_times (
  hall_id uuid not null references {{schema}}.halls (id),
  -- The start of half an hour.
  starts_at timestamptz not null check (extract(epoch from starts_at)::bigint % 1800 = 0),
  event_id uuid not null references {{schema}}.events (id),
  primary key (hall_id, starts_at)
);
create index hall_times_event_idx on {{schema}}.hall_times (event_id);

-- The second guard, as for rooms: an event has exactly its own half hours.
create function {{schema}}.times_must_match()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_event {{schema}}.events;
  v_held timestamptz[];
  v_wanted timestamptz[];
begin
  if tg_table_name = 'events' then
    v_id := new.id;
  elsif tg_op = 'DELETE' then
    v_id := old.event_id;
  else
    v_id := new.event_id;
  end if;
  select * into v_event from {{schema}}.events where id = v_id;
  v_held := array(select starts_at from {{schema}}.hall_times
    where event_id = v_id and hall_id = v_event.hall_id order by starts_at);
  v_wanted := case when v_event.status = 'booked'
    then {{schema}}.half_hours(v_event.setup_from, v_event.clear_until) else '{}' end;
  if v_held <> v_wanted
    or (select count(*) from {{schema}}.hall_times where event_id = v_id) <> cardinality(v_wanted) then
    raise exception 'Event % does not hold its own time', v_id;
  end if;
  return null;
end;
$$;
create constraint trigger times_match after insert or update on {{schema}}.events
  deferrable initially deferred for each row execute function {{schema}}.times_must_match();
create constraint trigger times_match after insert or update or delete on {{schema}}.hall_times
  deferrable initially deferred for each row execute function {{schema}}.times_must_match();

alter table {{schema}}.bookings add column event_id uuid references {{schema}}.events (id);
create index bookings_event_idx on {{schema}}.bookings (event_id) where event_id is not null;
alter table {{schema}}.bills
  add column event_id uuid unique references {{schema}}.events (id),
  add constraint bills_event check ((kind = 'event') = (event_id is not null));
alter table {{schema}}.bill_lines
  add constraint bill_lines_event_fk foreign key (event_id) references {{schema}}.events (id),
  drop constraint bill_lines_kind_check,
  add constraint bill_lines_kind_check check (
    kind in ('night', 'day_use', 'late', 'extra', 'kept', 'discount', 'food', 'hall', 'package')),
  add constraint bill_lines_event check (kind not in ('hall', 'package') or event_id is not null);
create index bill_lines_event_idx on {{schema}}.bill_lines (event_id) where event_id is not null;

-- Time ---------------------------------------------------------------------------------------------------

create function {{schema}}.half_hours(p_from timestamptz, p_until timestamptz)
returns timestamptz[] language sql immutable set search_path = '' as $$
  select array(select t from generate_series(p_from, p_until - interval '30 minutes', interval '30 minutes') t);
$$;

-- "Sat 16 Jan, 12:00 to 24:00", or with the day of the end when it is another one.
create function {{schema}}.event_when(p_from timestamptz, p_until timestamptz)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  a timestamp := {{schema}}.local_time(p_from);
  b timestamp := {{schema}}.local_time(p_until);
begin
  return to_char(a, 'FMDy FMDD FMMon, HH24:MI') || ' to ' || case
    when b::date = a::date then to_char(b, 'HH24:MI')
    when b = a::date + 1 then '24:00'
    else to_char(b, 'FMDy FMDD FMMon, HH24:MI') end;
end;
$$;

-- Days a hall is blocked besides the days of the event itself.
create function {{schema}}.setup_days(p_event {{schema}}.events)
returns int language sql stable security definer set search_path = '' as $$
  select {{schema}}.local_time(p_event.starts_at)::date - {{schema}}.local_time(p_event.setup_from)::date
    + {{schema}}.local_time(p_event.clear_until - interval '1 minute')::date
    - {{schema}}.local_time(p_event.ends_at - interval '1 minute')::date;
$$;

-- What an event is at this moment. One place, so that no list says something else.
create function {{schema}}.event_state(p_status text, p_hold timestamptz, p_starts timestamptz, p_ends timestamptz)
returns text language sql stable security definer set search_path = '' as $$
  select case when p_status is null or not {{schema}}.is_desk() then null
    when p_status = 'cancelled' then 'cancelled'
    when p_ends <= {{schema}}.clock() then 'over'
    when p_starts <= {{schema}}.clock() then 'now'
    when p_hold is not null then 'waiting' else 'booked' end;
$$;

-- The list of the Owner -------------------------------------------------------------------------------------

create function {{schema}}.save_hall(
  p_id uuid, p_name text, p_people int, p_hour bigint, p_day bigint, p_setup bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_feature('halls');
  if p_hour is null and p_day is null then
    raise exception 'Enter a price for one hour or for one day.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.halls (id, name, people, hour_minor, day_minor, setup_minor, created_at)
  values (coalesce(p_id, gen_random_uuid()), trim(p_name), p_people, p_hour, p_day, coalesce(p_setup, 0),
    {{schema}}.clock())
  on conflict (id) do update
  set name = excluded.name, people = excluded.people, hour_minor = excluded.hour_minor,
    day_minor = excluded.day_minor, setup_minor = excluded.setup_minor;
exception when unique_violation then
  raise exception '% is on the list already.', trim(p_name) using errcode = 'P0001';
end;
$$;

create function {{schema}}.remove_hall(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.lock_house();
  if exists (select 1 from {{schema}}.events where hall_id = p_id and status = 'booked'
    and clear_until > {{schema}}.clock()) then
    raise exception 'There are events in this hall.' using errcode = 'P0001';
  end if;
  update {{schema}}.halls set active = false where id = p_id;
end;
$$;

create function {{schema}}.save_event_package(p_id uuid, p_name text, p_per_guest boolean, p_price bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_feature('halls');
  insert into {{schema}}.event_packages (id, name, per_guest, price_minor)
  values (coalesce(p_id, gen_random_uuid()), trim(p_name), coalesce(p_per_guest, false), p_price)
  on conflict (id) do update
  set name = excluded.name, per_guest = excluded.per_guest, price_minor = excluded.price_minor;
exception when unique_violation then
  raise exception '% is on the list already.', trim(p_name) using errcode = 'P0001';
end;
$$;

create function {{schema}}.remove_event_package(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  update {{schema}}.event_packages set active = false where id = p_id;
end;
$$;

-- What belongs to an event counts on its day, not on the day it was booked. What is kept of a
-- cancelled one counts on the day it was cancelled.
create or replace function {{schema}}.line_day(p_bill uuid, p_kind text, p_event uuid)
returns date language sql stable security definer set search_path = '' as $$
  select greatest({{schema}}.today(), (
    select {{schema}}.local_time(e.starts_at)::date from {{schema}}.events e
    where p_kind <> 'kept' and e.id = coalesce(p_event, (select event_id from {{schema}}.bills where id = p_bill))));
$$;

-- An event ----------------------------------------------------------------------------------------------------

-- Its own bill, or the invoice of the company for the month of the event.
create function {{schema}}.event_bill(p_event {{schema}}.events)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_event.company_id is not null then
    return {{schema}}.company_bill(p_event.company_id, {{schema}}.local_time(p_event.starts_at)::date);
  end if;
  return (select id from {{schema}}.bills where event_id = p_event.id);
end;
$$;

-- The bill says what was agreed: lines that are still right stay, the others are taken back
-- and written again. What was added by hand is not touched.
create function {{schema}}.price_event(p_id uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
  v_hall text;
  v_bill uuid;
  v_days int;
  v_wanted jsonb;
  v_id uuid;
  v_line record;
  v_old uuid[] := '{}';
begin
  select * into v_event from {{schema}}.events where id = p_id;
  select name into v_hall from {{schema}}.halls where id = v_event.hall_id;
  v_bill := {{schema}}.event_bill(v_event);
  perform {{schema}}.lock_bill(v_bill);
  v_days := {{schema}}.setup_days(v_event);
  select coalesce(jsonb_agg(jsonb_build_object('kind', w.kind, 'what', w.what, 'amount', w.amount) order by w.place), '[]')
  into v_wanted
  from (
    select 1 as place, 'hall' as kind,
      v_hall || ', ' || {{schema}}.event_when(v_event.starts_at, v_event.ends_at) as what,
      case v_event.price_by
        when 'hour' then ceil(v_event.price_minor * extract(epoch from v_event.ends_at - v_event.starts_at) / 3600)
        else v_event.price_minor * ceil(extract(epoch from v_event.ends_at - v_event.starts_at) / 86400) end::bigint as amount
    where v_event.status = 'booked'
    union all
    select 2, 'hall', v_hall || ', setting up and clearing' || case when v_days > 1 then ', ' || v_days || ' days' else '' end,
      v_event.setup_minor * v_days
    where v_event.status = 'booked' and v_days > 0 and v_event.setup_minor > 0
    union all
    select 3, 'package', case
        when c.per_guest then c.name || ', ' || v_event.people || case v_event.people when 1 then ' guest' else ' guests' end
          || ' at ' || {{schema}}.money_text(c.price_minor, (select currency from {{schema}}.bills where id = v_bill))
        when c.count > 1 then c.count || ' x ' || c.name else c.name end,
      c.price_minor * case when c.per_guest then v_event.people else c.count end
    from {{schema}}.event_choices c where c.event_id = p_id and v_event.status = 'booked') w;
  for v_line in
    select l.id, l.kind, l.what, l.amount_minor, l.bill_id, l.day from {{schema}}.bill_lines l
    where l.event_id = p_id and l.reverses_id is null and l.kind in ('hall', 'package')
      and not exists (select 1 from {{schema}}.bill_lines r where r.reverses_id = l.id)
    order by l.created_at, l.id
  loop
    if v_line.bill_id = v_bill and v_line.day >= {{schema}}.local_time(v_event.starts_at)::date and v_wanted @> jsonb_build_array(
      jsonb_build_object('kind', v_line.kind, 'what', v_line.what, 'amount', v_line.amount_minor)) then
      v_wanted := (select coalesce(jsonb_agg(w order by i), '[]') from jsonb_array_elements(v_wanted) with ordinality t (w, i)
        where w <> jsonb_build_object('kind', v_line.kind, 'what', v_line.what, 'amount', v_line.amount_minor));
    else
      v_old := v_old || v_line.id;
    end if;
  end loop;
  -- The new lines first, so that a discount is measured on what the event costs now.
  -- A line somebody took off with a reason does not come back by itself.
  for v_line in
    select w ->> 'kind' as kind, w ->> 'what' as what, (w ->> 'amount')::bigint as amount
    from jsonb_array_elements(v_wanted) with ordinality t (w, i)
    where not exists (select 1 from {{schema}}.bill_lines l join {{schema}}.bill_lines r on r.reverses_id = l.id
      where l.event_id = p_id and l.bill_id = v_bill and l.kind = w ->> 'kind' and l.what = w ->> 'what'
        and l.amount_minor = (w ->> 'amount')::bigint and r.reason not like 'The event was changed%')
    order by i
  loop
    perform {{schema}}.write_line(null, v_bill, v_line.kind, v_line.what, v_line.amount, null, null, null, null,
      null, null, p_id);
  end loop;
  foreach v_id in array v_old loop
    perform {{schema}}.lock_bill((select bill_id from {{schema}}.bill_lines where id = v_id));
    perform {{schema}}.reverse_line(v_id, p_reason, null);
  end loop;
end;
$$;

-- Halls whose deposit never came are free again.
create function {{schema}}.release_halls()
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  for v_id in
    select e.id from {{schema}}.events e
    where e.status = 'booked' and e.hold_until < {{schema}}.clock()
      and not exists (select 1 from {{schema}}.bills b join {{schema}}.bill_payments p on p.bill_id = b.id
        where b.event_id = e.id and p.state = 'to_check')
    order by e.id
  loop
    perform {{schema}}.end_event(v_id, 'The deposit did not come in time');
  end loop;
end;
$$;

-- The time is free again, and nothing of it stays on the bill.
create function {{schema}}.end_event(p_id uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_line uuid;
begin
  delete from {{schema}}.hall_times where event_id = p_id;
  update {{schema}}.events
  set status = 'cancelled', hold_until = null, ended_at = {{schema}}.clock(), reason = trim(p_reason)
  where id = p_id;
  -- A discount first: it cannot be larger than what is left.
  for v_line in
    select l.id from {{schema}}.bill_lines l
    where (l.event_id = p_id or l.bill_id = (select id from {{schema}}.bills where event_id = p_id))
      and l.reverses_id is null and not exists (select 1 from {{schema}}.bill_lines r where r.reverses_id = l.id)
    order by l.kind <> 'discount', l.created_at, l.id
  loop
    perform {{schema}}.reverse_line(v_line, p_reason, null);
  end loop;
end;
$$;

create function {{schema}}.take_hall(p_event {{schema}}.events)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_other {{schema}}.events;
begin
  select e.* into v_other from {{schema}}.hall_times t join {{schema}}.events e on e.id = t.event_id
  where t.hall_id = p_event.hall_id and t.starts_at >= p_event.setup_from and t.starts_at < p_event.clear_until
    and t.event_id <> p_event.id
  order by t.starts_at limit 1;
  if v_other.id is not null then
    raise exception '% is not free then: %, with setting up and clearing %.',
      (select name from {{schema}}.halls where id = p_event.hall_id), v_other.name,
      {{schema}}.event_when(v_other.setup_from, v_other.clear_until) using errcode = 'P0001';
  end if;
  delete from {{schema}}.hall_times where event_id = p_event.id
    and (hall_id <> p_event.hall_id or starts_at < p_event.setup_from or starts_at >= p_event.clear_until);
  insert into {{schema}}.hall_times (hall_id, starts_at, event_id)
  select p_event.hall_id, t, p_event.id from unnest({{schema}}.half_hours(p_event.setup_from, p_event.clear_until)) t
  where not exists (select 1 from {{schema}}.hall_times x where x.event_id = p_event.id and x.starts_at = t);
exception when unique_violation then
  raise exception 'Somebody has just booked this hall. Choose another time.' using errcode = 'P0001';
end;
$$;

-- A new event, or changes to one that is still to come. Times are on the clock of the hotel.
create function {{schema}}.save_event(
  p_id uuid, p_name text, p_guest uuid, p_company uuid, p_hall uuid, p_setup timestamp, p_starts timestamp,
  p_ends timestamp, p_clear timestamp, p_by text, p_people int, p_packages jsonb, p_tables text, p_food_at time,
  p_pay_by date, p_note text, p_hold_hours int)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_zone text := coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia');
  v_old {{schema}}.events;
  v_new {{schema}}.events;
  v_hall {{schema}}.halls;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.require_feature('halls');
  perform {{schema}}.lock_house();
  perform {{schema}}.release_halls();
  select * into v_old from {{schema}}.events where id = p_id;
  if v_old.id is not null and v_old.status = 'cancelled' then
    raise exception 'This event was cancelled.' using errcode = 'P0001';
  elsif v_old.ends_at <= {{schema}}.clock() then
    raise exception 'This event is over.' using errcode = 'P0001';
  end if;
  select * into v_hall from {{schema}}.halls where id = p_hall;
  if v_hall.id is null or not v_hall.active and v_hall.id is distinct from v_old.hall_id then
    raise exception 'Choose a hall.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_name), '') is null then
    raise exception 'Enter a name for the event.' using errcode = 'P0001';
  end if;
  if coalesce(p_people, 0) < 1 then
    raise exception 'Enter how many people come.' using errcode = 'P0001';
  elsif p_people > v_hall.people then
    raise exception '% is for up to % people.', v_hall.name, v_hall.people using errcode = 'P0001';
  end if;
  p_setup := coalesce(p_setup, p_starts);
  p_clear := coalesce(p_clear, p_ends);
  if p_starts is null or p_ends is null or p_ends <= p_starts then
    raise exception 'The event ends before it starts.' using errcode = 'P0001';
  elsif p_setup > p_starts or p_clear < p_ends then
    raise exception 'Setting up is before the event, and clearing after it.' using errcode = 'P0001';
  elsif p_clear > p_setup + interval '14 days' then
    raise exception 'A hall can be booked for 14 days at most.' using errcode = 'P0001';
  elsif exists (select 1 from unnest(array[p_setup, p_starts, p_ends, p_clear]) t
    where extract(epoch from t)::bigint % 1800 <> 0) then
    raise exception 'Choose full or half hours, for example 12:00 or 12:30.' using errcode = 'P0001';
  elsif p_starts::date > {{schema}}.today() + 1095 then
    raise exception 'This is more than three years away.' using errcode = 'P0001';
  end if;

  v_new.id := coalesce(p_id, gen_random_uuid());
  v_new.name := trim(p_name);
  v_new.guest_id := p_guest;
  v_new.company_id := p_company;
  v_new.hall_id := p_hall;
  v_new.setup_from := p_setup at time zone v_zone;
  v_new.starts_at := p_starts at time zone v_zone;
  v_new.ends_at := p_ends at time zone v_zone;
  v_new.clear_until := p_clear at time zone v_zone;
  if (v_old.id is null or v_old.starts_at <> v_new.starts_at)
    and v_new.starts_at < {{schema}}.clock() - interval '1 hour' then
    raise exception 'This time is over.' using errcode = 'P0001';
  end if;
  -- The price of the list today, and the agreed one as long as hall and kind stay the same.
  v_new.price_by := p_by;
  v_new.price_minor := case p_by when 'hour' then v_hall.hour_minor when 'day' then v_hall.day_minor end;
  v_new.setup_minor := v_hall.setup_minor;
  if v_old.hall_id = p_hall then
    v_new.setup_minor := v_old.setup_minor;
    if v_old.price_by = p_by then
      v_new.price_minor := v_old.price_minor;
    end if;
  end if;
  if v_new.price_minor is null then
    raise exception '% has no such price. Choose by the hour or by the day.', v_hall.name using errcode = 'P0001';
  end if;

  if v_old.id is null then
    if p_company is not null then
      perform {{schema}}.require_feature('companies');
      if not (select active from {{schema}}.companies where id = p_company) then
        raise exception 'This company has no account any more.' using errcode = 'P0001';
      end if;
    end if;
    v_new.number := 'E-' || (1000 + {{schema}}.next_number('event'));
    insert into {{schema}}.events (id, number, name, guest_id, company_id, hall_id, setup_from, starts_at, ends_at,
      clear_until, people, price_by, price_minor, setup_minor, tables, food_at, note, hold_until, pay_by,
      created_at, created_by)
    values (v_new.id, v_new.number, v_new.name, p_guest, p_company, p_hall, v_new.setup_from, v_new.starts_at,
      v_new.ends_at, v_new.clear_until, p_people, p_by, v_new.price_minor, v_new.setup_minor,
      nullif(trim(p_tables), ''), p_food_at, nullif(trim(p_note), ''),
      case when p_company is null and p_hold_hours between 1 and 720
        then {{schema}}.clock() + make_interval(hours => p_hold_hours) end,
      case when p_company is null then coalesce(p_pay_by, p_starts::date) end, {{schema}}.clock(), (select auth.uid()));
    if p_company is null then
      insert into {{schema}}.bills (number, kind, event_id, title, currency)
      values (v_new.number, 'event', v_new.id, v_new.name,
        coalesce((select base_currency from {{schema}}.settings), 'USD'));
    end if;
  else
    if v_old.company_id is distinct from p_company then
      raise exception 'Who pays cannot be changed. Cancel this event and make a new one.' using errcode = 'P0001';
    elsif exists (select 1 from {{schema}}.bill_lines l join {{schema}}.bills b on b.id = l.bill_id
      where l.event_id = v_old.id and b.sent_at is not null) then
      raise exception 'The invoice with this event was already sent.' using errcode = 'P0001';
    end if;
    v_new.number := v_old.number;
    update {{schema}}.events
    set name = v_new.name, guest_id = p_guest, hall_id = p_hall, setup_from = v_new.setup_from,
      starts_at = v_new.starts_at, ends_at = v_new.ends_at, clear_until = v_new.clear_until, people = p_people,
      price_by = p_by, price_minor = v_new.price_minor, setup_minor = v_new.setup_minor,
      tables = nullif(trim(p_tables), ''), food_at = p_food_at, note = nullif(trim(p_note), ''),
      pay_by = case when p_company is null then coalesce(p_pay_by, p_starts::date) end
    where id = v_new.id;
  end if;
  update {{schema}}.bills
  set title = v_new.name, detail = {{schema}}.event_when(v_new.starts_at, v_new.ends_at) || ', ' || v_hall.name
  where event_id = v_new.id;

  delete from {{schema}}.event_choices c where c.event_id = v_new.id
    and not exists (select 1 from jsonb_array_elements(coalesce(p_packages, '[]')) x where (x ->> 'id')::uuid = c.package_id);
  insert into {{schema}}.event_choices (event_id, package_id, name, per_guest, price_minor, count)
  select v_new.id, k.id, k.name, k.per_guest, k.price_minor, coalesce((x ->> 'count')::int, 1)
  from jsonb_array_elements(coalesce(p_packages, '[]')) x
  join {{schema}}.event_packages k on k.id = (x ->> 'id')::uuid and (k.active or exists (
    select 1 from {{schema}}.event_choices o where o.event_id = v_new.id and o.package_id = k.id))
  on conflict (event_id, package_id) do update set count = excluded.count;

  perform {{schema}}.take_hall(v_new);
  perform {{schema}}.price_event(v_new.id, 'The event was changed');
  return v_new.number;
end;
$$;

-- Something else for this event: a tent, or more chairs.
create function {{schema}}.add_to_event(p_id uuid, p_event uuid, p_what text, p_amount bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
  v_bill uuid;
begin
  perform {{schema}}.require_desk();
  perform {{schema}}.lock_house();
  select * into v_event from {{schema}}.events where id = p_event;
  if v_event.status is distinct from 'booked' then
    raise exception 'This event was cancelled.' using errcode = 'P0001';
  elsif v_event.ends_at <= {{schema}}.clock() and not {{schema}}.is_office() then
    raise exception 'This event is over. Only the Manager or the Owner can add to its bill.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_what), '') is null or coalesce(p_amount, 0) not between 1 and 100000000 then
    raise exception 'Write down what it is and the amount.' using errcode = 'P0001';
  end if;
  v_bill := {{schema}}.event_bill(v_event);
  perform {{schema}}.lock_bill(v_bill);
  perform {{schema}}.write_line(p_id, v_bill, 'extra', trim(p_what), p_amount, null, null, null, null, null, null, p_event);
end;
$$;

-- Before it starts. When money was paid, the Manager says how much of it the hotel keeps; the
-- rest is given back as every other refund, by two people (HOT-07).
create function {{schema}}.cancel_event(p_id uuid, p_reason text, p_keep bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
  v_bill uuid;
  v_state record;
begin
  perform {{schema}}.require_desk();
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write down why.' using errcode = 'P0001';
  end if;
  perform {{schema}}.lock_house();
  select * into v_event from {{schema}}.events where id = p_id;
  if v_event.status is distinct from 'booked' then
    raise exception 'This event was cancelled already.' using errcode = 'P0001';
  elsif v_event.starts_at <= {{schema}}.clock() then
    raise exception 'This event has started. It cannot be cancelled any more.' using errcode = 'P0001';
  end if;
  if v_event.company_id is null then
    v_bill := {{schema}}.event_bill(v_event);
    perform {{schema}}.lock_bill(v_bill);
    select * into v_state from {{schema}}.bill_state(v_bill);
    if v_state.to_check > 0 then
      raise exception 'Money for this event is still to check. Look for it first.' using errcode = 'P0001';
    elsif v_state.paid > 0 and not {{schema}}.is_office() then
      raise exception 'Money was paid for this event. Only the Manager or the Owner can cancel it.' using errcode = 'P0001';
    elsif coalesce(p_keep, 0) not between 0 and greatest(v_state.paid, 0) then
      raise exception 'The hotel can keep % at most.',
        {{schema}}.money_text(greatest(v_state.paid, 0), (select currency from {{schema}}.bills where id = v_bill))
        using errcode = 'P0001';
    end if;
  end if;
  perform {{schema}}.end_event(p_id, p_reason);
  if v_bill is not null and coalesce(p_keep, 0) > 0 then
    perform {{schema}}.write_line(null, v_bill, 'kept', 'Kept, the event was cancelled', p_keep, null, null, null, null,
      null, null, p_id);
  end if;
end;
$$;

-- Rooms for the family or for the speakers. Each booking keeps its own bill.
create function {{schema}}.set_booking_event(p_booking uuid, p_event uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if p_event is not null and not exists (select 1 from {{schema}}.events where id = p_event and status = 'booked') then
    raise exception 'This event is no longer there.' using errcode = 'P0001';
  end if;
  update {{schema}}.bookings set event_id = p_event where id = p_booking;
end;
$$;

-- As before, with halls -----------------------------------------------------------------------------------------

create or replace function {{schema}}.deposit_came(p_bill uuid)
returns void language sql volatile security definer set search_path = '' as $$
  update {{schema}}.bookings set hold_until = null
  where hold_until is not null and id = (select booking_id from {{schema}}.bills where id = p_bill);
  update {{schema}}.events set hold_until = null
  where hold_until is not null and id = (select event_id from {{schema}}.bills where id = p_bill);
$$;

create or replace function {{schema}}.catch_up()
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  if exists (select 1 from {{schema}}.bookings b join {{schema}}.booking_rooms br on br.booking_id = b.id
      where b.hold_until < {{schema}}.clock() and br.status = 'booked')
    or exists (select 1 from {{schema}}.events where status = 'booked' and hold_until < {{schema}}.clock()) then
    perform {{schema}}.lock_house();
    perform {{schema}}.release_holds();
    perform {{schema}}.release_halls();
  end if;
  perform {{schema}}.count_nights();
end;
$$;

-- As in 0009: a company with an event to come is not done yet.
create or replace function {{schema}}.company_open(p_company uuid)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v_name text := (select name from {{schema}}.companies where id = p_company);
begin
  if exists (select 1 from {{schema}}.bookings b join {{schema}}.booking_rooms r on r.booking_id = b.id
    where b.company_id = p_company and r.status in ('booked', 'in')) then
    return format('Guests of %s are here or have a booking.', v_name);
  end if;
  if exists (select 1 from {{schema}}.events where company_id = p_company and status = 'booked'
    and ends_at > {{schema}}.clock()) then
    return format('%s has an event in a hall.', v_name);
  end if;
  if (select sum(s.balance) from {{schema}}.bills b cross join lateral {{schema}}.bill_state(b.id) s
    where b.company_id = p_company) <> 0 then
    return format('%s has not paid everything yet, or has paid too much.', v_name);
  end if;
  return null;
end;
$$;

create or replace view {{schema}}.bill_list with (security_invoker = true) as
select b.id, b.number, b.kind, b.detail, b.currency, b.booking_id, coalesce(k.guest_id, e.guest_id) as guest_id,
  coalesce(k.guest_name, b.title) as guest_name, coalesce(k.guest_phone, g.phone) as guest_phone, k.room_numbers,
  k.from_date, k.until_date,
  coalesce(k.status, case {{schema}}.event_state(e.status, e.hold_until, e.starts_at, e.ends_at)
    when 'cancelled' then 'cancelled' when 'over' then 'out' when 'now' then 'in' when 'waiting' then 'booked'
    when 'booked' then 'booked' end, 'other') as status,
  l.charged_minor, l.discount_minor, l.tax_minor, p.paid_minor, p.to_check_minor,
  l.charged_minor + l.discount_minor - p.paid_minor as balance_minor,
  -- What nobody has paid or sent yet.
  l.charged_minor + l.discount_minor - p.paid_minor - p.to_check_minor as open_minor,
  b.left_open_at, b.left_open_by, b.left_open_reason, coalesce(b.pay_by, e.pay_by) as pay_by,
  b.company_id, b.month, b.sent_at, b.sent_by, b.due, k.company_name,
  -- Nights that are agreed and not on the bill yet. What the company pays is on no bill of the guest.
  (select coalesce(sum(n.price_minor), 0)::bigint from {{schema}}.booking_nights n
    join {{schema}}.booking_rooms r on r.id = n.booking_room_id
    where not coalesce((select c.pays_room from {{schema}}.companies c where c.id = k.company_id), false)
      and r.booking_id = b.booking_id and r.status in ('booked', 'in') and not exists (
      select 1 from {{schema}}.bill_lines x where x.booking_room_id = r.id
        and (x.night = n.night or x.kind = 'day_use'))) as coming_minor,
  b.event_id
from {{schema}}.bills b
left join {{schema}}.booking_list k on k.id = b.booking_id
left join {{schema}}.events e on e.id = b.event_id
left join {{schema}}.guests g on g.id = e.guest_id
join lateral (
  select coalesce(sum(amount_minor) filter (where kind <> 'discount'), 0)::bigint as charged_minor,
    coalesce(sum(amount_minor) filter (where kind = 'discount'), 0)::bigint as discount_minor,
    coalesce(sum(x.tax_minor), 0)::bigint as tax_minor
  from {{schema}}.bill_lines x where x.bill_id = b.id) l on true
join lateral (
  select coalesce(sum(counts_minor) filter (where state = 'counted'), 0)::bigint as paid_minor,
    coalesce(sum(counts_minor) filter (where state = 'to_check'), 0)::bigint as to_check_minor
  from {{schema}}.bill_payments x where x.bill_id = b.id) p on true;

-- As in 0009, with halls under "other".
create or replace view {{schema}}.company_invoices with (security_invoker = true) as
select b.id, b.company_id, b.number, b.month, b.detail, b.currency, b.sent_at, b.due,
  l.nights, l.rooms_minor, l.meals_minor, l.other_minor, l.total_minor,
  l.total_minor - p.paid_minor as balance_minor, l.total_minor - p.paid_minor - p.to_check_minor as open_minor
from {{schema}}.bills b
join lateral (
  select (count(*) filter (where kind = 'night' and reverses_id is null)
      - count(*) filter (where kind = 'night' and reverses_id is not null))::int as nights,
    coalesce(sum(amount_minor) filter (where kind in ('night', 'day_use', 'late')), 0)::bigint as rooms_minor,
    coalesce(sum(amount_minor) filter (where kind = 'food'), 0)::bigint as meals_minor,
    coalesce(sum(amount_minor) filter (where kind not in ('night', 'day_use', 'late', 'food')), 0)::bigint as other_minor,
    coalesce(sum(amount_minor), 0)::bigint as total_minor
  from {{schema}}.bill_lines x where x.bill_id = b.id) l on true
join lateral (
  select coalesce(sum(counts_minor) filter (where state = 'counted'), 0)::bigint as paid_minor,
    coalesce(sum(counts_minor) filter (where state = 'to_check'), 0)::bigint as to_check_minor
  from {{schema}}.bill_payments x where x.bill_id = b.id) p on true
where b.kind = 'company';

-- One row for each event.
create view {{schema}}.event_list with (security_invoker = true) as
select e.id, e.number, e.name, e.guest_id, g.name as contact, g.phone, e.company_id, c.name as company_name,
  e.hall_id, h.name as hall_name, e.setup_from, e.starts_at, e.ends_at, e.clear_until, e.people, e.price_by,
  e.price_minor, e.setup_minor, e.tables, e.food_at, e.note, e.hold_until, e.pay_by, e.reason, e.created_at,
  {{schema}}.event_state(e.status, e.hold_until, e.starts_at, e.ends_at) as state,
  b.id as bill_id, coalesce(b.currency, (select base_currency from {{schema}}.settings), 'USD') as currency,
  (select coalesce(sum(l.amount_minor), 0)::bigint from {{schema}}.bill_lines l
    where l.event_id = e.id or l.bill_id = b.id) as total_minor,
  (select coalesce(sum(p.counts_minor), 0)::bigint from {{schema}}.bill_payments p
    where p.bill_id = b.id and p.state = 'counted') as paid_minor
from {{schema}}.events e
join {{schema}}.guests g on g.id = e.guest_id
join {{schema}}.halls h on h.id = e.hall_id
left join {{schema}}.companies c on c.id = e.company_id
left join {{schema}}.bills b on b.event_id = e.id;
revoke all on {{schema}}.event_list from anon, authenticated;
grant select on {{schema}}.event_list to authenticated;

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
  elsif p_id = 'halls' then
    select count(*) into n from {{schema}}.events where status = 'booked' and ends_at > {{schema}}.clock();
    if n > 0 then
      return case when n = 1 then 'One event is' else n || ' events are' end || ' still to come. Finish that first.';
    end if;
    select count(*) into n from {{schema}}.bills b cross join lateral {{schema}}.bill_state(b.id) s
    where b.kind = 'event' and s.balance <> 0;
    if n > 0 then
      return case when n = 1 then 'The bill of one event is' else 'The bills of ' || n || ' events are' end
        || ' still open. Finish that first.';
    end if;
  end if;
  return null;
end;
$$;

-- Who reads what ------------------------------------------------------------------------------------------------

select {{schema}}.private_read_only(array['events']);
select {{schema}}.read_only(array['halls', 'event_packages', 'event_choices', 'hall_times']);
create policy halls_read on {{schema}}.halls for select to authenticated using ((select {{schema}}.is_desk()));
create policy event_packages_read on {{schema}}.event_packages
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy events_read on {{schema}}.events for select to authenticated using ((select {{schema}}.is_desk()));
create policy event_choices_read on {{schema}}.event_choices
  for select to authenticated using ((select {{schema}}.is_desk()));
create policy hall_times_read on {{schema}}.hall_times
  for select to authenticated using ((select {{schema}}.is_desk()));
revoke insert, update, delete, truncate on {{schema}}.hall_times from service_role;

select {{schema}}.close_functions(
  array['event_state', 'save_hall', 'remove_hall', 'save_event_package', 'remove_event_package', 'save_event',
    'add_to_event', 'cancel_event', 'set_booking_event', 'catch_up'],
  array['times_must_match', 'half_hours', 'event_when', 'setup_days', 'event_bill', 'price_event', 'release_halls',
    'end_event', 'take_hall', 'line_day', 'deposit_came', 'company_open', 'feature_open_work']);
