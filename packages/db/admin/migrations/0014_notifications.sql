-- Corex Admin for Android, block M4 (docs/admin-android-plan.md, Section 4): who gets a
-- phone notification.

-- Whether a phone can receive notifications, for Settings. The push token itself stays
-- readable by the server only.
alter table {{schema}}.admin_devices
  add column notifications_on boolean generated always as (push_token is not null) stored;
grant select (notifications_on) on {{schema}}.admin_devices to authenticated;

-- The phones to notify about p_kind: set up, with a push token, belonging to an active
-- admin who wants this kind (decision A5 defaults without a choice). A phone that was
-- signed out gets nothing until someone signs in on it again; one that is only waiting to
-- be unlocked still does. p_except leaves out the person who caused it. 'test' ignores
-- the choices and goes to p_only's phones.
create function {{schema}}.notification_targets(
  p_kind text,
  p_except uuid default null,
  p_only uuid default null
)
returns table (device_id uuid, push_token text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_kind not in ('new_leads', 'payments', 'systems', 'daily_summary', 'test') then
    raise exception 'Unknown kind of notification' using errcode = '22023';
  end if;
  if p_kind = 'test' and p_only is null then
    raise exception 'A test goes to one person' using errcode = '22023';
  end if;
  return query
  select d.id, d.push_token
  from {{schema}}.admin_devices d
  join {{schema}}.admins a on a.id = d.admin_id
  left join {{schema}}.notification_prefs p on p.admin_id = a.id
  where a.status = 'active'
    and d.removed_at is null
    and d.push_token is not null
    and (p_except is null or a.id <> p_except)
    and (p_only is null or a.id = p_only)
    and case p_kind
      when 'new_leads' then coalesce(p.new_leads, true)
      when 'payments' then coalesce(p.payments, true)
      when 'systems' then coalesce(p.systems, true)
      when 'daily_summary' then coalesce(p.daily_summary, false)
      else true
    end
    and exists (
      select 1 from {{schema}}.admin_sessions s where s.device_id = d.id and s.revoked_at is null
    );
end;
$$;

revoke execute on function {{schema}}.notification_targets(text, uuid, uuid) from public, anon, authenticated;
grant execute on function {{schema}}.notification_targets(text, uuid, uuid) to service_role;

-- Old counters were deleted using the calling limit's own window, whatever limit they
-- belonged to, so a 15-minute limit reset hourly ones early. They are now kept for two
-- days; the longest window is one day. Otherwise as in web/0001_leads.sql.
create or replace function {{schema}}.hit_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into {{schema}}.rate_limits (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = {{schema}}.rate_limits.hits + 1
  returning hits into v_hits;
  delete from {{schema}}.rate_limits
  where window_start < now() - greatest(interval '2 days', make_interval(secs => 2 * p_window_seconds));
  return v_hits <= p_limit;
end;
$$;
