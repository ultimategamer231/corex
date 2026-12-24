-- Corex Church, block C3: services, checking in at the door, guests, who is away, and the
-- attendance of departments.

-- Services -------------------------------------------------------------------------

-- What happens every week. The services of today and tomorrow are made from it.
create table {{schema}}.service_times (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references {{schema}}.branches (id),
  name text not null check (length(trim(name)) between 1 and 60),
  -- 0 is Sunday, as in extract(dow).
  weekday int not null check (weekday between 0 and 6),
  starts_at time not null,
  -- Everybody is expected at a main service: only those count for "not seen" (CHU-03).
  is_main boolean not null default true,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index service_times_branch_idx on {{schema}}.service_times (branch_id) where active;

create table {{schema}}.services (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references {{schema}}.branches (id),
  -- Empty for a service that is held once.
  service_time_id uuid references {{schema}}.service_times (id),
  name text not null check (length(trim(name)) between 1 and 60),
  service_date date not null,
  starts_at time not null,
  is_main boolean not null default true,
  cancelled boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (service_time_id, service_date)
);
create index services_branch_idx on {{schema}}.services (branch_id, service_date desc, starts_at);

-- One row per member and service, whoever scans and however often (CHU-01).
create table {{schema}}.attendance (
  service_id uuid not null references {{schema}}.services (id),
  member_id uuid not null references {{schema}}.members (id),
  -- When it happened, not when the phone reached the internet (CHU-02).
  checked_in_at timestamptz not null,
  method text not null check (method in ('scan', 'name', 'office')),
  checked_in_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (service_id, member_id)
);
create index attendance_member_idx on {{schema}}.attendance (member_id);

create table {{schema}}.guests (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references {{schema}}.services (id),
  name text not null check (length(trim(name)) between 1 and 120),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  invited_by text check (length(trim(invited_by)) between 1 and 120),
  invited_by_member uuid references {{schema}}.members (id),
  wants_visit boolean not null default false,
  wants_prayer boolean not null default false,
  wants_membership boolean not null default false,
  came_at timestamptz not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index guests_service_idx on {{schema}}.guests (service_id);
create index guests_invited_idx on {{schema}}.guests (invited_by_member)
  where invited_by_member is not null;

-- Departments ----------------------------------------------------------------------

create table {{schema}}.department_meetings (
  id uuid primary key default gen_random_uuid(),
  department_id uuid not null references {{schema}}.departments (id),
  held_on date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (department_id, held_on)
);
create table {{schema}}.department_attendance (
  meeting_id uuid not null references {{schema}}.department_meetings (id) on delete cascade,
  member_id uuid not null references {{schema}}.members (id),
  primary key (meeting_id, member_id)
);
create index department_attendance_member_idx on {{schema}}.department_attendance (member_id);

-- A new branch starts with a Sunday service, so its first Sunday works.
create function {{schema}}.branches_first_service()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into {{schema}}.service_times (branch_id, name, weekday, starts_at)
  values (new.id, 'Sunday service', 0, '09:00');
  return new;
end;
$$;
create trigger branches_first_service after insert on {{schema}}.branches
  for each row execute function {{schema}}.branches_first_service();
insert into {{schema}}.service_times (branch_id, name, weekday, starts_at)
select id, 'Sunday service', 0, '09:00' from {{schema}}.branches;

-- Keeping services -----------------------------------------------------------------

-- `p_active` false: no longer every week. Services already held stay.
create function {{schema}}.save_service_time(
  p_id uuid, p_branch uuid, p_name text, p_weekday int, p_starts_at time, p_main boolean,
  p_active boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_branch uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select branch_id into v_branch from {{schema}}.service_times where id = v_id for update;
  perform {{schema}}.require_branch(coalesce(v_branch, p_branch));
  insert into {{schema}}.service_times (id, branch_id, name, weekday, starts_at, is_main, active)
  values (v_id, p_branch, trim(p_name), p_weekday, p_starts_at, p_main, p_active)
  on conflict (id) do update set name = excluded.name, weekday = excluded.weekday,
    starts_at = excluded.starts_at, is_main = excluded.is_main, active = excluded.active;
  -- Services made ahead, where nobody has come yet, follow. None is deleted: a phone without
  -- internet may already hold check-ins for it, and those bring it back.
  update {{schema}}.services s
  set name = trim(p_name), starts_at = p_starts_at, is_main = p_main,
    cancelled = not held, service_time_id = case when held then v_id end
  from (select u.id, p_active and extract(dow from u.service_date) = p_weekday as held
        from {{schema}}.services u) k
  where k.id = s.id and s.service_time_id = v_id and s.service_date >= {{schema}}.today()
    and not s.cancelled
    and not exists (select 1 from {{schema}}.attendance a where a.service_id = s.id)
    and not exists (select 1 from {{schema}}.guests g where g.service_id = s.id);
  return v_id;
end;
$$;

-- A service held once, also one of last week that was written on paper. An usher can start
-- one for today, so nobody waits at the door for the office.
create function {{schema}}.save_service(
  p_id uuid, p_branch uuid, p_name text, p_date date, p_starts_at time, p_main boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
  v_branch uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'usher']);
  if not {{schema}}.is_office() and p_date <> {{schema}}.today() then
    raise exception 'Ask the office to add a service on another day.' using errcode = 'P0001';
  end if;
  if p_date > {{schema}}.today() + 366 or p_date < {{schema}}.today() - 3660 then
    raise exception 'Check the date.' using errcode = 'P0001';
  end if;
  select branch_id into v_branch from {{schema}}.services where id = v_id for update;
  if v_branch is not null then
    perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
    perform {{schema}}.require_branch(v_branch);
    update {{schema}}.services
    set name = trim(p_name), starts_at = p_starts_at, is_main = p_main where id = v_id;
    return v_id;
  end if;
  perform {{schema}}.require_branch(p_branch);
  insert into {{schema}}.services (id, branch_id, name, service_date, starts_at, is_main)
  values (v_id, p_branch, trim(p_name), p_date, p_starts_at, p_main);
  return v_id;
end;
$$;

-- A service that was not held. One where people were checked in cannot disappear.
create function {{schema}}.cancel_service(p_service uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_service {{schema}}.services;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select * into v_service from {{schema}}.services where id = p_service for update;
  perform {{schema}}.require_branch(v_service.branch_id);
  if exists (select 1 from {{schema}}.attendance where service_id = p_service)
    or exists (select 1 from {{schema}}.guests where service_id = p_service) then
    raise exception 'People were checked in at this service, so it stays.' using errcode = 'P0001';
  end if;
  update {{schema}}.services set cancelled = true where id = p_service;
end;
$$;

-- At the door ----------------------------------------------------------------------

create function {{schema}}.require_door()
returns void language plpgsql stable set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'usher']);
end;
$$;

-- The services of today and tomorrow, with how many came. Tomorrow's too: a phone opened on
-- Saturday evening then works on Sunday morning without internet.
create function {{schema}}.door_services(p_branch uuid)
returns table (id uuid, name text, service_date date, starts_at time, members int, guests int)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform {{schema}}.require_door();
  perform {{schema}}.require_branch(p_branch);
  insert into {{schema}}.services
    (branch_id, service_time_id, name, service_date, starts_at, is_main, created_by)
  select t.branch_id, t.id, t.name, d.day, t.starts_at, t.is_main, null
  from {{schema}}.service_times t
  cross join (values ({{schema}}.today()), ({{schema}}.today() + 1)) as d (day)
  where t.branch_id = p_branch and t.active and t.weekday = extract(dow from d.day)
  on conflict (service_time_id, service_date) do nothing;
  return query
    select s.id, s.name, s.service_date, s.starts_at,
      (select count(*)::int from {{schema}}.attendance a where a.service_id = s.id),
      (select count(*)::int from {{schema}}.guests g where g.service_id = s.id)
    from {{schema}}.services s
    where s.branch_id = p_branch and not s.cancelled
      and s.service_date between {{schema}}.today() and {{schema}}.today() + 1
    order by s.service_date, s.starts_at, s.id;
end;
$$;

-- What an usher's phone holds of the members: no phone number, nothing else (CHU-04).
create function {{schema}}.door_list(p_branch uuid)
returns table (id uuid, code text, name text, departments text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_door();
  perform {{schema}}.require_branch(p_branch);
  return query
    select m.id, m.code, m.first_name || ' ' || m.last_name,
      (select string_agg(d.name, ', ' order by d.name)
       from {{schema}}.department_members dm
       join {{schema}}.departments d on d.id = dm.department_id and d.active
       where dm.member_id = m.id)
    from {{schema}}.members m
    where m.branch_id = p_branch and m.status = 'active' and m.erased_at is null
    order by m.first_name, m.last_name, m.id;
end;
$$;

-- A service of the caller's own branches.
create function {{schema}}.require_service(p_service uuid)
returns {{schema}}.services language plpgsql stable security definer set search_path = '' as $$
declare
  v_service {{schema}}.services;
begin
  select * into v_service from {{schema}}.services where id = p_service;
  perform {{schema}}.require_branch(v_service.branch_id);
  return v_service;
end;
$$;

create function {{schema}}.door_present(p_service uuid)
returns table (member_id uuid, checked_in_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_door();
  perform {{schema}}.require_service(p_service);
  return query
    select a.member_id, a.checked_in_at, a.checked_in_by is not distinct from (select auth.uid())
    from {{schema}}.attendance a where a.service_id = p_service
    order by a.checked_in_at desc, a.member_id;
end;
$$;

-- Names only: phone numbers and wishes are for the office (CHU-04).
create function {{schema}}.door_guests(p_service uuid)
returns table (id uuid, name text, came_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_door();
  perform {{schema}}.require_service(p_service);
  return query
    select g.id, g.name, g.came_at from {{schema}}.guests g where g.service_id = p_service
    order by g.came_at desc, g.id;
end;
$$;

-- When something happened, from the clock of a phone that may be wrong: never in the future,
-- and never on another day than the service.
create function {{schema}}.door_time(p_service {{schema}}.services, p_at timestamptz)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case
    when p_at is not null and (p_at at time zone z.name)::date = p_service.service_date
      then least(p_at, now())
    when p_service.service_date = {{schema}}.today() then now()
    else (p_service.service_date + p_service.starts_at) at time zone z.name
  end
  from (select coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia') as name) z;
$$;

-- Answers "exists" for a second scan, also from another phone (CHU-01). A member who left,
-- moved or was removed while the phone was offline never blocks the rest of its list.
create function {{schema}}.check_in(
  p_service uuid, p_member uuid, p_at timestamptz, p_method text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_service {{schema}}.services;
  v_new uuid;
begin
  perform {{schema}}.require_door();
  v_service := {{schema}}.require_service(p_service);
  if v_service.service_date > {{schema}}.today() then
    raise exception 'This service has not started yet.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from {{schema}}.members where id = p_member and erased_at is null) then
    return 'exists';
  end if;
  insert into {{schema}}.attendance (service_id, member_id, checked_in_at, method)
  values (p_service, p_member, {{schema}}.door_time(v_service, p_at), p_method)
  on conflict do nothing returning member_id into v_new;
  if v_new is null then
    return 'exists';
  end if;
  -- Held after all.
  update {{schema}}.services set cancelled = false where id = p_service and cancelled;
  return 'created';
end;
$$;

-- An usher takes back their own check-ins; the office takes back any.
create function {{schema}}.undo_check_in(p_service uuid, p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_door();
  perform {{schema}}.require_service(p_service);
  delete from {{schema}}.attendance
  where service_id = p_service and member_id = p_member
    and ({{schema}}.is_office() or checked_in_by = (select auth.uid()));
  if not found and exists (
    select 1 from {{schema}}.attendance where service_id = p_service and member_id = p_member) then
    raise exception 'Another usher checked this person in. Ask them or the office.'
      using errcode = 'P0001';
  end if;
end;
$$;

create function {{schema}}.save_guest(
  p_id uuid, p_service uuid, p_name text, p_phone text, p_invited_by text,
  p_invited_by_member uuid, p_visit boolean, p_prayer boolean, p_membership boolean,
  p_at timestamptz)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_service {{schema}}.services;
  v_inviter uuid;
  v_new uuid;
begin
  perform {{schema}}.require_door();
  v_service := {{schema}}.require_service(p_service);
  if v_service.service_date > {{schema}}.today() then
    raise exception 'This service has not started yet.' using errcode = 'P0001';
  end if;
  select id into v_inviter from {{schema}}.members
  where id = p_invited_by_member and erased_at is null;
  insert into {{schema}}.guests (id, service_id, name, phone, invited_by, invited_by_member,
    wants_visit, wants_prayer, wants_membership, came_at)
  values (p_id, p_service, trim(p_name), nullif(p_phone, ''),
    case when v_inviter is null then nullif(trim(p_invited_by), '') end, v_inviter,
    coalesce(p_visit, false), coalesce(p_prayer, false), coalesce(p_membership, false),
    {{schema}}.door_time(v_service, p_at))
  on conflict (id) do nothing returning id into v_new;
  if v_new is null then
    return 'exists';
  end if;
  update {{schema}}.services set cancelled = false where id = p_service and cancelled;
  return 'created';
end;
$$;

-- Written down twice, or by mistake.
create function {{schema}}.remove_guest(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest {{schema}}.guests;
begin
  perform {{schema}}.require_door();
  select * into v_guest from {{schema}}.guests where id = p_guest;
  perform {{schema}}.require_service(v_guest.service_id);
  if not {{schema}}.is_office() and v_guest.created_by is distinct from (select auth.uid()) then
    raise exception 'Another usher wrote this guest down. Ask them or the office.'
      using errcode = 'P0001';
  end if;
  delete from {{schema}}.guests where id = p_guest;
end;
$$;

-- Department attendance ------------------------------------------------------------

-- Saving the same day again replaces who was there.
create function {{schema}}.save_department_attendance(
  p_department uuid, p_on date, p_present uuid[])
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not p_department = any ({{schema}}.my_departments()) then
    perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  end if;
  perform {{schema}}.require_department(p_department);
  if p_on > {{schema}}.today() then
    raise exception 'The date cannot be in the future.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.department_meetings (department_id, held_on) values (p_department, p_on)
  on conflict (department_id, held_on) do update set held_on = excluded.held_on
  returning id into v_id;
  delete from {{schema}}.department_attendance
  where meeting_id = v_id and not member_id = any (coalesce(p_present, '{}'));
  insert into {{schema}}.department_attendance (meeting_id, member_id)
  select v_id, dm.member_id from {{schema}}.department_members dm
  where dm.department_id = p_department and dm.member_id = any (p_present)
  on conflict do nothing;
  if not exists (select 1 from {{schema}}.department_attendance where meeting_id = v_id) then
    raise exception 'Tick at least one person.' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create function {{schema}}.remove_department_meeting(p_meeting uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_department uuid;
begin
  select department_id into v_department from {{schema}}.department_meetings where id = p_meeting;
  if v_department is null or not v_department = any ({{schema}}.my_departments()) then
    perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  end if;
  perform {{schema}}.require_department(v_department);
  delete from {{schema}}.department_meetings where id = p_meeting;
end;
$$;

-- Who of the department came to the last main service that was recorded.
create function {{schema}}.department_last_service(p_department uuid)
returns table (service_date date, present uuid[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not p_department = any ({{schema}}.my_departments()) and not (
    {{schema}}.is_office() and exists (
      select 1 from {{schema}}.departments d
      where d.id = p_department and d.branch_id = any ({{schema}}.my_branches()))) then
    raise exception 'This is not your department.' using errcode = '42501';
  end if;
  return query
    with last as (
      select max(s.service_date) as day from {{schema}}.services s
      where s.branch_id = (select d.branch_id from {{schema}}.departments d where d.id = p_department)
        and s.is_main and s.service_date <= {{schema}}.today()
        and exists (select 1 from {{schema}}.attendance a where a.service_id = s.id))
    select last.day, coalesce(array_agg(distinct dm.member_id) filter (where dm.member_id is not null), '{}')
    from last
    left join {{schema}}.services s on s.service_date = last.day and s.is_main
      and s.branch_id = (select d.branch_id from {{schema}}.departments d where d.id = p_department)
    left join {{schema}}.attendance a on a.service_id = s.id
    left join {{schema}}.department_members dm
      on dm.member_id = a.member_id and dm.department_id = p_department
    where last.day is not null
    group by last.day;
end;
$$;

-- Lists for the office --------------------------------------------------------------

create view {{schema}}.service_totals with (security_invoker = true) as
select s.id, s.branch_id, s.name, s.service_date, s.starts_at, s.is_main,
  (select count(*)::int from {{schema}}.attendance a where a.service_id = s.id) as members,
  (select count(*)::int from {{schema}}.guests g where g.service_id = s.id) as guests
from {{schema}}.services s
where not s.cancelled;
revoke insert, update, delete on {{schema}}.service_totals from authenticated;

-- Away: missed the main services of six different weeks in a row. Only services where
-- somebody was checked in count, and none during an excuse (CHU-03). Counting starts when
-- the member was added, so a list from Excel does not make everybody look away.
create or replace view {{schema}}.member_list with (security_invoker = true) as
with held as materialized (
  select s.branch_id, s.service_date, date_trunc('week', s.service_date)::date as week
  from {{schema}}.services s
  where s.is_main and s.service_date between {{schema}}.today() - 400 and {{schema}}.today()
    and exists (select 1 from {{schema}}.attendance a where a.service_id = s.id)
  group by s.branch_id, s.service_date
)
select m.id, m.branch_id, m.number, m.first_name, m.last_name,
  m.first_name || ' ' || m.last_name as name, m.gender, m.birth_date, m.phone, m.joined_on,
  m.status, m.no_messages, m.source, m.created_at,
  (select string_agg(d.name, ', ' order by d.name)
   from {{schema}}.department_members dm
   join {{schema}}.departments d on d.id = dm.department_id and d.active
   where dm.member_id = m.id) as departments,
  x.reason as excuse, x.until_date as excuse_until,
  l.day as last_seen,
  w.missed,
  m.status = 'active' and x.reason is null and w.missed >= 6 as away
from {{schema}}.members m
left join lateral (
  select e.reason, e.until_date from {{schema}}.excuses e
  where e.member_id = m.id and e.from_date <= {{schema}}.today()
    and (e.until_date is null or e.until_date >= {{schema}}.today())
  order by e.from_date desc, e.created_at desc limit 1) x on true
left join lateral (
  select max(s.service_date) as day from {{schema}}.attendance a
  join {{schema}}.services s on s.id = a.service_id where a.member_id = m.id) l on true
left join lateral (
  select count(distinct h.week)::int as missed from held h
  where h.branch_id = m.branch_id
    and h.service_date > greatest(l.day, m.joined_on, m.created_at::date)
    and not exists (
      select 1 from {{schema}}.excuses e
      where e.member_id = m.id and h.service_date >= e.from_date
        and (e.until_date is null or h.service_date <= e.until_date))) w on true
where m.erased_at is null;

-- What the church must keep stays without a name: attendance numbers do, the guest a member
-- brought no longer points to them.
create or replace function {{schema}}.erase_member(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_member_row(p_member);
  perform {{schema}}.leave_family(p_member);
  delete from {{schema}}.department_members where member_id = p_member;
  delete from {{schema}}.excuses where member_id = p_member;
  update {{schema}}.guests set invited_by_member = null where invited_by_member = p_member;
  update {{schema}}.members
  set first_name = 'Removed', last_name = 'member', gender = null, birth_date = null, phone = null,
    address = null, no_messages = true, code = {{schema}}.new_member_code(), status = 'left',
    erased_at = now()
  where id = p_member;
end;
$$;

-- Who may read -----------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['service_times', 'services', 'attendance', 'guests',
    'department_meetings', 'department_attendance']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke insert, update, delete on {{schema}}.%I from authenticated', t);
  end loop;
end;
$$;

create policy service_times_read on {{schema}}.service_times
  for select to authenticated
  using ((select {{schema}}.is_office()) and branch_id = any ((select {{schema}}.my_branches())::uuid[]));
create policy services_read on {{schema}}.services
  for select to authenticated
  using ((select {{schema}}.is_office()) and branch_id = any ((select {{schema}}.my_branches())::uuid[]));
-- `services` is read with the same rule, so a branch never sees another's (CHU-19). A
-- member who moved keeps their history: it is found through `member_history` (block C9).
create policy attendance_read on {{schema}}.attendance
  for select to authenticated
  using (service_id in (select s.id from {{schema}}.services s));
create policy guests_read on {{schema}}.guests
  for select to authenticated
  using (service_id in (select s.id from {{schema}}.services s));
create policy department_meetings_read on {{schema}}.department_meetings
  for select to authenticated
  using (department_id = any ((select {{schema}}.my_departments())::uuid[])
    or ((select {{schema}}.is_office())
      and exists (select 1 from {{schema}}.departments d where d.id = department_meetings.department_id)));
create policy department_attendance_read on {{schema}}.department_attendance
  for select to authenticated
  using (exists (
    select 1 from {{schema}}.department_meetings d where d.id = department_attendance.meeting_id));

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname as name
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = '{{schema}}' and p.proname = any (array[
      'branches_first_service', 'require_door', 'require_service', 'door_time',
      'save_service_time', 'save_service', 'cancel_service', 'door_services', 'door_list',
      'door_present', 'door_guests', 'check_in', 'undo_check_in', 'save_guest', 'remove_guest',
      'save_department_attendance', 'remove_department_meeting', 'department_last_service'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if not f.name = any (array['branches_first_service', 'require_door', 'require_service',
      'door_time']) then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end;
$$;

-- Activity log -----------------------------------------------------------------------

create or replace function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['first_name', 'last_name', 'name', 'gender', 'birth_date',
    'phone', 'address', 'note', 'reason', 'code', 'invited_by', 'wants_visit', 'wants_prayer',
    'wants_membership'];
  v_before jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - v_private end;
  v_after jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - v_private end;
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(old) = to_jsonb(new) then
      return new;
    end if;
    v_after := v_after || jsonb_build_object('details_changed',
      (to_jsonb(old) - array(select jsonb_object_keys(v_before)))
        is distinct from (to_jsonb(new) - array(select jsonb_object_keys(v_before))));
  end if;
  insert into {{schema}}.audit_events (actor_id, action, table_name, record_id, before, after)
  values ((select auth.uid()),
    case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'update' end,
    tg_table_name, coalesce(v_after ->> 'id', v_before ->> 'id'), v_before, v_after);
  return coalesce(new, old);
end;
$$;
create trigger audit_row after insert or update or delete on {{schema}}.guests
  for each row execute function {{schema}}.audit_private_row();
select {{schema}}.enable_audit('{{schema}}.service_times');
select {{schema}}.enable_audit('{{schema}}.services');
select {{schema}}.enable_audit('{{schema}}.attendance');
select {{schema}}.enable_audit('{{schema}}.department_meetings');
