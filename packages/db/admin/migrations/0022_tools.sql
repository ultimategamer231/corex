-- Free accounts of Corex Tools (docs/tools-plan.md, rules ACC-01 to ACC-09).
--
-- These people are not users of Supabase Auth and get no access to anything here: public
-- sign-up stays off. The server of Corex Tools calls the tools_* functions at the end, and
-- each answers for one phone or one code. An address that has no account yet, a code and a
-- phone's secret are stored only as hashes made with a key that the server has.

create table {{schema}}.tools_people (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (email = lower(trim(email)) and length(email) between 5 and 254 and email ~ '^[^@\s]+@[^@\s]+$'),
  name text not null check (length(trim(name)) between 1 and 80),
  -- The answer to "Send me tips and news from Corex", and when it was given.
  news boolean not null default false,
  news_at timestamptz not null default now(),
  -- For the stop link in every newsletter. It can do one thing: end the news (ACC-08).
  stop_code uuid not null default gen_random_uuid() unique,
  first_tool text check (first_tool in ('qr', 'invoices', 'cv', 'pdf')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- The one email before an unused account is deleted.
  warned_at timestamptz
);
create index tools_people_created_at_idx on {{schema}}.tools_people (created_at desc);
create index tools_people_last_seen_at_idx on {{schema}}.tools_people (last_seen_at);

create table {{schema}}.tools_phones (
  token_hash text primary key check (length(token_hash) = 64),
  person_id uuid not null references {{schema}}.tools_people (id) on delete cascade,
  -- A shared computer: signed in until the browser closes, and never longer than this.
  shared boolean not null default false,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index tools_phones_person_id_idx on {{schema}}.tools_phones (person_id);
create index tools_phones_expires_at_idx on {{schema}}.tools_phones (expires_at);

-- One code per address. Whether the address has an account is never looked at here, so
-- nothing about it can be learned from the answer or from its time (ACC-04).
create table {{schema}}.tools_codes (
  address_hash text primary key check (length(address_hash) = 64),
  code_hash text not null check (length(code_hash) = 64),
  tries integer not null default 0,
  sent_at timestamptz not null default now(),
  expires_at timestamptz not null
);

-- Access ---------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['tools_people', 'tools_phones', 'tools_codes']
  loop
    execute format('alter table {{schema}}.%1$s enable row level security', t);
    execute format('revoke all on {{schema}}.%1$s from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;

-- Corex Admin shows the list. The tables have no activity log on purpose: that log cannot be
-- changed, so names and addresses must never get into it (ACC-09). What an admin does is
-- logged by the functions below, without them.
grant select on {{schema}}.tools_people to authenticated;
create policy tools_people_read on {{schema}}.tools_people for select to authenticated
  using ((select {{schema}}.current_admin_ok()));

-- An admin deletes an account, for example when a person asks for it by email.
create function {{schema}}.tools_remove_person(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not coalesce({{schema}}.current_admin_ok(), false) then
    raise exception 'You do not have permission to do this' using errcode = '42501';
  end if;
  delete from {{schema}}.tools_people where id = p_person;
  if not found then
    raise exception 'This account was not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.log_event('system', 'delete', 'Deleted a Corex Tools account',
    {{schema}}.current_admin_id(), 'admin', 'tools_people', p_person::text);
end;
$$;
revoke execute on function {{schema}}.tools_remove_person(uuid) from public, anon, service_role;
grant execute on function {{schema}}.tools_remove_person(uuid) to authenticated;

-- For the server only --------------------------------------------------------------------

-- What a person may see of the account, and until when this phone is signed in.
create function {{schema}}.tools_person_json(p {{schema}}.tools_people, p_phone_hash text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('email', p.email, 'name', p.name, 'news', p.news, 'newsAt', p.news_at,
    'firstTool', p.first_tool, 'since', p.created_at, 'until', x.expires_at, 'shared', x.shared)
  from {{schema}}.tools_phones x
  where x.token_hash = p_phone_hash;
$$;

-- Stores a new code, or says why not (ACC-03, ACC-06):
--   'send'  the server may send this code now
--   'wait'  the last code for this address is less than a minute old
--   'often' too many codes for this address, or from this visitor
--   'full'  the codes of today are used up
create function {{schema}}.tools_start_code(p_address_hash text, p_visitor_hash text, p_code_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two taps at the same moment are answered one after the other.
  perform pg_advisory_xact_lock(hashtextextended('corex.tools_code.' || p_address_hash, 0));
  delete from {{schema}}.tools_codes where expires_at < now() - interval '1 hour';
  if exists (
    select 1 from {{schema}}.tools_codes c
    where c.address_hash = p_address_hash and c.sent_at > now() - interval '1 minute'
  ) then
    return 'wait';
  end if;
  -- The visitor first: somebody over the limit must not use up the codes of other people.
  if not {{schema}}.hit_rate_limit('tools:visitor:' || p_visitor_hash, 20, 3600) then
    return 'often';
  end if;
  if not {{schema}}.hit_rate_limit('tools:address:' || p_address_hash, 5, 3600) then
    return 'often';
  end if;
  -- Resend's free plan has 100 emails a day; the rest is for Corex's own.
  if not {{schema}}.hit_rate_limit('tools:codes', 60, 86400) then
    return 'full';
  end if;
  insert into {{schema}}.tools_codes (address_hash, code_hash, expires_at)
  values (p_address_hash, p_code_hash, now() + interval '10 minutes')
  on conflict (address_hash) do update
    set code_hash = excluded.code_hash, tries = 0, sent_at = now(), expires_at = excluded.expires_at;
  return 'send';
end;
$$;

-- The email could not be sent: the person can ask again without waiting, and it is not
-- counted for the address or for the day. It stays counted for the visitor, so that nobody
-- can try without an end.
create function {{schema}}.tools_forget_code(p_address_hash text, p_code_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from {{schema}}.tools_codes
  where address_hash = p_address_hash and code_hash = p_code_hash;
  if not found then
    return;
  end if;
  update {{schema}}.rate_limits r set hits = greatest(r.hits - 1, 0)
  where (r.key = 'tools:address:' || p_address_hash
      and r.window_start = to_timestamp(floor(extract(epoch from now()) / 3600) * 3600))
    or (r.key = 'tools:codes'
      and r.window_start = to_timestamp(floor(extract(epoch from now()) / 86400) * 86400));
end;
$$;

-- 'good', 'wrong', or 'over' when there is no code left to try (ACC-03). The row stays
-- locked until the caller is done, so a code is used once.
create function {{schema}}.tools_try_code(p_address_hash text, p_code_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code {{schema}}.tools_codes%rowtype;
begin
  select * into v_code from {{schema}}.tools_codes c
  where c.address_hash = p_address_hash for update;
  if not found or v_code.expires_at <= now() or v_code.tries >= 5 then
    return 'over';
  end if;
  if v_code.code_hash = p_code_hash then
    return 'good';
  end if;
  update {{schema}}.tools_codes set tries = tries + 1 where address_hash = p_address_hash;
  return case when v_code.tries + 1 >= 5 then 'over' else 'wrong' end;
end;
$$;

-- Signs a phone in with a code, and makes the account when the address is new. Without a
-- name a new address gets the answer 'name', and the code stays good for the second step.
create function {{schema}}.tools_sign_in(
  p_email text,
  p_address_hash text,
  p_code_hash text,
  p_phone_hash text,
  p_name text default null,
  p_news boolean default false,
  p_tool text default null,
  p_shared boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text := {{schema}}.tools_try_code(p_address_hash, p_code_hash);
  v_person {{schema}}.tools_people%rowtype;
begin
  if v_state <> 'good' then
    return jsonb_build_object('state', v_state);
  end if;
  select * into v_person from {{schema}}.tools_people p where p.email = p_email for update;
  if not found then
    if length(trim(coalesce(p_name, ''))) = 0 then
      return jsonb_build_object('state', 'name');
    end if;
    insert into {{schema}}.tools_people (email, name, news, first_tool)
    values (p_email, trim(p_name), coalesce(p_news, false), p_tool)
    returning * into v_person;
  else
    -- An empty box is not a "no" from somebody who said yes before.
    update {{schema}}.tools_people p
    set last_seen_at = now(), warned_at = null,
      news = p.news or coalesce(p_news, false),
      news_at = case when coalesce(p_news, false) and not p.news then now() else p.news_at end
    where p.id = v_person.id
    returning * into v_person;
  end if;
  delete from {{schema}}.tools_codes where address_hash = p_address_hash;
  insert into {{schema}}.tools_phones (token_hash, person_id, shared, expires_at)
  values (p_phone_hash, v_person.id, coalesce(p_shared, false),
    now() + case when coalesce(p_shared, false) then interval '12 hours' else interval '90 days' end);
  -- The 20 newest phones stay signed in.
  delete from {{schema}}.tools_phones x
  where x.person_id = v_person.id and x.token_hash not in (
    select y.token_hash from {{schema}}.tools_phones y
    where y.person_id = v_person.id order by y.last_seen_at desc, y.token_hash limit 20
  );
  return jsonb_build_object('state', 'in', 'person', {{schema}}.tools_person_json(v_person, p_phone_hash));
end;
$$;

-- The account of a signed-in phone, or null. Being used renews the 90 days.
create function {{schema}}.tools_me(p_phone_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone {{schema}}.tools_phones%rowtype;
  v_person {{schema}}.tools_people%rowtype;
begin
  select * into v_phone from {{schema}}.tools_phones x
  where x.token_hash = p_phone_hash and x.expires_at > now();
  if not found then
    return null;
  end if;
  -- Written once a day at most.
  if v_phone.last_seen_at < now() - interval '1 day' then
    -- The account before the phone, in the order that deleting takes them. The other way
    -- round, the two could wait for each other.
    update {{schema}}.tools_people p set last_seen_at = now(), warned_at = null
    where p.id = v_phone.person_id;
    update {{schema}}.tools_phones x
    set last_seen_at = now(),
      expires_at = case when x.shared then x.expires_at else now() + interval '90 days' end
    where x.token_hash = p_phone_hash;
  end if;
  select * into v_person from {{schema}}.tools_people p where p.id = v_phone.person_id;
  return {{schema}}.tools_person_json(v_person, p_phone_hash);
end;
$$;

-- "This computer is shared": the sign-in ends with the browser, and after 12 hours at the
-- latest.
create function {{schema}}.tools_share(p_phone_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  update {{schema}}.tools_phones
  set shared = true, expires_at = least(expires_at, now() + interval '12 hours')
  where token_hash = p_phone_hash;
$$;

-- Without p_news the answer about news stays as it is: a phone that was away does not know
-- that the person said no in the meantime.
create function {{schema}}.tools_change(p_phone_hash text, p_name text, p_news boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person {{schema}}.tools_people%rowtype;
begin
  update {{schema}}.tools_people p
  set name = trim(p_name), news = coalesce(p_news, p.news), last_seen_at = now(), warned_at = null,
    news_at = case when p.news <> p_news then now() else p.news_at end
  from {{schema}}.tools_phones x
  where x.token_hash = p_phone_hash and x.expires_at > now() and p.id = x.person_id
  returning p.* into v_person;
  if not found then
    return null;
  end if;
  return {{schema}}.tools_person_json(v_person, p_phone_hash);
end;
$$;

-- Another email address, proven with a code sent to it. 'taken' is said only to somebody
-- who can read the mail of that address.
create function {{schema}}.tools_change_email(
  p_phone_hash text, p_email text, p_address_hash text, p_code_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_state text;
  v_person {{schema}}.tools_people%rowtype;
begin
  select x.person_id into v_id from {{schema}}.tools_phones x
  where x.token_hash = p_phone_hash and x.expires_at > now();
  if not found then
    return jsonb_build_object('state', 'out');
  end if;
  v_state := {{schema}}.tools_try_code(p_address_hash, p_code_hash);
  if v_state <> 'good' then
    return jsonb_build_object('state', v_state);
  end if;
  if exists (select 1 from {{schema}}.tools_people p where p.email = p_email and p.id <> v_id) then
    return jsonb_build_object('state', 'taken');
  end if;
  update {{schema}}.tools_people p set email = p_email where p.id = v_id returning * into v_person;
  delete from {{schema}}.tools_codes where address_hash = p_address_hash;
  return jsonb_build_object('state', 'in', 'person', {{schema}}.tools_person_json(v_person, p_phone_hash));
end;
$$;

create function {{schema}}.tools_sign_out(p_phone_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from {{schema}}.tools_phones where token_hash = p_phone_hash;
$$;

-- Deletes the account itself and signs out every phone (ACC-05).
create function {{schema}}.tools_delete(p_phone_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from {{schema}}.tools_people p
  using {{schema}}.tools_phones x
  where x.token_hash = p_phone_hash and x.expires_at > now() and p.id = x.person_id;
  return found;
end;
$$;

-- The stop link of a newsletter. True also when the news was stopped before.
create function {{schema}}.tools_stop_news(p_stop_code uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.tools_people
  set news = false, news_at = case when news then now() else news_at end
  where stop_code = p_stop_code;
  return found;
end;
$$;

-- Accounts without a visit for two years get one email, and go 30 days later. The server
-- calls tools_unused, sends the email, and then tools_warned for each one that was sent.
create function {{schema}}.tools_unused(p_limit integer default 10)
returns table (id uuid, email text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.email, p.name from {{schema}}.tools_people p
  where p.last_seen_at < now() - interval '2 years' and p.warned_at is null
  order by p.last_seen_at, p.id
  -- What was already sent today counts, however often the job runs.
  limit greatest(0, least(p_limit, 50) - (
    select count(*) from {{schema}}.tools_people w where w.warned_at > now() - interval '20 hours'
  ));
$$;

create function {{schema}}.tools_warned(p_person uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update {{schema}}.tools_people set warned_at = now()
  where id = p_person and warned_at is null and last_seen_at < now() - interval '2 years';
$$;

create function {{schema}}.tools_clean_up()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from {{schema}}.tools_codes where expires_at < now();
  delete from {{schema}}.tools_phones where expires_at < now();
  -- The scrambled addresses behind the limits, whose longest window is one hour. The count of
  -- the day's emails holds no address and must live as long as its day.
  delete from {{schema}}.rate_limits
  where key like 'tools:%'
    and window_start < now() - case when key = 'tools:codes' then interval '2 days'
                                    else interval '2 hours' end;
  -- A visit after the email clears warned_at.
  delete from {{schema}}.tools_people where warned_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['tools_start_code(text, text, text)', 'tools_forget_code(text, text)',
    'tools_sign_in(text, text, text, text, text, boolean, text, boolean)', 'tools_me(text)',
    'tools_share(text)',
    'tools_change(text, text, boolean)', 'tools_change_email(text, text, text, text)',
    'tools_sign_out(text)', 'tools_delete(text)', 'tools_stop_news(uuid)', 'tools_unused(integer)',
    'tools_warned(uuid)', 'tools_clean_up()']
  loop
    execute format('revoke execute on function {{schema}}.%s from public, anon, authenticated', f);
    execute format('grant execute on function {{schema}}.%s to service_role', f);
  end loop;
  foreach f in array array['tools_person_json({{schema}}.tools_people, text)', 'tools_try_code(text, text)']
  loop
    execute format('revoke execute on function {{schema}}.%s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
