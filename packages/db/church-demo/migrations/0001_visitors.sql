-- The Church demo only (demo_church), after the shared demo layer:
-- - a visitor opens the page of one sample member, without a link from the office;
-- - phone numbers people type are never kept: a made-up number takes their place;
-- - sample records keep their names and amounts, but the work on them can go on: a visitor
--   approves an expense, checks a payment, signs a certificate or follows somebody up.

-- Mixed into the made-up numbers, so the typed number cannot be worked out from them.
-- The reset empties it and the next number makes a new one.
create table {{schema}}.demo_number_key (
  id boolean primary key default true check (id),
  secret text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
alter table {{schema}}.demo_number_key enable row level security;
revoke all on {{schema}}.demo_number_key from public, anon, authenticated;

-- The same number always gives the same made-up one (+231 00 is not in use), so a guest
-- who comes twice is still one person.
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

create function {{schema}}.demo_typed_number()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('corex.demo_seeding', true), '') <> 'on'
    and (tg_op = 'INSERT' or new.phone is distinct from old.phone) then
    new.phone := {{schema}}.demo_phone(new.phone);
  end if;
  return new;
end;
$$;
revoke execute on function {{schema}}.demo_typed_number() from public, anon, authenticated;
create trigger demo_typed_number before insert or update of phone on {{schema}}.members
  for each row execute function {{schema}}.demo_typed_number();
create trigger demo_typed_number before insert or update of phone on {{schema}}.guests
  for each row execute function {{schema}}.demo_typed_number();
create trigger demo_typed_number before insert or update of phone on {{schema}}.contacts
  for each row execute function {{schema}}.demo_typed_number();

-- Of a sample record only the columns named in the trigger may change, and it is never
-- cancelled. Deleting one is stopped by the shared demo layer.
create function {{schema}}.demo_keep_sample()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_open text[] := array['is_seed'] || tg_argv;
begin
  if coalesce(current_setting('corex.demo_seeding', true), '') = 'on'
    or (select auth.uid()) is null or not old.is_seed then
    return new;
  end if;
  if to_jsonb(new) - v_open is distinct from to_jsonb(old) - v_open
    or (to_jsonb(new) ->> 'status' = 'cancelled' and to_jsonb(old) ->> 'status' <> 'cancelled') then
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
    ('members', 'family_id,family_role'),
    ('children', ''),
    ('excuses', 'until_date'),
    ('departments', ''),
    ('services', ''),
    ('guests', ''),
    ('gifts', 'status,reference,reason,decided_by,decided_at,emptied'),
    ('campaigns', ''),
    ('pledges', ''),
    ('expenses', 'status,decided_by,decided_at,paid_minor,paid_on,paid_by,method,reference,reason'),
    ('contacts', 'department_id,follower,stage,stage_on,next_step,next_on,member_id,reason'),
    ('events', ''),
    ('event_parts', ''),
    ('broadcasts', ''),
    ('certificates', 'status,signed_by,signed_at,church,signer,preparer'),
    ('member_phones', 'giving_at,giving_by,giving_code,seen_on')
  ) as t (name, open)
  loop
    execute format(
      'create trigger demo_keep_sample before update on {{schema}}.%I
       for each row execute function {{schema}}.demo_keep_sample(%s)',
      v_row.name,
      (select coalesce(string_agg(quote_literal(c), ', '), '')
       from unnest(string_to_array(v_row.open, ',')) c));
  end loop;
end;
$$;

-- What a church decides for everybody: a visitor would change it for all others.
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
  foreach v_table in array array['branches', 'plan', 'staff_branches', 'department_heads',
    'service_times', 'giving_types', 'giving_name_access', 'message_texts']
  loop
    execute format(
      'create trigger demo_keep_settings before insert or update or delete on {{schema}}.%I
       for each row execute function {{schema}}.demo_keep_settings()', v_table);
  end loop;
end;
$$;

-- Opens the sample member's page in this visitor's browser, with giving open as if the
-- treasurer had done it. What earlier visitors left on that page goes after a few hours.
create function {{schema}}.demo_member(p_token_hash text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member uuid;
begin
  perform pg_advisory_xact_lock(hashtext('{{schema}}.demo_member'));
  select id into v_member from {{schema}}.members where is_seed and number = 'CCC-0214';
  if v_member is null then
    raise exception 'The sample member is missing.' using errcode = 'P0002';
  end if;
  delete from {{schema}}.member_phones
  where member_id = v_member and not is_seed and created_at < now() - interval '4 hours';
  delete from {{schema}}.gifts
  where member_id = v_member and not is_seed and from_member and status = 'waiting'
    and created_at < now() - interval '2 hours';
  insert into {{schema}}.member_phones (member_id, token_hash, label, giving_code, giving_at, giving_by)
  values (v_member, p_token_hash, 'This phone', {{schema}}.new_giving_code(), now(),
    (select user_id from {{schema}}.memberships
     where role = 'treasurer' and status = 'active' order by created_at, user_id limit 1))
  on conflict (token_hash) do nothing;
end;
$$;
revoke execute on function {{schema}}.demo_member(text) from public, anon, authenticated;
grant execute on function {{schema}}.demo_member(text) to service_role;

select {{schema}}.demo_prepare();
