-- Corex Church, more than one branch (docs/church-plan.md, C9): moving a member, the branches
-- beside each other, and closing one. A member who moves keeps their history, and giving stays
-- with the branch that received it (CHU-20). A branch learns the names of the others and who
-- moves between them and itself, nothing more (CHU-19).

-- Since when a member is in their branch; null when they were always there.
alter table {{schema}}.members add column branch_since date;

create table {{schema}}.member_moves (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references {{schema}}.members (id),
  from_branch uuid not null references {{schema}}.branches (id),
  to_branch uuid not null references {{schema}}.branches (id),
  status text not null default 'waiting'
    check (status in ('waiting', 'accepted', 'refused', 'cancelled')),
  asked_by uuid default auth.uid(),
  asked_at timestamptz not null default now(),
  answered_by uuid,
  answered_at timestamptz,
  moved_on date,
  check (from_branch <> to_branch),
  check ((status = 'waiting') = (answered_at is null)),
  check ((status = 'accepted') = (moved_on is not null))
);
create unique index member_moves_waiting_idx on {{schema}}.member_moves (member_id)
  where status = 'waiting';
create index member_moves_member_idx on {{schema}}.member_moves (member_id, moved_on);
create index member_moves_from_idx on {{schema}}.member_moves (from_branch, status);
create index member_moves_to_idx on {{schema}}.member_moves (to_branch, status);

-- Moving a member ------------------------------------------------------------------

-- The names of the church's branches, for choosing where somebody goes.
create function {{schema}}.church_branches()
returns table (id uuid, name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query select b.id, b.name from {{schema}}.branches b where b.active
    order by b.is_main desc, b.name;
end;
$$;

-- `p_family`: the members of the same family who are in the same branch go along. Each is
-- answered on their own.
create function {{schema}}.ask_move(p_member uuid, p_to uuid, p_family boolean)
returns int language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
  v_count int;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  -- Always in the same order, so two people asking at once cannot block each other.
  if p_family then
    perform 1 from {{schema}}.members m
    where m.family_id = (select x.family_id from {{schema}}.members x where x.id = p_member)
    order by m.id for update;
  end if;
  v_member := {{schema}}.require_member_row(p_member);
  if v_member.status <> 'active' then
    raise exception 'Only an active member can move.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from {{schema}}.branches where id = p_to and active)
    or p_to = v_member.branch_id then
    raise exception 'Choose another branch.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.member_moves (member_id, from_branch, to_branch)
  select m.id, m.branch_id, p_to from {{schema}}.members m
  where m.id = p_member
    or (p_family and m.family_id = v_member.family_id and m.branch_id = v_member.branch_id
      and m.status = 'active' and m.erased_at is null
      and not exists (select 1 from {{schema}}.member_moves w
        where w.member_id = m.id and w.status = 'waiting'));
  get diagnostics v_count = row_count;
  return v_count;
exception when unique_violation then
  raise exception 'This member is already waiting to move.' using errcode = 'P0001';
end;
$$;

-- A move that still waits, with its member locked first, as in `ask_move`.
create function {{schema}}.waiting_move(p_move uuid)
returns {{schema}}.member_moves language plpgsql volatile security definer set search_path = '' as $$
declare
  v_move {{schema}}.member_moves;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform 1 from {{schema}}.members
  where id = (select member_id from {{schema}}.member_moves where id = p_move) for update;
  select * into v_move from {{schema}}.member_moves where id = p_move for update;
  return v_move;
end;
$$;

-- The branch that receives the member answers.
create function {{schema}}.answer_move(p_move uuid, p_accept boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_move {{schema}}.member_moves := {{schema}}.waiting_move(p_move);
  v_today date := {{schema}}.today();
begin
  perform {{schema}}.require_branch(v_move.to_branch);
  if v_move.status <> 'waiting' then
    raise exception 'This was already answered.' using errcode = 'P0001';
  end if;
  if not coalesce(p_accept, false) then
    update {{schema}}.member_moves
    set status = 'refused', answered_by = (select auth.uid()), answered_at = now()
    where id = p_move;
    return;
  end if;
  if not exists (select 1 from {{schema}}.branches where id = v_move.to_branch and active) then
    raise exception 'This branch is closed.' using errcode = 'P0001';
  end if;
  update {{schema}}.members set branch_id = v_move.to_branch, branch_since = v_today
  where id = v_move.member_id;
  -- Departments and coming events belong to the branch they leave. What was, stays.
  delete from {{schema}}.department_members where member_id = v_move.member_id;
  delete from {{schema}}.event_people p using {{schema}}.events e
  where p.member_id = v_move.member_id and e.id = p.event_id and e.event_date >= v_today;
  delete from {{schema}}.event_parts p using {{schema}}.events e
  where p.member_id = v_move.member_id and e.id = p.event_id and e.event_date >= v_today;
  update {{schema}}.member_moves
  set status = 'accepted', answered_by = (select auth.uid()), answered_at = now(), moved_on = v_today
  where id = p_move;
end;
$$;

-- The branch that asked takes it back.
create function {{schema}}.cancel_move(p_move uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_move {{schema}}.member_moves := {{schema}}.waiting_move(p_move);
begin
  perform {{schema}}.require_branch(v_move.from_branch);
  if v_move.status <> 'waiting' then
    raise exception 'This was already answered.' using errcode = 'P0001';
  end if;
  update {{schema}}.member_moves
  set status = 'cancelled', answered_by = (select auth.uid()), answered_at = now()
  where id = p_move;
end;
$$;

-- Somebody who left, passed away or was removed no longer waits to move.
create function {{schema}}.members_stop_moving()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.member_moves
  set status = 'cancelled', answered_by = (select auth.uid()), answered_at = now()
  where member_id = new.id and status = 'waiting';
  return null;
end;
$$;
create trigger members_stop_moving after update of status on {{schema}}.members
  for each row when (new.status <> 'active') execute function {{schema}}.members_stop_moving();

-- Who waits, and who moved in the last 90 days, to and from the caller's branches.
create function {{schema}}.move_list()
returns table (id uuid, member_id uuid, name text, number text, from_branch uuid, from_name text,
  to_branch uuid, to_name text, status text, asked_on date, asked_by text, answered_on date,
  can_answer boolean, can_cancel boolean, can_open boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_mine uuid[] := {{schema}}.my_branches();
  v_zone text := (select timezone from {{schema}}.settings);
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select v.id, v.member_id, m.first_name || ' ' || m.last_name, m.number, f.id, f.name, t.id,
      t.name, v.status, (v.asked_at at time zone v_zone)::date, {{schema}}.staff_name(v.asked_by),
      (v.answered_at at time zone v_zone)::date,
      v.status = 'waiting' and v.to_branch = any (v_mine),
      v.status = 'waiting' and v.from_branch = any (v_mine),
      m.branch_id = any (v_mine)
    from {{schema}}.member_moves v
    join {{schema}}.members m on m.id = v.member_id and m.erased_at is null
    join {{schema}}.branches f on f.id = v.from_branch
    join {{schema}}.branches t on t.id = v.to_branch
    where (v.from_branch = any (v_mine) or v.to_branch = any (v_mine))
      and (v.status = 'waiting' or v.answered_at > now() - interval '90 days');
end;
$$;

-- What a member brings along from other branches (CHU-20), for the office of the branch they
-- are in now. No giving: that is the treasurer's.
create function {{schema}}.member_history(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_branch uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select branch_id into v_branch from {{schema}}.members where id = p_member and erased_at is null;
  perform {{schema}}.require_branch(v_branch);
  return jsonb_build_object(
    'moves', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'from', f.name, 'to', t.name,
        'on', v.moved_on) order by v.moved_on desc, v.answered_at desc), '[]'::jsonb)
      from {{schema}}.member_moves v
      join {{schema}}.branches f on f.id = v.from_branch
      join {{schema}}.branches t on t.id = v.to_branch
      where v.member_id = p_member and v.status = 'accepted'),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('branch', x.name, 'times', x.times,
        'last', x.last) order by x.last desc, x.name), '[]'::jsonb)
      from (select b.name, count(*) as times, max(s.service_date) as last
        from {{schema}}.attendance a
        join {{schema}}.services s on s.id = a.service_id and s.branch_id <> v_branch
        join {{schema}}.branches b on b.id = s.branch_id
        where a.member_id = p_member group by b.id) x),
    'certificates', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'kind', c.kind,
        'number', c.number, 'held_on', c.held_on, 'branch', b.name)
        order by c.held_on desc, c.number), '[]'::jsonb)
      from {{schema}}.certificates c
      join {{schema}}.branches b on b.id = c.branch_id
      where (c.member_id = p_member or c.partner_id = p_member) and c.status = 'signed'
        and c.branch_id <> v_branch and not c.branch_id = any ({{schema}}.my_branches())));
end;
$$;

-- The branches beside each other ----------------------------------------------------

-- Each of the caller's branches between two dates. `people` counts members and guests at the
-- main services of `days` different days; money only for those who see giving, and only what
-- is closed and checked, like every other total.
create function {{schema}}.branch_totals(p_from date, p_until date)
returns table (branch_id uuid, name text, is_main boolean, pastors text, members int, days int,
  people int, last_day date, last_people int, lrd_minor bigint, usd_minor bigint, open_days int,
  closed_days int)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_money boolean := {{schema}}.sees_giving();
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'treasurer']);
  return query
    select b.id, b.name, b.is_main,
      (select string_agg(p.display_name, ', ' order by p.display_name) from {{schema}}.memberships p
       where p.role = 'pastor' and p.status = 'active' and exists (
         select 1 from {{schema}}.staff_branches sb
         where sb.user_id = p.user_id and sb.branch_id = b.id)),
      (select count(*)::int from {{schema}}.members m
       where m.branch_id = b.id and m.status = 'active' and m.erased_at is null),
      coalesce(s.days, 0), coalesce(s.people, 0), s.last_day, coalesce(s.last_people, 0),
      case when v_money then coalesce(g.lrd, 0) end, case when v_money then coalesce(g.usd, 0) end,
      coalesce(d.open_days, 0), coalesce(d.closed_days, 0)
    from {{schema}}.branches b
    left join lateral (
      select count(*)::int as days, sum(x.people)::int as people, max(x.day) as last_day,
        (array_agg(x.people order by x.day desc))[1]::int as last_people
      from (
        select v.service_date as day, sum(c.members + c.guests) as people
        from {{schema}}.services v
        cross join lateral (select
          (select count(*) from {{schema}}.attendance a where a.service_id = v.id) as members,
          (select count(*) from {{schema}}.guests q where q.service_id = v.id) as guests) c
        where v.branch_id = b.id and v.is_main and not v.cancelled
          and v.service_date between p_from and p_until and c.members > 0
        group by v.service_date) x) s on true
    left join lateral (
      select sum(t.amount_minor) filter (where t.currency = 'LRD')::bigint as lrd,
        sum(t.amount_minor) filter (where t.currency = 'USD')::bigint as usd
      from {{schema}}.giving_totals(b.id, p_from, p_until) t where v_money) g on v_money
    left join lateral (
      select count(*) filter (where o.status = 'open')::int as open_days,
        count(*) filter (where o.status = 'closed')::int as closed_days
      from {{schema}}.giving_days o
      where o.branch_id = b.id and o.held_on between p_from and p_until) d on true
    where b.active and b.id = any ({{schema}}.my_branches());
end;
$$;

-- The same month by month.
create function {{schema}}.branch_months(p_from date, p_until date)
returns table (month date, branch_id uuid, name text, is_main boolean, days int, people int,
  lrd_minor bigint, usd_minor bigint)
language sql stable security definer set search_path = '' as $$
  select g.month::date, t.branch_id, t.name, t.is_main, t.days, t.people, t.lrd_minor, t.usd_minor
  from generate_series(date_trunc('month', p_from::timestamp), p_until::timestamp, interval '1 month')
    g (month)
  cross join lateral {{schema}}.branch_totals(greatest(g.month::date, p_from),
    least((g.month + interval '1 month - 1 day')::date, p_until)) t;
$$;

-- Members who also gave in these dates in a branch that a statement made here leaves out, so
-- the statement can say so. Who and how much stays with that branch's treasurer.
create function {{schema}}.gave_elsewhere(p_branch uuid, p_from date, p_until date)
returns table (member_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_givers() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select distinct m.id from {{schema}}.members m
    join {{schema}}.gifts g on g.member_id = m.id
    where m.erased_at is null and g.status = 'confirmed' and g.given_on between p_from and p_until
      and not (g.branch_id = any ({{schema}}.my_branches())
        and (p_branch is null or g.branch_id = p_branch))
      -- Only for members whose statement can be made here.
      and (m.branch_id = any ({{schema}}.my_branches()) or exists (
        select 1 from {{schema}}.gifts own
        where own.member_id = m.id and own.branch_id = any ({{schema}}.my_branches())));
end;
$$;

-- Closing a branch -----------------------------------------------------------------

-- A closed branch keeps its records and is no longer counted in the plan. Nobody and no
-- money may be left waiting in it.
create function {{schema}}.set_branch_active(p_branch uuid, p_active boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_branch {{schema}}.branches;
begin
  perform {{schema}}.require_role(array['admin']);
  perform 1 from {{schema}}.plan for update;
  select * into v_branch from {{schema}}.branches where id = p_branch for update;
  perform {{schema}}.require_branch(v_branch.id);
  if v_branch.active = p_active then
    return;
  end if;
  if p_active then
    if (select count(*) from {{schema}}.branches where active)
      >= (select max_branches from {{schema}}.plan) then
      raise exception 'All the branches of your plan are in use. Ask Corex to add one.'
        using errcode = 'P0001';
    end if;
  else
    if v_branch.is_main then
      raise exception 'The main branch stays open.' using errcode = 'P0001';
    end if;
    if exists (select 1 from {{schema}}.members
      where branch_id = p_branch and status = 'active' and erased_at is null) then
      raise exception 'There are still members in this branch. Move them first.'
        using errcode = 'P0001';
    end if;
    if exists (select 1 from {{schema}}.giving_days where branch_id = p_branch and status = 'open')
      or exists (select 1 from {{schema}}.gifts where branch_id = p_branch and status = 'waiting')
      or exists (select 1 from {{schema}}.corrections where branch_id = p_branch and status = 'waiting')
      or exists (select 1 from {{schema}}.expenses
        where branch_id = p_branch and status in ('waiting', 'approved')) then
      raise exception 'Money of this branch still waits: an open offering, a payment to check, or an expense.'
        using errcode = 'P0001';
    end if;
    update {{schema}}.member_moves
    set status = 'cancelled', answered_by = (select auth.uid()), answered_at = now()
    where to_branch = p_branch and status = 'waiting';
  end if;
  update {{schema}}.branches set active = p_active where id = p_branch;
end;
$$;

-- Lists that know about a move -------------------------------------------------------

-- As before, and nobody is away for services from before they came to this branch.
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
    and h.service_date > greatest(l.day, m.joined_on, m.created_at::date, m.branch_since)
    and not exists (
      select 1 from {{schema}}.excuses e
      where e.member_id = m.id and h.service_date >= e.from_date
        and (e.until_date is null or h.service_date <= e.until_date))) w on true
where m.erased_at is null;

-- As in 0004; a treasurer also finds somebody who moved away and gave in their branch before.
create or replace function {{schema}}.member_name(p_member uuid)
returns table (name text, number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_counter();
  return query
    select m.first_name || ' ' || m.last_name, m.number from {{schema}}.members m
    where m.id = p_member and (m.branch_id = any ({{schema}}.my_branches())
      or ({{schema}}.sees_givers() and exists (
        select 1 from {{schema}}.gifts g
        where g.member_id = m.id and g.branch_id = any ({{schema}}.my_branches()))));
end;
$$;

-- The branch a member was in on a day: the one they left at their next move, else today's.
create function {{schema}}.member_branch_on(p_member uuid, p_on date)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select v.from_branch from {{schema}}.member_moves v
     where v.member_id = p_member and v.status = 'accepted' and v.moved_on > p_on
     order by v.moved_on, v.answered_at limit 1),
    (select m.branch_id from {{schema}}.members m where m.id = p_member));
$$;

-- As in 0010; services are counted in the branch the member was in that day.
create or replace function {{schema}}.member_home(p_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_phone {{schema}}.member_phones := {{schema}}.phone_of(p_hash);
  v_member {{schema}}.members;
  v_today date := {{schema}}.today();
begin
  if v_phone.id is null then
    return null;
  end if;
  if v_phone.seen_on is distinct from v_today then
    update {{schema}}.member_phones set seen_on = v_today where id = v_phone.id;
  end if;
  select * into v_member from {{schema}}.members where id = v_phone.member_id;
  return jsonb_build_object(
    'id', v_member.id, 'first_name', v_member.first_name, 'last_name', v_member.last_name,
    'number', v_member.number, 'code', v_member.code, 'joined_on', v_member.joined_on,
    'phone_id', v_phone.id, 'giving_open', v_phone.giving_at is not null,
    'giving_code', case when v_phone.giving_at is null then v_phone.giving_code end,
    'phones', (select jsonb_agg(jsonb_build_object('id', p.id, 'label', p.label,
        'opened_on', (p.created_at at time zone (select timezone from {{schema}}.settings))::date,
        'giving_open', p.giving_at is not null) order by p.created_at, p.id)
      from {{schema}}.member_phones p where p.member_id = v_member.id and p.revoked_at is null),
    'services', (select jsonb_build_object('held', count(*), 'came', count(*) filter (where h.came))
      from (
        select s.service_date, bool_or(a.member_id is not null) as came
        from {{schema}}.services s
        left join {{schema}}.attendance a on a.service_id = s.id and a.member_id = v_member.id
        where s.is_main
          and s.service_date between greatest(date_trunc('year', v_today)::date,
            v_member.joined_on) and v_today
          and s.branch_id = {{schema}}.member_branch_on(v_member.id, s.service_date)
          and exists (select 1 from {{schema}}.attendance x where x.service_id = s.id)
        group by s.service_date) h),
    'events', (select coalesce(jsonb_agg(to_jsonb(e) order by e.event_date, e.starts_at, e.id),
      '[]'::jsonb) from {{schema}}.member_event_rows(v_member.id) e),
    'pledges', case when v_phone.giving_at is not null
      then {{schema}}.member_pledges(v_member.id) end);
end;
$$;

-- Who may do what ------------------------------------------------------------------

alter table {{schema}}.member_moves enable row level security;
revoke all on {{schema}}.member_moves from authenticated;

do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'church_branches', 'ask_move', 'waiting_move', 'answer_move', 'cancel_move',
      'members_stop_moving', 'move_list', 'member_history', 'branch_totals', 'branch_months',
      'gave_elsewhere', 'set_branch_active',
      'member_branch_on'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f.fn);
    if f.name not in ('waiting_move', 'members_stop_moving', 'member_branch_on') then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

select {{schema}}.enable_audit('{{schema}}.member_moves');
