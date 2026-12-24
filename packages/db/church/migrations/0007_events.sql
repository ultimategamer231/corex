-- Corex Church: events (docs/church-plan.md, C6). What is coming, who is expected, who
-- answered and who serves. Weekly services come from `service_times`; they are not events.

create table {{schema}}.events (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  name text not null check (length(trim(name)) between 1 and 80),
  event_date date not null,
  starts_at time not null,
  place text check (length(trim(place)) between 1 and 80),
  -- "Psalm 100": opens the Bible page.
  reading text check (length(trim(reading)) between 1 and 60),
  note text check (length(trim(note)) between 1 and 500),
  audience text not null default 'everyone' check (audience in ('everyone', 'department', 'people')),
  department_id uuid references {{schema}}.departments (id),
  cancelled boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((audience = 'department') = (department_id is not null))
);
create index events_branch_idx on {{schema}}.events (branch_id, event_date);

-- Who answered, and for an event of chosen people who is asked. No answer yet is null.
create table {{schema}}.event_people (
  event_id uuid not null references {{schema}}.events (id) on delete cascade,
  member_id uuid not null references {{schema}}.members (id),
  answer text check (answer in ('yes', 'no')),
  answered_at timestamptz,
  -- Empty when the member answered on their own page.
  answered_by uuid default auth.uid(),
  primary key (event_id, member_id)
);
create index event_people_member_idx on {{schema}}.event_people (member_id);

create table {{schema}}.event_parts (
  id uuid primary key,
  event_id uuid not null references {{schema}}.events (id) on delete cascade,
  -- A member, or the name of somebody who is not: a visiting preacher.
  member_id uuid references {{schema}}.members (id),
  name text check (length(trim(name)) between 1 and 120),
  part text not null check (length(trim(part)) between 1 and 80),
  created_at timestamptz not null default now(),
  check ((member_id is null) <> (name is null))
);
create index event_parts_event_idx on {{schema}}.event_parts (event_id, created_at);
create index event_parts_member_idx on {{schema}}.event_parts (member_id) where member_id is not null;

-- Everybody expected at an event.
create function {{schema}}.event_expected(p_event {{schema}}.events)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select m.id from {{schema}}.members m
  where m.status = 'active' and m.erased_at is null and m.branch_id = p_event.branch_id
    and case p_event.audience
      when 'everyone' then true
      when 'department' then exists (select 1 from {{schema}}.department_members d
        where d.department_id = p_event.department_id and d.member_id = m.id)
      else exists (select 1 from {{schema}}.event_people e
        where e.event_id = p_event.id and e.member_id = m.id) end;
$$;

create function {{schema}}.require_event(p_event uuid)
returns {{schema}}.events language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select * into v_event from {{schema}}.events where id = p_event for update;
  if v_event.id is null or v_event.branch_id <> all ({{schema}}.my_branches()) then
    raise exception 'This event was not found.' using errcode = 'P0002';
  end if;
  return v_event;
end;
$$;

create function {{schema}}.save_event(
  p_id uuid, p_branch uuid, p_name text, p_date date, p_time time, p_place text, p_reading text,
  p_note text, p_audience text, p_department uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old {{schema}}.events;
  v_branch uuid := p_branch;
  v_department uuid := case when p_audience = 'department' then p_department end;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  if exists (select 1 from {{schema}}.events where id = p_id) then
    v_old := {{schema}}.require_event(p_id);
    v_branch := v_old.branch_id;
  else
    perform {{schema}}.require_branch(p_branch);
  end if;
  if p_date is null or (p_date < {{schema}}.today() and p_date is distinct from v_old.event_date) then
    raise exception 'Choose a day from today on.' using errcode = 'P0001';
  end if;
  if p_audience = 'department' and v_department is distinct from v_old.department_id
    and not exists (select 1 from {{schema}}.departments
      where id = v_department and active and branch_id = v_branch) then
    raise exception 'Choose a department of this branch.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.events (id, branch_id, name, event_date, starts_at, place, reading, note,
    audience, department_id)
  values (p_id, v_branch, trim(p_name), p_date, p_time, nullif(trim(p_place), ''),
    nullif(trim(p_reading), ''), nullif(trim(p_note), ''), p_audience, v_department)
  on conflict (id) do update set name = excluded.name, event_date = excluded.event_date,
    starts_at = excluded.starts_at, place = excluded.place, reading = excluded.reading,
    note = excluded.note, audience = excluded.audience, department_id = excluded.department_id;
  return p_id;
end;
$$;

create function {{schema}}.cancel_event(p_event uuid, p_cancel boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_event(p_event);
  update {{schema}}.events set cancelled = coalesce(p_cancel, true) where id = p_event;
end;
$$;

-- Asks somebody to an event of chosen people, or takes them off it.
create function {{schema}}.set_event_person(p_event uuid, p_member uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
  v_member {{schema}}.members;
begin
  v_event := {{schema}}.require_event(p_event);
  if not p_on then
    delete from {{schema}}.event_people where event_id = p_event and member_id = p_member;
    return;
  end if;
  if v_event.audience <> 'people' then
    raise exception 'This event is not for chosen people.' using errcode = 'P0001';
  end if;
  v_member := {{schema}}.require_member_row(p_member);
  if v_member.branch_id <> v_event.branch_id then
    raise exception 'This member is in another branch.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.event_people (event_id, member_id, answered_by)
  values (p_event, p_member, null) on conflict do nothing;
end;
$$;

-- What somebody told the office: will come, cannot come, or not known after all.
create function {{schema}}.answer_event(p_event uuid, p_member uuid, p_answer text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
begin
  v_event := {{schema}}.require_event(p_event);
  if v_event.cancelled or v_event.event_date < {{schema}}.today() then
    raise exception 'This event is over or cancelled.' using errcode = 'P0001';
  end if;
  if not p_member in (select {{schema}}.event_expected(v_event)) then
    raise exception 'This event is not for this member.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.event_people (event_id, member_id, answer, answered_at)
  values (p_event, p_member, p_answer, case when p_answer is not null then now() end)
  on conflict (event_id, member_id) do update
  set answer = excluded.answer, answered_at = excluded.answered_at,
    answered_by = excluded.answered_by;
end;
$$;

create function {{schema}}.save_event_part(
  p_id uuid, p_event uuid, p_member uuid, p_name text, p_part text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_event(p_event);
  if p_member is not null then
    perform {{schema}}.require_member_row(p_member);
  elsif nullif(trim(p_name), '') is null then
    raise exception 'Choose a member or write a name.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.event_parts (id, event_id, member_id, name, part)
  values (p_id, p_event, p_member, case when p_member is null then trim(p_name) end, trim(p_part))
  on conflict (id) do nothing;
end;
$$;

create function {{schema}}.remove_event_part(p_part uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_event((select event_id from {{schema}}.event_parts where id = p_part));
  delete from {{schema}}.event_parts where id = p_part;
end;
$$;

-- Reading --------------------------------------------------------------------------

create function {{schema}}.event_list(p_from date, p_until date, p_id uuid default null)
returns table (id uuid, branch_id uuid, name text, event_date date, starts_at time, place text,
  reading text, note text, audience text, department_id uuid, department text, cancelled boolean,
  expected int, coming int, not_coming int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select e.id, e.branch_id, e.name, e.event_date, e.starts_at, e.place, e.reading, e.note,
      e.audience, e.department_id, d.name, e.cancelled, x.expected, x.coming, x.not_coming
    from {{schema}}.events e
    left join {{schema}}.departments d on d.id = e.department_id
    cross join lateral (
      select count(*)::int as expected, count(*) filter (where p.answer = 'yes')::int as coming,
        count(*) filter (where p.answer = 'no')::int as not_coming
      from {{schema}}.event_expected(e) w(member_id)
      left join {{schema}}.event_people p on p.event_id = e.id and p.member_id = w.member_id) x
    where e.branch_id = any ({{schema}}.my_branches())
      and (p_id is null or e.id = p_id)
      and (p_from is null or e.event_date >= p_from) and (p_until is null or e.event_date <= p_until);
end;
$$;

-- Everybody who answered or was chosen, by name.
create function {{schema}}.event_people_list(p_event uuid)
returns table (member_id uuid, name text, number text, answer text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select m.id, m.first_name || ' ' || m.last_name, m.number, p.answer
    from {{schema}}.events e
    join {{schema}}.event_people p on p.event_id = e.id
    join {{schema}}.members m on m.id = p.member_id
    where e.id = p_event and e.branch_id = any ({{schema}}.my_branches())
      and (p.answer is not null or e.audience = 'people')
      and m.id in (select {{schema}}.event_expected(e));
end;
$$;

create function {{schema}}.event_part_list(p_event uuid)
returns table (id uuid, member_id uuid, name text, part text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select p.id, p.member_id, coalesce(p.name, m.first_name || ' ' || m.last_name), p.part
    from {{schema}}.event_parts p
    join {{schema}}.events e on e.id = p.event_id and e.branch_id = any ({{schema}}.my_branches())
    left join {{schema}}.members m on m.id = p.member_id
    where p.event_id = p_event order by p.created_at, p.id;
end;
$$;

do $$
declare
  t text;
  f record;
begin
  foreach t in array array['events', 'event_people', 'event_parts']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'event_expected', 'require_event', 'save_event', 'cancel_event', 'set_event_person',
      'answer_event', 'save_event_part', 'remove_event_part', 'event_list', 'event_people_list',
      'event_part_list'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    if f.name not in ('event_expected', 'require_event') then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

select {{schema}}.enable_audit('{{schema}}.events');
create trigger audit_row after insert or update or delete on {{schema}}.event_people
  for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert or update or delete on {{schema}}.event_parts
  for each row execute function {{schema}}.audit_private_row();
