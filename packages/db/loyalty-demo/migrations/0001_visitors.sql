-- The Loyalty demo only (demo_loyalty), after the shared demo layer:
-- - every visitor gets a guest of their own, with three visits on the card;
-- - the visitor can move that guest on to the next visit, since a real card takes weeks;
-- - phone numbers people type are never kept: a made-up number takes their place;
-- - sample guests keep their names, and dishes marked sold out come back by themselves.

-- Mixed into the made-up numbers, so the typed number cannot be worked out from them.
-- The reset empties it and the next number makes a new one.
create table {{schema}}.demo_number_key (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
alter table {{schema}}.demo_number_key enable row level security;
revoke all on {{schema}}.demo_number_key from public, anon, authenticated;

-- The same number always gives the same made-up one (+231 00 is not in use), so joining
-- twice and looking a guest up by number work as they do for clients.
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
grant execute on function {{schema}}.demo_phone(text) to service_role;

-- Set for guests made for a visitor by `demo_visitor`, which removes them again.
alter table {{schema}}.guests add column demo_visitor boolean not null default false;

create function {{schema}}.demo_guest_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('corex.demo_seeding', true), '') = 'on' then
    return new;
  end if;
  new.phone := {{schema}}.demo_phone(new.phone);
  if tg_op = 'UPDATE' and old.is_seed and (select auth.uid()) is not null
    and (new.name, new.phone, new.birthday_month, new.erased_at)
      is distinct from (old.name, {{schema}}.demo_phone(old.phone), old.birthday_month, old.erased_at)
  then
    raise exception 'You cannot change sample records in the demo. Add your own record to try this.'
      using errcode = '42501';
  end if;
  -- A sample guest keeps the sample number.
  if tg_op = 'UPDATE' and old.is_seed then
    new.phone := old.phone;
  end if;
  return new;
end;
$$;
create trigger demo_guest_guard before insert or update of name, phone, birthday_month, erased_at
  on {{schema}}.guests for each row execute function {{schema}}.demo_guest_guard();

-- What the sample menu says, and when a visitor last changed it.
alter table {{schema}}.menu_items
  add column demo_available boolean not null default true,
  add column demo_changed_at timestamptz;

create function {{schema}}.demo_menu_note()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.demo_available := new.available;
  elsif new.available is distinct from old.available then
    new.demo_changed_at := now();
  end if;
  return new;
end;
$$;
create trigger demo_menu_note before insert or update of available on {{schema}}.menu_items
  for each row execute function {{schema}}.demo_menu_note();

-- Visits before today, so the card is not empty.
create function {{schema}}.demo_past_visits(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_card uuid;
  v_program {{schema}}.programs := {{schema}}.current_program();
  v_today date := {{schema}}.today();
  v_staff uuid;
begin
  if v_program.id is null
    or exists (select 1 from {{schema}}.visits where guest_id = p_guest) then
    return;
  end if;
  select user_id into v_staff from {{schema}}.memberships
  where role = 'waiter' and status = 'active' order by created_at, user_id limit 1;
  insert into {{schema}}.cards (guest_id, program_id, number) values (p_guest, v_program.id, 1)
  returning id into v_card;
  insert into {{schema}}.visits
    (id, guest_id, card_id, visit_no, date, bill_minor, staff_id, created_at)
  select gen_random_uuid(), p_guest, v_card, n, v_today - days, bill, v_staff,
    now() - make_interval(days => days)
  from (values (1, 24, 1850), (2, 15, 2400), (3, 6, 1600)) as past (n, days, bill);
end;
$$;
revoke execute on function {{schema}}.demo_past_visits(uuid) from public, anon, authenticated;

-- A new guest for this visitor's browser. Guests of earlier visitors go after four hours,
-- so the owner's lists stay readable.
create function {{schema}}.demo_visitor(p_token_hash text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old uuid[];
  v_codes text[];
  v_name text;
  v_id uuid;
begin
  -- One at a time: two visitors at once must not get the same name or tidy the same rows.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.demo_visitor'));
  if {{schema}}.device_guest(p_token_hash) is not null then
    return;
  end if;

  select array_agg(distinct g.id) into v_old
  from {{schema}}.guests g join {{schema}}.guest_devices d on d.guest_id = g.id
  where g.demo_visitor
    and not exists (
      select 1 from {{schema}}.guest_devices x
      where x.guest_id = g.id and x.created_at > now() - interval '4 hours');
  if v_old is not null then
    select array_agg(code) into v_codes from (
      select code from {{schema}}.guests where id = any (v_old)
      union select code from {{schema}}.rewards where guest_id = any (v_old)
    ) c;
    update {{schema}}.guests set referred_by = null where referred_by = any (v_old);
    update {{schema}}.visits set reward_id = null where guest_id = any (v_old);
    delete from {{schema}}.messages where guest_id = any (v_old);
    delete from {{schema}}.ratings where guest_id = any (v_old);
    delete from {{schema}}.visits where guest_id = any (v_old);
    delete from {{schema}}.rewards where guest_id = any (v_old) or friend_id = any (v_old);
    delete from {{schema}}.cards where guest_id = any (v_old);
    delete from {{schema}}.guests where id = any (v_old);
    delete from {{schema}}.codes where code = any (v_codes);
  end if;
  update {{schema}}.menu_items set available = demo_available
  where is_seed and available <> demo_available and demo_changed_at < now() - interval '30 minutes';

  select n.name into v_name
  from unnest(array['Mary Kollie', 'James Wesseh', 'Hawa Tokpah', 'Prince Gaye', 'Esther Yarkpai',
    'Samuel Kerkula', 'Fatu Donzo', 'Joseph Suah', 'Musu Gbelee', 'Daniel Kesselly',
    'Grace Paye', 'Moses Tweh', 'Bendu Swaray', 'Peter Nyepan', 'Ruth Giddings',
    'Alfred Karmo', 'Tenneh Vesselee', 'John Sirleaf-Tarr', 'Naomi Boakai', 'Victor Saydee'])
    with ordinality as n (name, position)
  order by exists (select 1 from {{schema}}.guests g where g.name = n.name and g.demo_visitor),
    n.position
  limit 1;
  insert into {{schema}}.guests
    (code, name, phone, birthday_month, consent, consent_at, table_id, demo_visitor, created_at)
  values ({{schema}}.new_code(v_name), v_name, {{schema}}.demo_phone(p_token_hash),
    extract(month from {{schema}}.today())::int, true, now() - interval '24 days',
    (select id from {{schema}}.tables where active order by created_at, label limit 1), true,
    now() - interval '24 days')
  returning id into v_id;
  insert into {{schema}}.guest_devices (guest_id, token_hash) values (v_id, p_token_hash);
  perform {{schema}}.demo_past_visits(v_id);
end;
$$;
revoke execute on function {{schema}}.demo_visitor(text) from public, anon, authenticated;
grant execute on function {{schema}}.demo_visitor(text) to service_role;

-- Moves the visitor's own guest on: a new card gets its three earlier visits, and a card
-- stamped today moves to the day after, so the next visit can happen now. False when there
-- is nothing to do.
create function {{schema}}.demo_next_visit(p_token_hash text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := {{schema}}.device_guest(p_token_hash);
  v_today date := {{schema}}.today();
  v_visit uuid;
begin
  if v_id is null or exists (select 1 from {{schema}}.guests where id = v_id and is_seed) then
    return false;
  end if;
  perform 1 from {{schema}}.guests where id = v_id for update;
  if not exists (select 1 from {{schema}}.visits where guest_id = v_id and status = 'posted') then
    if exists (select 1 from {{schema}}.visits where guest_id = v_id) then
      return false;
    end if;
    perform {{schema}}.demo_past_visits(v_id);
    return true;
  end if;
  if not exists (select 1 from {{schema}}.visits
    where guest_id = v_id and status = 'posted' and date = v_today) then
    return false;
  end if;
  update {{schema}}.visits set date = date - 1 where guest_id = v_id;
  update {{schema}}.rewards set valid_from = valid_from - 1, valid_until = valid_until - 1
  where guest_id = v_id and source = 'card';
  -- One rating a day: oldest first, so no two meet on the same date.
  for v_visit in select id from {{schema}}.ratings where guest_id = v_id order by date loop
    update {{schema}}.ratings set date = date - 1 where id = v_visit;
  end loop;
  return true;
end;
$$;
revoke execute on function {{schema}}.demo_next_visit(text) from public, anon, authenticated;
grant execute on function {{schema}}.demo_next_visit(text) to service_role;

select {{schema}}.demo_prepare();
