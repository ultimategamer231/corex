-- The Hospital & Clinic demo only (demo_clinic), after the shared demo layer:
-- - phone numbers people type when they book are never kept: a made-up number takes their
--   place, and the date of birth is left out;
-- - a visitor cannot change what the booking page offers for everybody.

-- Mixed into the made-up numbers, so the typed number cannot be worked out from them.
-- The reset empties it and the next number makes a new one.
create table {{schema}}.demo_number_key (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
alter table {{schema}}.demo_number_key enable row level security;
revoke all on {{schema}}.demo_number_key from public, anon, authenticated;

create function {{schema}}.demo_booking_typed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_secret text;
begin
  if coalesce(current_setting('corex.demo_seeding', true), '') = 'on' then
    return new;
  end if;
  new.date_of_birth := null;
  -- +231 00 is not in use. The number of a sample patient stays, so reception can match it.
  if new.phone not like '+23100%' and not exists (
    select 1 from {{schema}}.patients p
    where p.is_seed and {{schema}}.phone_key(p.phone) = {{schema}}.phone_key(new.phone)
  ) then
    insert into {{schema}}.demo_number_key (id) values (true) on conflict do nothing;
    select k.secret into v_secret from {{schema}}.demo_number_key k;
    new.phone := '+23100' || lpad((
      ('x' || left(encode(extensions.hmac(new.phone, v_secret, 'sha256'), 'hex'), 15))::bit(60)::bigint
        % 100000000)::text, 8, '0');
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.demo_booking_typed() from public, anon, authenticated;
create trigger demo_booking_typed before insert or update of phone, date_of_birth
  on {{schema}}.bookings for each row execute function {{schema}}.demo_booking_typed();

-- What the center decides for everybody.
create function {{schema}}.demo_keep_booking()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'You cannot change online booking in the demo.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
declare
  v_table text;
begin
  foreach v_table in array array['opening_hours', 'booking_doctors', 'days_off'] loop
    execute format(
      'create trigger demo_keep_booking before insert or update or delete on {{schema}}.%I
       for each row execute function {{schema}}.demo_keep_booking()', v_table);
  end loop;
end;
$$;

create trigger demo_keep_booking_insert before insert on {{schema}}.services
  for each row when (new.online or new.online_name is not null or new.online_hint is not null)
  execute function {{schema}}.demo_keep_booking();
create trigger demo_keep_booking_update before update on {{schema}}.services
  for each row when ((new.online, new.online_name, new.online_hint)
                     is distinct from (old.online, old.online_name, old.online_hint))
  execute function {{schema}}.demo_keep_booking();

select {{schema}}.demo_prepare();
