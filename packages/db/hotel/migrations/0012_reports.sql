-- Reports for the Manager and the Owner, and the activity log in one list
-- (docs/hotel-plan.md, H12). Nothing here changes anything.
--
-- Rooms count from the lines on the bills, not from the bookings: a night is sold when it is on
-- a bill, of the guest or of a company, and a night taken back was not sold.

-- One row for each night and room type. `could` leaves out rooms under repair and rooms that
-- did not exist yet.
create function {{schema}}.night_report(p_from date, p_to date)
returns table (night date, type_id uuid, sold int, could int, repair int, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    with days as (
      select d::date as day from generate_series(p_from, least(p_to, p_from + 400), interval '1 day') d
    ), nights as (
      select l.night as day, br.type_id as type, l.amount_minor as amount
      from {{schema}}.bill_lines l join {{schema}}.booking_rooms br on br.id = l.booking_room_id
      where l.kind = 'night' and l.night between p_from and p_to and l.reverses_id is null
        and not exists (select 1 from {{schema}}.bill_lines x where x.reverses_id = l.id)
      union all
      -- Tonight comes on the bill in the evening. Who is in the house and stays counts already.
      select n.night, br.type_id, n.price_minor
      from {{schema}}.booking_nights n join {{schema}}.booking_rooms br on br.id = n.booking_room_id
      where br.status = 'in' and not br.day_use and n.night = {{schema}}.today() and n.night between p_from and p_to
        and not exists (select 1 from {{schema}}.bill_lines x
          where x.booking_room_id = br.id and x.night = n.night and x.kind = 'night')
    ), sold as (
      select s.day, s.type, count(*)::int as nights, sum(s.amount)::bigint as amount from nights s group by 1, 2
    ), house as (
      select d.day, r.type_id as type, count(*)::int as rooms,
        count(*) filter (where n.kind = 'repair')::int as broken
      from days d
      join {{schema}}.rooms r on true
      left join {{schema}}.room_nights n on n.room_id = r.id and n.night = d.day
      -- A room that was removed later still counts for the nights somebody slept there.
      where r.active and {{schema}}.day_of(r.created_at) <= d.day or n.kind = 'booking'
      group by 1, 2
    )
    select d.day, t.id, coalesce(s.nights, 0),
      -- Somebody moved to another type: a type never sells more than it has.
      greatest(coalesce(h.rooms - h.broken, 0), coalesce(s.nights, 0)),
      coalesce(h.broken, 0), coalesce(s.amount, 0)
    from days d cross join {{schema}}.room_types t
    left join sold s on s.day = d.day and s.type = t.id
    left join house h on h.day = d.day and h.type = t.id
    where s.nights is not null or h.rooms is not null
    order by 1, t.price_minor, t.id;
end;
$$;

-- Everything that was sold, by what it is. Discounts and lines taken back are below zero.
create function {{schema}}.sold_report(p_from date, p_to date)
returns table (kind text, currency text, count int, amount_minor bigint, tax_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select l.kind, b.currency,
      (count(*) filter (where l.reverses_id is null) - count(*) filter (where l.reverses_id is not null))::int,
      sum(l.amount_minor)::bigint, sum(l.tax_minor)::bigint
    from {{schema}}.bill_lines l join {{schema}}.bills b on b.id = l.bill_id
    where l.day between p_from and p_to
    group by 1, 2 order by 1, 2;
end;
$$;

-- What the restaurant sold, line by line of the menu.
create function {{schema}}.food_report(p_from date, p_to date)
returns table (part text, name text, count int, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select m.part, i.name, sum(i.count)::int, sum(i.count * i.price_minor)::bigint
    from {{schema}}.order_items i
    join {{schema}}.orders o on o.id = i.order_id
    join {{schema}}.menu_items m on m.id = i.item_id
    where o.day between p_from and p_to and o.state in ('billed', 'on_room')
    group by m.part, i.name
    having sum(i.count) > 0
    order by 4 desc, 1, 2;
end;
$$;

-- Discounts and everything that was taken off a bill or an order, with who and why (HOT-05,
-- HOT-16). `asked_by` is who wanted it, `decided_by` who said yes, when that was needed.
create function {{schema}}.taken_off_report(p_from date, p_to date)
returns table (id uuid, day date, bill_id uuid, number text, about text, kind text, what text, reason text,
  asked_by uuid, decided_by uuid, currency text, amount_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select l.id, l.day, b.id, b.number, b.guest_name, case when l.reverses_id is null then 'discount' else 'taken_back' end,
      -- The words of a discount are its reason.
      case when l.reverses_id is null then null else l.what end, coalesce(l.reason, l.what), coalesce(q.asked_by, l.created_by), q.decided_by, b.currency, l.amount_minor
    from {{schema}}.bill_lines l
    join {{schema}}.bill_list b on b.id = l.bill_id
    left join {{schema}}.requests q on q.id = l.request_id
    where l.day between p_from and p_to
      and (l.kind = 'discount' and l.reverses_id is null or l.reverses_id is not null and l.amount_minor < 0
        -- The system rewrites the lines of an event when its times change; the price is agreed again.
        and l.kind not in ('hall', 'package'))
    union all
    select i.id, {{schema}}.day_of(i.added_at), null, o.number, o.place, 'order', i.name, i.reason, i.added_by,
      null, (select base_currency from {{schema}}.settings), i.count * i.price_minor
    from {{schema}}.order_items i join {{schema}}.orders o on o.id = i.order_id
    where i.reverses_id is not null and {{schema}}.day_of(i.added_at) between p_from and p_to
    order by 2 desc, 1;
end;
$$;

-- What each company bought and paid in these days, and what it owes now.
create function {{schema}}.company_report(p_from date, p_to date)
returns table (company_id uuid, name text, currency text, nights int, bought_minor bigint, paid_minor bigint,
  open_minor bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  return query
    select c.id, c.name, x.currency, x.nights, x.bought, x.paid, x.open
    from {{schema}}.companies c
    join lateral (
      select b.currency,
        coalesce(sum(l.nights), 0)::int as nights, coalesce(sum(l.bought), 0)::bigint as bought,
        coalesce(sum(p.paid) , 0)::bigint as paid, coalesce(sum(s.balance), 0)::bigint as open
      from {{schema}}.bills b
      cross join lateral {{schema}}.bill_state(b.id) s
      cross join lateral (select sum(y.amount_minor) as bought,
          count(*) filter (where y.kind = 'night' and y.reverses_id is null)
            - count(*) filter (where y.kind = 'night' and y.reverses_id is not null) as nights
        from {{schema}}.bill_lines y where y.bill_id = b.id and y.day between p_from and p_to) l
      cross join lateral (select sum(z.counts_minor) as paid from {{schema}}.bill_payments z
        where z.bill_id = b.id and z.state = 'counted' and z.counted_day between p_from and p_to) p
      where b.company_id = c.id
      group by b.currency) x on true
    where x.nights <> 0 or x.bought <> 0 or x.paid <> 0 or x.open <> 0
    order by 5 desc, 2, 1;
end;
$$;

-- The activity log ----------------------------------------------------------------------------------

-- Rows that say nothing a person did: they go with another one, or the system wrote them.
create function {{schema}}.log_noise(p_table text, p_row jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select p_table in ('room_nights', 'booking_nights', 'hall_times', 'event_choices', 'box_moves', 'company_guests',
      'guest_phones')
    or p_table = 'bill_lines' and p_row ->> 'kind' = 'night' and p_row ->> 'reverses_id' is null;
$$;

-- What one person did in one step is one entry, with every table it touched. Read as the
-- Owner, through the policies of the log. Names come from the records of today, so a guest who
-- was forgotten is not in it.
create function {{schema}}.activity_log(
  p_list text default 'changes', p_from timestamptz default null, p_before timestamptz default null,
  p_actor uuid default null, p_tables text[] default null, p_limit integer default 50)
returns table (at timestamptz, actor_id uuid, actor_name text, changes jsonb)
language sql stable set search_path = '' as $$
  -- Not kept as a whole: the newest rows are read from the index until there are enough.
  with matching as not materialized (
    select a.* from {{schema}}.audit_events a
    where (p_from is null or a.created_at >= p_from)
      and (p_before is null or a.created_at < p_before)
      and (p_actor is null or a.actor_id = p_actor)
      and (p_tables is null or a.table_name = any (p_tables))
      and case p_list
            when 'views' then a.action = 'view'
            when 'sign_ins' then a.action = 'login'
            else a.action not in ('view', 'login') and not {{schema}}.log_noise(a.table_name, coalesce(a.after, a.before))
          end
  ), happened as (
    select m.created_at, m.actor_id from matching m
    group by m.created_at, m.actor_id
    order by m.created_at desc, m.actor_id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
  )
  select h.created_at, h.actor_id,
    (select min(m.display_name) from {{schema}}.memberships m where m.user_id = h.actor_id),
    what.changes
  from happened h
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
        'table', e.table_name, 'action', e.action, 'count', e.records, 'before', e.before, 'after', e.after,
        'record_id', e.record_id, 'booking_id', k.id, 'booking', k.number, 'guest', coalesce(g.name, c.name),
        'room', r.number, 'bill_id', b.id, 'bill', b.number, 'order', o.number, 'event_id', v.id, 'event', v.name
      ) order by e.table_name, e.action) as changes
    from (
      select distinct on (m.table_name, m.action)
        m.table_name, m.action, m.record_id, m.before, m.after, coalesce(m.after, m.before) as rec,
        count(*) over (partition by m.table_name, m.action) as records
      from matching m
      where m.created_at = h.created_at and m.actor_id is not distinct from h.actor_id
      order by m.table_name, m.action, m.id
    ) e
    left join {{schema}}.orders o on o.id::text = coalesce(
      case when e.table_name = 'orders' then e.rec ->> 'id' end, e.rec ->> 'order_id')
    left join {{schema}}.bills b on b.id::text = coalesce(
      case when e.table_name = 'bills' then e.rec ->> 'id' end, e.rec ->> 'bill_id')
    left join {{schema}}.booking_rooms s on s.id::text = coalesce(
      case when e.table_name = 'booking_rooms' then e.rec ->> 'id' end, e.rec ->> 'booking_room_id')
    left join {{schema}}.bookings k on k.id = coalesce(
      case when e.table_name = 'bookings' then (e.rec ->> 'id')::uuid end, (e.rec ->> 'booking_id')::uuid,
      s.booking_id, b.booking_id)
    left join {{schema}}.events v on v.id = coalesce(
      case when e.table_name = 'events' then (e.rec ->> 'id')::uuid end, (e.rec ->> 'event_id')::uuid, b.event_id)
    left join {{schema}}.companies c on c.id = coalesce(
      case when e.table_name = 'companies' then (e.rec ->> 'id')::uuid end, (e.rec ->> 'company_id')::uuid, b.company_id)
    left join {{schema}}.guests g on g.id = coalesce(
      case when e.table_name = 'guests' then (e.rec ->> 'id')::uuid
        when e.table_name = 'guest_ids' then e.record_id::uuid end,
      (e.rec ->> 'guest_id')::uuid, k.guest_id, v.guest_id)
    left join {{schema}}.rooms r on r.id = coalesce(
      case when e.table_name = 'rooms' then (e.rec ->> 'id')::uuid end, (e.rec ->> 'room_id')::uuid, s.room_id)
  ) what
  order by h.created_at desc, h.actor_id;
$$;

select {{schema}}.close_functions(
  array['night_report', 'sold_report', 'food_report', 'taken_off_report', 'company_report',
    'activity_log', 'log_noise'],
  array[]::text[]);
