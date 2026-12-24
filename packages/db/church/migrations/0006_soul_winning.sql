-- Corex Church: soul-winning (docs/church-plan.md, C6). People the church met, who follows
-- them up, what happened and what comes next, until they join. Notes are read by the
-- pastor, the secretary and the person following up, and by nobody else (CHU-06).

create table {{schema}}.contacts (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  name text not null check (length(trim(name)) between 1 and 120),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  address text check (length(trim(address)) between 1 and 160),
  -- "Market outreach, Red Light". Empty for a guest: their service says it.
  met_where text check (length(trim(met_where)) between 1 and 120),
  met_on date not null,
  -- The guest they were at the door.
  guest_id uuid unique references {{schema}}.guests (id) on delete set null,
  -- The team that follows them up, and the person who does.
  department_id uuid references {{schema}}.departments (id),
  follower uuid references auth.users (id) on delete set null,
  stage text not null default 'new'
    check (stage in ('new', 'contacted', 'visiting', 'ready', 'joined', 'stopped')),
  stage_on date not null,
  next_step text check (next_step in ('call', 'visit', 'class', 'baptism', 'other')),
  next_on date,
  -- The member they became. Everything written about them stays.
  member_id uuid unique references {{schema}}.members (id),
  -- Why nobody follows them up any more.
  reason text check (length(trim(reason)) between 1 and 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((next_step is null) = (next_on is null)),
  check ((stage = 'joined') = (member_id is not null)),
  check ((stage = 'stopped') = (reason is not null))
);
create index contacts_branch_idx on {{schema}}.contacts (branch_id, stage);
create index contacts_follower_idx on {{schema}}.contacts (follower) where follower is not null;
create index contacts_phone_idx on {{schema}}.contacts (phone) where phone is not null;

create table {{schema}}.contact_notes (
  id uuid primary key,
  contact_id uuid not null references {{schema}}.contacts (id) on delete cascade,
  kind text not null check (kind in ('call', 'visit', 'came', 'other')),
  body text not null check (length(trim(body)) between 1 and 1000),
  happened_on date not null,
  -- When it was somebody without a sign-in.
  done_by text check (length(trim(done_by)) between 1 and 120),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index contact_notes_contact_idx on {{schema}}.contact_notes (contact_id, happened_on desc);

-- Who ------------------------------------------------------------------------------

-- Ushers and the treasurer never follow anybody up, so they never read a note (CHU-04).
create function {{schema}}.may_follow(p_user uuid, p_branch uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from {{schema}}.memberships m
    where m.user_id = p_user and m.status = 'active'
      and (m.role = 'admin' or (m.role in ('pastor', 'secretary', 'dept_head') and exists (
        select 1 from {{schema}}.staff_branches s
        where s.user_id = p_user and (s.branch_id = p_branch or s.branch_id is null)))));
$$;

create function {{schema}}.sees_contact(p_contact {{schema}}.contacts)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(p_contact.branch_id = any ({{schema}}.my_branches())
    and ({{schema}}.is_office()
      or (p_contact.follower = (select auth.uid())
        and {{schema}}.may_follow((select auth.uid()), p_contact.branch_id))), false);
$$;

create function {{schema}}.require_contact(p_contact uuid)
returns {{schema}}.contacts language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
begin
  select * into v_contact from {{schema}}.contacts where id = p_contact for update;
  if v_contact.id is null or not {{schema}}.sees_contact(v_contact) then
    raise exception 'This person was not found.' using errcode = 'P0002';
  end if;
  return v_contact;
end;
$$;

-- The people who can be chosen to follow somebody up.
create function {{schema}}.follower_list(p_branch uuid)
returns table (user_id uuid, name text, teams text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select m.user_id, min(m.display_name),
      (select string_agg(d.name, ', ' order by d.name) from {{schema}}.department_heads h
        join {{schema}}.departments d on d.id = h.department_id and d.active
        where h.user_id = m.user_id)
    from {{schema}}.memberships m
    where m.status = 'active'
      and case when p_branch is null
        then exists (select 1 from unnest({{schema}}.my_branches()) b
          where {{schema}}.may_follow(m.user_id, b))
        else p_branch = any ({{schema}}.my_branches())
          and {{schema}}.may_follow(m.user_id, p_branch) end
    group by m.user_id order by 2, 1;
end;
$$;

-- Adding ---------------------------------------------------------------------------

-- The first call is due within the week: the Saturday after they were met.
create function {{schema}}.first_call(p_met date)
returns date language sql immutable set search_path = '' as $$
  select p_met + case when extract(dow from p_met) = 6 then 7
    else 6 - extract(dow from p_met)::int end;
$$;

create function {{schema}}.save_contact(
  p_id uuid, p_branch uuid, p_name text, p_phone text, p_address text, p_met_where text,
  p_met_on date, p_department uuid, p_follower uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old {{schema}}.contacts;
  v_office boolean := {{schema}}.is_office();
  v_me uuid := (select auth.uid());
  v_same text;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'dept_head']);
  if p_met_on is null or p_met_on > {{schema}}.today() then
    raise exception 'The date cannot be in the future.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.contacts where id = p_id) then
    v_old := {{schema}}.require_contact(p_id);
  else
    perform {{schema}}.require_branch(p_branch);
  end if;
  if p_department is not null and p_department is distinct from v_old.department_id
    and not exists (select 1 from {{schema}}.departments
      where id = p_department and active and branch_id = coalesce(v_old.branch_id, p_branch)) then
    raise exception 'Choose a department of this branch.' using errcode = 'P0001';
  end if;
  -- Only the office gives somebody to another person.
  if v_office and p_follower is distinct from v_old.follower and p_follower is not null
    and not {{schema}}.may_follow(p_follower, coalesce(v_old.branch_id, p_branch)) then
    raise exception 'This person cannot follow anybody up.' using errcode = 'P0001';
  end if;
  if v_old.id is not null then
    update {{schema}}.contacts
    set name = trim(p_name), phone = nullif(p_phone, ''), address = nullif(trim(p_address), ''),
      met_where = nullif(trim(p_met_where), ''), met_on = p_met_on,
      department_id = case when v_office then p_department else department_id end,
      follower = case when v_office then p_follower else follower end
    where id = p_id;
    return p_id;
  end if;
  -- Somebody the church knows already. The office is told who; others only that it is so.
  select 'contact:' || c.name into v_same from {{schema}}.contacts c
  where c.phone = nullif(p_phone, '') and c.branch_id = p_branch
    and c.stage not in ('joined', 'stopped') limit 1;
  if v_same is null then
    select 'member:' || m.first_name || ' ' || m.last_name into v_same from {{schema}}.members m
    where m.phone = nullif(p_phone, '') and m.branch_id = p_branch and m.status = 'active'
      and lower(m.first_name || ' ' || m.last_name) = lower(trim(p_name)) limit 1;
  end if;
  if v_same is not null then
    raise exception '%', case
      when not v_office then 'The office knows this number already. Ask them.'
      when v_same like 'contact:%' then substr(v_same, 9) || ' has this number and is followed up already.'
      else substr(v_same, 8) || ' is a member already.' end using errcode = 'P0001';
  end if;
  insert into {{schema}}.contacts (id, branch_id, name, phone, address, met_where, met_on,
    department_id, follower, stage_on, next_step, next_on)
  values (p_id, p_branch, trim(p_name), nullif(p_phone, ''), nullif(trim(p_address), ''),
    nullif(trim(p_met_where), ''), p_met_on, p_department,
    case when v_office then p_follower else v_me end, {{schema}}.today(), 'call',
    greatest({{schema}}.first_call(p_met_on), {{schema}}.today()));
  return p_id;
end;
$$;

-- A guest who asked for something is followed up without anybody having to remember it.
-- Somebody with the same number who is followed up already gets a line instead.
create function {{schema}}.follow_guest_row(p_guest {{schema}}.guests, p_by uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_service {{schema}}.services;
  v_known uuid;
begin
  select id into v_known from {{schema}}.contacts where guest_id = p_guest.id;
  if v_known is not null then
    return v_known;
  end if;
  select * into v_service from {{schema}}.services where id = p_guest.service_id;
  select id into v_known from {{schema}}.contacts
  where phone = p_guest.phone and branch_id = v_service.branch_id
    and stage not in ('joined', 'stopped') order by created_at limit 1;
  if v_known is not null then
    insert into {{schema}}.contact_notes (id, contact_id, kind, body, happened_on, created_by)
    select gen_random_uuid(), v_known, 'came', v_service.name, v_service.service_date, p_by
    where not exists (select 1 from {{schema}}.contact_notes n where n.contact_id = v_known
      and n.kind = 'came' and n.happened_on = v_service.service_date and n.body = v_service.name);
    return v_known;
  end if;
  insert into {{schema}}.contacts (id, branch_id, name, phone, met_on, guest_id, stage_on,
    next_step, next_on, created_by)
  values (p_guest.id, v_service.branch_id, p_guest.name, p_guest.phone, v_service.service_date,
    p_guest.id, {{schema}}.today(), 'call',
    greatest({{schema}}.first_call(v_service.service_date), {{schema}}.today()), p_by);
  return p_guest.id;
end;
$$;

create function {{schema}}.guests_follow_up()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.wants_visit or new.wants_prayer or new.wants_membership then
    perform {{schema}}.follow_guest_row(new, new.created_by);
  end if;
  return new;
end;
$$;
create trigger guests_follow_up after insert on {{schema}}.guests
  for each row execute function {{schema}}.guests_follow_up();
-- Guests of the last weeks, from before this version.
select {{schema}}.follow_guest_row(g, g.created_by) from {{schema}}.guests g
where (g.wants_visit or g.wants_prayer or g.wants_membership) and g.came_at > now() - interval '60 days';

create function {{schema}}.follow_guest(p_guest uuid)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest {{schema}}.guests;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select * into v_guest from {{schema}}.guests where id = p_guest for update;
  perform {{schema}}.require_service(v_guest.service_id);
  return {{schema}}.follow_guest_row(v_guest, (select auth.uid()));
end;
$$;

-- A guest written down twice or by mistake takes their untouched follow-up with them.
create function {{schema}}.guests_removed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from {{schema}}.contacts c
  where c.guest_id = old.id and c.stage = 'new' and c.follower is null
    and not exists (select 1 from {{schema}}.contact_notes n where n.contact_id = c.id);
  return old;
end;
$$;
create trigger guests_removed before delete on {{schema}}.guests
  for each row execute function {{schema}}.guests_removed();

-- What happens ---------------------------------------------------------------------

-- A note, and what comes next. Writing one moves a new contact to Contacted and a first
-- visit to Visiting; moving further is somebody's own decision.
create function {{schema}}.add_contact_note(
  p_id uuid, p_contact uuid, p_kind text, p_body text, p_on date, p_done_by text,
  p_next text, p_next_on date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
  v_new uuid;
  v_stage text;
begin
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'stopped' then
    raise exception 'Nobody follows this person up. Start again first.' using errcode = 'P0001';
  end if;
  if p_on is null or p_on > {{schema}}.today() then
    raise exception 'The date cannot be in the future.' using errcode = 'P0001';
  end if;
  if p_next is not null and (p_next_on is null or p_next_on < {{schema}}.today()) then
    raise exception 'Choose a day from today on.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.contact_notes (id, contact_id, kind, body, happened_on, done_by)
  values (p_id, p_contact, p_kind, trim(p_body), p_on, nullif(trim(p_done_by), ''))
  on conflict (id) do nothing returning id into v_new;
  if v_new is null then
    return;
  end if;
  v_stage := case
    when v_contact.stage in ('new', 'contacted') and p_kind = 'visit' then 'visiting'
    when v_contact.stage = 'new' and p_kind in ('call', 'came') then 'contacted'
    else v_contact.stage end;
  update {{schema}}.contacts
  set stage = v_stage,
    stage_on = case when v_stage <> v_contact.stage then {{schema}}.today() else stage_on end,
    next_step = p_next, next_on = case when p_next is not null then p_next_on end
  where id = p_contact;
end;
$$;

-- Only what somebody wrote themselves: a slip of the finger, or the wrong person.
create function {{schema}}.remove_contact_note(p_note uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_note {{schema}}.contact_notes;
begin
  select * into v_note from {{schema}}.contact_notes where id = p_note;
  perform {{schema}}.require_contact(v_note.contact_id);
  if v_note.created_by is distinct from (select auth.uid()) then
    raise exception 'Only the person who wrote this can remove it.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.contact_notes where id = p_note;
end;
$$;

create function {{schema}}.move_contact(p_contact uuid, p_stage text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
begin
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'joined' then
    raise exception 'This person is a member now.' using errcode = 'P0001';
  end if;
  if p_stage is null or p_stage not in ('new', 'contacted', 'visiting', 'ready') then
    raise exception 'Choose where they are.' using errcode = 'P0001';
  end if;
  update {{schema}}.contacts
  set stage = p_stage, stage_on = {{schema}}.today(), reason = null where id = p_contact;
end;
$$;

create function {{schema}}.stop_contact(p_contact uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
begin
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'joined' then
    raise exception 'This person is a member now.' using errcode = 'P0001';
  end if;
  if nullif(trim(p_reason), '') is null then
    raise exception 'Write why.' using errcode = 'P0001';
  end if;
  update {{schema}}.contacts
  set stage = 'stopped', stage_on = {{schema}}.today(), reason = trim(p_reason),
    next_step = null, next_on = null
  where id = p_contact;
end;
$$;

-- The contact becomes a member: a new one, or one the office added already.
create function {{schema}}.join_contact(
  p_contact uuid, p_member uuid, p_first_name text, p_last_name text, p_gender text,
  p_joined_on date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
  v_member uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'joined' then
    return v_contact.member_id;
  end if;
  if p_member is not null then
    v_member := ({{schema}}.require_member_row(p_member)).id;
    if exists (select 1 from {{schema}}.contacts where member_id = v_member) then
      raise exception 'This member was followed up already.' using errcode = 'P0001';
    end if;
  else
    v_member := {{schema}}.save_member(gen_random_uuid(), v_contact.branch_id, p_first_name,
      p_last_name, p_gender, null, v_contact.phone, v_contact.address, p_joined_on, false);
    update {{schema}}.members set source = 'guest' where id = v_member;
  end if;
  update {{schema}}.contacts
  set stage = 'joined', stage_on = coalesce(p_joined_on, {{schema}}.today()), member_id = v_member,
    reason = null, next_step = null, next_on = null
  where id = p_contact;
  return v_member;
end;
$$;

-- Somebody who asked to be forgotten. The service still counts one guest.
create function {{schema}}.erase_contact(p_contact uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'joined' then
    raise exception 'This person is a member now. Remove them there.' using errcode = 'P0001';
  end if;
  update {{schema}}.guests
  set name = 'Removed guest', phone = null, invited_by = null, invited_by_member = null
  where id = v_contact.guest_id
    or (phone = v_contact.phone and lower(trim(name)) = lower(trim(v_contact.name)));
  delete from {{schema}}.contacts where id = p_contact;
end;
$$;

create or replace function {{schema}}.erase_member(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_member_row(p_member);
  perform {{schema}}.leave_family(p_member);
  delete from {{schema}}.department_members where member_id = p_member;
  delete from {{schema}}.excuses where member_id = p_member;
  update {{schema}}.guests set invited_by_member = null where invited_by_member = p_member;
  -- From before they joined: the guest they were, and every note.
  update {{schema}}.guests g
  set name = 'Removed guest', phone = null, invited_by = null, invited_by_member = null
  from {{schema}}.contacts c where c.member_id = p_member and g.id = c.guest_id;
  delete from {{schema}}.contacts where member_id = p_member;
  update {{schema}}.members
  set first_name = 'Removed', last_name = 'member', gender = null, birth_date = null, phone = null,
    address = null, no_messages = true, code = {{schema}}.new_member_code(), status = 'left',
    erased_at = now()
  where id = p_member;
end;
$$;

-- Reading --------------------------------------------------------------------------

create function {{schema}}.contact_list(p_id uuid default null)
returns table (id uuid, branch_id uuid, name text, phone text, address text, met_where text,
  met_on date, from_service text, invited_by text, wants text[], department_id uuid, team text,
  follower uuid, follower_name text, mine boolean, stage text, stage_on date, next_step text,
  next_on date, late boolean, member_id uuid, member_number text, reason text, visits int,
  came int, last_note text, last_on date)
language sql stable security definer set search_path = '' as $$
  select c.id, c.branch_id, c.name, c.phone, c.address, c.met_where, c.met_on, v.name,
    coalesce(g.invited_by, i.first_name || ' ' || i.last_name),
    array_remove(array[case when g.wants_visit then 'visit' end,
      case when g.wants_prayer then 'prayer' end,
      case when g.wants_membership then 'membership' end], null),
    c.department_id, d.name, c.follower, {{schema}}.staff_name(c.follower),
    coalesce(c.follower = (select auth.uid()), false), c.stage, c.stage_on, c.next_step, c.next_on,
    coalesce(c.next_on < {{schema}}.today(), false), c.member_id, m.number, c.reason,
    n.visits, n.came, l.body, l.happened_on
  from {{schema}}.contacts c
  left join {{schema}}.guests g on g.id = c.guest_id
  left join {{schema}}.services v on v.id = g.service_id
  left join {{schema}}.members i on i.id = g.invited_by_member
  left join {{schema}}.departments d on d.id = c.department_id
  left join {{schema}}.members m on m.id = c.member_id
  cross join lateral (
    select count(*) filter (where x.kind = 'visit')::int as visits,
      count(*) filter (where x.kind = 'came')::int as came
    from {{schema}}.contact_notes x where x.contact_id = c.id) n
  left join lateral (
    select x.body, x.happened_on from {{schema}}.contact_notes x where x.contact_id = c.id
    order by x.happened_on desc, x.created_at desc, x.id limit 1) l on true
  where (p_id is null or c.id = p_id) and {{schema}}.sees_contact(c);
$$;

create function {{schema}}.contact_history(p_contact uuid)
returns table (id uuid, kind text, body text, happened_on date, by_name text, mine boolean,
  created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.kind, n.body, n.happened_on,
    coalesce(n.done_by, {{schema}}.staff_name(n.created_by)),
    coalesce(n.created_by = (select auth.uid()), false), n.created_at
  from {{schema}}.contact_notes n
  join {{schema}}.contacts c on c.id = n.contact_id
  where n.contact_id = p_contact and {{schema}}.sees_contact(c)
  order by n.happened_on desc, n.created_at desc, n.id;
$$;

-- Of the people met between two days: how many were visited, and how many joined.
create function {{schema}}.contact_totals(p_branch uuid, p_from date, p_until date)
returns table (met int, visited int, joined int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select count(*)::int,
      count(*) filter (where exists (select 1 from {{schema}}.contact_notes n
        where n.contact_id = c.id and n.kind = 'visit'))::int,
      count(*) filter (where c.stage = 'joined')::int
    from {{schema}}.contacts c
    where c.branch_id = any ({{schema}}.my_branches())
      and (p_branch is null or c.branch_id = p_branch) and c.met_on between p_from and p_until;
end;
$$;

-- Who may read ---------------------------------------------------------------------

do $$
declare
  t text;
  f record;
begin
  foreach t in array array['contacts', 'contact_notes']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'may_follow', 'sees_contact', 'require_contact', 'follower_list', 'first_call',
      'save_contact', 'follow_guest_row', 'guests_follow_up', 'follow_guest', 'guests_removed',
      'add_contact_note', 'remove_contact_note', 'move_contact', 'stop_contact', 'join_contact',
      'erase_contact', 'contact_list', 'contact_history', 'contact_totals'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    if f.name <> all (array['may_follow', 'sees_contact', 'require_contact', 'first_call',
      'follow_guest_row', 'guests_follow_up', 'guests_removed']) then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

-- The log says that something was written, never what (CHU-06).
create or replace function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['first_name', 'last_name', 'name', 'gender', 'birth_date',
    'phone', 'address', 'note', 'reason', 'code', 'invited_by', 'wants_visit', 'wants_prayer',
    'wants_membership', 'met_where', 'body', 'done_by'];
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
create trigger audit_row after insert or update or delete on {{schema}}.contacts
  for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert or update or delete on {{schema}}.contact_notes
  for each row execute function {{schema}}.audit_private_row();
