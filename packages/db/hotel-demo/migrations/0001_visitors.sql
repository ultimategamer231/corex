-- The Hotel demo only (demo_hotel), after the shared demo layer:
-- - visitors do the work of the house with the sample bookings (check in, move, take money, leave),
--   but nobody can empty the sample house: it is the same for the next visitor;
-- - phone numbers, e-mails and ID numbers people type are never kept;
-- - rooms, prices, rules and the words of the messages stay as they are.

-- Mixed into the made-up numbers, so the typed number cannot be worked out from them.
-- The reset empties it and the next number makes a new one.
create table {{schema}}.demo_number_key (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
alter table {{schema}}.demo_number_key enable row level security;
revoke all on {{schema}}.demo_number_key from public, anon, authenticated;

-- The same number always gives the same made-up one (+231 00 is not in use), so the front desk
-- still sees that two bookings come from the same phone.
create function {{schema}}.demo_phone(p_phone text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_secret text;
begin
  if p_phone is null or p_phone like '+23100%' then
    return p_phone;
  end if;
  insert into {{schema}}.demo_number_key (id) values (true) on conflict do nothing;
  select secret into v_secret from {{schema}}.demo_number_key;
  return '+23100' || lpad((
    ('x' || left(encode(extensions.hmac(p_phone, v_secret, 'sha256'), 'hex'), 15))::bit(60)::bigint
      % 100000000)::text, 8, '0');
end;
$$;
revoke execute on function {{schema}}.demo_phone(text) from public, anon, authenticated;

create function {{schema}}.demo_typed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('corex.demo_seeding', true), '') = 'on' then
    return new;
  end if;
  if tg_table_name = 'guest_ids' then
    new.number := 'SAMPLE ' || upper(left(md5(random()::text), 6));
  else
    if tg_op = 'INSERT' or new.phone is distinct from old.phone then
      new.phone := {{schema}}.demo_phone(new.phone);
    end if;
    if tg_op = 'INSERT' or new.email is distinct from old.email then
      new.email := null;
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.demo_typed() from public, anon, authenticated;
create trigger demo_typed before insert or update on {{schema}}.guests
  for each row execute function {{schema}}.demo_typed();
create trigger demo_typed before insert or update on {{schema}}.companies
  for each row execute function {{schema}}.demo_typed();
create trigger demo_typed before insert or update on {{schema}}.guest_ids
  for each row execute function {{schema}}.demo_typed();

-- As in the shared layer, but moving a booking or a hall takes nights and hours away and gives
-- others, so those rows of the sample house may go. Whether the booking itself may end is decided
-- below.
create or replace function {{schema}}.demo_seed_guard()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.is_seed := coalesce(current_setting('corex.demo_seeding', true), '') = 'on';
    return new;
  end if;
  if coalesce(current_setting('corex.demo_seeding', true), '') = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'UPDATE' then
    new.is_seed := old.is_seed;
  end if;
  if old.is_seed and (select auth.uid()) is not null
    and (current_user = 'authenticated' or (tg_op = 'DELETE' and tg_table_name not in
      ('room_nights', 'booking_nights', 'hall_times', 'event_choices'))) then
    raise exception 'You cannot change sample records in the demo. Add your own record to try this.'
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- The columns named in the trigger never change on a sample record.
create function {{schema}}.demo_keep_sample()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
begin
  if old.is_seed and (select auth.uid()) is not null
    and coalesce(current_setting('corex.demo_seeding', true), '') <> 'on'
    and exists (select 1 from unnest(tg_argv) c where v_new -> c is distinct from v_old -> c) then
    raise exception 'You cannot change sample records in the demo. Add your own record to try this.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

do $$
declare
  v_row record;
begin
  for v_row in select * from (values
    ('guests', 'name,phone,email,note'),
    ('bookings', 'guest_id,note'),
    ('booking_rooms', 'guest_name'),
    ('events', 'name,guest_id,company_id,tables,note'),
    ('companies', 'name,contact,phone,email,address,note,pay_days,active'),
    ('menu_items', 'part,name,price_minor,active'),
    ('repairs', 'place,what'),
    ('found_things', 'place,what'),
    ('expenses', 'what,detail,amount_minor')
  ) as t (name, closed)
  loop
    execute format(
      'create trigger demo_keep_sample before update on {{schema}}.%I
       for each row execute function {{schema}}.demo_keep_sample(%s)',
      v_row.name,
      (select string_agg(quote_literal(c), ', ') from unnest(string_to_array(v_row.closed, ',')) c));
  end loop;
end;
$$;

-- A sample booking or event does not end because somebody presses Cancel. When the time to pay is
-- over it does, as in every hotel.
create function {{schema}}.demo_keep_booked()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.is_seed and (select auth.uid()) is not null
    and coalesce(current_setting('corex.demo_seeding', true), '') <> 'on'
    and coalesce(case tg_table_name
      when 'events' then (to_jsonb(old) ->> 'hold_until')::timestamptz
      else (select hold_until from {{schema}}.bookings where id = (to_jsonb(old) ->> 'booking_id')::uuid)
    end, 'infinity') > now() then
    raise exception 'You cannot cancel sample bookings in the demo. Make your own booking to try this.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.demo_keep_booked() from public, anon, authenticated;
create trigger demo_keep_booked before update on {{schema}}.booking_rooms
  for each row when (new.status in ('cancelled', 'no_show') and old.status is distinct from new.status)
  execute function {{schema}}.demo_keep_booked();
create trigger demo_keep_booked before update on {{schema}}.events
  for each row when (new.status = 'cancelled' and old.status is distinct from new.status)
  execute function {{schema}}.demo_keep_booked();

-- What a hotel decides for everybody: a visitor would change it for all others.
create function {{schema}}.demo_keep_settings()
returns trigger language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('corex.demo_seeding', true), '') <> 'on'
    and (select auth.uid()) is not null then
    raise exception 'You cannot change settings in the demo.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['rules', 'room_types', 'seasons', 'halls', 'event_packages', 'extras',
    'message_texts', 'desk_computers', 'company_prices']
  loop
    execute format(
      'create trigger demo_keep_settings before insert or update or delete on {{schema}}.%I
       for each row execute function {{schema}}.demo_keep_settings()', v_table);
  end loop;
end;
$$;
create trigger demo_keep_settings before insert or delete on {{schema}}.rooms
  for each row execute function {{schema}}.demo_keep_settings();
-- Cleaning is part of the work, so only the room itself is kept.
create trigger demo_keep_settings_update before update on {{schema}}.rooms
  for each row when ((new.number, new.type_id, new.floor, new.active)
                     is distinct from (old.number, old.type_id, old.floor, old.active))
  execute function {{schema}}.demo_keep_settings();

-- Every bill in Liberian dollars uses the rate, so it stays one that makes sense.
create function {{schema}}.demo_sane_rate()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.lrd_per_usd not between 150 and 250 then
    raise exception 'In the demo, choose a rate between 150 and 250.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger demo_sane_rate before insert or update on {{schema}}.rates
  for each row execute function {{schema}}.demo_sane_rate();

select {{schema}}.demo_prepare();
