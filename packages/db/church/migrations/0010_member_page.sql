-- Corex Church, the member's own page (docs/church-plan.md, C8). A member never signs in: the
-- phone keeps a random secret in a cookie and the database only its hash. A number, a card or a
-- phone number alone opens nothing (CHU-15), and giving stays closed on every new phone until
-- the treasurer opens it there (CHU-16). The member_* functions run with the service role, take
-- that hash, and answer for that one member.

create table {{schema}}.member_phones (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references {{schema}}.members (id),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- "Android phone", so a member knows which one it is.
  label text not null check (length(label) between 1 and 40),
  -- Shown on that phone only; the member tells it to the treasurer.
  giving_code text not null check (giving_code ~ '^[0-9]{6}$'),
  giving_at timestamptz,
  giving_by uuid,
  seen_on date,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index member_phones_member_idx on {{schema}}.member_phones (member_id) where revoked_at is null;

-- One link opens one phone, once, within a day.
create table {{schema}}.member_links (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references {{schema}}.members (id),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index member_links_member_idx on {{schema}}.member_links (member_id, created_at desc);

-- Tries from one internet address; only a keyed hash of it is kept.
create table {{schema}}.public_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);

-- For the office and the treasurer --------------------------------------------------

-- True when the church may send it as a message (CHU-17); else the member scans it.
create function {{schema}}.create_member_link(p_member uuid, p_token_hash text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_member := {{schema}}.require_member_row(p_member);
  if v_member.status <> 'active' then
    raise exception 'Only an active member has a page.' using errcode = 'P0001';
  end if;
  -- A link sent before stops working.
  update {{schema}}.member_links set expires_at = now()
  where member_id = p_member and used_at is null and expires_at > now();
  insert into {{schema}}.member_links (member_id, token_hash, expires_at)
  values (p_member, p_token_hash, now() + interval '1 day');
  return v_member.phone is not null and not v_member.no_messages
    and not {{schema}}.is_stopped(v_member.phone);
end;
$$;

-- The code is not here: whoever could read it could open giving on a phone of their own.
create function {{schema}}.member_phone_list(p_member uuid)
returns table (id uuid, label text, opened_on date, seen_on date, giving_open boolean, giving_by text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'treasurer']);
  return query
    select p.id, p.label, (p.created_at at time zone (select timezone from {{schema}}.settings))::date,
      p.seen_on, p.giving_at is not null, {{schema}}.staff_name(p.giving_by)
    from {{schema}}.member_phones p
    join {{schema}}.members m on m.id = p.member_id
    where p.member_id = p_member and p.revoked_at is null
      and m.branch_id = any ({{schema}}.my_branches())
    order by p.created_at, p.id;
end;
$$;

create function {{schema}}.close_member_phone(p_phone uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'treasurer']);
  perform {{schema}}.require_member_row((select member_id from {{schema}}.member_phones where id = p_phone));
  update {{schema}}.member_phones set revoked_at = now() where id = p_phone and revoked_at is null;
end;
$$;

-- The treasurer types the six numbers the member reads out (CHU-16). A code works for a day
-- after the phone showed it last, and for that member only.
create function {{schema}}.open_member_giving(p_member uuid, p_code text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['treasurer']);
  perform {{schema}}.require_member_row(p_member);
  update {{schema}}.member_phones set giving_at = now(), giving_by = (select auth.uid())
  where member_id = p_member and revoked_at is null and giving_at is null
    and giving_code = regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g')
    and seen_on >= {{schema}}.today() - 1;
  if not found then
    raise exception 'No phone of this member shows this number. Ask the member to open Giving and read it again.'
      using errcode = 'P0001';
  end if;
end;
$$;

create function {{schema}}.close_member_giving(p_phone uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['treasurer']);
  perform {{schema}}.require_member_row((select member_id from {{schema}}.member_phones where id = p_phone));
  -- A new number: the one said out loud before is of no use.
  update {{schema}}.member_phones
  set giving_at = null, giving_by = null, giving_code = {{schema}}.new_giving_code()
  where id = p_phone and revoked_at is null;
end;
$$;

-- Members who could have a page and do not, for sending the links one after the other.
create function {{schema}}.members_without_page()
returns table (id uuid, branch_id uuid, name text, sorted text, number text, phone text, sent_on date)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  return query
    select m.id, m.branch_id, m.first_name || ' ' || m.last_name, m.last_name || ' ' || m.first_name,
      m.number, m.phone,
      (select (max(l.created_at) at time zone (select timezone from {{schema}}.settings))::date
       from {{schema}}.member_links l where l.member_id = m.id)
    from {{schema}}.members m
    where m.branch_id = any ({{schema}}.my_branches()) and m.status = 'active'
      and m.erased_at is null and m.phone is not null and not m.no_messages
      and not {{schema}}.is_stopped(m.phone)
      and not exists (select 1 from {{schema}}.member_phones p
        where p.member_id = m.id and p.revoked_at is null);
end;
$$;

-- For the member's phone (service role) ---------------------------------------------

create function {{schema}}.new_giving_code()
returns text language sql volatile set search_path = '' as $$
  select lpad((('x' || encode(extensions.gen_random_bytes(6), 'hex'))::bit(48)::bigint % 1000000)::text,
    6, '0');
$$;

-- The phone behind a hash. A member who left has no page until they are back.
create function {{schema}}.phone_of(p_hash text)
returns {{schema}}.member_phones language sql stable security definer set search_path = '' as $$
  select p.* from {{schema}}.member_phones p
  join {{schema}}.members m on m.id = p.member_id
  where p.token_hash = p_hash and p.revoked_at is null
    and m.status = 'active' and m.erased_at is null;
$$;

-- `p_before`: what this browser held until now. It is replaced, so that entry closes.
create function {{schema}}.member_open_link(p_link_hash text, p_hash text, p_label text,
  p_before text default null)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member uuid;
begin
  update {{schema}}.member_links l set used_at = now()
  where l.token_hash = p_link_hash and l.used_at is null and l.expires_at > now()
    and exists (select 1 from {{schema}}.members m
      where m.id = l.member_id and m.status = 'active' and m.erased_at is null)
  returning l.member_id into v_member;
  if v_member is null then
    return false;
  end if;
  update {{schema}}.member_phones set revoked_at = now()
  where token_hash = p_before and revoked_at is null;
  insert into {{schema}}.member_phones (member_id, token_hash, label, giving_code)
  values (v_member, p_hash, left(coalesce(nullif(trim(p_label), ''), 'Phone'), 40),
    {{schema}}.new_giving_code());
  -- Three phones at most; the oldest one closes.
  update {{schema}}.member_phones set revoked_at = now()
  where id in (select p.id from {{schema}}.member_phones p
    where p.member_id = v_member and p.revoked_at is null
    order by p.created_at desc, p.id offset 3);
  return true;
end;
$$;

-- An event as its member sees it. The office's own note is left out.
create function {{schema}}.member_event_rows(p_member uuid)
returns table (id uuid, name text, event_date date, starts_at time, place text, reading text,
  cancelled boolean, answer text, part text)
language sql stable security definer set search_path = '' as $$
  select e.id, e.name, e.event_date, e.starts_at, e.place, e.reading, e.cancelled, x.answer,
    (select string_agg(p.part, ', ' order by p.created_at, p.id) from {{schema}}.event_parts p
     where p.event_id = e.id and p.member_id = m.id)
  from {{schema}}.members m
  join {{schema}}.events e on e.branch_id = m.branch_id
  left join {{schema}}.event_people x on x.event_id = e.id and x.member_id = m.id
  where m.id = p_member and e.event_date between {{schema}}.today() and {{schema}}.today() + 120
    and m.id in (select {{schema}}.event_expected(e));
$$;

-- Every open promise with what was paid (CHU-12), of one member or of all. Nobody calls this
-- directly: `pledge_progress` shows staff their branches, `member_home` a member their own.
create function {{schema}}.pledge_rows(p_member uuid)
returns table (id uuid, campaign_id uuid, member_id uuid, currency text, promised bigint,
  paid bigint, last_payment date)
language sql stable security definer set search_path = '' as $$
  select p.id, p.campaign_id, p.member_id, p.currency, p.amount_minor,
    coalesce(g.paid, 0)::bigint, g.last_payment
  from {{schema}}.pledges p
  join {{schema}}.campaigns c on c.id = p.campaign_id
  left join lateral (
    select sum(x.now_minor) as paid, max(x.given_on) filter (where x.now_minor > 0) as last_payment
    from (
      select g.given_on, g.amount_minor + coalesce((
          select sum(k.amount_minor) from {{schema}}.corrections k
          where k.gift_id = g.id and k.status = 'approved'), 0) as now_minor
      from {{schema}}.gifts g
      left join {{schema}}.giving_days d on d.id = g.day_id
      where g.member_id = p.member_id and g.branch_id = c.branch_id and g.type_id = c.type_id
        and g.currency = p.currency and g.status = 'confirmed'
        and (g.day_id is null or d.status = 'closed')
        and g.given_on between c.starts_on and coalesce(c.finished_on, 'infinity')) x
  ) g on true
  where p.cancelled_at is null and (p_member is null or p.member_id = p_member);
$$;

create or replace function {{schema}}.pledge_progress()
returns table (id uuid, campaign_id uuid, member_id uuid, currency text, promised bigint,
  paid bigint, last_payment date)
language sql stable security definer set search_path = '' as $$
  select p.* from {{schema}}.pledge_rows(null) p
  join {{schema}}.campaigns c on c.id = p.campaign_id
  where c.branch_id = any ({{schema}}.my_branches());
$$;

create function {{schema}}.member_pledges(p_member uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('campaign', c.name, 'type_id', c.type_id,
      'finished', c.finished_on is not null, 'ends_on', c.ends_on, 'currency', p.currency,
      'promised', p.promised, 'paid', p.paid, 'left_minor', greatest(p.promised - p.paid, 0))
    order by c.finished_on nulls first, c.created_at, p.currency desc), '[]'::jsonb)
  from {{schema}}.pledge_rows(p_member) p
  join {{schema}}.campaigns c on c.id = p.campaign_id;
$$;

-- What every page of the member needs. Null when this phone opens nothing.
create function {{schema}}.member_home(p_hash text)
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
        where s.branch_id = v_member.branch_id and s.is_main
          and s.service_date between greatest(date_trunc('year', v_today)::date,
            v_member.joined_on) and v_today
          and exists (select 1 from {{schema}}.attendance x where x.service_id = s.id)
        group by s.service_date) h),
    'events', (select coalesce(jsonb_agg(to_jsonb(e) order by e.event_date, e.starts_at, e.id),
      '[]'::jsonb) from {{schema}}.member_event_rows(v_member.id) e),
    'pledges', case when v_phone.giving_at is not null
      then {{schema}}.member_pledges(v_member.id) end);
end;
$$;

create function {{schema}}.member_answer(p_hash text, p_event uuid, p_answer text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member uuid := ({{schema}}.phone_of(p_hash)).member_id;
begin
  if p_answer is null or p_answer not in ('yes', 'no') or not exists (
    select 1 from {{schema}}.member_event_rows(v_member) e where e.id = p_event and not e.cancelled) then
    return false;
  end if;
  insert into {{schema}}.event_people (event_id, member_id, answer, answered_at)
  values (p_event, v_member, p_answer, now())
  on conflict (event_id, member_id) do update
  set answer = excluded.answer, answered_at = excluded.answered_at,
    answered_by = excluded.answered_by;
  return true;
end;
$$;

-- What this member gave between two dates, the newest first, and what is still checked.
-- Null while the treasurer has not opened giving on this phone (CHU-14, CHU-16).
create function {{schema}}.member_giving(p_hash text, p_from date, p_until date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone {{schema}}.member_phones := {{schema}}.phone_of(p_hash);
begin
  if v_phone.id is null or v_phone.giving_at is null then
    return null;
  end if;
  return jsonb_build_object(
    'pastors_see', {{schema}}.giving_names_open(),
    'pledges', {{schema}}.member_pledges(v_phone.member_id),
    'gifts', (select coalesce(jsonb_agg(to_jsonb(x) order by x.given_on desc, x.created_at desc, x.id),
        '[]'::jsonb) from (
      select g.id, g.given_on, g.created_at, t.name as type, t.position as place, g.currency,
        (g.amount_minor + coalesce(c.change, 0))::bigint as amount_minor, g.method, g.reference,
        g.status, g.status = 'confirmed' and coalesce(d.status = 'closed', true) as counts,
        case when g.status = 'rejected' then g.reason end as reason
      from {{schema}}.gifts g
      join {{schema}}.giving_types t on t.id = g.type_id
      left join {{schema}}.giving_days d on d.id = g.day_id
      left join lateral (select sum(k.amount_minor) as change from {{schema}}.corrections k
        where k.gift_id = g.id and k.status = 'approved') c on true
      where g.member_id = v_phone.member_id and g.given_on between p_from and p_until
        and g.status <> 'cancelled' and not g.emptied) x),
    'types', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name)
      order by t.position, t.name), '[]'::jsonb) from {{schema}}.giving_types t where t.active));
end;
$$;

-- "I sent mobile money": it waits until the treasurer has found it in the church's account
-- (CHU-11).
create function {{schema}}.member_sent_money(p_hash text, p_id uuid, p_type uuid, p_currency text,
  p_amount bigint, p_method text, p_reference text, p_on date)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_phone {{schema}}.member_phones := {{schema}}.phone_of(p_hash);
  v_old {{schema}}.gifts;
begin
  if v_phone.id is null or v_phone.giving_at is null then
    raise exception 'Giving is not open on this phone.' using errcode = 'P0001';
  end if;
  -- One after the other, so the limit below holds.
  perform 1 from {{schema}}.members where id = v_phone.member_id for update;
  select * into v_old from {{schema}}.gifts where id = p_id;
  if found then
    if v_old.member_id is distinct from v_phone.member_id then
      raise exception 'That did not work. Try again.' using errcode = 'P0001';
    end if;
    return;
  end if;
  perform {{schema}}.require_money(p_type, p_currency, false);
  if p_amount is null or p_amount < 1 then
    raise exception 'Enter the amount.' using errcode = 'P0001';
  end if;
  if p_method is null or p_method not in ('orange_money', 'mtn_momo', 'bank') then
    raise exception 'Choose how you sent it.' using errcode = 'P0001';
  end if;
  if length({{schema}}.plain_reference(coalesce(p_reference, ''))) < 4 then
    raise exception 'Enter the number of the payment, from the message you got.' using errcode = 'P0001';
  end if;
  if p_on is null or p_on not between {{schema}}.today() - 60 and {{schema}}.today() then
    raise exception 'Check the date.' using errcode = 'P0001';
  end if;
  if (select count(*) from {{schema}}.gifts
      where member_id = v_phone.member_id and from_member and status = 'waiting') >= 10 then
    raise exception 'Ten payments are still being checked. Ask the treasurer first.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.gifts (id, branch_id, member_id, type_id, currency, amount_minor, method,
    reference, given_on, status, from_member)
  values (p_id, (select branch_id from {{schema}}.members where id = v_phone.member_id),
    v_phone.member_id, p_type, p_currency, p_amount, p_method, trim(p_reference), p_on, 'waiting', true);
exception when unique_violation then
  raise exception 'A payment with this number was already written down.' using errcode = 'P0001';
end;
$$;

-- A member closes one of their own phones, this one or a lost one.
create function {{schema}}.member_close_phone(p_hash text, p_phone uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update {{schema}}.member_phones set revoked_at = now()
  where id = p_phone and revoked_at is null
    and member_id = ({{schema}}.phone_of(p_hash)).member_id;
  return found;
end;
$$;

-- What the public pages say about the church.
create function {{schema}}.church_welcome()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('org_name', s.org_name, 'timezone', s.timezone, 'address', s.address,
    'phone', s.phone, 'email', s.email, 'letterhead', s.letterhead_text, 'config', s.config,
    'currencies', s.enabled_currencies)
  from {{schema}}.settings s;
$$;

-- True while `p_key` stays within the limit of its window.
create function {{schema}}.public_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hits int;
begin
  if random() < 0.01 then
    delete from {{schema}}.public_limits where window_start < now() - interval '2 days';
  end if;
  insert into {{schema}}.public_limits as l (key) values (p_key)
  on conflict (key) do update set
    hits = case when l.window_start < now() - make_interval(secs => p_window_seconds)
      then 1 else l.hits + 1 end,
    window_start = case when l.window_start < now() - make_interval(secs => p_window_seconds)
      then now() else l.window_start end
  returning l.hits into v_hits;
  return v_hits <= p_limit;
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
  delete from {{schema}}.member_links where member_id = p_member;
  delete from {{schema}}.member_phones where member_id = p_member;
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
  foreach t in array array['member_phones', 'member_links', 'public_limits']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn, p.proname as name from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'create_member_link', 'member_phone_list', 'close_member_phone', 'open_member_giving',
      'close_member_giving', 'members_without_page', 'new_giving_code', 'phone_of',
      'member_open_link', 'member_event_rows', 'pledge_rows', 'pledge_progress', 'member_pledges',
      'member_home', 'member_answer', 'member_giving', 'member_sent_money', 'member_close_phone',
      'church_welcome', 'public_limit_hit'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', f.fn);
    if f.name in ('member_open_link', 'member_home', 'member_answer', 'member_giving',
      'member_sent_money', 'member_close_phone', 'church_welcome', 'public_limit_hit') then
      execute format('grant execute on function %s to service_role', f.fn);
    elsif f.name in ('create_member_link', 'member_phone_list', 'close_member_phone',
      'open_member_giving', 'close_member_giving', 'members_without_page') then
      execute format('grant execute on function %s to authenticated', f.fn);
    end if;
  end loop;
end;
$$;

-- The log says that a phone was opened, by whom and for which member, never the codes.
create or replace function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['first_name', 'last_name', 'name', 'gender', 'birth_date',
    'phone', 'address', 'note', 'reason', 'code', 'invited_by', 'wants_visit', 'wants_prayer',
    'wants_membership', 'met_where', 'body', 'done_by', 'partner', 'parents', 'token_hash', 'giving_code'];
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
create trigger audit_row after insert or delete or update of giving_at, revoked_at
  on {{schema}}.member_phones for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert on {{schema}}.member_links
  for each row execute function {{schema}}.audit_private_row();
