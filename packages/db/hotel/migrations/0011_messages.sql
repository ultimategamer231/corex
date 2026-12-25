-- Messages to guests (docs/hotel-plan.md, H11; HOT-19). The system says who should hear
-- something and the app writes the words; a person reads them and presses send.
--
-- Only guests who agreed are ever on the list, and nothing is kept that names a room or an ID
-- number: a message can be read by whoever holds the phone.

-- The hotel's own words. Without a row the app uses its standard text.
create table {{schema}}.message_texts (
  kind text primary key check (kind in ('confirmed', 'arrival', 'deposit', 'event_deposit', 'event', 'thanks',
    'receipt', 'invoice', 'offer')),
  body text check (length(trim(body)) between 1 and 600),
  -- Switched off: nobody is put on the list for it.
  active boolean not null default true
);

create table {{schema}}.messages (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('confirmed', 'arrival', 'deposit', 'event_deposit', 'event', 'thanks',
    'receipt', 'invoice', 'offer')),
  -- The booking, the event, the payment or the invoice it is about.
  ref_id uuid not null,
  guest_id uuid references {{schema}}.guests (id) on delete cascade,
  company_id uuid references {{schema}}.companies (id),
  channel text not null check (channel in ('whatsapp', 'sms')),
  body text not null check (length(trim(body)) between 1 and 1200),
  status text not null check (status in ('sent', 'skipped', 'failed')),
  -- Pressed on the page of the booking or the bill, not from the list.
  by_hand boolean not null default false,
  sent_at timestamptz not null default now(),
  sent_by uuid,
  check ((guest_id is null) <> (company_id is null)),
  check (not by_hand or status <> 'skipped')
);
-- From the list, everything goes out once: two people who press at the same moment too.
create unique index messages_once_idx on {{schema}}.messages (kind, ref_id) where not by_hand and status <> 'failed';
create index messages_guest_idx on {{schema}}.messages (guest_id, sent_at desc);
create index messages_sent_idx on {{schema}}.messages (sent_at desc);
create index messages_ref_idx on {{schema}}.messages (ref_id);

create function {{schema}}.messages_on()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.feature_on('whatsapp') or {{schema}}.feature_on('sms');
$$;

-- Everybody who should hear something now, and since when it matters. One row for each message.
create function {{schema}}.message_rows()
returns table (kind text, ref_id uuid, guest_id uuid, name text, phone text, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_now timestamptz := {{schema}}.clock();
  v_today date := {{schema}}.today();
begin
  if not {{schema}}.is_desk() or not {{schema}}.messages_on() then
    return;
  end if;
  return query
    with stays as (
      select b.id, b.guest_id as guest, b.hold_until, b.source, b.created_at, bill.id as bill,
        min(r.from_date) filter (where r.status = 'booked') as first_day,
        bool_or(r.status = 'booked') as booked, bool_or(r.status = 'in') as here,
        max(r.left_at) filter (where r.status = 'out') as left_at
      from {{schema}}.bookings b
      join {{schema}}.booking_rooms r on r.booking_id = b.id
      left join {{schema}}.bills bill on bill.booking_id = b.id
      where b.hold_until is not null or b.created_at > v_now - interval '3 days'
        or exists (select 1 from {{schema}}.booking_rooms x where x.booking_id = b.id
          and (x.from_date = v_today + 1 and x.status = 'booked'
            or x.status = 'out' and x.left_at > v_now - interval '5 days'))
        or exists (select 1 from {{schema}}.bill_payments p where p.bill_id = bill.id
          and p.checked_at > v_now - interval '2 days')
      group by b.id, bill.id
    ), waits as (
      -- Money that somebody still looks for: the guest did pay.
      select distinct p.bill_id from {{schema}}.bill_payments p where p.state = 'to_check'
    ), why as (
      -- Tomorrow is said by the next one. A deposit that came makes an old booking certain.
      select 'confirmed'::text as kind, s.id as ref, s.guest, s.created_at as at
      from stays s
      where s.booked and not s.here and s.hold_until is null and s.first_day > v_today + 1 and s.source <> 'walk_in'
        and (s.created_at > v_now - interval '2 days' or exists (select 1 from {{schema}}.bill_payments p
          where p.bill_id = s.bill and p.kind = 'payment' and p.state = 'counted'
            and coalesce(p.checked_at, p.taken_at) > v_now - interval '2 days'))
      union all
      select 'arrival', s.id, s.guest, (v_today + 1)::timestamptz
      from stays s where s.booked and not s.here and s.hold_until is null and s.first_day = v_today + 1
      union all
      select 'deposit', s.id, s.guest, s.hold_until
      from stays s where s.booked and s.hold_until > v_now
        and (s.bill is null or s.bill not in (select bill_id from waits))
      union all
      select 'thanks', s.id, s.guest, s.left_at
      from stays s where not s.booked and not s.here
        and {{schema}}.day_of(s.left_at) between v_today - 3 and v_today - 1
      union all
      select case when e.hold_until is null then 'event' else 'event_deposit' end, e.id, e.guest_id,
        coalesce(e.hold_until, e.starts_at)
      from {{schema}}.events e
      left join {{schema}}.bills b on b.event_id = e.id
      where e.status = 'booked' and e.starts_at > v_now and case when e.hold_until is null
        then (e.starts_at at time zone (select timezone from {{schema}}.settings))::date
          between v_today + 1 and v_today + 3
        else e.hold_until > v_now and (b.id is null or b.id not in (select bill_id from waits)) end
    )
    select w.kind, w.ref, g.id, g.name, g.phone, w.at
    from why w join {{schema}}.guests g on g.id = w.guest
    where g.messages_ok and g.phone is not null
      and not exists (select 1 from {{schema}}.message_texts t where t.kind = w.kind and not t.active)
      and not exists (select 1 from {{schema}}.messages m
        where m.ref_id = w.ref and m.kind = w.kind and m.status <> 'failed');
end;
$$;

create function {{schema}}.message_list()
returns table (kind text, ref_id uuid, guest_id uuid, name text, phone text, at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  return query select * from {{schema}}.message_rows();
end;
$$;

-- What a message may never say, whoever wrote it.
create function {{schema}}.check_message(p_body text, p_guest uuid)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.rooms r where p_body ~* ('\mroom\s+(no\.?\s*|number\s*)?'
      || regexp_replace(r.number, '([^a-zA-Z0-9 ])', '\\\1', 'g') || '\M')) then
    raise exception 'Leave the room number out. Somebody else can read the message.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.guest_ids i where i.guest_id = p_guest
    and length(regexp_replace(i.number, '[^a-zA-Z0-9]', '', 'g')) >= 5
    and position(lower(regexp_replace(i.number, '[^a-zA-Z0-9]', '', 'g'))
      in lower(regexp_replace(p_body, '[^a-zA-Z0-9]', '', 'g'))) > 0) then
    raise exception 'Leave the ID number out. Somebody else can read the message.' using errcode = 'P0001';
  end if;
end;
$$;

-- Writes down what was sent or skipped. From the list only while it is still there, so nobody
-- gets the same message twice; by hand as often as somebody asks for it.
create function {{schema}}.log_message(
  p_kind text, p_ref uuid, p_channel text, p_body text, p_status text, p_by_hand boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest uuid;
  v_company uuid;
  v_ok boolean;
  v_id uuid;
begin
  perform {{schema}}.require_desk();
  if p_channel is null or p_channel not in ('whatsapp', 'sms') then
    raise exception 'Unknown channel.' using errcode = '22023';
  end if;
  perform {{schema}}.require_feature(p_channel);
  if p_status is null or p_status not in ('sent', 'skipped') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  if p_kind in ('confirmed', 'arrival', 'deposit', 'thanks') then
    select guest_id into v_guest from {{schema}}.bookings where id = p_ref;
  elsif p_kind in ('event_deposit', 'event', 'offer') then
    select guest_id into v_guest from {{schema}}.events where id = p_ref;
  elsif p_kind = 'receipt' then
    select coalesce(b.guest_id, e.guest_id), bill.company_id into v_guest, v_company
    from {{schema}}.bill_payments p join {{schema}}.bills bill on bill.id = p.bill_id
    left join {{schema}}.bookings b on b.id = bill.booking_id
    left join {{schema}}.events e on e.id = bill.event_id
    where p.id = p_ref and p.kind = 'payment' and p.state = 'counted';
  elsif p_kind = 'invoice' then
    select company_id into v_company from {{schema}}.bills where id = p_ref;
  end if;
  if v_guest is null and v_company is null then
    raise exception 'There is nobody to write to.' using errcode = 'P0001';
  end if;
  if v_guest is not null then
    -- One after the other, also with somebody who says stop at this moment.
    select messages_ok and phone is not null into v_ok from {{schema}}.guests where id = v_guest for update;
    if not v_ok then
      raise exception 'This guest did not agree to messages, or has no phone number.' using errcode = 'P0001';
    end if;
  elsif not exists (select 1 from {{schema}}.companies where id = v_company and phone is not null) then
    raise exception 'This company has no phone number.' using errcode = 'P0001';
  end if;
  if not coalesce(p_by_hand, false) and not exists (
    select 1 from {{schema}}.message_rows() r where r.kind = p_kind and r.ref_id = p_ref) then
    raise exception 'A colleague sent this already, or it is no longer needed.' using errcode = 'P0001';
  end if;
  perform {{schema}}.check_message(p_body, v_guest);
  insert into {{schema}}.messages (kind, ref_id, guest_id, company_id, channel, body, status, by_hand, sent_at, sent_by)
  values (p_kind, p_ref, v_guest, v_company, p_channel, trim(p_body), p_status, coalesce(p_by_hand, false),
    {{schema}}.clock(), (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

-- The provider did not take a text message: it is on the list again.
create function {{schema}}.message_failed(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.messages set status = 'failed'
  where id = p_id and channel = 'sms' and status = 'sent' and sent_by = (select auth.uid())
    and sent_at > {{schema}}.clock() - interval '10 minutes';
end;
$$;

-- Written down as sent but never sent, or skipped by mistake.
create function {{schema}}.put_message_back(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  delete from {{schema}}.messages
  where id = p_id and not by_hand and status <> 'failed' and (channel = 'whatsapp' or status = 'skipped')
    and sent_at > {{schema}}.clock() - interval '1 day';
  if not found then
    raise exception 'This message cannot be put back any more.' using errcode = 'P0001';
  end if;
end;
$$;

-- "Please do not write to me." It counts for the phone, however often the name is in the list.
create function {{schema}}.stop_messages(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_desk();
  update {{schema}}.guests set messages_ok = false
  where messages_ok and (id = p_guest or phone = (select phone from {{schema}}.guests where id = p_guest));
end;
$$;

create function {{schema}}.save_message_text(p_kind text, p_body text, p_active boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if not {{schema}}.messages_on() then
    raise exception 'This feature is switched off.' using errcode = 'P0001';
  end if;
  perform {{schema}}.check_message(coalesce(p_body, ''), null);
  insert into {{schema}}.message_texts (kind, body, active)
  values (p_kind, nullif(trim(p_body), ''), coalesce(p_active, true))
  on conflict (kind) do update set body = excluded.body, active = excluded.active;
end;
$$;

-- Who reads what ------------------------------------------------------------------------------------

select {{schema}}.private_read_only(array['messages']);
select {{schema}}.read_only(array['message_texts']);
create policy messages_read on {{schema}}.messages for select to authenticated using ((select {{schema}}.is_desk()));
create policy message_texts_read on {{schema}}.message_texts
  for select to authenticated using ((select {{schema}}.is_desk()));

select {{schema}}.close_functions(
  array['message_list', 'log_message', 'message_failed', 'put_message_back', 'stop_messages', 'save_message_text'],
  array['messages_on', 'message_rows', 'check_message']);
