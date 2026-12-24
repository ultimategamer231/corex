-- Corex Church, certificates and reports (docs/church-plan.md, C7). CHU-18: every certificate
-- has its own number, and a signed one never changes. A mistake is cancelled with a reason and
-- a new one is made. Nobody reads or writes the table directly.

create table {{schema}}.certificates (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  kind text not null check (kind in ('baptism', 'dedication', 'marriage', 'membership')),
  -- BAP-2026-0021
  number text not null unique,
  -- The baptized or received member, a parent of the child, or the husband.
  member_id uuid references {{schema}}.members (id),
  -- The wife.
  partner_id uuid references {{schema}}.members (id),
  -- The names as printed: a member's full name can be longer than on their card.
  name text not null check (length(trim(name)) between 1 and 120),
  partner text check (length(trim(partner)) between 1 and 120),
  parents text check (length(trim(parents)) between 1 and 160),
  held_on date not null check (held_on > '1900-01-01'),
  place text check (length(trim(place)) between 1 and 120),
  -- "Pastor Emmanuel Sumo"
  done_by text not null check (length(trim(done_by)) between 1 and 120),
  status text not null default 'waiting' check (status in ('waiting', 'signed', 'cancelled')),
  -- One more with every change, so a pastor signs what they read.
  version int not null default 1,
  -- In the QR code, to check that a paper is real.
  code uuid not null unique default gen_random_uuid(),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  signed_by uuid,
  signed_at timestamptz,
  -- As printed on the day it was signed, whatever changes later.
  church text,
  signer text,
  preparer text,
  cancelled_by uuid,
  cancelled_at timestamptz,
  reason text check (length(trim(reason)) between 3 and 200),
  check ((kind = 'marriage') = (partner is not null)),
  check (kind <> 'membership' or member_id is not null),
  check (status <> 'signed' or (signed_by is not null and signer is not null and church is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index certificates_member_idx on {{schema}}.certificates (member_id);
create index certificates_partner_idx on {{schema}}.certificates (partner_id);
create index certificates_branch_idx on {{schema}}.certificates (branch_id, created_at desc);

-- The last number of each kind and year.
create table {{schema}}.certificate_numbers (
  kind text not null,
  year int not null,
  last int not null,
  primary key (kind, year)
);

create function {{schema}}.new_certificate_number(p_kind text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_year int := extract(year from {{schema}}.today());
  v_last int;
begin
  insert into {{schema}}.certificate_numbers as n (kind, year, last) values (p_kind, v_year, 1)
  on conflict (kind, year) do update set last = n.last + 1 returning last into v_last;
  return case p_kind when 'baptism' then 'BAP' when 'dedication' then 'DED'
    when 'marriage' then 'MAR' else 'MEM' end || '-' || v_year || '-' || lpad(v_last::text, 4, '0');
end;
$$;

create function {{schema}}.require_certificate(p_certificate uuid)
returns {{schema}}.certificates language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row {{schema}}.certificates;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select * into v_row from {{schema}}.certificates where id = p_certificate for update;
  if v_row.id is null or v_row.branch_id <> all ({{schema}}.my_branches()) then
    raise exception 'This certificate was not found.' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

-- Makes one, or changes one that nobody signed yet. The names may be left out for members.
create function {{schema}}.save_certificate(
  p_id uuid, p_branch uuid, p_kind text, p_member uuid, p_partner uuid, p_name text,
  p_partner_name text, p_parents text, p_on date, p_place text, p_by text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old {{schema}}.certificates;
  v_member {{schema}}.members;
  v_partner {{schema}}.members;
  v_branch uuid := p_branch;
  v_name text := nullif(trim(p_name), '');
  v_partner_name text := case when p_kind = 'marriage' then nullif(trim(p_partner_name), '') end;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  if exists (select 1 from {{schema}}.certificates where id = p_id) then
    v_old := {{schema}}.require_certificate(p_id);
    if v_old.status <> 'waiting' then
      raise exception 'A signed or cancelled certificate cannot be changed.' using errcode = 'P0001';
    end if;
    if v_old.kind <> p_kind then
      raise exception 'Make a new certificate for that.' using errcode = 'P0001';
    end if;
    v_branch := v_old.branch_id;
  end if;
  if p_member is not null then
    v_member := {{schema}}.require_member_row(p_member);
    v_branch := coalesce(v_old.branch_id, v_member.branch_id);
    if p_kind <> 'dedication' then
      v_name := coalesce(v_name, v_member.first_name || ' ' || v_member.last_name);
    end if;
  end if;
  if p_partner is not null and p_kind = 'marriage' then
    if p_partner = p_member then
      raise exception 'Choose two different people.' using errcode = 'P0001';
    end if;
    v_partner := {{schema}}.require_member_row(p_partner);
    v_branch := coalesce(v_branch, v_partner.branch_id);
    v_partner_name := coalesce(v_partner_name, v_partner.first_name || ' ' || v_partner.last_name);
  end if;
  if v_name is null or (p_kind = 'marriage' and v_partner_name is null) then
    raise exception 'Choose a member or write a name.' using errcode = 'P0001';
  end if;
  if p_on > {{schema}}.today() then
    raise exception 'The day cannot be in the future.' using errcode = 'P0001';
  end if;
  perform {{schema}}.require_branch(v_branch);
  if v_old.id is null then
    insert into {{schema}}.certificates (id, branch_id, kind, number, member_id, partner_id, name,
      partner, parents, held_on, place, done_by, created_by)
    values (p_id, v_branch, p_kind, {{schema}}.new_certificate_number(p_kind), p_member, v_partner.id,
      v_name, v_partner_name, case when p_kind = 'dedication' then nullif(trim(p_parents), '') end,
      p_on, nullif(trim(p_place), ''), trim(p_by), (select auth.uid()));
  else
    update {{schema}}.certificates
    set member_id = p_member, partner_id = v_partner.id, name = v_name, partner = v_partner_name,
      parents = case when p_kind = 'dedication' then nullif(trim(p_parents), '') end,
      held_on = p_on, place = nullif(trim(p_place), ''), done_by = trim(p_by),
      version = version + 1
    where id = p_id;
  end if;
end;
$$;

-- The pastor's part. What is printed is kept from here on.
create function {{schema}}.sign_certificate(p_certificate uuid, p_version int)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row {{schema}}.certificates;
  v_me uuid := (select auth.uid());
begin
  perform {{schema}}.require_role(array['admin', 'pastor']);
  v_row := {{schema}}.require_certificate(p_certificate);
  if v_row.status <> 'waiting' then
    raise exception 'This certificate is signed or cancelled already.' using errcode = 'P0001';
  end if;
  if v_row.version is distinct from p_version then
    raise exception 'Somebody changed this certificate. Read it again before you sign.'
      using errcode = 'P0001';
  end if;
  update {{schema}}.certificates
  set status = 'signed', signed_by = v_me, signed_at = now(), signer = {{schema}}.staff_name(v_me),
    preparer = case when created_by <> v_me then {{schema}}.staff_name(created_by) end,
    church = (select s.org_name from {{schema}}.settings s limit 1)
  where id = p_certificate;
end;
$$;

create function {{schema}}.cancel_certificate(p_certificate uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row {{schema}}.certificates;
begin
  v_row := {{schema}}.require_certificate(p_certificate);
  if v_row.status = 'cancelled' then
    return;
  end if;
  if v_row.status = 'signed' then
    perform {{schema}}.require_role(array['admin', 'pastor']);
  end if;
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Write why.' using errcode = 'P0001';
  end if;
  update {{schema}}.certificates
  set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()),
    reason = trim(p_reason)
  where id = p_certificate;
end;
$$;

create function {{schema}}.certificate_list(p_id uuid default null, p_member uuid default null)
returns table (id uuid, branch_id uuid, kind text, number text, member_id uuid, partner_id uuid,
  name text, partner text, parents text, held_on date, place text, done_by text, status text,
  version int, code uuid, church text, signer text, preparer text, signed_at timestamptz, reason text,
  cancelled_by text, cancelled_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select c.id, c.branch_id, c.kind, c.number, c.member_id, c.partner_id, c.name, c.partner,
      c.parents, c.held_on, c.place, c.done_by, c.status, c.version, c.code, c.church, c.signer,
      coalesce(c.preparer, case when c.status = 'waiting' then {{schema}}.staff_name(c.created_by) end),
      c.signed_at, c.reason, {{schema}}.staff_name(c.cancelled_by), c.cancelled_at, c.created_at
    from {{schema}}.certificates c
    where c.branch_id = any ({{schema}}.my_branches()) and (p_id is null or c.id = p_id)
      and (p_member is null or c.member_id = p_member or c.partner_id = p_member);
end;
$$;

-- Behind the QR code, for anybody who holds the paper. A cancelled one says only that; one that
-- waits for a signature does not exist yet.
create function {{schema}}.certificate_by_code(p_code uuid)
returns table (number text, status text, kind text, name text, partner text, parents text,
  held_on date, place text, done_by text, church text, signer text, preparer text, code uuid)
language sql stable security definer set search_path = '' as $$
  select c.number, c.status, c.kind, case when k.ok then c.name end,
    case when k.ok then c.partner end, case when k.ok then c.parents end,
    case when k.ok then c.held_on end, case when k.ok then c.place end,
    case when k.ok then c.done_by end, c.church, case when k.ok then c.signer end,
    case when k.ok then c.preparer end, c.code
  from {{schema}}.certificates c cross join lateral (select c.status = 'signed' as ok) k
  where c.code = p_code and c.signed_at is not null;
$$;

-- The Bible page puts a passage on an event.
create function {{schema}}.set_event_reading(p_event uuid, p_reading text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_event {{schema}}.events;
begin
  v_event := {{schema}}.require_event(p_event);
  if v_event.cancelled or v_event.event_date < {{schema}}.today() then
    raise exception 'Choose an event that is still to come.' using errcode = 'P0001';
  end if;
  update {{schema}}.events set reading = nullif(trim(p_reading), '') where id = p_event;
end;
$$;

-- Reports --------------------------------------------------------------------------

-- What members gave between two dates by type, after corrections: the giving statements.
-- Open days and payments that were not checked are left out (CHU-11, CHU-14).
create function {{schema}}.giving_statements(
  p_branch uuid, p_from date, p_until date, p_member uuid default null)
returns table (member_id uuid, name text, sorted text, number text, type_id uuid, type text,
  place int, currency text, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.sees_givers() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  return query
    select m.id, m.first_name || ' ' || m.last_name, m.last_name || ' ' || m.first_name, m.number,
      t.id, t.name, t.position, g.currency, sum(g.amount_minor + coalesce(c.change, 0))::bigint
    from {{schema}}.gifts g
    join {{schema}}.members m on m.id = g.member_id and m.erased_at is null
    join {{schema}}.giving_types t on t.id = g.type_id
    left join {{schema}}.giving_days d on d.id = g.day_id
    left join lateral (
      select sum(x.amount_minor) as change from {{schema}}.corrections x
      where x.gift_id = g.id and x.status = 'approved') c on true
    where g.branch_id = any ({{schema}}.my_branches()) and g.status = 'confirmed'
      and (g.day_id is null or d.status = 'closed') and g.given_on between p_from and p_until
      and (p_branch is null or g.branch_id = p_branch) and (p_member is null or m.id = p_member)
    group by m.id, t.id, g.currency
    having sum(g.amount_minor + coalesce(c.change, 0)) <> 0;
end;
$$;

-- Each month by type: the same numbers as `giving_totals`, which decides who may see them.
create function {{schema}}.giving_months(p_branch uuid, p_from date, p_until date)
returns table (month date, type_id uuid, type text, currency text, amount_minor bigint)
language sql stable security definer set search_path = '' as $$
  select g.month::date, t.type_id, t.type, t.currency, sum(t.amount_minor)::bigint
  from generate_series(date_trunc('month', p_from::timestamp), p_until::timestamp, interval '1 month')
    g (month)
  cross join lateral {{schema}}.giving_totals(p_branch, greatest(g.month::date, p_from),
    least((g.month + interval '1 month - 1 day')::date, p_until)) t
  group by g.month, t.type_id, t.type, t.currency;
$$;

-- How each department came to the main services, and to its own meetings.
create function {{schema}}.department_totals(p_branch uuid, p_from date, p_until date)
returns table (department_id uuid, branch_id uuid, name text, people int, services int, came int,
  meetings int, met int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select d.id, d.branch_id, d.name,
      (select count(*) from {{schema}}.department_members x where x.department_id = d.id)::int,
      s.services, s.came, k.meetings, k.met
    from {{schema}}.departments d
    cross join lateral (
      select count(distinct v.id)::int as services, count(x.member_id)::int as came
      from {{schema}}.services v
      join {{schema}}.attendance a on a.service_id = v.id
      left join {{schema}}.department_members x
        on x.department_id = d.id and x.member_id = a.member_id
      where v.branch_id = d.branch_id and v.is_main and not v.cancelled
        and v.service_date between p_from and p_until) s
    cross join lateral (
      select count(distinct m.id)::int as meetings, count(a.member_id)::int as met
      from {{schema}}.department_meetings m
      left join {{schema}}.department_attendance a on a.meeting_id = m.id
      where m.department_id = d.id and m.held_on between p_from and p_until) k
    where d.active and d.branch_id = any ({{schema}}.my_branches())
      and (p_branch is null or d.branch_id = p_branch);
end;
$$;

create function {{schema}}.contact_months(p_branch uuid, p_from date, p_until date)
returns table (month date, met int, visited int, joined int)
language sql stable security definer set search_path = '' as $$
  select g.month::date, t.met, t.visited, t.joined
  from generate_series(date_trunc('month', p_from::timestamp), p_until::timestamp, interval '1 month')
    g (month)
  cross join lateral {{schema}}.contact_totals(p_branch, greatest(g.month::date, p_from),
    least((g.month + interval '1 month - 1 day')::date, p_until)) t;
$$;

-- A certificate stays in the register without the name of somebody who was removed.
create or replace function {{schema}}.erase_member(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_member_row(p_member);
  perform {{schema}}.leave_family(p_member);
  delete from {{schema}}.department_members where member_id = p_member;
  delete from {{schema}}.excuses where member_id = p_member;
  delete from {{schema}}.messages where member_id = p_member;
  delete from {{schema}}.event_people where member_id = p_member;
  delete from {{schema}}.event_parts where member_id = p_member;
  update {{schema}}.certificates set name = 'Removed member'
  where member_id = p_member and kind <> 'dedication';
  -- The child's own certificate stays, without its parents.
  update {{schema}}.certificates set parents = null
  where member_id = p_member and kind = 'dedication';
  update {{schema}}.certificates set partner = 'Removed member' where partner_id = p_member;
  update {{schema}}.guests set invited_by_member = null where invited_by_member = p_member;
  -- From before they joined: the guest they were, and every note.
  with gone as (
    update {{schema}}.guests g
    set name = 'Removed guest', phone = null, invited_by = null, invited_by_member = null
    from {{schema}}.contacts c where c.member_id = p_member and g.id = c.guest_id
    returning g.id)
  delete from {{schema}}.messages where guest_id in (select id from gone);
  delete from {{schema}}.contacts where member_id = p_member;
  update {{schema}}.members
  set first_name = 'Removed', last_name = 'member', gender = null, birth_date = null, phone = null,
    address = null, no_messages = true, code = {{schema}}.new_member_code(), status = 'left',
    erased_at = now()
  where id = p_member;
end;
$$;

-- Who may do what ------------------------------------------------------------------

do $$
declare
  t text;
  f record;
begin
  foreach t in array array['certificates', 'certificate_numbers']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'new_certificate_number', 'require_certificate', 'save_certificate', 'sign_certificate',
      'cancel_certificate', 'certificate_list', 'certificate_by_code', 'set_event_reading',
      'giving_statements', 'giving_months', 'department_totals', 'contact_months'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    if f.name = 'certificate_by_code' then
      execute format('grant execute on function %s to service_role', f.fn);
    elsif f.name not in ('new_certificate_number', 'require_certificate') then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

-- Who made, signed or cancelled a certificate is in the activity log; whose it is, is not.
create or replace function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['first_name', 'last_name', 'name', 'gender', 'birth_date',
    'phone', 'address', 'note', 'reason', 'code', 'invited_by', 'wants_visit', 'wants_prayer',
    'wants_membership', 'met_where', 'body', 'done_by', 'partner', 'parents'];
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
create trigger audit_row after insert or update or delete on {{schema}}.certificates
  for each row execute function {{schema}}.audit_private_row();
