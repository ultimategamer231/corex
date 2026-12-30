-- Corex Finance, devices that keep the books and work without internet: the thin line of block F4
-- (docs/finance-plan.md, "What works without internet"). FIN-18, FIN-38, FIN-40. Blocks F11 and
-- F12 build the rest on it; until release 2 the app does not offer it.

create table {{schema}}.devices (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 60),
  -- Its own series of invoice numbers, never used by another device, also after it is gone.
  series text not null unique check (series ~ '^[A-Z]{1,2}$'),
  secret_hash text not null unique check (length(secret_hash) = 64),
  -- The last piece of work and the last invoice number that arrived.
  last_seq bigint not null default 0,
  last_invoice bigint not null default 0,
  seen_at timestamptz,
  blocked_at timestamptz,
  blocked_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- Everything that arrived from a device, stored before it is booked (FIN-38).
create table {{schema}}.device_entries (
  -- Made by the device; the same id twice is the same work.
  id uuid primary key,
  device_id uuid not null references {{schema}}.devices (id),
  seq bigint not null check (seq > 0),
  kind text not null check (kind in ('money', 'invoice')),
  payload jsonb not null check (length(payload::text) <= 200000),
  -- The time on the device, and how far its clock was off when it was sent (FIN-43).
  made_at timestamptz not null,
  clock_off interval not null,
  state text not null check (state in ('booked', 'waiting')),
  -- Why it waits for a person.
  problem text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (device_id, seq),
  check ((state = 'waiting') = (problem is not null))
);

alter table {{schema}}.devices enable row level security;
alter table {{schema}}.device_entries enable row level security;
revoke all on {{schema}}.devices, {{schema}}.device_entries from authenticated, service_role;
-- Nobody reads the secret, not even as a hash.
grant select (id, name, series, last_seq, last_invoice, seen_at, blocked_at, blocked_by, created_by, created_at)
  on {{schema}}.devices to authenticated, service_role;
grant select on {{schema}}.device_entries to authenticated, service_role;
create policy devices_read on {{schema}}.devices for select to authenticated
  using ((select {{schema}}.has_role(array['owner', 'admin'])));
create policy device_entries_read on {{schema}}.device_entries for select to authenticated
  using ((select {{schema}}.can_read_books())
    or (created_by = (select auth.uid()) and (select {{schema}}.is_member())));

create function {{schema}}.secret_hash(p_secret text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_secret, 'UTF8')), 'hex');
$$;

-- The Owner allows a device to keep the books. It answers with the series of its invoices.
create function {{schema}}.allow_device(p_id uuid, p_name text, p_secret text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_series text;
begin
  perform {{schema}}.require_role(array['owner']);
  if length(coalesce(p_secret, '')) < 32 then
    raise exception 'The secret of the device is too short' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.devices'));
  select series into v_series from {{schema}}.devices where id = p_id;
  if found then
    return v_series;
  end if;
  select x.letters into v_series from (
    select n, case when n <= 26 then chr(64 + n)
      else chr(64 + (n - 1) / 26) || chr(65 + (n - 1) % 26) end as letters
    from generate_series(1, 702) n
  ) x
  where not exists (select 1 from {{schema}}.devices d where d.series = x.letters)
  order by x.n limit 1;
  insert into {{schema}}.devices (id, name, series, secret_hash)
  values (p_id, trim(p_name), v_series, {{schema}}.secret_hash(p_secret));
  return v_series;
end;
$$;

-- A lost or old device: from now on it gets nothing and sends nothing.
create function {{schema}}.block_device(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner']);
  update {{schema}}.devices set blocked_at = {{schema}}.clock(), blocked_by = auth.uid()
  where id = p_id and blocked_at is null;
end;
$$;

-- Internal: the device with this secret, held so that its work goes in one after the other.
create function {{schema}}.device_with(p_secret text)
returns {{schema}}.devices language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
begin
  select * into d from {{schema}}.devices where secret_hash = {{schema}}.secret_hash(p_secret) for update;
  if not found or d.blocked_at is not null then
    raise exception 'This device may not keep the books.' using errcode = '42501', detail = 'device_blocked';
  end if;
  return d;
end;
$$;

-- What was booked after an entry the device already has. The ledger only grows and its numbers
-- have no gap, so this is all that changed. Short lists instead of names, because a phone on a
-- slow connection gets 50,000 entries this way:
--   accounts [id, code, name, type, section]
--   entries  [number, date, kind, what, memo, lines, lines on paid basis]
--   lines    [account, value in the main currency, only billed, amount and currency if another one]
create function {{schema}}.books_since(p_secret text, p_after bigint, p_limit int default 5000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  v jsonb;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  d := {{schema}}.device_with(p_secret);
  update {{schema}}.devices set seen_at = {{schema}}.clock() where id = d.id;
  with accounts as (
    select c.*, row_number() over (order by c.code, c.id) - 1 as n from {{schema}}.chart_accounts c
  ),
  picked as (
    select e.* from {{schema}}.journal_entries e where e.entry_no > p_after
    order by e.entry_no limit least(greatest(p_limit, 1), 10000)
  ),
  lines as (
    select l.entry_id, jsonb_agg(
      jsonb_build_array(a.n, l.base_debit_minor - l.base_credit_minor, case when l.only_billed then 1 else 0 end)
        || case when l.currency = b.main_currency then '[]'::jsonb
          else jsonb_build_array(l.debit_minor - l.credit_minor, l.currency) end
      order by l.line_no) as list
    from picked p
    join {{schema}}.journal_lines l on l.entry_id = p.id
    join accounts a on a.id = l.account_id
    cross join {{schema}}.business b
    group by l.entry_id
  ),
  paid as (
    select l.entry_id, jsonb_agg(jsonb_build_array(a.n, l.base_debit_minor - l.base_credit_minor) order by l.line_no) as list
    from picked p
    join {{schema}}.paid_lines l on l.entry_id = p.id
    join accounts a on a.id = l.account_id
    group by l.entry_id
  )
  select jsonb_build_object(
    'last', (select coalesce(max(entry_no), 0) from {{schema}}.journal_entries),
    'currency', (select main_currency from {{schema}}.business),
    'accounts', (select jsonb_agg(jsonb_build_array(a.id, a.code, a.name, a.type, a.section) order by a.n) from accounts a),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_array(p.entry_no, p.entry_date, p.kind, p.source_kind, p.memo, l.list)
        || case when q.list is null then '[]'::jsonb else jsonb_build_array(q.list) end order by p.entry_no)
      from picked p join lines l on l.entry_id = p.id left join paid q on q.entry_id = p.id), '[]')
  ) into v;
  return v;
end;
$$;

-- One piece of work that was done without internet. It is stored first and booked then, by the
-- same rules as everything else. What cannot be booked is never lost: it waits for a person with
-- the reason. Work comes strictly in order: before a missing piece nothing later is taken.
create function {{schema}}.receive_device_work(
  p_secret text, p_id uuid, p_seq bigint, p_kind text, p_payload jsonb, p_made_at timestamptz, p_sent_at timestamptz
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  o {{schema}}.device_entries;
  v_off interval := {{schema}}.clock() - p_sent_at;
  v_problem text;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  d := {{schema}}.device_with(p_secret);
  select * into o from {{schema}}.device_entries where id = p_id;
  if found then
    if o.device_id <> d.id or o.seq <> p_seq or o.kind <> p_kind or o.payload <> p_payload then
      raise exception 'This work already arrived with other details.' using errcode = '23505';
    end if;
    return jsonb_build_object('state', o.state, 'problem', o.problem);
  end if;
  if p_seq <> d.last_seq + 1 then
    return jsonb_build_object('state', 'gap', 'expected', d.last_seq + 1);
  end if;
  begin
    perform set_config('corex.device_id', d.id::text, true);
    perform set_config('corex.happened_at', (p_made_at + v_off)::text, true);
    if p_kind = 'money' then
      perform {{schema}}.record_money(
        p_id, p_payload ->> 'kind', (p_payload ->> 'date')::date, (p_payload ->> 'account')::uuid,
        (p_payload ->> 'amount')::bigint, p_payload -> 'parts', (p_payload ->> 'contact')::uuid,
        p_payload ->> 'memo', p_payload ->> 'reference', (p_payload ->> 'rate')::numeric,
        coalesce((p_payload ->> 'divides')::boolean, false));
    else
      if coalesce((p_payload ->> 'number')::bigint, 0) <= 0 then
        raise exception 'The invoice has no number' using errcode = '23514';
      end if;
      perform {{schema}}.save_sales_invoice(p_id, (p_payload ->> 'contact')::uuid, p_payload ->> 'currency',
        (p_payload ->> 'due')::date, p_payload ->> 'notes', p_payload -> 'lines');
      perform {{schema}}.number_sales_invoice(p_id, (p_payload ->> 'date')::date, (p_payload ->> 'rate')::numeric,
        coalesce((p_payload ->> 'divides')::boolean, false), d.series, (p_payload ->> 'number')::bigint);
    end if;
  exception
    -- These pass when it is tried again, so the device keeps the work and sends it once more.
    when serialization_failure or deadlock_detected or lock_not_available or query_canceled
      or admin_shutdown or crash_shutdown or disk_full or out_of_memory or too_many_connections then
      raise;
    when others then
      v_problem := left(sqlerrm, 500);
  end;
  perform set_config('corex.device_id', '', true);
  perform set_config('corex.happened_at', '', true);
  insert into {{schema}}.device_entries (id, device_id, seq, kind, payload, made_at, clock_off, state, problem)
  values (p_id, d.id, p_seq, p_kind, p_payload, p_made_at, v_off,
    case when v_problem is null then 'booked' else 'waiting' end, v_problem);
  update {{schema}}.devices set last_seq = p_seq, seen_at = {{schema}}.clock(),
    last_invoice = greatest(last_invoice, case when p_kind = 'invoice' then (p_payload ->> 'number')::bigint else 0 end)
  where id = d.id;
  return jsonb_build_object('state', case when v_problem is null then 'booked' else 'waiting' end, 'problem', v_problem);
end;
$$;

grant execute on function {{schema}}.allow_device(uuid, text, text) to authenticated;
grant execute on function {{schema}}.block_device(uuid) to authenticated;
grant execute on function {{schema}}.books_since(text, bigint, int) to authenticated;
grant execute on function {{schema}}.receive_device_work(text, uuid, bigint, text, jsonb, timestamptz, timestamptz) to authenticated;

select {{schema}}.enable_audit('{{schema}}.devices');
select {{schema}}.enable_audit('{{schema}}.device_entries');
