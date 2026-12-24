-- Corex Church: messages (docs/church-plan.md, C6). Corex writes the list and the words, a
-- person presses send. Nobody who asked for no messages is ever on a list (CHU-17), and a
-- pledge reminder is seen only by people who may see giving names (CHU-06).

-- The church's own words; without a row the app uses its standard text.
create table {{schema}}.message_texts (
  kind text primary key check (kind in ('away', 'birthday', 'guest', 'event', 'pledge')),
  body text check (length(trim(body)) between 1 and 600),
  -- Switched off: no list is prepared.
  active boolean not null default true,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

-- Phones that asked for no messages, guests and members alike. The link in a text message
-- carries `stop_token`: a phone number alone stops nothing for somebody else.
create table {{schema}}.message_phones (
  phone text primary key,
  stop_token uuid not null unique default gen_random_uuid(),
  stopped_at timestamptz
);

-- A message somebody wrote for everybody or one department.
create table {{schema}}.broadcasts (
  id uuid primary key,
  branch_id uuid not null references {{schema}}.branches (id),
  department_id uuid references {{schema}}.departments (id),
  name text not null check (length(trim(name)) between 1 and 60),
  body text not null check (length(trim(body)) between 1 and 600),
  closed boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index broadcasts_branch_idx on {{schema}}.broadcasts (branch_id, created_at desc);

create table {{schema}}.messages (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references {{schema}}.branches (id),
  member_id uuid references {{schema}}.members (id),
  guest_id uuid references {{schema}}.guests (id) on delete cascade,
  kind text not null
    check (kind in ('away', 'birthday', 'guest', 'event', 'pledge', 'broadcast')),
  -- The event, the pledge or the broadcast.
  ref_id uuid,
  channel text not null check (channel in ('whatsapp', 'sms')),
  body text not null check (length(body) between 1 and 1200),
  status text not null check (status in ('sent', 'skipped', 'failed')),
  sent_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((member_id is null) <> (guest_id is null)),
  check ((kind in ('event', 'pledge', 'broadcast')) = (ref_id is not null))
);
create index messages_member_idx on {{schema}}.messages (member_id, kind, created_at desc);
create index messages_guest_idx on {{schema}}.messages (guest_id) where guest_id is not null;
create index messages_branch_idx on {{schema}}.messages (branch_id, created_at desc);

-- Whether the signed-in person sends this kind.
create function {{schema}}.may_send(p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_kind = 'pledge' then {{schema}}.sees_givers() else {{schema}}.is_office() end;
$$;

create function {{schema}}.is_stopped(p_phone text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from {{schema}}.message_phones
    where phone = p_phone and stopped_at is not null);
$$;

-- Everybody one list is for right now. `on_date` and `label` say why, per kind: last seen,
-- the birthday, the service they came to, the event's day, the campaign.
create function {{schema}}.message_rows(p_kind text, p_ref uuid default null)
returns table (person text, person_id uuid, branch_id uuid, ref_id uuid, name text, phone text,
  on_date date, label text, left_minor bigint, currency text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.today();
  v_mine uuid[] := {{schema}}.my_branches();
begin
  if not {{schema}}.may_send(p_kind) or exists (
    select 1 from {{schema}}.message_texts t where t.kind = p_kind and not t.active) then
    return;
  end if;
  if p_kind = 'guest' then
    -- The first visit, from the day after. One message per phone.
    return query
      select distinct on (g.phone) 'guest'::text, g.id, v.branch_id, null::uuid, g.name, g.phone,
        v.service_date, v.name, null::bigint, null::text
      from {{schema}}.guests g
      join {{schema}}.services v on v.id = g.service_id
      where v.branch_id = any (v_mine) and g.phone is not null
        and v.service_date between v_today - 14 and v_today - 1
        and not {{schema}}.is_stopped(g.phone)
        and not exists (select 1 from {{schema}}.members m
          where m.phone = g.phone and m.status = 'active')
        and not exists (select 1 from {{schema}}.guests e
          join {{schema}}.services ev on ev.id = e.service_id
          where e.phone = g.phone and ev.service_date < v.service_date)
        and not exists (select 1 from {{schema}}.messages x
          join {{schema}}.guests xg on xg.id = x.guest_id
          where xg.phone = g.phone and x.kind = 'guest' and x.status <> 'failed')
      order by g.phone, v.service_date, g.id;
    return;
  end if;
  return query
    with people as (
      select m.id, m.branch_id, m.first_name || ' ' || m.last_name as name, m.phone, m.birth_date
      from {{schema}}.members m
      where m.branch_id = any (v_mine) and m.status = 'active' and m.erased_at is null
        and m.phone is not null and not m.no_messages and not {{schema}}.is_stopped(m.phone)
    ), why as (
      select l.id, null::uuid as ref, l.last_seen as day, null::text as label,
        null::bigint as amount, null::text as cur, null::uuid as branch
      from {{schema}}.member_list l where p_kind = 'away' and l.away
      union all
      -- Today, or yesterday and the day before when nobody looked. 29 February is kept on
      -- the 28th in other years.
      select p.id, null, d.day, null, null, null, null
      from people p
      join lateral (select v_today - n as day from generate_series(0, 2) n) d
        on to_char(p.birth_date, 'MM-DD') = to_char(d.day, 'MM-DD')
          or (to_char(p.birth_date, 'MM-DD') = '02-29' and to_char(d.day, 'MM-DD') = '02-28'
            and to_char(d.day + 1, 'MM-DD') = '03-01')
      where p_kind = 'birthday'
      union all
      select x.member_id, e.id, e.event_date, e.name, null, null, e.branch_id
      from {{schema}}.events e
      cross join lateral {{schema}}.event_expected(e) x(member_id)
      where p_kind = 'event' and e.branch_id = any (v_mine) and not e.cancelled
        and e.event_date >= v_today and (p_ref is null or e.id = p_ref)
        and not exists (select 1 from {{schema}}.event_people p
          where p.event_id = e.id and p.member_id = x.member_id and p.answer is not null)
      union all
      select p.member_id, p.id, c.ends_on, c.name, p.promised - p.paid, p.currency, null
      from {{schema}}.pledge_progress() p
      join {{schema}}.campaigns c on c.id = p.campaign_id
      where p_kind = 'pledge' and c.finished_on is null and p.paid < p.promised
        and (p_ref is null or c.id = p_ref)
      union all
      select p.id, a.id, null, a.name, null, null, a.branch_id
      from {{schema}}.broadcasts a
      join people p on p.branch_id = a.branch_id
      where p_kind = 'broadcast' and not a.closed and (p_ref is null or a.id = p_ref)
        and a.branch_id = any (v_mine)
        and (a.department_id is null or exists (select 1 from {{schema}}.department_members d
          where d.department_id = a.department_id and d.member_id = p.id))
    )
    select 'member'::text, p.id, p.branch_id, w.ref, p.name, p.phone, w.day, w.label, w.amount,
      w.cur
    from why w join people p on p.id = w.id
    where not exists (
      select 1 from {{schema}}.messages x
      where x.member_id = p.id and x.kind = p_kind and x.status <> 'failed'
        and case p_kind
          -- Once for each time they stay away.
          when 'away' then x.created_at > now() - interval '60 days'
          when 'birthday' then x.created_at > now() - interval '300 days'
          when 'pledge' then x.ref_id = w.ref and x.created_at > now() - interval '28 days'
          else x.ref_id = w.ref end)
    order by p.name, p.id, w.ref;
end;
$$;

-- One list to send, with the token for the link in a text message.
create function {{schema}}.messages_due(p_kind text, p_ref uuid default null)
returns table (person text, person_id uuid, branch_id uuid, ref_id uuid, name text, phone text,
  on_date date, label text, left_minor bigint, currency text, stop_token uuid)
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not {{schema}}.may_send(p_kind) then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  insert into {{schema}}.message_phones (phone)
  select distinct r.phone from {{schema}}.message_rows(p_kind, p_ref) r on conflict do nothing;
  return query
    select r.*, t.stop_token from {{schema}}.message_rows(p_kind, p_ref) r
    join {{schema}}.message_phones t on t.phone = r.phone;
end;
$$;

-- The lists that wait, with how many people are on each.
create function {{schema}}.message_lists()
returns table (kind text, ref_id uuid, branch_id uuid, name text, on_date date, people int)
language sql stable security definer set search_path = '' as $$
  select k.kind, null::uuid, r.branch_id, null::text, null::date, count(*)::int
  from unnest(array['away', 'birthday', 'guest']) k(kind)
  cross join lateral {{schema}}.message_rows(k.kind) r group by k.kind, r.branch_id
  union all
  select k.kind, r.ref_id, r.branch_id, min(r.label), min(r.on_date), count(*)::int
  from unnest(array['event', 'broadcast']) k(kind)
  cross join lateral {{schema}}.message_rows(k.kind) r group by k.kind, r.ref_id, r.branch_id;
$$;

-- Keeps what was sent or skipped. Refused unless the person is on the list now, so two
-- people never send the same thing twice.
create function {{schema}}.log_message(
  p_kind text, p_ref uuid, p_person uuid, p_channel text, p_body text, p_status text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_row record;
  v_id uuid;
begin
  if not {{schema}}.may_send(p_kind) then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  if p_status is null or p_status not in ('sent', 'skipped') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  perform 1 from {{schema}}.members where id = p_person for update;
  perform 1 from {{schema}}.guests where id = p_person for update;
  select * into v_row from {{schema}}.message_rows(p_kind,
    case when p_kind <> 'pledge' then p_ref end) r
  where r.person_id = p_person and r.ref_id is not distinct from p_ref;
  if not found then
    raise exception 'This was sent already, or they no longer want messages.'
      using errcode = '23505';
  end if;
  insert into {{schema}}.messages (branch_id, member_id, guest_id, kind, ref_id, channel, body, status)
  values (v_row.branch_id, case when v_row.person = 'member' then p_person end,
    case when v_row.person = 'guest' then p_person end, p_kind, p_ref, p_channel, p_body, p_status)
  returning id into v_id;
  return v_id;
end;
$$;

create function {{schema}}.require_message(p_message uuid)
returns {{schema}}.messages language plpgsql volatile security definer set search_path = '' as $$
declare
  v_message {{schema}}.messages;
begin
  select * into v_message from {{schema}}.messages where id = p_message for update;
  if v_message.id is null or v_message.branch_id <> all ({{schema}}.my_branches())
    or not {{schema}}.may_send(v_message.kind) then
    raise exception 'This message was not found.' using errcode = 'P0002';
  end if;
  return v_message;
end;
$$;

-- The provider did not take a text message: the person is on the list again.
create function {{schema}}.message_failed(p_message uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_message {{schema}}.messages := {{schema}}.require_message(p_message);
begin
  update {{schema}}.messages set status = 'failed'
  where id = v_message.id and channel = 'sms' and sent_by = (select auth.uid())
    and created_at > now() - interval '10 minutes';
end;
$$;

-- Opened in WhatsApp but not sent, or skipped by mistake.
create function {{schema}}.put_message_back(p_message uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_message {{schema}}.messages := {{schema}}.require_message(p_message);
begin
  if v_message.channel <> 'whatsapp' or v_message.status = 'failed'
    or v_message.created_at < now() - interval '1 day' then
    raise exception 'This message can no longer be put back.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.messages where id = v_message.id;
end;
$$;

create function {{schema}}.message_log()
returns table (id uuid, branch_id uuid, name text, kind text, channel text, body text, status text,
  sent_by text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select x.id, x.branch_id, coalesce(m.first_name || ' ' || m.last_name, g.name), x.kind, x.channel,
    x.body, x.status, {{schema}}.staff_name(x.sent_by), x.created_at
  from {{schema}}.messages x
  left join {{schema}}.members m on m.id = x.member_id
  left join {{schema}}.guests g on g.id = x.guest_id
  where x.branch_id = any ({{schema}}.my_branches()) and {{schema}}.may_send(x.kind);
$$;

-- The words ------------------------------------------------------------------------

create function {{schema}}.save_message_text(p_kind text, p_body text, p_active boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not {{schema}}.may_send(p_kind) and not {{schema}}.has_role(array['admin']) then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  insert into {{schema}}.message_texts (kind, body, active)
  values (p_kind, nullif(trim(p_body), ''), coalesce(p_active, true))
  on conflict (kind) do update set body = excluded.body, active = excluded.active,
    updated_by = excluded.updated_by, updated_at = now();
end;
$$;

create function {{schema}}.save_broadcast(
  p_id uuid, p_branch uuid, p_department uuid, p_name text, p_body text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_old {{schema}}.broadcasts;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  select * into v_old from {{schema}}.broadcasts where id = p_id for update;
  perform {{schema}}.require_branch(coalesce(v_old.branch_id, p_branch));
  if v_old.id is not null then
    -- Who gets it stays; the words can be put right for those still on the list.
    update {{schema}}.broadcasts set name = trim(p_name), body = trim(p_body) where id = p_id;
    return;
  end if;
  if p_department is not null and not exists (select 1 from {{schema}}.departments
    where id = p_department and active and branch_id = p_branch) then
    raise exception 'Choose a department of this branch.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.broadcasts (id, branch_id, department_id, name, body)
  values (p_id, p_branch, p_department, trim(p_name), trim(p_body));
end;
$$;

create function {{schema}}.close_broadcast(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_branch((select branch_id from {{schema}}.broadcasts where id = p_id));
  update {{schema}}.broadcasts set closed = true where id = p_id;
end;
$$;

-- No more messages ------------------------------------------------------------------

create function {{schema}}.stop_phone(p_phone text)
returns void language sql volatile security definer set search_path = '' as $$
  insert into {{schema}}.message_phones (phone, stopped_at) values (p_phone, now())
  on conflict (phone) do update
  set stopped_at = coalesce({{schema}}.message_phones.stopped_at, now());
  update {{schema}}.members set no_messages = true where phone = p_phone and not no_messages;
$$;

-- Somebody answered that they want no messages.
create function {{schema}}.stop_person(p_kind text, p_person uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_phone text;
begin
  if not {{schema}}.may_send(p_kind) then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
  select coalesce(
    (select m.phone from {{schema}}.members m
      where m.id = p_person and m.branch_id = any ({{schema}}.my_branches())),
    (select g.phone from {{schema}}.guests g join {{schema}}.services v on v.id = g.service_id
      where g.id = p_person and v.branch_id = any ({{schema}}.my_branches()))) into v_phone;
  if v_phone is null then
    raise exception 'This person was not found.' using errcode = 'P0002';
  end if;
  perform {{schema}}.stop_phone(v_phone);
end;
$$;

-- The link in a text message (service role only: nobody is signed in there).
create function {{schema}}.stop_by_link(p_token uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_phone text;
begin
  select phone into v_phone from {{schema}}.message_phones where stop_token = p_token;
  if v_phone is null then
    return false;
  end if;
  perform {{schema}}.stop_phone(v_phone);
  return true;
end;
$$;

-- The office unticks "no messages" because the member asked for them again.
create function {{schema}}.members_messages_again()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.erased_at is null then
    update {{schema}}.message_phones set stopped_at = null where phone = new.phone;
  end if;
  return new;
end;
$$;
create trigger members_messages_again after update of no_messages on {{schema}}.members
  for each row when (old.no_messages and not new.no_messages)
  execute function {{schema}}.members_messages_again();

create function {{schema}}.no_message_count(p_branch uuid default null)
returns int language sql stable security definer set search_path = '' as $$
  select count(*)::int from {{schema}}.members m
  where {{schema}}.is_office() and m.branch_id = any ({{schema}}.my_branches())
    and (p_branch is null or m.branch_id = p_branch) and m.status = 'active'
    and (m.no_messages or {{schema}}.is_stopped(m.phone));
$$;

-- Forgetting somebody forgets what was written to them, and their answers.
create or replace function {{schema}}.erase_contact(p_contact uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'joined' then
    raise exception 'This person is a member now. Remove them there.' using errcode = 'P0001';
  end if;
  with gone as (
    update {{schema}}.guests
    set name = 'Removed guest', phone = null, invited_by = null, invited_by_member = null
    where id = v_contact.guest_id
      or (phone = v_contact.phone and lower(trim(name)) = lower(trim(v_contact.name)))
    returning id)
  delete from {{schema}}.messages where guest_id in (select id from gone);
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
  delete from {{schema}}.messages where member_id = p_member;
  delete from {{schema}}.event_people where member_id = p_member;
  delete from {{schema}}.event_parts where member_id = p_member;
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

do $$
declare
  t text;
  f record;
begin
  foreach t in array array['message_texts', 'message_phones', 'broadcasts', 'messages']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'may_send', 'is_stopped', 'message_rows', 'messages_due', 'message_lists', 'log_message',
      'require_message', 'message_failed', 'put_message_back', 'message_log', 'save_message_text',
      'save_broadcast', 'close_broadcast', 'stop_phone', 'stop_person', 'stop_by_link',
      'members_messages_again', 'no_message_count'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.fn);
    if f.name = 'stop_by_link' then
      execute format('grant execute on function %s to service_role', f.fn);
    elsif f.name not in ('may_send', 'is_stopped', 'message_rows', 'require_message', 'stop_phone',
      'members_messages_again') then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

grant select on {{schema}}.message_texts, {{schema}}.broadcasts to authenticated;
create policy message_texts_read on {{schema}}.message_texts
  for select to authenticated
  using ((select {{schema}}.has_role(array['admin', 'pastor', 'secretary', 'treasurer'])));
create policy broadcasts_read on {{schema}}.broadcasts
  for select to authenticated
  using ((select {{schema}}.is_office()) and branch_id = any ((select {{schema}}.my_branches())::uuid[]));

select {{schema}}.enable_audit('{{schema}}.message_texts');
select {{schema}}.enable_audit('{{schema}}.broadcasts');
create trigger audit_row after insert or update or delete on {{schema}}.messages
  for each row execute function {{schema}}.audit_private_row();

-- The log would say who got a pledge reminder, so it is kept but not shown (CHU-06). The
-- people who sent messages see them under Sent.
create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean language sql stable set search_path = '' as $$
  select p_table_name not in ('gifts', 'corrections', 'offering_counts', 'pledges', 'messages');
$$;
