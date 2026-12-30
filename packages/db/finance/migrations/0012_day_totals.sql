-- Totals of a day from another Corex system (docs/finance-plan.md, FIN-90). A shop, school or hotel hands
-- over what it sold and received on a day. The day is booked once. A corrected day takes the first one back
-- and books the new one, and both stay in the books.

-- One place that sends its days: a shop in one currency.
create table {{schema}}.day_shops (
  id uuid primary key default gen_random_uuid(),
  system text not null check (system ~ '^[a-z][a-z0-9_-]{0,29}$'),
  shop text not null check (shop ~ '^[a-z0-9][a-z0-9_-]{0,59}$'),
  currency text not null references {{schema}}.currencies (code),
  name text not null check (length(trim(name)) between 1 and 120),
  -- Only a business that books what it buys as stock may book the cost of what it sold; otherwise the
  -- same goods would cost it twice.
  book_goods boolean not null default false,
  created_at timestamptz not null default now(),
  unique (system, shop, currency)
);

-- Where each name in the message belongs, chosen once by the accountant.
create table {{schema}}.day_accounts (
  shop_id uuid not null references {{schema}}.day_shops (id),
  -- A group of goods, a way of payment ("cash:Till 1") or the code of a tax.
  kind text not null check (kind in ('group', 'way', 'tax')),
  code text not null check (length(code) between 1 and 140),
  account_id uuid references {{schema}}.chart_accounts (id),
  tax_id uuid references {{schema}}.taxes (id),
  primary key (shop_id, kind, code),
  check ((kind = 'tax') = (account_id is null)),
  check ((kind = 'tax') = (tax_id is not null))
);

create table {{schema}}.day_totals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references {{schema}}.day_shops (id),
  day date not null,
  revision int not null check (revision between 1 and 1000),
  message jsonb not null,
  -- What was received, for the list. The message holds the rest.
  total_minor bigint not null,
  status text not null check (status in ('waiting', 'booked', 'replaced')),
  -- Why it waits: names nobody has placed yet, a month that is closed, or a missing exchange rate.
  waits_for text check (waits_for in ('accounts', 'month', 'rate')),
  -- Empty for a day on which nothing was sold.
  entry_id uuid references {{schema}}.journal_entries (id),
  received_at timestamptz not null default now(),
  unique (shop_id, day, revision),
  check ((status = 'waiting') = (waits_for is not null))
);
create unique index day_totals_one_idx on {{schema}}.day_totals (shop_id, day) where status <> 'replaced';
create index day_totals_waiting_idx on {{schema}}.day_totals (day) where status = 'waiting';
create index day_totals_entry_idx on {{schema}}.day_totals (entry_id) where entry_id is not null;

-- Internal: refuses a message that is not complete or does not add up, and says why in plain words.
create function {{schema}}.check_day_message(p jsonb)
returns void language plpgsql stable security definer set search_path = '' as $$
declare
  v_net numeric;
  v_received numeric;
  v_day date;
  k text;
begin
  if jsonb_typeof(p) is distinct from 'object' or length(p::text) > 200000 then
    raise exception 'The message is not in the right format' using errcode = '22023';
  end if;
  if p -> 'version' is distinct from '1'::jsonb then
    raise exception 'This version of the message is not known' using errcode = '22023';
  end if;
  if coalesce(p ->> 'system', '') !~ '^[a-z][a-z0-9_-]{0,29}$' or coalesce(p ->> 'shop', '') !~ '^[a-z0-9][a-z0-9_-]{0,59}$'
    or length(trim(coalesce(p ->> 'shop_name', ''))) not between 1 and 120 then
    raise exception 'The system or the shop is missing' using errcode = '22023';
  end if;
  begin
    v_day := case when p ->> 'day' ~ '^\d{4}-\d{2}-\d{2}$' then (p ->> 'day')::date end;
  exception when datetime_field_overflow then
    v_day := null;
  end;
  if v_day is null then
    raise exception 'The day is missing' using errcode = '22023';
  end if;
  if v_day > {{schema}}.business_today() then
    raise exception 'This day is not over yet' using errcode = '22023';
  end if;
  if v_day < (select b.books_start from {{schema}}.business b) then
    raise exception 'This day is before the first day of the books' using errcode = '22023';
  end if;
  if coalesce(p ->> 'revision', '') !~ '^[1-9]\d{0,2}$' then
    raise exception 'The revision is missing' using errcode = '22023';
  end if;
  if not exists (select 1 from {{schema}}.currencies c where c.code = p ->> 'currency') then
    raise exception 'The currency is not known' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'sales') is distinct from 'array' or jsonb_typeof(p -> 'received') is distinct from 'array'
    or jsonb_array_length(p -> 'sales') > 500 or jsonb_array_length(p -> 'received') not between 1 and 50 then
    raise exception 'The sales or what was received is missing' using errcode = '22023';
  end if;
  -- Whole amounts only, never larger than the books can hold.
  foreach k in array array['rounding_minor', 'cash_difference_minor', 'cost_of_goods_minor'] loop
    if p -> k is not null and p -> k <> 'null' and coalesce(p ->> k, '') !~ '^-?\d{1,14}$' then
      raise exception 'The amount "%" is not a whole number', k using errcode = '22023';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(p -> 'sales') s where jsonb_typeof(s) <> 'object'
      or length(trim(coalesce(s ->> 'group', ''))) not between 1 and 120
      or coalesce(s ->> 'net_minor', '') !~ '^-?\d{1,14}$' or coalesce(s ->> 'tax_minor', '0') !~ '^-?\d{1,14}$'
      or length(coalesce(s ->> 'tax_code', 'x')) not between 1 and 40
      or (s ->> 'tax_code' is null and coalesce(s ->> 'tax_minor', '0') !~ '^-?0+$')) then
    raise exception 'A line of the sales is not complete' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'received') r where jsonb_typeof(r) <> 'object'
      or coalesce(r ->> 'way', '') not in ('cash', 'mobile_money', 'card', 'bank', 'credit')
      or length(trim(coalesce(r ->> 'name', ''))) not between 1 and 120
      or coalesce(r ->> 'amount_minor', '') !~ '^-?\d{1,14}$') then
    raise exception 'A line of what was received is not complete' using errcode = '22023';
  end if;
  if coalesce((p ->> 'cash_difference_minor')::bigint, 0) <> 0
    and not exists (select 1 from jsonb_array_elements(p -> 'received') r where r ->> 'way' = 'cash') then
    raise exception 'There is a cash difference but no cash' using errcode = '22023';
  end if;
  select coalesce(sum((s ->> 'net_minor')::numeric + coalesce((s ->> 'tax_minor')::numeric, 0)), 0)
    + coalesce((p ->> 'rounding_minor')::numeric, 0) into v_net from jsonb_array_elements(p -> 'sales') s;
  select sum((r ->> 'amount_minor')::numeric) into v_received from jsonb_array_elements(p -> 'received') r;
  if v_net <> v_received then
    raise exception 'The totals do not add up: % sold and % received', v_net, v_received
      using errcode = '22023', detail = jsonb_build_object('difference', v_received - v_net)::text;
  end if;
end;
$$;

-- Internal: the names in a message, each once.
create function {{schema}}.day_names(p jsonb)
returns table (kind text, code text) language sql immutable set search_path = '' as $$
  select distinct 'group', trim(s ->> 'group') from jsonb_array_elements(p -> 'sales') s
  union
  select 'tax', s ->> 'tax_code' from jsonb_array_elements(p -> 'sales') s where s ->> 'tax_code' is not null
  union
  -- What a customer pays later always stands under "Customers who owe us".
  select 'way', (r ->> 'way') || ':' || trim(r ->> 'name') from jsonb_array_elements(p -> 'received') r
  where r ->> 'way' <> 'credit';
$$;

-- What the accountant still has to place before the days of a shop can be booked.
create view {{schema}}.day_names_open with (security_invoker = true) as
select distinct t.shop_id, n.kind, n.code
from {{schema}}.day_totals t cross join lateral {{schema}}.day_names(t.message) n
where t.status = 'waiting' and not exists (select 1 from {{schema}}.day_accounts a
  where a.shop_id = t.shop_id and a.kind = n.kind and a.code = n.code);

-- Internal: books a day that waits, if nothing is in the way any more. The shop is held by who calls it.
create function {{schema}}.try_day(p_id uuid, p_date date default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.day_totals;
  s {{schema}}.day_shops;
  v_old {{schema}}.day_totals;
  v_date date;
  v_rate record;
  v_lines jsonb;
  v_waits text;
  v_till uuid;
  v_entry uuid;
begin
  select * into t from {{schema}}.day_totals where id = p_id for update;
  if t.status <> 'waiting' then
    return t.status;
  end if;
  select * into s from {{schema}}.day_shops where id = t.shop_id;
  v_date := coalesce(p_date, t.day);
  -- The day this one was sent instead of, when that one is in the books.
  select * into v_old from {{schema}}.day_totals o
  where o.shop_id = t.shop_id and o.day = t.day and o.revision < t.revision and o.entry_id is not null
    and not exists (select 1 from {{schema}}.journal_entries j where j.corrects_id = o.entry_id)
  order by o.revision desc limit 1;

  if exists (select 1 from {{schema}}.day_names(t.message) n where not exists (select 1 from {{schema}}.day_accounts a
      where a.shop_id = t.shop_id and a.kind = n.kind and a.code = n.code)) then
    v_waits := 'accounts';
  elsif not {{schema}}.month_is_open(v_date) then
    v_waits := 'month';
  else
    begin
      v_rate := {{schema}}.rate_on(s.currency, t.day);
    exception when sqlstate 'P0001' then
      v_waits := 'rate';
    end;
  end if;
  if v_waits is not null then
    update {{schema}}.day_totals set waits_for = v_waits where id = p_id and waits_for <> v_waits;
    return 'waiting';
  end if;

  perform {{schema}}.hold_month(v_date);
  if v_old.id is not null then
    perform {{schema}}.book_reversal(v_old.entry_id, 'The other system sent this day again with other figures', v_date);
  end if;
  select a.account_id into v_till from jsonb_array_elements(t.message -> 'received') with ordinality as x (r, n)
  join {{schema}}.day_accounts a on a.shop_id = t.shop_id and a.kind = 'way' and a.code = 'cash:' || trim(r ->> 'name')
  where r ->> 'way' = 'cash' order by x.n limit 1;
  -- Amounts of what goes in stand on the left; a negative one changes its side.
  with parts as (
    select 1 as part, x.n, a.account_id, null::text as key, (r ->> 'amount_minor')::bigint as amount, null::uuid as tax_rate,
      null::uuid as document, trim(r ->> 'name') as memo
    from jsonb_array_elements(t.message -> 'received') with ordinality as x (r, n)
    join {{schema}}.day_accounts a on a.shop_id = t.shop_id and a.kind = 'way' and a.code = (r ->> 'way') || ':' || trim(r ->> 'name')
    where r ->> 'way' <> 'credit'
    union all
    select 2, x.n, null, 'customers', (r ->> 'amount_minor')::bigint, null, t.shop_id, trim(r ->> 'name')
    from jsonb_array_elements(t.message -> 'received') with ordinality as x (r, n) where r ->> 'way' = 'credit'
    union all
    select 3, min(x.n), a.account_id, null, -sum((g ->> 'net_minor')::bigint)::bigint, z.id, null, min(trim(g ->> 'group'))
    from jsonb_array_elements(t.message -> 'sales') with ordinality as x (g, n)
    join {{schema}}.day_accounts a on a.shop_id = t.shop_id and a.kind = 'group' and a.code = trim(g ->> 'group')
    left join {{schema}}.day_accounts k on k.shop_id = t.shop_id and k.kind = 'tax' and k.code = g ->> 'tax_code'
    left join lateral {{schema}}.rate_of_tax(k.tax_id, greatest(t.day, (select min(f.valid_from) from {{schema}}.tax_rates f
      where f.tax_id = k.tax_id))) z on true
    group by a.account_id, z.id, trim(g ->> 'group')
    union all
    select 4, min(x.n), {{schema}}.tax_account(false), null, -sum(coalesce((g ->> 'tax_minor')::bigint, 0))::bigint, z.id, null, null
    from jsonb_array_elements(t.message -> 'sales') with ordinality as x (g, n)
    join {{schema}}.day_accounts k on k.shop_id = t.shop_id and k.kind = 'tax' and k.code = g ->> 'tax_code'
    left join lateral {{schema}}.rate_of_tax(k.tax_id, greatest(t.day, (select min(f.valid_from) from {{schema}}.tax_rates f
      where f.tax_id = k.tax_id))) z on true
    group by z.id
    union all
    select 5, 1, null, 'rounding', -(t.message ->> 'rounding_minor')::bigint, null, null, null
    union all
    select 6, 1, v_till, null, (t.message ->> 'cash_difference_minor')::bigint, null, null, 'Counted'
    union all
    select 6, 2, null, 'cash_difference', -(t.message ->> 'cash_difference_minor')::bigint, null, null, null
    union all
    select 7, 1, null, 'goods_sold', (t.message ->> 'cost_of_goods_minor')::bigint, null, null, null where s.book_goods
    union all
    select 7, 2, null, 'stock', -(t.message ->> 'cost_of_goods_minor')::bigint, null, null, null where s.book_goods
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('account', p.account_id, 'key', p.key, 'currency', s.currency,
      case when p.amount > 0 then 'debit' else 'credit' end, abs(p.amount), 'rate', v_rate.rate, 'divides', v_rate.divides,
      'tax_rate', p.tax_rate, 'document', p.document, 'memo', p.memo)) order by p.part, p.n), '[]')
    into v_lines
  from parts p where p.amount <> 0;
  if v_lines <> '[]' then
    v_entry := {{schema}}.book(v_date, 'day_total', p_id, v_lines, s.name || ', ' || to_char(t.day, 'FMDD FMMonth YYYY'));
  end if;
  update {{schema}}.day_totals set status = 'booked', waits_for = null, entry_id = v_entry where id = p_id;
  return 'booked';
end;
$$;

-- A day arrives. Only the server can call this, after it has checked the key of the other system. The same
-- message again changes nothing. Other figures for the same day need the next revision.
create function {{schema}}.receive_day(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_shop uuid;
  v_last {{schema}}.day_totals;
  v_same {{schema}}.day_totals;
  v_revision int;
  v_id uuid;
begin
  if (select auth.uid()) is not null then
    raise exception 'Only another system can send its days' using errcode = '42501';
  end if;
  perform {{schema}}.check_day_message(p);
  v_revision := (p ->> 'revision')::int;
  insert into {{schema}}.day_shops (system, shop, currency, name)
  values (p ->> 'system', p ->> 'shop', p ->> 'currency', trim(p ->> 'shop_name')) on conflict do nothing;
  select id into v_shop from {{schema}}.day_shops
  where system = p ->> 'system' and shop = p ->> 'shop' and currency = p ->> 'currency' for update;
  update {{schema}}.day_shops set name = trim(p ->> 'shop_name') where id = v_shop and name <> trim(p ->> 'shop_name');

  select * into v_last from {{schema}}.day_totals where shop_id = v_shop and day = (p ->> 'day')::date
  order by revision desc limit 1;
  select * into v_same from {{schema}}.day_totals where shop_id = v_shop and day = (p ->> 'day')::date and revision = v_revision;
  if v_same.id is not null then
    if v_same.message <> p then
      raise exception 'This day was already sent with other figures. A corrected day needs the next revision.'
        using errcode = '23505', detail = jsonb_build_object('revision', v_last.revision)::text;
    end if;
    return jsonb_build_object('id', v_same.id, 'status', v_same.status, 'repeated', true);
  end if;
  if v_revision <> coalesce(v_last.revision, 0) + 1 then
    raise exception 'The next revision of this day is %', coalesce(v_last.revision, 0) + 1
      using errcode = '23505', detail = jsonb_build_object('revision', coalesce(v_last.revision, 0))::text;
  end if;
  update {{schema}}.day_totals set status = 'replaced', waits_for = null where id = v_last.id;
  insert into {{schema}}.day_totals (shop_id, day, revision, message, total_minor, status, waits_for)
  values (v_shop, (p ->> 'day')::date, v_revision, p,
    (select sum((r ->> 'amount_minor')::bigint) from jsonb_array_elements(p -> 'received') r), 'waiting', 'accounts')
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'status', {{schema}}.try_day(v_id), 'repeated', false);
end;
$$;

-- The accountant says where the names of a shop belong, and the days that waited are booked.
-- `p_places`: [{kind, code, account | tax}].
create function {{schema}}.place_day_names(p_shop_id uuid, p_places jsonb, p_book_goods boolean default false)
returns int language plpgsql security definer set search_path = '' as $$
declare
  s {{schema}}.day_shops;
  v_booked int := 0;
  d record;
begin
  perform {{schema}}.require_office();
  select * into s from {{schema}}.day_shops where id = p_shop_id for update;
  if not found then
    raise exception 'This shop was not found' using errcode = 'P0002';
  end if;
  if jsonb_typeof(p_places) is distinct from 'array' or exists (
    select 1 from jsonb_array_elements(p_places) x where coalesce(x ->> 'kind', '') not in ('group', 'way', 'tax')
      or length(coalesce(x ->> 'code', '')) not between 1 and 140
      or case x ->> 'kind'
        when 'tax' then not exists (select 1 from {{schema}}.taxes t where t.id = (x ->> 'tax')::uuid)
        when 'group' then not {{schema}}.fits_line((x ->> 'account')::uuid, false) or x ->> 'account' is null
        else not exists (select 1 from {{schema}}.accounts a where a.id = (x ->> 'account')::uuid and a.active
          and a.type <> 'staff' and a.currency = s.currency) end) then
    raise exception 'Choose where each name belongs' using errcode = '23514';
  end if;
  insert into {{schema}}.day_accounts (shop_id, kind, code, account_id, tax_id)
  select p_shop_id, x ->> 'kind', x ->> 'code', (x ->> 'account')::uuid, (x ->> 'tax')::uuid
  from jsonb_array_elements(p_places) x
  on conflict (shop_id, kind, code) do update set account_id = excluded.account_id, tax_id = excluded.tax_id;
  update {{schema}}.day_shops set book_goods = coalesce(p_book_goods, false) where id = p_shop_id;
  for d in select id from {{schema}}.day_totals where shop_id = p_shop_id and status = 'waiting' order by day loop
    if {{schema}}.try_day(d.id) = 'booked' then
      v_booked := v_booked + 1;
    end if;
  end loop;
  return v_booked;
end;
$$;

-- A day that waits is tried again; `p_today` books it into today, because its own month is closed.
create function {{schema}}.book_day(p_id uuid, p_today boolean default false)
returns text language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.day_totals;
  v_result text;
begin
  perform {{schema}}.require_office();
  select * into t from {{schema}}.day_totals where id = p_id;
  if not found then
    raise exception 'This day was not found' using errcode = 'P0002';
  end if;
  perform 1 from {{schema}}.day_shops where id = t.shop_id for update;
  v_result := {{schema}}.try_day(p_id, case when p_today and not {{schema}}.month_is_open(t.day)
    then {{schema}}.business_today() end);
  if v_result = 'waiting' then
    raise exception '%', (select case waits_for when 'accounts' then 'Choose where each name belongs first.'
      when 'month' then 'The month of this day is closed.' else 'Enter the exchange rate of this day first.' end
      from {{schema}}.day_totals where id = p_id) using errcode = '23514';
  end if;
  return v_result;
end;
$$;

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['day_shops', 'day_accounts', 'day_totals'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  execute 'grant execute on function {{schema}}.place_day_names(uuid, jsonb, boolean) to authenticated, service_role';
  execute 'grant execute on function {{schema}}.book_day(uuid, boolean) to authenticated, service_role';
  execute 'grant execute on function {{schema}}.day_names(jsonb) to authenticated, service_role';
  -- Only the server, never somebody who is signed in.
  execute 'grant execute on function {{schema}}.receive_day(jsonb) to service_role';
end;
$$;
revoke all on {{schema}}.day_names_open from authenticated, service_role;
grant select on {{schema}}.day_names_open to authenticated, service_role;
