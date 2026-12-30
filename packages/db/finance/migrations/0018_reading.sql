-- Corex Finance, reading without internet and what needs attention (docs/finance-plan.md, block F12): the
-- copy of the books with everything the reports need, work of devices that could not be booked, and
-- two people who changed the same thing. FIN-38, FIN-39, FIN-41, OFF-03.

-- The copy of the books ------------------------------------------------------------------------------

-- What was booked after an entry the device already has. The ledger only grows and its numbers have
-- no gap, so this is all that changed. The rules of the cash flow, of what was sold and of the tax are
-- not written a second time for the device: what 0013 makes of an entry travels with it, and the device
-- only adds up (FIN-39). Short lists instead of names, because a phone on a slow connection gets
-- 50,000 entries this way:
--   accounts [id, code, name, type, section, key, currency of a cash box or bank]
--   rates    [id, name, percent], the taxes of the summary
--   docs     [id, kind, number, contact, name, issued, due, currency, total, status]: every invoice and bill these
--            entries are about, as it is now
--   entries  [number, date, kind, what, memo, lines, more]
--   lines    [account, value in the main currency, only billed, amount, currency, document, contact, memo]; the
--            amount and currency only when it is not the main one, and nothing after the last one that is there
--   more     p: lines on paid basis [account, value, of an invoice]
--            c: cash flow [part, account, amount]
--            s: sales [customer, product, quantity, amount]; q: the same on paid basis, when it is another
--            t: tax [side, rate, other, net, tax, cost]
--            k: the number of the entry it corrects
create or replace function {{schema}}.books_since(p_secret text, p_after bigint, p_limit int default 5000)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  v jsonb;
  v_ids uuid[];
  v_from date;
  v_to date;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  d := {{schema}}.device_with(p_secret);
  update {{schema}}.devices set seen_at = {{schema}}.clock() where id = d.id;
  select array_agg(x.id), min(x.entry_date), max(x.entry_date) into v_ids, v_from, v_to from (
    select e.id, e.entry_date from {{schema}}.journal_entries e where e.entry_no > p_after
    order by e.entry_no limit least(greatest(p_limit, 1), 10000)
  ) x;
  with accounts as (
    select c.*, row_number() over (order by c.code, c.id) - 1 as n from {{schema}}.chart_accounts c
  ),
  rates as (
    select r.id, r.percent, coalesce((select n.name from {{schema}}.tax_rates n where n.tax_id = r.tax_id
        and n.valid_from <= r.valid_from and n.name is not null order by n.valid_from desc limit 1), t.name) as name,
      row_number() over (order by r.id) - 1 as n
    from {{schema}}.tax_rates r join {{schema}}.taxes t on t.id = r.tax_id
  ),
  lines as (
    select l.entry_id, jsonb_agg(
      jsonb_build_array(a.n, l.base_debit_minor - l.base_credit_minor, case when l.only_billed then 1 else 0 end)
        || case when l.currency <> b.main_currency or l.contact_id is not null or l.document_id is not null or l.memo is not null
          then jsonb_build_array(case when l.currency <> b.main_currency then l.debit_minor - l.credit_minor end,
            nullif(l.currency, b.main_currency)) else '[]' end
        || case when l.contact_id is not null or l.document_id is not null or l.memo is not null
          then jsonb_build_array(l.document_id, l.contact_id) else '[]' end
        || case when l.memo is not null then jsonb_build_array(l.memo) else '[]' end
      order by l.line_no) as list
    from {{schema}}.journal_lines l
    join accounts a on a.id = l.account_id
    cross join {{schema}}.business b
    where l.entry_id = any (v_ids)
    group by l.entry_id
  ),
  paid as (
    select l.entry_id, jsonb_agg(jsonb_build_array(a.n, l.base_debit_minor - l.base_credit_minor,
      case when s.id is null then 0 else 1 end) order by l.line_no) as list
    from {{schema}}.paid_lines l
    join accounts a on a.id = l.account_id
    left join {{schema}}.sales_lines s on s.id = l.source_line_id
    where l.entry_id = any (v_ids)
    group by l.entry_id
  ),
  cash as (
    select l.entry_id, jsonb_agg(jsonb_build_array(l.part, a.n, l.amount) order by l.part, a.n, l.amount) as list
    from {{schema}}.cash_lines(v_from, v_to) l join accounts a on a.id = l.account_id
    where l.entry_id = any (v_ids) group by l.entry_id
  ),
  sold as (
    select l.entry_id, b.basis, jsonb_agg(jsonb_build_array(l.contact_id, l.item_id, l.quantity, l.amount)
      order by l.contact_id, l.item_id, l.amount) as list
    from (values ('billed'), ('paid')) b (basis)
    cross join lateral {{schema}}.sales_parts(v_from, v_to, b.basis) l
    where l.entry_id = any (v_ids) group by l.entry_id, b.basis
  ),
  tax as (
    select l.entry_id, jsonb_agg(jsonb_build_array(l.side, r.n, case when l.source = 'other' then 1 else 0 end,
      l.net_minor, l.tax_minor, l.cost_tax_minor) order by l.id) as list
    from {{schema}}.tax_lines l left join rates r on r.id = l.tax_rate_id
    where l.entry_id = any (v_ids) group by l.entry_id
  ),
  known as (
    select distinct l.document_id as id from {{schema}}.journal_lines l
    join {{schema}}.chart_accounts c on c.id = l.account_id and c.key in ('customers', 'suppliers')
    where l.entry_id = any (v_ids) and l.document_id is not null
  ),
  docs as (
    select i.id, 'invoice' as kind, {{schema}}.invoice_number(i) as number, i.contact_id, null::text as name, i.issue_date,
      i.due_date, i.currency, i.total_minor, i.status
    from known k join {{schema}}.sales_invoices i on i.id = k.id
    union all
    select x.id, 'bill', {{schema}}.bill_name(x), x.contact_id, null, x.bill_date, x.due_date, x.currency, x.total_minor, x.status
    from known k join {{schema}}.bills x on x.id = k.id
    union all
    select s.id, 'shop', null, null, s.name, null, null, null, null, null from known k join {{schema}}.day_shops s on s.id = k.id
  )
  select jsonb_build_object(
    'last', (select coalesce(max(entry_no), 0) from {{schema}}.journal_entries),
    'business', (select jsonb_build_object('currency', b.main_currency, 'kind', b.kind, 'first_month', b.year_first_month,
      'basis', b.report_basis, 'start', b.books_start) from {{schema}}.business b),
    'accounts', (select jsonb_agg(jsonb_build_array(a.id, a.code, a.name, a.type, a.section, a.key, a.currency) order by a.n) from accounts a),
    'rates', coalesce((select jsonb_agg(jsonb_build_array(r.id, r.name, r.percent) order by r.n) from rates r), '[]'),
    'docs', coalesce((select jsonb_agg(jsonb_build_array(x.id, x.kind, x.number, x.contact_id, x.name, x.issue_date, x.due_date,
      x.currency, x.total_minor, x.status)) from docs x), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_array(e.entry_no, e.entry_date, e.kind, e.source_kind, e.memo, l.list)
        || case when m.more = '{}' then '[]' else jsonb_build_array(m.more) end order by e.entry_no)
      from {{schema}}.journal_entries e
      join lines l on l.entry_id = e.id
      left join paid p on p.entry_id = e.id
      left join cash c on c.entry_id = e.id
      left join sold s on s.entry_id = e.id and s.basis = 'billed'
      left join sold q on q.entry_id = e.id and q.basis = 'paid'
      left join tax t on t.entry_id = e.id
      left join {{schema}}.journal_entries o on o.id = e.corrects_id
      cross join lateral (select jsonb_strip_nulls(jsonb_build_object('p', p.list, 'c', c.list, 't', t.list, 'k', o.entry_no))
        -- Not stripped: a customer or a product that is not known is a null in the list.
        || case when s.list is null then '{}' else jsonb_build_object('s', s.list) end
        || case when q.list is not distinct from s.list then '{}' else jsonb_build_object('q', coalesce(q.list, '[]')) end as more) m
      where e.id = any (v_ids)), '[]')
  ) into v;
  return v;
end;
$$;

-- Work that waits for the office -----------------------------------------------------------------------

-- FIN-41: what could not be booked by itself is booked now, as it is or corrected first. `p_change` may
-- hold a day, the number of a bill, another cash box or bank, the last day to pay, and `total`: true
-- when the total by the rules of these books counts instead of the one the device showed, `renumber`:
-- true when an invoice gets the next number of these books because its own cannot be used, and `sure`: true
-- when a bill that looks like another one is a bill of its own. What the device sent stays as it was. Twice is
-- once.
create function {{schema}}.book_waiting_work(p_id uuid, p_change jsonb default '{}')
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.device_entries;
  d {{schema}}.devices;
  v jsonb;
begin
  perform {{schema}}.require_office();
  select * into e from {{schema}}.device_entries where id = p_id for update;
  if not found then
    raise exception 'This work was not found.' using errcode = 'P0002';
  end if;
  if e.state = 'booked' then
    return;
  end if;
  -- OFF-03: only the Owner decides about work of somebody who may not work here any more.
  if e.way = 'no_access' then
    perform {{schema}}.require_owner();
  end if;
  select * into d from {{schema}}.devices where id = e.device_id;
  v := e.payload || jsonb_strip_nulls(jsonb_build_object('date', nullif(p_change ->> 'date', ''),
    'number', case when e.kind = 'bill' then nullif(trim(p_change ->> 'number'), '') end,
    'account', case when e.kind in ('money', 'payment', 'count') then nullif(p_change ->> 'account', '') end,
    'due', case when e.kind in ('invoice', 'bill') then nullif(p_change ->> 'due', '') end));
  if (p_change ->> 'total')::boolean then
    v := v - 'total';
  end if;
  if e.kind = 'bill' then
    v := v || jsonb_build_object('sure', coalesce((p_change ->> 'sure')::boolean, false));
  end if;
  if e.kind = 'invoice' and (p_change ->> 'renumber')::boolean and v ->> 'number' is not null then
    v := (v - array['number', 'series']) || '{"finish": true}';
  end if;
  perform set_config('corex.device_id', d.id::text, true);
  perform set_config('corex.happened_at', case when e.clock_wrong then '' else e.happened_at::text end, true);
  perform set_config('corex.question', '', true);
  perform {{schema}}.book_device_work(d, e.id, e.kind, v);
  perform set_config('corex.device_id', '', true);
  perform set_config('corex.happened_at', '', true);
  update {{schema}}.device_entries set state = 'booked', question = nullif(current_setting('corex.question', true), ''),
    settled_by = auth.uid(), settled_name = {{schema}}.my_name(), settled_at = {{schema}}.clock(),
    booked_as = nullif(v, e.payload)
  where id = p_id;
  perform {{schema}}.join_photos(p_id);
end;
$$;

-- It is not booked, with a reason. It stays in the list with the name of who decided.
create function {{schema}}.put_work_aside(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.device_entries;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Write down why.' using errcode = '23514';
  end if;
  select * into e from {{schema}}.device_entries where id = p_id for update;
  if not found or e.state = 'booked' then
    raise exception 'This work is booked already.' using errcode = '23514';
  end if;
  if e.way = 'no_access' then
    perform {{schema}}.require_owner();
  end if;
  update {{schema}}.device_entries set state = 'aside', reason = left(trim(p_reason), 500), settled_by = auth.uid(),
    settled_name = {{schema}}.my_name(), settled_at = {{schema}}.clock()
  where id = p_id and state = 'waiting';
end;
$$;

-- The office looked at it: it is right as it is, or it was the same payment twice and this one is taken back.
create function {{schema}}.answer_work_question(p_id uuid, p_same boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  perform 1 from {{schema}}.device_entries where id = p_id and question is not null for update;
  if not found then
    return;
  end if;
  if p_same then
    perform {{schema}}.cancel_sales_payment(p_id, 'The same payment was written down twice');
  end if;
  update {{schema}}.device_entries set question = null, settled_by = auth.uid(), settled_name = {{schema}}.my_name(),
    settled_at = {{schema}}.clock()
  where id = p_id and question is not null;
end;
$$;

-- Two people changed the same thing (FIN-41) --------------------------------------------------------------

-- A field that two people changed: the one that was saved first stays, the other one is kept here.
create table {{schema}}.field_conflicts (
  id uuid primary key default gen_random_uuid(),
  record text not null check (record in ('contact', 'item')),
  record_id uuid not null,
  field text not null,
  kept jsonb not null,
  kept_name text,
  offered jsonb not null,
  offered_by uuid default auth.uid(),
  offered_name text not null default '',
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  settled_by uuid,
  used boolean,
  check ((settled_at is null) = (used is null))
);
create index field_conflicts_open_idx on {{schema}}.field_conflicts (record, record_id) where settled_at is null;

-- A draft that two people changed: the one that was saved second is kept whole, as it was typed.
create table {{schema}}.draft_versions (
  id uuid primary key,
  kind text not null check (kind in ('invoice', 'quote', 'bill')),
  draft_id uuid not null,
  typed jsonb not null check (length(typed::text) <= 200000),
  made_by uuid default auth.uid(),
  made_name text not null default '',
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  settled_by uuid
);
create index draft_versions_open_idx on {{schema}}.draft_versions (draft_id) where settled_at is null;

-- Internal: what may be written of a change. Everything the person did not touch stays as it is now, and a
-- field that somebody else changed since they opened the form is kept aside. {set, kept}.
create function {{schema}}.merge_change(p_record text, p_id uuid, p_now jsonb, p_was jsonb, p_new jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v jsonb := '{}';
  v_kept jsonb := '[]';
  f text;
  v_name text;
begin
  for f in select k from jsonb_object_keys(p_new) k where p_now ? k order by k loop
    continue when p_new -> f = p_was -> f;
    continue when p_new -> f = p_now -> f;
    if not p_was ? f or p_was -> f = p_now -> f then
      v := v || jsonb_build_object(f, p_new -> f);
      continue;
    end if;
    select min(trim(m.display_name)) into v_name from {{schema}}.memberships m where m.user_id = (
      select a.actor_id from {{schema}}.audit_events a
      where a.table_name = case p_record when 'contact' then 'counterparties' else 'items' end and a.record_id = p_id::text
        and a.action = 'update' order by a.created_at desc, a.id limit 1);
    insert into {{schema}}.field_conflicts (record, record_id, field, kept, kept_name, offered, offered_name)
    select p_record, p_id, f, p_now -> f, v_name, p_new -> f, {{schema}}.my_name()
    -- The same form sent twice asks once.
    where not exists (select 1 from {{schema}}.field_conflicts c where c.record = p_record and c.record_id = p_id
      and c.field = f and c.offered = p_new -> f and c.settled_at is null);
    v_kept := v_kept || to_jsonb(f);
  end loop;
  return jsonb_build_object('set', v, 'kept', v_kept);
end;
$$;

-- Internal: a customer, supplier or item as a form shows it.
create function {{schema}}.record_now(p_record text, p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c {{schema}}.counterparties;
  i {{schema}}.items;
begin
  if p_record = 'contact' then
    select * into c from {{schema}}.counterparties where id = p_id for update;
    if found then
      return jsonb_build_object('name', c.name, 'type', c.type, 'phone', c.phone, 'email', c.email, 'address', c.address,
        'tax_number', c.tax_number, 'note', c.note, 'remind', c.remind);
    end if;
  else
    select * into i from {{schema}}.items where id = p_id for update;
    if found then
      return jsonb_build_object('name', i.name, 'code', i.code, 'note', i.note, 'tax', i.tax_id, 'account', i.account_id,
        'active', i.active, 'price', jsonb_build_object('currency', i.currency, 'minor', i.price_minor));
    end if;
  end if;
  raise exception 'This was not found.' using errcode = 'P0002';
end;
$$;

-- `p_was`: what stood in the form when it was opened. `p_new`: what stands there now. It answers which
-- fields somebody else had changed in the meantime.
create function {{schema}}.change_record(p_record text, p_id uuid, p_was jsonb, p_new jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_now jsonb;
  v_merged jsonb;
  v jsonb;
begin
  perform {{schema}}.require_office();
  v_now := {{schema}}.record_now(p_record, p_id);
  v_merged := {{schema}}.merge_change(p_record, p_id, v_now, p_was, p_new);
  if v_merged -> 'set' <> '{}' then
    v := v_now || (v_merged -> 'set');
    if p_record = 'contact' then
      update {{schema}}.counterparties set name = v ->> 'name', type = v ->> 'type', phone = v ->> 'phone', email = v ->> 'email',
        address = v ->> 'address', tax_number = v ->> 'tax_number', note = v ->> 'note', remind = (v ->> 'remind')::boolean
      where id = p_id;
    else
      perform {{schema}}.save_item(p_id, v ->> 'name', v ->> 'code', v ->> 'note', v -> 'price' ->> 'currency',
        (v -> 'price' ->> 'minor')::bigint, (v ->> 'tax')::uuid, (v ->> 'account')::uuid, (v ->> 'active')::boolean);
    end if;
  end if;
  return v_merged -> 'kept';
end;
$$;

-- One of the two is right: `p_use` takes the one that was kept aside.
create function {{schema}}.settle_conflict(p_id uuid, p_use boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c {{schema}}.field_conflicts;
  v_now jsonb;
begin
  perform {{schema}}.require_office();
  select * into c from {{schema}}.field_conflicts where id = p_id for update;
  if not found then
    raise exception 'This was not found.' using errcode = 'P0002';
  end if;
  if c.settled_at is not null then
    return;
  end if;
  if p_use then
    v_now := {{schema}}.record_now(c.record, c.record_id);
    perform {{schema}}.change_record(c.record, c.record_id, jsonb_build_object(c.field, v_now -> c.field),
      jsonb_build_object(c.field, c.offered));
  end if;
  update {{schema}}.field_conflicts set settled_at = {{schema}}.clock(), settled_by = auth.uid(), used = p_use where id = p_id;
end;
$$;

-- Internal: whether this person may work on drafts of this kind.
create function {{schema}}.may_draft(p_kind text)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_kind = 'bill' then {{schema}}.may_buy() else {{schema}}.may_sell() end;
$$;

-- What somebody typed for a draft that another person had saved in the meantime. `p_id` is made by the
-- form, so the same one sent twice is kept once.
create function {{schema}}.keep_draft_version(p_id uuid, p_kind text, p_draft_id uuid, p_typed jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not {{schema}}.may_draft(p_kind) then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  if not exists (
    select 1 from {{schema}}.sales_invoices where p_kind = 'invoice' and id = p_draft_id and status = 'draft'
    union all select 1 from {{schema}}.quotes where p_kind = 'quote' and id = p_draft_id and status = 'draft'
    union all select 1 from {{schema}}.bills where p_kind = 'bill' and id = p_draft_id and status = 'draft') then
    raise exception 'This is not a draft any more.' using errcode = '23514';
  end if;
  if (select count(*) from {{schema}}.draft_versions where draft_id = p_draft_id and settled_at is null) >= 10 then
    raise exception 'This draft has too many versions. Look at them first.' using errcode = '23514';
  end if;
  insert into {{schema}}.draft_versions (id, kind, draft_id, typed, made_name)
  values (p_id, p_kind, p_draft_id, p_typed, {{schema}}.my_name()) on conflict (id) do nothing;
end;
$$;

-- Somebody looked at the other version: it was used, or it is not needed.
create function {{schema}}.settle_draft_version(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v {{schema}}.draft_versions;
begin
  select * into v from {{schema}}.draft_versions where id = p_id for update;
  if not found or not {{schema}}.may_draft(v.kind) then
    raise exception 'This was not found.' using errcode = 'P0002';
  end if;
  update {{schema}}.draft_versions set settled_at = {{schema}}.clock(), settled_by = auth.uid()
  where id = p_id and settled_at is null;
end;
$$;

-- What waits for the office because of all this, for the home page and the menu.
create function {{schema}}.attention_count()
returns int language sql stable security definer set search_path = '' as $$
  select case when {{schema}}.can_read_books() then
    (select count(*) from {{schema}}.device_entries where state = 'waiting' or question is not null)::int
    + (select count(*) from {{schema}}.field_conflicts where settled_at is null)::int else 0 end;
$$;

-- Access ------------------------------------------------------------------------------------------------

select {{schema}}.enable_audit('{{schema}}.field_conflicts');
select {{schema}}.enable_audit('{{schema}}.draft_versions');
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['field_conflicts', 'draft_versions'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  foreach f in array array['book_waiting_work(uuid, jsonb)', 'put_work_aside(uuid, text)', 'answer_work_question(uuid, boolean)',
    'change_record(text, uuid, jsonb, jsonb)', 'settle_conflict(uuid, boolean)', 'may_draft(text)',
    'keep_draft_version(uuid, text, uuid, jsonb)', 'settle_draft_version(uuid)', 'attention_count()'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
create policy field_conflicts_read on {{schema}}.field_conflicts for select to authenticated
  using ((select {{schema}}.can_read_books()));
create policy draft_versions_read on {{schema}}.draft_versions for select to authenticated
  using ({{schema}}.may_draft(kind));

-- "Needs attention" shows which device something comes from, with the photos that belong to it. The
-- office reads the names of the devices for it, never a secret.
create policy devices_read_books on {{schema}}.devices for select to authenticated
  using ((select {{schema}}.can_read_books()));
grant select (id, work_id, type, file_id) on {{schema}}.device_photos to authenticated, service_role;
create policy device_photos_read on {{schema}}.device_photos for select to authenticated
  using (exists (select 1 from {{schema}}.device_entries e where e.id = work_id));
