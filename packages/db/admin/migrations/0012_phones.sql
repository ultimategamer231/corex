-- Corex Admin for Android, block M1 (docs/admin-android-plan.md, approved by the owner
-- on 2026-12-22). Phones set up in the app, each person's notification choices, and
-- phone sessions (decision A2): a session linked to a phone that is still set up ends
-- after 7 days without use, or after the trusted-device limit (7 or 30 days) since its
-- sign-in, instead of after the inactivity limit. Computers keep the inactivity limit.
-- Removing a phone, or its owner, ends its sessions at once (AUTH-07).

-- New tables in the activity log; phone secrets never reach it (LOG-05).
create or replace function {{schema}}.audit_area(p_table_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_table_name in ('admin_sessions') then 'sign_in'
    when p_table_name in ('admins', 'trusted_devices', 'admin_tokens', 'memberships', 'admin_devices',
      'notification_prefs') then 'team'
    when p_table_name in ('leads', 'lead_activities') then 'leads'
    when p_table_name in ('clients', 'client_contacts', 'contracts', 'deployments', 'client_documents', 'files',
      'support_tickets')
      then 'clients'
    when p_table_name in ('invoices', 'invoice_lines', 'receipts', 'invoice_links') then 'invoices'
    when p_table_name in ('payments', 'expenses') then 'payments'
    when p_table_name in ('subscriptions', 'renewal_reminders') then 'subscriptions'
    when p_table_name in ('settings', 'price_list_items') then 'settings'
    else 'system'
  end;
$$;

create or replace function {{schema}}.audit_noun(p_table_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_table_name
    when 'admins' then 'admin'
    when 'admin_sessions' then 'verified sign-in session'
    when 'trusted_devices' then 'trusted device'
    when 'admin_tokens' then 'one-time link'
    when 'settings' then 'settings'
    when 'leads' then 'lead'
    when 'lead_activities' then 'lead note'
    when 'clients' then 'client'
    when 'client_contacts' then 'client contact'
    when 'contracts' then 'contract'
    when 'deployments' then 'deployment'
    when 'subscriptions' then 'subscription'
    when 'client_documents' then 'client document'
    when 'price_list_items' then 'price list item'
    when 'invoices' then 'invoice'
    when 'invoice_lines' then 'invoice line'
    when 'payments' then 'payment'
    when 'receipts' then 'receipt'
    when 'invoice_links' then 'client view link'
    when 'expenses' then 'expense'
    when 'support_tickets' then 'support item'
    when 'admin_devices' then 'phone'
    when 'notification_prefs' then 'notification choices'
    else replace(p_table_name, '_', ' ') || ' record'
  end;
$$;

create or replace function {{schema}}.audit_redact(p_row jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_row is null then null
    else p_row - array['token_hash', 'code_hash', 'password', 'secret', 'code', 'token',
      'push_token', 'install_hash']
  end;
$$;

-- A phone set up in the Corex Admin app. The app keeps a random install secret; only
-- its SHA-256 hash is stored here. The push token is read only by the server.
create table {{schema}}.admin_devices (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references {{schema}}.admins (id),
  name text not null check (length(trim(name)) between 1 and 60),
  platform text not null default 'android' check (platform in ('android')),
  app_version text not null check (app_version ~ '^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$'),
  install_hash text not null unique check (install_hash ~ '^[0-9a-f]{64}$'),
  push_token text check (push_token is null or length(push_token) between 20 and 4096),
  -- How long the app may stay in the background before it locks (decision A10).
  lock_after_minutes integer not null default 1 check (lock_after_minutes in (0, 1, 5, 15)),
  last_used_at timestamptz not null default now(),
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index admin_devices_admin_idx on {{schema}}.admin_devices (admin_id);

-- Each person's notification choices (decision A5 defaults). No row means the defaults.
create table {{schema}}.notification_prefs (
  admin_id uuid primary key references {{schema}}.admins (id),
  new_leads boolean not null default true,
  payments boolean not null default true,
  systems boolean not null default true,
  daily_summary boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- The phone a session was opened in, if any.
alter table {{schema}}.admin_sessions
  add column device_id uuid references {{schema}}.admin_devices (id);
create index admin_sessions_device_idx on {{schema}}.admin_sessions (device_id)
  where device_id is not null;

alter table {{schema}}.admin_devices enable row level security;
alter table {{schema}}.notification_prefs enable row level security;

create trigger admin_devices_updated_at before update on {{schema}}.admin_devices
  for each row execute function {{schema}}.set_updated_at();
create trigger notification_prefs_updated_at before update on {{schema}}.notification_prefs
  for each row execute function {{schema}}.set_updated_at();

-- Phones are removed, never deleted; a removed phone stays removed and loses its push
-- token. Its owner and install secret never change.
create function {{schema}}.admin_devices_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Phones are never deleted; remove them instead' using errcode = '23514';
  end if;
  if new.admin_id is distinct from old.admin_id or new.install_hash is distinct from old.install_hash then
    raise exception 'A phone''s owner and install cannot change' using errcode = '23514';
  end if;
  if old.removed_at is not null and new.removed_at is null then
    raise exception 'A removed phone cannot be restored; set it up again' using errcode = '23514';
  end if;
  if new.removed_at is not null then
    new.push_token := null;
  end if;
  return new;
end;
$$;

create trigger admin_devices_guard
  before update or delete on {{schema}}.admin_devices
  for each row execute function {{schema}}.admin_devices_guard();

-- Removing a phone ends every session opened in it.
create function {{schema}}.admin_devices_after_remove()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.admin_sessions set revoked_at = now()
  where device_id = new.id and revoked_at is null;
  return new;
end;
$$;

create trigger admin_devices_after_remove
  after update on {{schema}}.admin_devices
  for each row
  when (old.removed_at is null and new.removed_at is not null)
  execute function {{schema}}.admin_devices_after_remove();

-- Removing an admin removes their phones too (extends AUTH-07).
create function {{schema}}.admins_remove_devices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.admin_devices set removed_at = now()
  where admin_id = new.id and removed_at is null;
  return new;
end;
$$;

create trigger admins_remove_devices
  after update on {{schema}}.admins
  for each row
  when (old.status <> 'removed' and new.status = 'removed')
  execute function {{schema}}.admins_remove_devices();

revoke execute on function {{schema}}.admin_devices_guard() from public, anon, authenticated;
revoke execute on function {{schema}}.admin_devices_after_remove() from public, anon, authenticated;
revoke execute on function {{schema}}.admins_remove_devices() from public, anon, authenticated;

-- Trusted-device limit in days (AUTH-06), from Settings: 7 or 30, default 30.
create function {{schema}}.trusted_device_days()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select case when s.config ->> 'trusted_device_days' in ('7', '30')
       then (s.config ->> 'trusted_device_days')::integer end
     from {{schema}}.settings s),
    30
  );
$$;

-- Whether a session is still within its limits: the inactivity limit (AUTH-05), or for a
-- session opened in a phone that is still set up, 7 days without use and the
-- trusted-device limit since its sign-in (decision A2).
create function {{schema}}.session_is_current(
  p_last_seen timestamptz,
  p_verified timestamptz,
  p_device_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_device_id is not null and exists (
      select 1 from {{schema}}.admin_devices d where d.id = p_device_id and d.removed_at is null
    )
    then p_last_seen > now() - interval '7 days'
      and p_verified > now() - make_interval(days => {{schema}}.trusted_device_days())
    else p_last_seen > now() - make_interval(mins => {{schema}}.admin_timeout_minutes())
  end;
$$;

revoke execute on function {{schema}}.trusted_device_days() from public, anon;
revoke execute on function {{schema}}.session_is_current(timestamptz, timestamptz, uuid) from public, anon;
grant execute on function {{schema}}.trusted_device_days() to authenticated, service_role;
grant execute on function {{schema}}.session_is_current(timestamptz, timestamptz, uuid)
  to authenticated, service_role;

-- AUTH-01 and AUTH-05 as in 0002, with the phone limits.
create or replace function {{schema}}.current_admin_ok()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from {{schema}}.admins a
    join {{schema}}.admin_sessions s on s.user_id = a.user_id
    where a.user_id = (select auth.uid())
      and a.status = 'active'
      and s.session_id::text = (select auth.jwt() ->> 'session_id')
      and s.revoked_at is null
      and {{schema}}.session_is_current(s.last_seen_at, s.verified_at, s.device_id)
  );
$$;

-- As in 0002, with the phone limits; a phone's "last used" follows its session.
create or replace function {{schema}}.admin_session_state()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session_id text := (select auth.jwt() ->> 'session_id');
  v_status text;
  v_session {{schema}}.admin_sessions%rowtype;
begin
  if v_uid is null then
    return 'not_admin';
  end if;
  select a.status into v_status from {{schema}}.admins a where a.user_id = v_uid;
  if v_status is distinct from 'active' then
    return 'not_admin';
  end if;
  select * into v_session
  from {{schema}}.admin_sessions s
  where s.session_id::text = v_session_id and s.user_id = v_uid and s.revoked_at is null;
  if not found then
    return 'unverified';
  end if;
  if not {{schema}}.session_is_current(v_session.last_seen_at, v_session.verified_at, v_session.device_id) then
    update {{schema}}.admin_sessions set revoked_at = now() where id = v_session.id;
    return 'expired';
  end if;
  if v_session.last_seen_at < now() - interval '1 minute' then
    update {{schema}}.admin_sessions set last_seen_at = now() where id = v_session.id;
    if v_session.device_id is not null then
      update {{schema}}.admin_devices set last_used_at = now()
      where id = v_session.device_id and removed_at is null;
    end if;
  end if;
  return 'ok';
end;
$$;

-- Sets up this phone, or refreshes it when the app starts, and links the current
-- session to it. Called by the app's server route as the signed-in admin.
--   A new phone needs a session signed in with the authenticator code, a name, and
--   fewer than 5 phones already set up for this admin.
--   A known phone of this admin gets its app version, push token and last use updated.
--   A removed phone, or one set up by someone else, is refused.
-- A push token moves to this phone if another phone had it (a reinstalled app).
create function {{schema}}.register_admin_device(
  p_install_hash text,
  p_app_version text,
  p_name text default null,
  p_push_token text default null
)
returns table (id uuid, name text, lock_after_minutes integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_admin_id uuid;
  v_session {{schema}}.admin_sessions%rowtype;
  v_device {{schema}}.admin_devices%rowtype;
begin
  if not {{schema}}.current_admin_ok() then
    raise exception 'Sign in to the admin first' using errcode = '42501';
  end if;
  select a.id into v_admin_id from {{schema}}.admins a where a.user_id = (select auth.uid());
  select * into v_session from {{schema}}.admin_sessions s
  where s.session_id::text = (select auth.jwt() ->> 'session_id') and s.revoked_at is null;

  select * into v_device from {{schema}}.admin_devices d where d.install_hash = p_install_hash;
  if found then
    if v_device.admin_id <> v_admin_id then
      raise exception 'This phone is set up for someone else' using errcode = '42501';
    end if;
    if v_device.removed_at is not null then
      raise exception 'This phone was removed; set it up again' using errcode = '55000';
    end if;
  else
    if v_session.method <> 'authenticator' then
      raise exception 'Sign in with your authenticator code to set up a phone' using errcode = '28000';
    end if;
    if p_name is null or length(trim(p_name)) = 0 then
      raise exception 'Give this phone a name' using errcode = '22023';
    end if;
    perform pg_advisory_xact_lock(hashtext('corex.admin_devices.' || v_admin_id::text));
    if (select count(*) from {{schema}}.admin_devices d
        where d.admin_id = v_admin_id and d.removed_at is null) >= 5 then
      raise exception 'You already have 5 phones set up; remove one first' using errcode = '23514';
    end if;
    insert into {{schema}}.admin_devices (admin_id, name, app_version, install_hash)
    values (v_admin_id, trim(p_name), p_app_version, p_install_hash)
    returning * into v_device;
  end if;

  if p_push_token is not null then
    update {{schema}}.admin_devices set push_token = null
    where push_token = p_push_token and admin_devices.id <> v_device.id;
  end if;
  update {{schema}}.admin_devices
  set app_version = p_app_version,
      push_token = coalesce(p_push_token, admin_devices.push_token),
      last_used_at = now()
  where admin_devices.id = v_device.id;
  update {{schema}}.admin_sessions set device_id = v_device.id
  where admin_sessions.id = v_session.id and admin_sessions.device_id is distinct from v_device.id;

  return query
  select d.id, d.name, d.lock_after_minutes from {{schema}}.admin_devices d where d.id = v_device.id;
end;
$$;

revoke execute on function {{schema}}.register_admin_device(text, text, text, text) from public, anon;
grant execute on function {{schema}}.register_admin_device(text, text, text, text) to authenticated;

-- Access: verified admins see the team's phones (never their install hash or push
-- token) and their own notification choices. Every write is made by server code with
-- the service role after its own checks, or by register_admin_device.
revoke all on {{schema}}.admin_devices from authenticated;
grant select (id, admin_id, name, platform, app_version, lock_after_minutes, last_used_at, removed_at,
  created_at, updated_at) on {{schema}}.admin_devices to authenticated;
create policy admin_devices_read on {{schema}}.admin_devices
  for select to authenticated using ((select {{schema}}.current_admin_ok()));

revoke insert, update, delete on {{schema}}.notification_prefs from authenticated;
create policy notification_prefs_read on {{schema}}.notification_prefs
  for select to authenticated using (
    (select {{schema}}.current_admin_ok())
    and admin_id = (select a.id from {{schema}}.admins a where a.user_id = (select auth.uid()))
  );

-- History: a phone's set-up, name, lock time and removal, and every change of
-- notification choices. App version, push token and last use are not history.
create trigger audit_row after insert or delete on {{schema}}.admin_devices
  for each row execute function {{schema}}.audit_row();
create trigger audit_row_change after update on {{schema}}.admin_devices
  for each row
  when (
    old.name is distinct from new.name
    or old.lock_after_minutes is distinct from new.lock_after_minutes
    or old.removed_at is distinct from new.removed_at
  )
  execute function {{schema}}.audit_row();
select {{schema}}.enable_audit('{{schema}}.notification_prefs');
