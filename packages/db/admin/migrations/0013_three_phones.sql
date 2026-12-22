-- Corex Admin for Android: at most 3 phones per person (owner, 2026-12-22; was 5 in
-- 0012). Only the limit in register_admin_device changes.

-- Sets up this phone, or refreshes it when the app starts, and links the current
-- session to it. Called by the app's server route as the signed-in admin.
--   A new phone needs a session signed in with the authenticator code, a name, and
--   fewer than 3 phones already set up for this admin.
--   A known phone of this admin gets its app version, push token and last use updated.
--   A removed phone, or one set up by someone else, is refused.
-- A push token moves to this phone if another phone had it (a reinstalled app).
create or replace function {{schema}}.register_admin_device(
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
        where d.admin_id = v_admin_id and d.removed_at is null) >= 3 then
      raise exception 'You already have 3 phones set up; remove one first' using errcode = '23514';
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
