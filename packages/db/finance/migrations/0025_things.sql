-- Corex Finance, what the business owns, and loans (docs/finance-plan.md, block F19): vehicles, machines and computers
-- that lose value once each month, selling or losing them, and loans whose payments are split into the loan and its interest.
-- FIN-55, FIN-56, FIN-109, FIN-110.

-- Accounts and parts ------------------------------------------------------------------------------------------

-- What a sale brought goes here, and what the thing was still worth, so it holds the profit or loss of it.
alter function {{schema}}.chart_template(text) rename to chart_template_before_things;
create function {{schema}}.chart_template(p_kind text)
returns table (code text, name text, type text, section text, cash_flow text, key text, everyday boolean)
language sql immutable set search_path = '' as $$
  select * from {{schema}}.chart_template_before_things(p_kind)
  union all
  values ('4910', 'Vehicles and equipment sold', 'income', 'other', 'keep', 'things_sold', false);
$$;
insert into {{schema}}.chart_accounts (code, name, type, section, cash_flow, key, everyday)
select (select n::text from generate_series(t.code::int, t.code::int + 400) n
    where not exists (select 1 from {{schema}}.chart_accounts c where c.code = n::text) order by n limit 1),
  t.name, t.type, t.section, t.cash_flow, t.key, t.everyday
from {{schema}}.chart_template('shop') t
where t.key = 'things_sold'
  and exists (select 1 from {{schema}}.chart_accounts c where c.key = 'suppliers')
  and not exists (select 1 from {{schema}}.chart_accounts c where c.key = t.key);

create or replace function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null), ('paying', 'business', null), ('approvals', 'business', null), ('kept_tax', 'business', null),
    ('budgets', 'business', null), ('forecast', 'business', null), ('spreading', 'business', null),
    ('projects', 'business', null), ('branches', 'business', null), ('hours', 'business', null),
    ('stock', 'business', null), ('things', 'business', null), ('loans', 'business', null);
$$;
select {{schema}}.fill_features();

-- What the business owns ---------------------------------------------------------------------------------------

-- A vehicle, a machine, a building. What it cost stands in the books already: a bill, an expense or the starting balances
-- put it there. This list says what it is and how long it is used.
create table {{schema}}.things (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 160),
  code text check (length(code) <= 60),
  -- Where it is and who has it.
  place text check (length(place) <= 120),
  note text check (length(note) <= 1000),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  source_kind text not null,
  source_id uuid not null,
  -- The day it came into the books, and the day it was bought.
  booked_on date not null,
  bought_on date not null,
  cost_minor bigint not null check (cost_minor > 0),
  -- Below this it never goes.
  end_minor bigint not null default 0 check (end_minor >= 0),
  -- What it had lost before it came into these books.
  before_minor bigint not null default 0 check (before_minor >= 0),
  -- The first month that counts. Nothing: it does not lose value, like land.
  first_month date check (first_month = date_trunc('month', first_month)::date),
  branch_id uuid references {{schema}}.branches (id),
  -- done: it is worth what is left at the end, and still in use.
  state text not null default 'running' check (state in ('running', 'done', 'sold', 'gone', 'undone')),
  ended_on date,
  reason text check (length(reason) <= 500),
  -- The money of the sale, when it came in at once.
  money_id uuid references {{schema}}.money_entries (id),
  end_request text,
  revision int not null default 0,
  request text not null,
  created_by uuid default auth.uid(),
  created_name text default {{schema}}.my_name(),
  created_at timestamptz not null default {{schema}}.clock(),
  check (end_minor + before_minor <= cost_minor),
  check ((state in ('sold', 'gone')) = (ended_on is not null))
);
create index things_source_idx on {{schema}}.things (source_id, account_id);
create index things_state_idx on {{schema}}.things (state, lower(name));
create table {{schema}}.thing_steps (
  id uuid primary key default gen_random_uuid(),
  thing_id uuid not null references {{schema}}.things (id),
  n int not null,
  month date not null,
  amount_minor bigint not null check (amount_minor >= 0),
  -- held: it was sold or lost before this month. dropped: the plan was changed.
  state text not null default 'waiting' check (state in ('waiting', 'booked', 'held', 'dropped')),
  entry_id uuid references {{schema}}.journal_entries (id),
  unique (thing_id, n),
  check (state <> 'booked' or entry_id is not null or amount_minor = 0)
);
create index thing_steps_waiting_idx on {{schema}}.thing_steps (month) where state = 'waiting';

-- Internal: what was bought to keep, by where it stands in the books, and how much of it is on the list. What a supplier
-- took back counts with its bill.
create function {{schema}}.kept_things(p_source uuid default null, p_account uuid default null)
returns table (source_kind text, source_id uuid, account_id uuid, day date, minor bigint, listed bigint, entry_id uuid, contact_id uuid)
language sql stable security definer set search_path = '' as $$
  with lines as (
    select case when e.source_kind = 'supplier_note' then 'bill' else e.source_kind end as kind,
      case when e.source_kind = 'supplier_note' then coalesce(n.bill_id, e.source_id) else e.source_id end as id,
      l.account_id, l.entry_date, l.base_debit_minor - l.base_credit_minor as minor, l.contact_id, e.id as entry_id, e.entry_no
    from {{schema}}.chart_accounts c
    join {{schema}}.journal_lines l on l.account_id = c.id
    join {{schema}}.journal_entries e on e.id = l.entry_id
    left join {{schema}}.supplier_notes n on n.id = e.source_id and e.source_kind = 'supplier_note'
    where c.section = 'keep' and c.key is distinct from 'value_lost_so_far' and e.source_kind <> 'thing'
      and (p_account is null or c.id = p_account)
      and (p_source is null or e.source_id = p_source or n.bill_id = p_source)
  )
  select x.kind, x.id, x.account_id, min(x.entry_date), sum(x.minor)::bigint,
    coalesce((select sum(t.cost_minor) from {{schema}}.things t
      where t.source_id = x.id and t.account_id = x.account_id and t.state <> 'undone'), 0)::bigint,
    (array_agg(x.entry_id order by x.entry_no))[1], min(x.contact_id::text)::uuid
  from lines x group by x.kind, x.id, x.account_id;
$$;

-- What was bought and is not on the list yet, the latest first.
create function {{schema}}.things_to_list()
returns table (source_kind text, source_id uuid, account_id uuid, account_name text, day date, name text, contact text, open_minor bigint)
language sql stable security definer set search_path = '' as $$
  select k.source_kind, k.source_id, k.account_id, c.name, k.day,
    coalesce((select string_agg(b.description, ', ' order by b.line_no) from {{schema}}.bill_lines b
      where k.source_kind = 'bill' and b.bill_id = k.source_id and b.account_id = k.account_id),
      (select e.memo from {{schema}}.journal_entries e where e.id = k.entry_id)),
    p.name, k.minor - k.listed
  from {{schema}}.kept_things() k
  join {{schema}}.chart_accounts c on c.id = k.account_id
  left join {{schema}}.counterparties p on p.id = k.contact_id
  where (select {{schema}}.can_read_books()) and k.minor > k.listed
  order by k.day desc, k.minor - k.listed desc, k.source_id;
$$;

-- Internal: the value that was lost by hand or in the starting balances and belongs to nothing on the list yet.
create function {{schema}}.lost_before_open()
returns bigint language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(l.base_credit_minor - l.base_debit_minor) from {{schema}}.journal_lines l
      where l.account_id = {{schema}}.account_for('value_lost_so_far') and l.document_id is null), 0)
    - coalesce((select sum(t.before_minor) from {{schema}}.things t where t.state in ('running', 'done')), 0))::bigint;
$$;

-- Internal: what a thing has lost so far.
create function {{schema}}.thing_lost(t {{schema}}.things, p_day date default null)
returns bigint language sql stable security definer set search_path = '' as $$
  select (t.before_minor + coalesce((select sum(l.base_credit_minor - l.base_debit_minor) from {{schema}}.journal_lines l
    where l.document_id = t.id and l.account_id = {{schema}}.account_for('value_lost_so_far') and (p_day is null or l.entry_date <= p_day)), 0))::bigint;
$$;

-- Internal: one loss of value.
create function {{schema}}.book_loss(t {{schema}}.things, p_date date, p_minor bigint, p_purpose text)
returns uuid language sql security definer set search_path = '' as $$
  select {{schema}}.book(p_date, 'thing', t.id, jsonb_build_array(
    jsonb_build_object('key', 'value_lost', 'debit', p_minor, 'branch', t.branch_id),
    jsonb_build_object('key', 'value_lost_so_far', 'credit', p_minor, 'document', t.id)), left('Loss of value: ' || t.name, 500), 'normal', p_purpose);
$$;

-- Internal: every month that is over, once (FIN-55), on its last day. Months that were closed already count together today.
create function {{schema}}.book_thing_steps(p_thing_id uuid default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.things;
  s record;
  v_today date := {{schema}}.business_today();
  v_day date;
  v_made int := 0;
  v_late bigint;
  v_entry uuid;
begin
  for t in
    select x.* from {{schema}}.things x where x.state = 'running' and (p_thing_id is null or x.id = p_thing_id)
      and exists (select 1 from {{schema}}.thing_steps y where y.thing_id = x.id and y.state = 'waiting'
        and (y.month + interval '1 month')::date - 1 <= v_today)
    order by x.id for update
  loop
    v_late := 0;
    for s in select y.*, (y.month + interval '1 month')::date - 1 as last from {{schema}}.thing_steps y
      where y.thing_id = t.id and y.state = 'waiting' and (y.month + interval '1 month')::date - 1 <= v_today order by y.n
    loop
      v_made := v_made + 1;
      if s.amount_minor > 0 and not {{schema}}.month_is_open(s.last) then
        v_late := v_late + s.amount_minor;
        continue;
      end if;
      update {{schema}}.thing_steps set state = 'booked', entry_id = case when s.amount_minor > 0
        then {{schema}}.book_loss(t, s.last, s.amount_minor, 'month:' || s.n || ':' || t.revision) end
      where id = s.id;
    end loop;
    if v_late > 0 then
      v_entry := {{schema}}.book_loss(t, v_today, v_late, 'late:' || t.revision || ':' || (select count(*) from {{schema}}.journal_entries e
        where e.source_kind = 'thing' and e.source_id = t.id));
      update {{schema}}.thing_steps y set state = 'booked', entry_id = v_entry
      where y.thing_id = t.id and y.state = 'waiting' and (y.month + interval '1 month')::date - 1 <= v_today;
    end if;
    if not exists (select 1 from {{schema}}.thing_steps y where y.thing_id = t.id and y.state = 'waiting') then
      update {{schema}}.things set state = 'done' where id = t.id;
    end if;
  end loop;
  return v_made;
end;
$$;

-- What comes by itself with a new month: parts of a cost, and loss of value. The app asks when somebody opens the books,
-- and once a day.
create function {{schema}}.run_months()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_made int;
begin
  v_made := {{schema}}.run_spreads();
  -- Nobody made them: they come by themselves.
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
  v_made := v_made + {{schema}}.book_thing_steps();
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true), set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_made;
end;
$$;

-- Internal: the months from now on. They share what is left to lose.
create function {{schema}}.plan_thing(p_id uuid, p_first date, p_months int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.things;
  v_rest bigint;
  v_n int;
begin
  select * into t from {{schema}}.things where id = p_id;
  update {{schema}}.thing_steps set state = 'dropped' where thing_id = p_id and state = 'waiting';
  v_rest := t.cost_minor - t.end_minor - {{schema}}.thing_lost(t);
  if p_months is null or v_rest <= 0 then
    update {{schema}}.things set state = case when p_months is null then 'running' else 'done' end where id = p_id;
    return;
  end if;
  select coalesce(max(n), 0) into v_n from {{schema}}.thing_steps where thing_id = p_id;
  insert into {{schema}}.thing_steps (thing_id, n, month, amount_minor)
  select p_id, v_n + x.n, (p_first + make_interval(months => x.n::int - 1))::date, x.part
  from unnest({{schema}}.split_minor(v_rest, array_fill(1::numeric, array[p_months]))) with ordinality as x (part, n);
  update {{schema}}.things set state = 'running' where id = p_id;
end;
$$;

-- Puts something that stands in the books on the list. `p`: {source_kind, source_id, account, name, code, place, note,
-- bought_on, cost, end, before, months, first_month, branch}. Without `months` it does not lose value.
create function {{schema}}.list_thing(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(p::text);
  v_cost bigint := (p ->> 'cost')::bigint;
  v_end bigint := coalesce((p ->> 'end')::bigint, 0);
  v_before bigint := coalesce((p ->> 'before')::bigint, 0);
  v_months int := (p ->> 'months')::int;
  v_first date := date_trunc('month', (p ->> 'first_month')::date)::date;
  v_old text;
  k record;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('things');
  -- One at a time, so two lists of the same bill never hold more than it cost.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.things'));
  select request into v_old from {{schema}}.things where id = p_id;
  if found then
    if v_old <> v_request then
      raise exception 'This was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  select * into k from {{schema}}.kept_things((p ->> 'source_id')::uuid, (p ->> 'account')::uuid) x
  where x.source_kind = p ->> 'source_kind' and x.source_id = (p ->> 'source_id')::uuid;
  if not found then
    raise exception 'Choose what was bought' using errcode = '23514';
  end if;
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if coalesce(v_cost, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'cost';
  end if;
  if v_cost > k.minor - k.listed then
    raise exception 'This is more than what is left of this purchase.' using errcode = '23514', detail = 'cost';
  end if;
  if v_before < 0 or v_before > {{schema}}.lost_before_open() and v_before > 0 then
    raise exception 'This is more than what stands on "Value lost so far" and belongs to nothing yet.' using errcode = '23514', detail = 'before';
  end if;
  if v_end < 0 or v_end + v_before > v_cost then
    raise exception 'This is more than it cost.' using errcode = '23514', detail = 'end';
  end if;
  if v_months is not null and v_months not between 1 and 1200 then
    raise exception 'Enter how long it is used' using errcode = '23514', detail = 'months';
  end if;
  if v_months is not null and (v_first is null or v_first < date_trunc('month', k.day)::date) then
    raise exception 'It came into these books in %. Choose that month or a later one.', to_char(k.day, 'FMMonth YYYY')
      using errcode = '23514', detail = 'first_month';
  end if;
  insert into {{schema}}.things (id, name, code, place, note, account_id, source_kind, source_id, booked_on, bought_on, cost_minor, end_minor,
    before_minor, first_month, branch_id, request)
  values (p_id, trim(p ->> 'name'), nullif(trim(coalesce(p ->> 'code', '')), ''), nullif(trim(coalesce(p ->> 'place', '')), ''),
    nullif(trim(coalesce(p ->> 'note', '')), ''), k.account_id, k.source_kind, k.source_id, k.day, least(coalesce((p ->> 'bought_on')::date, k.day), k.day),
    v_cost, v_end, v_before, case when v_months is not null then v_first end, (p ->> 'branch')::uuid, v_request);
  perform {{schema}}.plan_thing(p_id, v_first, v_months);
  perform {{schema}}.book_thing_steps(p_id);
  return p_id;
end;
$$;

-- What was typed wrong, where it is now, or a new plan for the months that are not booked. What was booked stays.
-- `p`: {name, code, place, note, branch, end, months, revision}. `months`: how many more from now on.
create function {{schema}}.change_thing(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.things;
  v_end bigint := coalesce((p ->> 'end')::bigint, 0);
  v_months int := (p ->> 'months')::int;
  v_left int;
  v_first date;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('things');
  perform {{schema}}.book_thing_steps(p_id);
  select * into t from {{schema}}.things where id = p_id for update;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if t.state not in ('running', 'done') then
    raise exception 'This is not on the list any more.' using errcode = '23514', detail = 'ended';
  end if;
  if t.revision <> coalesce((p ->> 'revision')::int, t.revision) then
    raise exception 'Somebody changed this in the meantime. Open the page again.' using errcode = '40001';
  end if;
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if v_end < 0 or v_end + {{schema}}.thing_lost(t) > t.cost_minor and v_end <> t.end_minor then
    raise exception 'It is worth less than this already.' using errcode = '23514', detail = 'end';
  end if;
  if v_months is not null and v_months not between 1 and 1200 then
    raise exception 'Enter how long it is used' using errcode = '23514', detail = 'months';
  end if;
  select count(*) into v_left from {{schema}}.thing_steps where thing_id = p_id and state = 'waiting';
  update {{schema}}.things set name = trim(p ->> 'name'), code = nullif(trim(coalesce(p ->> 'code', '')), ''),
    place = nullif(trim(coalesce(p ->> 'place', '')), ''), note = nullif(trim(coalesce(p ->> 'note', '')), ''),
    branch_id = (p ->> 'branch')::uuid, end_minor = v_end, revision = revision + 1
  where id = p_id;
  if v_end <> t.end_minor or coalesce(v_months, 0) <> v_left then
    select coalesce(min(s.month) filter (where s.state = 'waiting'), (max(s.month) filter (where s.state = 'booked') + interval '1 month')::date,
      date_trunc('month', {{schema}}.business_today())::date) into v_first from {{schema}}.thing_steps s where s.thing_id = p_id;
    update {{schema}}.things set first_month = coalesce(first_month, v_first) where id = p_id and v_months is not null;
    perform {{schema}}.plan_thing(p_id, v_first, v_months);
    perform {{schema}}.book_thing_steps(p_id);
  end if;
end;
$$;

-- Internal: takes back what was booked for a month and the ones after it.
create function {{schema}}.loss_back(t {{schema}}.things, p_month date, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  e record;
  v_keep bigint;
  v_entry uuid;
begin
  for e in
    select s.entry_id, min(j.entry_date) as day, min(j.entry_no) as no from {{schema}}.thing_steps s join {{schema}}.journal_entries j on j.id = s.entry_id
    where s.thing_id = t.id and s.state = 'booked' and s.month >= p_month group by s.entry_id order by 3
  loop
    perform {{schema}}.book_reversal(e.entry_id, p_reason);
    -- Months that were booked together: the earlier ones stay lost.
    select coalesce(sum(s.amount_minor), 0) into v_keep from {{schema}}.thing_steps s where s.entry_id = e.entry_id and s.month < p_month;
    if v_keep > 0 then
      v_entry := {{schema}}.book_loss(t, case when {{schema}}.month_is_open(e.day) then e.day else {{schema}}.business_today() end, v_keep, 'again:' || e.no);
      update {{schema}}.thing_steps set entry_id = v_entry where entry_id = e.entry_id and month < p_month;
    end if;
  end loop;
  update {{schema}}.thing_steps set state = 'held', entry_id = null where thing_id = t.id and state in ('booked', 'waiting') and month >= p_month;
end;
$$;

-- Sold, or gone: broken, stolen, given away (FIN-110). The month it leaves does not count any more. `p`: {what, day, reason,
-- money: {id, account, amount, rate, divides, contact, reference}}. Without money the sale is an invoice, or nothing came.
create function {{schema}}.end_thing(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.things;
  v_request text := md5(p::text);
  v_day date := (p ->> 'day')::date;
  v_what text := p ->> 'what';
  v_reason text := trim(coalesce(p ->> 'reason', ''));
  v_month date;
  v_lost bigint;
  v_money jsonb := nullif(p -> 'money', 'null');
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('things');
  if v_day is null or v_day > {{schema}}.business_today() then
    raise exception 'Choose the day' using errcode = '23514', detail = 'day';
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into t from {{schema}}.things where id = p_id for update;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if t.state in ('sold', 'gone') and t.end_request = v_request then
    return;
  end if;
  if t.state not in ('running', 'done') then
    raise exception 'This is not on the list any more.' using errcode = '23514', detail = 'ended';
  end if;
  if v_what is null or v_what not in ('sold', 'gone') then
    raise exception 'Choose what happened' using errcode = '23514', detail = 'what';
  end if;
  if v_what = 'gone' and v_reason = '' then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  if v_day < t.booked_on then
    raise exception 'It was not in the books yet on this day.' using errcode = '23514', detail = 'day';
  end if;
  v_month := date_trunc('month', v_day)::date;
  update {{schema}}.thing_steps set state = 'held' where thing_id = p_id and state = 'waiting' and month >= v_month;
  perform {{schema}}.book_thing_steps(p_id);
  perform {{schema}}.loss_back(t, v_month, case when v_reason = '' then 'Sold' else v_reason end);
  v_lost := {{schema}}.thing_lost(t);
  perform {{schema}}.book(v_day, 'thing', p_id,
    {{schema}}.pay_side(jsonb_build_object('key', 'value_lost_so_far', 'document', p_id), 'debit', v_lost - t.before_minor)
    || {{schema}}.pay_side('{"key": "value_lost_so_far"}', 'debit', t.before_minor)
    || jsonb_build_object('account', t.account_id, 'credit', t.cost_minor)
    || {{schema}}.pay_side(jsonb_build_object('key', 'things_sold', 'branch', t.branch_id), 'debit', t.cost_minor - v_lost),
    left(case v_what when 'sold' then 'Sold: ' else 'Gone: ' end || t.name, 500), 'normal', 'end:' || t.revision);
  if v_what = 'sold' and v_money is not null then
    perform {{schema}}.record_money((v_money ->> 'id')::uuid, 'in', v_day, (v_money ->> 'account')::uuid, (v_money ->> 'amount')::bigint,
      jsonb_build_array(jsonb_build_object('account', {{schema}}.account_for('things_sold'), 'amount', (v_money ->> 'amount')::bigint, 'branch', t.branch_id)),
      (v_money ->> 'contact')::uuid, left('Sold: ' || t.name, 500), v_money ->> 'reference', (v_money ->> 'rate')::numeric,
      coalesce((v_money ->> 'divides')::boolean, false));
  end if;
  update {{schema}}.things set state = v_what, ended_on = v_day, reason = nullif(left(v_reason, 500), ''), end_request = v_request,
    money_id = case when v_what = 'sold' then (v_money ->> 'id')::uuid end, revision = revision + 1
  where id = p_id;
end;
$$;

-- A mistake: something that was sold or gone comes back, and something on the list leaves it as if it was never there.
create function {{schema}}.undo_thing(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t {{schema}}.things;
  e record;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into t from {{schema}}.things where id = p_id for update;
  if not found then
    raise exception 'Not found' using errcode = 'P0002';
  end if;
  if t.state = 'undone' then
    raise exception 'This is not on the list any more.' using errcode = '23514', detail = 'ended';
  end if;
  if t.state in ('sold', 'gone') then
    if exists (select 1 from {{schema}}.money_entries m where m.id = t.money_id and m.status = 'posted') then
      raise exception 'Cancel the money of this sale first.' using errcode = '23514', detail = 'money';
    end if;
    select j.id into e from {{schema}}.journal_entries j where j.source_kind = 'thing' and j.source_id = p_id and j.purpose = 'end:' || (t.revision - 1);
    perform {{schema}}.book_reversal(e.id, trim(p_reason));
    update {{schema}}.things set state = 'running', ended_on = null, reason = null, money_id = null, end_request = null, revision = revision + 1 where id = p_id;
    update {{schema}}.thing_steps set state = 'waiting' where thing_id = p_id and state = 'held';
    perform {{schema}}.book_thing_steps(p_id);
    -- It had lost everything already.
    update {{schema}}.things set state = 'done' where id = p_id and first_month is not null
      and not exists (select 1 from {{schema}}.thing_steps s where s.thing_id = p_id and s.state = 'waiting');
    return;
  end if;
  for e in select j.id from {{schema}}.journal_entries j where j.source_kind = 'thing' and j.source_id = p_id and j.kind = 'normal'
      and not exists (select 1 from {{schema}}.journal_entries c where c.corrects_id = j.id) order by j.entry_date, j.entry_no
  loop
    perform {{schema}}.book_reversal(e.id, trim(p_reason));
  end loop;
  update {{schema}}.thing_steps set state = 'dropped' where thing_id = p_id and state = 'waiting';
  update {{schema}}.things set state = 'undone', reason = left(trim(p_reason), 500), revision = revision + 1 where id = p_id;
end;
$$;

-- Whatever takes a purchase back finds out that something on the list was bought with it (FIN-109).
create function {{schema}}.things_need_their_cost()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  k record;
begin
  if not exists (select 1 from {{schema}}.things t join {{schema}}.journal_entries e on e.id = new.entry_id
      left join {{schema}}.supplier_notes n on n.id = e.source_id and e.source_kind = 'supplier_note'
      where t.account_id = new.account_id and t.source_id = coalesce(n.bill_id, e.source_id) and t.state <> 'undone') then
    return null;
  end if;
  select x.* into k from {{schema}}.journal_entries e left join {{schema}}.supplier_notes n on n.id = e.source_id and e.source_kind = 'supplier_note'
  cross join lateral {{schema}}.kept_things(coalesce(n.bill_id, e.source_id), new.account_id) x where e.id = new.entry_id;
  if k.listed > k.minor then
    raise exception 'Something on the list of what you own was bought with this. Take it off that list first.' using errcode = '23514', detail = 'things';
  end if;
  return null;
end;
$$;
create constraint trigger things_need_their_cost after insert on {{schema}}.journal_lines
  deferrable initially deferred for each row when (new.base_credit_minor > 0) execute function {{schema}}.things_need_their_cost();

-- No month closes while its loss of value is missing. The closing page books it first.
create function {{schema}}.loss_before_closing()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.thing_steps s join {{schema}}.things t on t.id = s.thing_id and t.state = 'running'
      where s.state = 'waiting' and s.month <= new.month) then
    raise exception 'What the business owns has not lost its value of this month yet. Open this page again.' using errcode = '23514', detail = 'things';
  end if;
  return new;
end;
$$;
create trigger loss_before_closing before update of state on {{schema}}.months
  for each row when (new.state = 'closed' and old.state <> 'closed') execute function {{schema}}.loss_before_closing();

create view {{schema}}.thing_list with (security_invoker = true) as
select t.id, t.name, t.code, t.place, t.note, t.account_id, c.name as account_name, t.source_kind, t.source_id, t.booked_on, t.bought_on,
  t.cost_minor, t.end_minor, t.before_minor, t.first_month, t.branch_id, b.name as branch_name, t.state, t.ended_on, t.reason, t.money_id,
  t.revision, t.created_name, t.created_at,
  t.before_minor + coalesce(x.lost, 0) as lost_minor,
  case when t.state in ('running', 'done') then t.cost_minor - t.before_minor - coalesce(x.lost, 0) else 0 end as worth_minor,
  s.months_left, s.next_minor, s.last_month
from {{schema}}.things t
join {{schema}}.chart_accounts c on c.id = t.account_id
left join {{schema}}.branches b on b.id = t.branch_id
left join lateral (select sum(y.amount_minor)::bigint as lost from {{schema}}.thing_steps y where y.thing_id = t.id and y.state = 'booked') x on true
left join lateral (select count(*)::int as months_left, max(y.month) as last_month,
  (array_agg(y.amount_minor order by y.n))[1] as next_minor from {{schema}}.thing_steps y where y.thing_id = t.id and y.state = 'waiting') s on true;

-- The list on one day, for the report. It is the same as the books (FIN-109): what is not on the list stands on its own line.
create function {{schema}}.things_on(p_date date)
returns table (id uuid, name text, code text, place text, account_id uuid, account_name text, bought_on date, cost bigint, lost bigint, worth bigint)
language sql stable security definer set search_path = '' as $$
  with listed as (
    select t.id, t.name, t.code, t.place, t.account_id, t.bought_on, t.cost_minor as cost, {{schema}}.thing_lost(t, p_date) as lost
    from {{schema}}.things t
    where t.state <> 'undone' and t.booked_on <= p_date and (t.ended_on is null or t.ended_on > p_date)
  ),
  books as (
    select l.account_id, sum(l.base_debit_minor - l.base_credit_minor)::bigint as minor
    from {{schema}}.journal_lines l join {{schema}}.chart_accounts c on c.id = l.account_id and c.section = 'keep'
    where l.entry_date <= p_date group by l.account_id
  ),
  -- Of what this account holds, nobody said what it is.
  rest as (
    select c.id as account_id, case when c.key = 'value_lost_so_far' then 0 else coalesce(b.minor, 0) - coalesce((select sum(i.cost) from listed i where i.account_id = c.id), 0) end as cost,
      case when c.key = 'value_lost_so_far' then -coalesce(b.minor, 0) - coalesce((select sum(i.lost) from listed i), 0) else 0 end as lost
    from {{schema}}.chart_accounts c left join books b on b.account_id = c.id where c.section = 'keep'
  )
  select x.id, x.name, x.code, x.place, x.account_id, c.name, x.bought_on, x.cost::bigint, x.lost::bigint, (x.cost - x.lost)::bigint
  from (
    select i.id, i.name, i.code, i.place, i.account_id, i.bought_on, i.cost, i.lost from listed i
    union all
    select null, null, null, null, r.account_id, null, r.cost, r.lost from rest r where r.cost <> 0 or r.lost <> 0
  ) x join {{schema}}.chart_accounts c on c.id = x.account_id
  where (select {{schema}}.can_read_books())
  order by c.code, x.id is null, x.bought_on, lower(x.name), x.id;
$$;

-- Loans -------------------------------------------------------------------------------------------------------

-- Money a bank, a company or a person lent to the business. The plan is worked out here; what the lender really asks for
-- is typed with each payment.
create table {{schema}}.loans (
  id uuid primary key,
  name text not null check (length(trim(name)) between 1 and 160),
  contact_id uuid references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  -- What is owed when this list begins, and its value in the books.
  amount_minor bigint not null check (amount_minor > 0),
  base_minor bigint not null check (base_minor >= 0),
  rate numeric(20, 10) not null,
  rate_divides boolean not null,
  back_minor bigint not null default 0,
  back_base bigint not null default 0,
  got_on date not null,
  -- money: it came in with this entry. books: it stood in the books already.
  got text not null check (got in ('money', 'books')),
  percent numeric(7, 4) not null check (percent between 0 and 1000),
  -- equal: every payment is the same. parts: the same part of the loan each time, with interest on what is left. flat: interest
  -- on the whole loan until the end. end: only interest, and the loan at the end.
  way text not null check (way in ('equal', 'parts', 'flat', 'end')),
  every text not null check (every in ('week', 'month')),
  payments int not null check (payments between 1 and 600),
  first_on date not null,
  -- The number of the payment that falls on `first_on`.
  first_n int not null default 1,
  -- What each payment is (equal), or the part of the loan in each (parts, flat).
  each_minor bigint not null default 0,
  note text check (length(note) <= 1000),
  -- waived: the lender does not want the rest back.
  state text not null default 'running' check (state in ('running', 'done', 'waived', 'void')),
  ended_on date,
  reason text check (length(reason) <= 500),
  revision int not null default 0,
  request text not null,
  created_by uuid default auth.uid(),
  created_name text default {{schema}}.my_name(),
  created_at timestamptz not null default {{schema}}.clock(),
  check (back_minor between 0 and amount_minor)
);
create index loans_state_idx on {{schema}}.loans (state, lower(name));
create index loans_contact_idx on {{schema}}.loans (contact_id) where contact_id is not null;

create table {{schema}}.loan_steps (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references {{schema}}.loans (id),
  n int not null,
  due_on date not null,
  part_minor bigint not null check (part_minor >= 0),
  interest_minor bigint not null check (interest_minor >= 0),
  -- What was paid of it, when less than all of it came.
  paid_part bigint not null default 0,
  paid_interest bigint not null default 0,
  state text not null default 'waiting' check (state in ('waiting', 'paid', 'dropped'))
);
create unique index loan_steps_n_key on {{schema}}.loan_steps (loan_id, n) where state <> 'dropped';
create index loan_steps_due_idx on {{schema}}.loan_steps (due_on) where state = 'waiting';

create table {{schema}}.loan_payments (
  -- The entry in the money list has the same id.
  id uuid primary key references {{schema}}.money_entries (id),
  loan_id uuid not null references {{schema}}.loans (id),
  paid_on date not null,
  part_minor bigint not null check (part_minor >= 0),
  interest_minor bigint not null check (interest_minor >= 0),
  part_base bigint not null,
  left_minor bigint not null check (left_minor >= 0),
  -- The plan before this payment, to put it back when it is cancelled.
  before jsonb not null,
  revision int not null,
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_at timestamptz not null default {{schema}}.clock(),
  check (part_minor + interest_minor > 0)
);
create index loan_payments_loan_idx on {{schema}}.loan_payments (loan_id, paid_on);

alter table {{schema}}.money_entries drop constraint money_entries_for_kind_check;
alter table {{schema}}.money_entries add constraint money_entries_for_kind_check check (for_kind in
  ('direct', 'sales_payment', 'refund', 'supplier_payment', 'supplier_refund', 'payroll', 'payroll_due', 'staff_loan', 'tax', 'kept_tax',
    'loan', 'loan_payment'));

-- Internal: the interest of one week or month on an amount.
create function {{schema}}.loan_interest(p_minor bigint, p_percent numeric, p_every text)
returns bigint language sql immutable set search_path = '' as $$
  select round(p_minor * p_percent / 100 / case p_every when 'week' then 52 else 12 end)::bigint;
$$;

-- Internal: what each payment is, or its part of the loan.
create function {{schema}}.loan_each(p_way text, p_left bigint, p_percent numeric, p_every text, p_payments int)
returns bigint language plpgsql immutable set search_path = '' as $$
declare
  i numeric := p_percent / 100 / case p_every when 'week' then 52 else 12 end;
begin
  if p_way = 'end' then
    return 0;
  end if;
  if p_way = 'equal' and i > 0 then
    return ceil(p_left * i / (1 - power(1 + i, -p_payments)));
  end if;
  return ceil(p_left::numeric / p_payments);
end;
$$;

-- The payments that are still to come. With `p_fill` the last one takes what is left, so there are exactly so many;
-- without it there are as many as it takes. All parts together are the loan, to the cent (FIN-56).
create function {{schema}}.loan_plan(p_way text, p_left bigint, p_whole bigint, p_percent numeric, p_every text, p_payments int,
  p_each bigint default null, p_fill boolean default true)
returns table (n int, part bigint, interest bigint) language plpgsql immutable set search_path = '' as $$
declare
  v_each bigint := coalesce(p_each, {{schema}}.loan_each(p_way, p_left, p_percent, p_every, p_payments));
  v_left bigint := p_left;
begin
  n := 0;
  while v_left > 0 loop
    n := n + 1;
    interest := {{schema}}.loan_interest(case when p_way = 'flat' then p_whole else v_left end, p_percent, p_every);
    part := least(greatest(case p_way when 'end' then 0 when 'equal' then v_each - interest else v_each end, 0), v_left);
    if (p_fill or p_way = 'end') and n >= p_payments then
      part := v_left;
    end if;
    -- A payment that does not cover the interest never ends.
    if n > 1200 or (part = 0 and p_way <> 'end') then
      raise exception 'This is too little: the loan would never be paid back.' using errcode = '23514', detail = 'each';
    end if;
    return next;
    v_left := v_left - part;
  end loop;
end;
$$;

-- What a plan would be, before anything is saved.
create function {{schema}}.try_loan(p_way text, p_amount bigint, p_percent numeric, p_every text, p_payments int, p_first date, p_each bigint default null)
returns table (n int, due_on date, part bigint, interest bigint, left_minor bigint)
language sql stable security definer set search_path = '' as $$
  select x.n, {{schema}}.period_day(p_first, p_every, 1, x.n - 1), x.part, x.interest, (p_amount - sum(x.part) over (order by x.n))::bigint
  from {{schema}}.loan_plan(p_way, p_amount, p_amount, p_percent, p_every, p_payments, p_each) x
  where (select {{schema}}.can_read_books()) and p_payments between 1 and 600 and p_percent between 0 and 1000 and p_amount between 1 and 9007199254740991
    and p_first is not null
  order by x.n;
$$;

-- Internal: a new plan for what is left. same: the payments stay as they are and the last one takes the difference.
-- shorter: they stay as they are and there are fewer. smaller: as many as before, each of them new.
create function {{schema}}.plan_loan(p_id uuid, p_how text, p_payments int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.loans;
  v_left bigint;
  v_n int;
  v_each bigint;
begin
  select * into l from {{schema}}.loans where id = p_id;
  v_left := l.amount_minor - l.back_minor;
  update {{schema}}.loan_steps set state = 'dropped' where loan_id = p_id and state = 'waiting';
  if v_left = 0 then
    return;
  end if;
  select coalesce(max(s.n), l.first_n - 1) into v_n from {{schema}}.loan_steps s where s.loan_id = p_id and s.state = 'paid';
  v_each := case when p_how = 'smaller' or l.each_minor = 0 then {{schema}}.loan_each(l.way, v_left, l.percent, l.every, p_payments) else l.each_minor end;
  insert into {{schema}}.loan_steps (loan_id, n, due_on, part_minor, interest_minor)
  select p_id, v_n + x.n, {{schema}}.period_day(l.first_on, l.every, 1, v_n + x.n - l.first_n), x.part, x.interest
  from {{schema}}.loan_plan(l.way, v_left, l.amount_minor, l.percent, l.every, p_payments, v_each, p_how <> 'shorter') x;
  update {{schema}}.loans set each_minor = v_each where id = p_id;
end;
$$;

-- Internal: what stands on "Loans" and belongs to no loan on the list.
create function {{schema}}.loans_open(p_day date default null)
returns table (currency text, minor bigint, base bigint) language sql stable security definer set search_path = '' as $$
  select l.currency, sum(l.credit_minor - l.debit_minor)::bigint, sum(l.base_credit_minor - l.base_debit_minor)::bigint
  from {{schema}}.journal_lines l
  where (select {{schema}}.can_read_books()) and l.account_id = {{schema}}.account_for('loans') and l.document_id is null and (p_day is null or l.entry_date <= p_day)
  group by l.currency having sum(l.credit_minor - l.debit_minor) <> 0 or sum(l.base_credit_minor - l.base_debit_minor) <> 0;
$$;

-- A new loan, or one that stands in the books already. `p`: {name, contact, currency, amount, got, day, account, percent, way,
-- every, payments, first_on, each, note, reference, rate, divides}.
create function {{schema}}.add_loan(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(p::text);
  v_old text;
  v_day date := (p ->> 'day')::date;
  v_first date := (p ->> 'first_on')::date;
  v_amount bigint := (p ->> 'amount')::bigint;
  v_percent numeric := (p ->> 'percent')::numeric;
  v_payments int := (p ->> 'payments')::int;
  v_each bigint := (p ->> 'each')::bigint;
  v_got text := p ->> 'got';
  v_contact uuid := (p ->> 'contact')::uuid;
  v_currency text := p ->> 'currency';
  v_base bigint;
  a {{schema}}.accounts;
  r record;
  o record;
  e {{schema}}.money_entries;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('loans');
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'day';
  end if;
  perform {{schema}}.hold_month(v_day);
  -- One at a time, so two loans never take the same amount of the books.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.loans'));
  select request into v_old from {{schema}}.loans where id = p_id;
  if found then
    if v_old <> v_request then
      raise exception 'This was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'amount';
  end if;
  if v_percent is null or v_percent not between 0 and 1000 then
    raise exception 'Enter the interest for a year' using errcode = '23514', detail = 'percent';
  end if;
  if v_payments is null or v_payments not between 1 and 600 then
    raise exception 'Enter how many payments there are' using errcode = '23514', detail = 'payments';
  end if;
  if v_first is null or v_first < v_day then
    raise exception 'The first payment is after the day of the loan.' using errcode = '23514', detail = 'first_on';
  end if;
  if v_each is not null and v_each <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'each';
  end if;
  if v_got = 'money' then
    a := {{schema}}.open_account((p ->> 'account')::uuid);
    if a.currency <> v_currency then
      raise exception 'Choose a % account.', v_currency using errcode = '23514', detail = 'account';
    end if;
    select x.rate, x.divides into r from {{schema}}.rate_on(v_currency, v_day, (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false)) x;
    v_base := {{schema}}.convert_minor(v_amount, v_currency, {{schema}}.main_currency(), r.rate, r.divides);
  elsif v_got = 'books' then
    select * into o from {{schema}}.loans_open(v_day) x where x.currency = v_currency;
    if not found or o.minor < v_amount then
      raise exception 'So much does not stand on "Loans" in your books on this day.' using errcode = '23514', detail = 'amount';
    end if;
    v_base := {{schema}}.part_value(o.base, v_amount, o.minor);
    select {{schema}}.implied_rate(v_amount, v_currency, v_base) as rate, v_currency <> {{schema}}.main_currency() as divides into r;
    if v_currency = {{schema}}.main_currency() then
      r.rate := 1;
    end if;
  else
    raise exception 'Choose where the loan stands' using errcode = '23514', detail = 'got';
  end if;
  insert into {{schema}}.loans (id, name, contact_id, currency, amount_minor, base_minor, rate, rate_divides, got_on, got, percent, way, every, payments,
    first_on, each_minor, note, request)
  values (p_id, trim(p ->> 'name'), v_contact, v_currency, v_amount, v_base, r.rate, r.divides, v_day, v_got, v_percent, p ->> 'way', p ->> 'every',
    v_payments, v_first, coalesce(v_each, 0), nullif(trim(coalesce(p ->> 'note', '')), ''), v_request);
  perform {{schema}}.plan_loan(p_id, 'same', v_payments);
  if v_got = 'money' then
    insert into {{schema}}.money_entries (id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor,
      contact_id, memo, reference, request)
    values (p_id, 'in', 'loan', v_day, a.id, v_amount, v_currency, r.rate, r.divides, v_base, v_contact, left('Loan: ' || trim(p ->> 'name'), 500),
      nullif(trim(coalesce(p ->> 'reference', '')), ''), v_request)
    returning * into e;
    insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
    values (p_id, 1, {{schema}}.account_for('loans'), v_amount, v_base);
    perform {{schema}}.book(v_day, 'money', p_id, jsonb_build_array(
      jsonb_build_object('account', a.id, 'currency', v_currency, 'debit', v_amount, 'rate', r.rate, 'divides', r.divides, 'base', v_base),
      jsonb_build_object('key', 'loans', 'currency', v_currency, 'credit', v_amount, 'rate', r.rate, 'divides', r.divides, 'base', v_base,
        'contact', v_contact, 'document', p_id)), e.memo, 'normal', 'booking', e.happened_at, null, null, e.device_id, e.created_by);
  else
    -- On the same account, from "belongs to no loan" to this one.
    perform {{schema}}.book(v_day, 'loan', p_id, jsonb_build_array(
      jsonb_build_object('key', 'loans', 'currency', v_currency, 'debit', v_amount, 'rate', r.rate, 'divides', r.divides, 'base', v_base),
      jsonb_build_object('key', 'loans', 'currency', v_currency, 'credit', v_amount, 'rate', r.rate, 'divides', r.divides, 'base', v_base,
        'contact', v_contact, 'document', p_id)), left('Loan on the list: ' || trim(p ->> 'name'), 500), 'normal', 'start');
  end if;
  return p_id;
end;
$$;

-- One payment. The interest that is due comes first and the rest is the loan (FIN-56). `p`: {loan, date, account, amount,
-- interest, paid, after, rate, divides, reference}. `amount` and `interest` are in the currency of the loan; `paid` is what left
-- the account, when that has another currency. `after`: shorter or smaller, when more was paid than planned.
create function {{schema}}.pay_loan(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5((p - 'reference')::text);
  v_old text;
  v_day date := (p ->> 'date')::date;
  v_amount bigint := (p ->> 'amount')::bigint;
  v_interest bigint := (p ->> 'interest')::bigint;
  v_paid bigint;
  v_part bigint;
  v_left bigint;
  v_due bigint;
  v_wait int;
  v_plan bigint;
  v_settled boolean;
  v_worth bigint;
  v_base bigint;
  v_interest_base bigint;
  l {{schema}}.loans;
  s {{schema}}.loan_steps;
  a {{schema}}.accounts;
  r record;
  e {{schema}}.money_entries;
  v_before jsonb;
begin
  perform {{schema}}.require_office();
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'date';
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into l from {{schema}}.loans where id = (p ->> 'loan')::uuid for update;
  if not found then
    raise exception 'Loan not found' using errcode = 'P0002';
  end if;
  select request into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if l.state <> 'running' then
    raise exception 'Nothing is open on this loan any more.' using errcode = '23514', detail = 'ended';
  end if;
  if v_day < l.got_on then
    raise exception 'The payment is before the day of the loan.' using errcode = '23514', detail = 'date';
  end if;
  if coalesce(v_amount, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'amount';
  end if;
  v_left := l.amount_minor - l.back_minor;
  select * into s from {{schema}}.loan_steps where loan_id = l.id and state = 'waiting' order by n limit 1;
  v_due := greatest(s.interest_minor - s.paid_interest, 0);
  v_interest := coalesce(v_interest, least(v_due, v_amount));
  if v_interest < 0 or v_interest > v_amount then
    raise exception 'The interest is part of the payment.' using errcode = '23514', detail = 'interest';
  end if;
  v_part := v_amount - v_interest;
  if v_part > v_left then
    raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
  end if;
  a := {{schema}}.open_account((p ->> 'account')::uuid);
  v_paid := case when a.currency = l.currency then v_amount else (p ->> 'paid')::bigint end;
  if coalesce(v_paid, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514', detail = 'paid';
  end if;
  select x.rate, x.divides into r from {{schema}}.rate_on(a.currency, v_day, (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false)) x;
  v_base := {{schema}}.convert_minor(v_paid, a.currency, {{schema}}.main_currency(), r.rate, r.divides);
  v_interest_base := {{schema}}.part_value(v_base, v_interest, v_amount);
  -- What this part of the loan is worth in the books; the rest is a difference of the exchange rate.
  v_worth := {{schema}}.part_value(l.base_minor - l.back_base, v_part, v_left);

  select jsonb_build_object('each', l.each_minor, 'back', l.back_minor, 'steps', jsonb_agg(jsonb_build_object('n', x.n, 'due', x.due_on, 'part', x.part_minor,
    'interest', x.interest_minor, 'paid_part', x.paid_part, 'paid_interest', x.paid_interest) order by x.n)) into v_before
  from {{schema}}.loan_steps x where x.loan_id = l.id and x.state = 'waiting';

  insert into {{schema}}.money_entries (id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides, base_minor,
    contact_id, memo, reference, request)
  values (p_id, 'out', 'loan_payment', v_day, a.id, v_paid, a.currency, r.rate, r.divides, v_base, l.contact_id, left('Loan payment: ' || l.name, 500),
    nullif(trim(coalesce(p ->> 'reference', '')), ''), v_request)
  returning * into e;
  -- Both in one step, so the limit for large expenses sees the whole payment.
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  select p_id, x.n, x.account, x.minor, x.base from (values
    (1, {{schema}}.account_for('loans'), v_paid - {{schema}}.part_value(v_paid, v_interest, v_amount), v_base - v_interest_base),
    (2, {{schema}}.account_for('interest_paid'), {{schema}}.part_value(v_paid, v_interest, v_amount), v_interest_base)) x (n, account, minor, base)
  where x.minor > 0;
  perform {{schema}}.book(v_day, 'money', p_id,
    {{schema}}.pay_side(jsonb_build_object('key', 'loans', 'currency', l.currency, 'rate', l.rate, 'divides', l.rate_divides, 'base', v_worth,
      'contact', l.contact_id, 'document', l.id), 'debit', v_part)
    || {{schema}}.pay_side(jsonb_build_object('key', 'interest_paid', 'currency', l.currency,
      'rate', case when l.currency = {{schema}}.main_currency() then 1 when l.currency = a.currency then r.rate else {{schema}}.implied_rate(v_interest, l.currency, v_interest_base) end,
      'divides', case when l.currency = a.currency then r.divides else l.currency <> {{schema}}.main_currency() end,
      'base', v_interest_base, 'contact', l.contact_id), 'debit', v_interest)
    || jsonb_build_object('account', a.id, 'currency', a.currency, 'credit', v_paid, 'rate', r.rate, 'divides', r.divides, 'base', v_base)
    || {{schema}}.pay_side('{"key": "exchange"}', 'debit', v_base - v_interest_base - v_worth),
    e.memo, 'normal', 'booking', e.happened_at, null, null, e.device_id, e.created_by);

  v_settled := v_amount + s.paid_part + s.paid_interest >= s.part_minor + s.interest_minor or v_part = v_left;
  update {{schema}}.loan_steps set paid_part = paid_part + v_part, paid_interest = paid_interest + v_interest,
    state = case when v_settled then 'paid' else 'waiting' end where id = s.id;
  update {{schema}}.loans set back_minor = back_minor + v_part, back_base = back_base + v_worth, revision = revision + 1,
    state = case when v_part = v_left then 'done' else 'running' end, ended_on = case when v_part = v_left then v_day end
  where id = l.id;
  insert into {{schema}}.loan_payments (id, loan_id, paid_on, part_minor, interest_minor, part_base, left_minor, before, revision)
  values (p_id, l.id, v_day, v_part, v_interest, v_worth, v_left - v_part, v_before, l.revision + 1);

  if v_part = v_left then
    update {{schema}}.loan_steps set state = 'dropped' where loan_id = l.id and state = 'waiting';
  elsif v_settled then
    -- The rest of the plan has to be the rest of the loan.
    select count(*), coalesce(sum(part_minor), 0) into v_wait, v_plan from {{schema}}.loan_steps where loan_id = l.id and state = 'waiting';
    if v_plan <> v_left - v_part then
      perform {{schema}}.plan_loan(l.id, case when v_plan < v_left - v_part or v_amount + s.paid_part + s.paid_interest <= s.part_minor + s.interest_minor then 'same'
        else coalesce(p ->> 'after', 'shorter') end, greatest(v_wait, 1));
    end if;
  end if;
  return p_id;
end;
$$;

-- A payment, or the money of a loan, is cancelled in the money list: the loan is open again.
create function {{schema}}.loan_money_cancelled()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.loans;
  y {{schema}}.loan_payments;
  v_wait int;
begin
  if new.for_kind = 'loan' then
    select * into l from {{schema}}.loans where id = new.id for update;
    if l.back_minor > 0 or l.state = 'waived' or exists (select 1 from {{schema}}.loan_payments where loan_id = l.id and status = 'posted') then
      raise exception 'Some of this loan was paid back already. Cancel those payments first.' using errcode = '23514', detail = 'paid';
    end if;
    update {{schema}}.loan_steps set state = 'dropped' where loan_id = l.id and state = 'waiting';
    update {{schema}}.loans set state = 'void', ended_on = {{schema}}.business_today(), reason = left(new.void_reason, 500), revision = revision + 1 where id = l.id;
    return null;
  end if;
  select * into y from {{schema}}.loan_payments where id = new.id for update;
  select * into l from {{schema}}.loans where id = y.loan_id for update;
  if l.state = 'waived' then
    raise exception 'The lender let you off the rest of this loan. Undo that first.' using errcode = '23514', detail = 'waived';
  end if;
  select count(*) into v_wait from {{schema}}.loan_steps where loan_id = l.id and state = 'waiting';
  update {{schema}}.loan_payments set status = 'void' where id = y.id;
  update {{schema}}.loans set back_minor = back_minor - y.part_minor, back_base = back_base - y.part_base, revision = revision + 1,
    state = 'running', ended_on = null where id = l.id;
  if y.revision = l.revision then
    -- Nothing happened since: the plan is again what it was.
    update {{schema}}.loan_steps set state = 'dropped' where loan_id = l.id and (state = 'waiting' or (state = 'paid' and n >= (y.before -> 'steps' -> 0 ->> 'n')::int));
    insert into {{schema}}.loan_steps (loan_id, n, due_on, part_minor, interest_minor, paid_part, paid_interest)
    select l.id, (x ->> 'n')::int, (x ->> 'due')::date, (x ->> 'part')::bigint, (x ->> 'interest')::bigint, (x ->> 'paid_part')::bigint, (x ->> 'paid_interest')::bigint
    from jsonb_array_elements(y.before -> 'steps') x;
    update {{schema}}.loans set each_minor = (y.before ->> 'each')::bigint where id = l.id;
  else
    -- What was paid later stays. One payment more shares what is open again.
    perform {{schema}}.plan_loan(l.id, 'smaller', v_wait + 1);
  end if;
  return null;
end;
$$;
create trigger loan_money_cancelled after update of status on {{schema}}.money_entries
  for each row when (new.status = 'void' and old.status <> 'void' and new.for_kind in ('loan', 'loan_payment')) execute function {{schema}}.loan_money_cancelled();

-- The lender changed something, or it was typed wrong: a new plan for what is left. `p`: {name, contact, note, percent, way, every,
-- payments, first_on, each, revision}. `payments`: how many there still are; `first_on`: the day of the next one.
create function {{schema}}.change_loan(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.loans;
  v_payments int := (p ->> 'payments')::int;
  v_percent numeric := (p ->> 'percent')::numeric;
  v_each bigint := (p ->> 'each')::bigint;
  v_n int;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.require_feature('loans');
  select * into l from {{schema}}.loans where id = p_id for update;
  if not found then
    raise exception 'Loan not found' using errcode = 'P0002';
  end if;
  if l.state <> 'running' then
    raise exception 'Nothing is open on this loan any more.' using errcode = '23514', detail = 'ended';
  end if;
  if l.revision <> coalesce((p ->> 'revision')::int, l.revision) then
    raise exception 'Somebody changed this in the meantime. Open the page again.' using errcode = '40001';
  end if;
  if length(trim(coalesce(p ->> 'name', ''))) = 0 then
    raise exception 'Enter a name' using errcode = '23514', detail = 'name';
  end if;
  if v_percent is null or v_percent not between 0 and 1000 then
    raise exception 'Enter the interest for a year' using errcode = '23514', detail = 'percent';
  end if;
  if v_payments is null or v_payments not between 1 and 600 then
    raise exception 'Enter how many payments there are' using errcode = '23514', detail = 'payments';
  end if;
  if (p ->> 'first_on')::date is null then
    raise exception 'Enter the date' using errcode = '23514', detail = 'first_on';
  end if;
  select coalesce(max(n) + 1, 1) into v_n from {{schema}}.loan_steps where loan_id = p_id and state = 'paid';
  update {{schema}}.loans set name = trim(p ->> 'name'), contact_id = (p ->> 'contact')::uuid, note = nullif(trim(coalesce(p ->> 'note', '')), ''),
    percent = v_percent, way = p ->> 'way', every = p ->> 'every', payments = v_n - 1 + v_payments, first_on = (p ->> 'first_on')::date,
    first_n = v_n, each_minor = coalesce(v_each, 0), revision = revision + 1
  where id = p_id;
  perform {{schema}}.plan_loan(p_id, 'same', v_payments);
end;
$$;

-- The lender does not want the rest back. It is income.
create function {{schema}}.waive_loan(p_id uuid, p_day date, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.loans;
begin
  perform {{schema}}.require_office();
  if p_day is null or p_day > {{schema}}.business_today() then
    raise exception 'Choose the day' using errcode = '23514', detail = 'day';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  perform {{schema}}.hold_month(p_day);
  select * into l from {{schema}}.loans where id = p_id for update;
  if not found then
    raise exception 'Loan not found' using errcode = 'P0002';
  end if;
  if l.state <> 'running' then
    raise exception 'Nothing is open on this loan any more.' using errcode = '23514', detail = 'ended';
  end if;
  if p_day < l.got_on then
    raise exception 'This is before the day of the loan.' using errcode = '23514', detail = 'day';
  end if;
  perform {{schema}}.book(p_day, 'loan', p_id, jsonb_build_array(
    jsonb_build_object('key', 'loans', 'currency', l.currency, 'debit', l.amount_minor - l.back_minor, 'rate', l.rate, 'divides', l.rate_divides,
      'base', l.base_minor - l.back_base, 'contact', l.contact_id, 'document', p_id),
    jsonb_build_object('key', 'other_income', 'credit', l.base_minor - l.back_base, 'contact', l.contact_id)),
    left('Rest of a loan that does not have to be paid back: ' || l.name, 500), 'normal', 'waived:' || l.revision);
  update {{schema}}.loans set state = 'waived', ended_on = p_day, reason = left(trim(p_reason), 500), revision = revision + 1 where id = p_id;
end;
$$;

-- Takes the last step of a loan back that is not a payment: the rest is open again, or a loan that was a mistake is gone.
create function {{schema}}.undo_loan(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.loans;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  -- The money first, in the order cancel_money() holds things.
  if exists (select 1 from {{schema}}.loans where id = p_id and state = 'running' and got = 'money') then
    perform {{schema}}.cancel_money(p_id, p_reason);
    return;
  end if;
  select * into l from {{schema}}.loans where id = p_id for update;
  if not found then
    raise exception 'Loan not found' using errcode = 'P0002';
  end if;
  if l.state = 'waived' then
    select j.id into v_entry from {{schema}}.journal_entries j where j.source_kind = 'loan' and j.source_id = p_id and j.purpose = 'waived:' || (l.revision - 1);
    perform {{schema}}.book_reversal(v_entry, trim(p_reason));
    update {{schema}}.loans set state = 'running', ended_on = null, reason = null, revision = revision + 1 where id = p_id;
    return;
  end if;
  if l.state <> 'running' then
    raise exception 'Nothing is open on this loan any more.' using errcode = '23514', detail = 'ended';
  end if;
  if exists (select 1 from {{schema}}.loan_payments where loan_id = p_id and status = 'posted') then
    raise exception 'Some of this loan was paid back already. Cancel those payments first.' using errcode = '23514', detail = 'paid';
  end if;
  select j.id into v_entry from {{schema}}.journal_entries j where j.source_kind = 'loan' and j.source_id = p_id and j.purpose = 'start';
  perform {{schema}}.book_reversal(v_entry, trim(p_reason));
  update {{schema}}.loan_steps set state = 'dropped' where loan_id = p_id and state = 'waiting';
  update {{schema}}.loans set state = 'void', ended_on = {{schema}}.business_today(), reason = left(trim(p_reason), 500), revision = revision + 1 where id = p_id;
end;
$$;

create view {{schema}}.loan_list with (security_invoker = true) as
select l.id, l.name, l.contact_id, c.name as contact_name, l.currency, l.amount_minor, l.back_minor, l.amount_minor - l.back_minor as left_minor,
  l.base_minor - l.back_base as left_base, l.got_on, l.got, l.percent, l.way, l.every, l.payments, l.first_on, l.each_minor, l.note, l.state, l.ended_on,
  l.reason, l.revision, l.created_name, l.created_at, s.waiting, s.next_on, s.next_minor, s.last_on, s.interest_left,
  coalesce(y.interest, 0)::bigint as interest_paid, coalesce(y.n, 0)::int as paid_count
from {{schema}}.loans l
left join {{schema}}.counterparties c on c.id = l.contact_id
left join lateral (select count(*)::int as waiting, min(x.due_on) as next_on, max(x.due_on) as last_on, sum(x.interest_minor)::bigint as interest_left,
    (array_agg(x.part_minor + x.interest_minor - x.paid_part - x.paid_interest order by x.n))[1] as next_minor
  from {{schema}}.loan_steps x where x.loan_id = l.id and x.state = 'waiting' and l.state = 'running') s on true
left join lateral (select sum(x.interest_minor) as interest, count(*) as n from {{schema}}.loan_payments x where x.loan_id = l.id and x.status = 'posted') y on true;

-- What was owed on one day, for the report: every loan, and what stands on "Loans" without one (FIN-109).
create function {{schema}}.loans_on(p_date date)
returns table (id uuid, name text, contact text, currency text, got_on date, amount bigint, back bigint, interest bigint, left_minor bigint, left_base bigint)
language sql stable security definer set search_path = '' as $$
  select x.* from (
    select l.id, l.name, c.name as contact, l.currency, l.got_on, l.amount_minor as amount,
      coalesce((select sum(y.part_minor) from {{schema}}.loan_payments y join {{schema}}.money_entries m on m.id = y.id
        where y.loan_id = l.id and y.status = 'posted' and y.paid_on <= p_date), 0)::bigint as back,
      coalesce((select sum(y.interest_minor) from {{schema}}.loan_payments y where y.loan_id = l.id and y.status = 'posted' and y.paid_on <= p_date), 0)::bigint as interest,
      b.minor as left_minor, b.base as left_base
    from {{schema}}.loans l left join {{schema}}.counterparties c on c.id = l.contact_id
    cross join lateral (select coalesce(sum(j.credit_minor - j.debit_minor), 0)::bigint as minor, coalesce(sum(j.base_credit_minor - j.base_debit_minor), 0)::bigint as base
      from {{schema}}.journal_lines j where j.document_id = l.id and j.account_id = {{schema}}.account_for('loans') and j.entry_date <= p_date) b
    where l.got_on <= p_date and (b.minor <> 0 or b.base <> 0)
    union all
    select null, null, null, o.currency, null, null, null, null, o.minor, o.base from {{schema}}.loans_open(p_date) o
  ) x
  where (select {{schema}}.can_read_books())
  order by x.id is null, x.got_on, lower(x.name), x.id;
$$;

-- A payment above the limit for large expenses waits for a second person too (FIN-52).
alter table {{schema}}.expense_requests drop constraint expense_requests_kind_check;
alter table {{schema}}.expense_requests add constraint expense_requests_kind_check check (kind in ('money', 'supplier', 'loan', 'refund', 'loan_payment'));
create or replace function {{schema}}.same_expense(e {{schema}}.money_entries)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(sum({{schema}}.expense_worth(o)), 0)::bigint from {{schema}}.money_entries o
  where o.id <> e.id and o.status = 'posted' and o.kind = 'out' and o.for_kind in ('direct', 'supplier_payment', 'staff_loan', 'refund', 'loan_payment')
    and (o.entry_date = e.entry_date or {{schema}}.business_day(o.created_at) = {{schema}}.business_day(e.created_at))
    and (o.contact_id = e.contact_id or (o.created_by = e.created_by and exists (
      select 1 from {{schema}}.money_entry_parts x join {{schema}}.money_entry_parts y on y.account_id = x.account_id
      where x.entry_id = o.id and y.entry_id = e.id)))
    and not exists (select 1 from {{schema}}.expense_requests q where q.id = o.id and q.state = 'approved')
    and not exists (select 1 from {{schema}}.payment_run_items i where i.id = o.id);
$$;

create or replace function {{schema}}.large_expense()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limit bigint;
  v_who uuid := (select auth.uid());
  v_made_by uuid;
  v_worth bigint;
  e {{schema}}.money_entries;
begin
  select expense_limit_minor into v_limit from {{schema}}.business;
  if v_limit is null or v_who is null or not {{schema}}.feature_on('approvals') then
    return null;
  end if;
  for e in
    select m.* from {{schema}}.money_entries m where m.id in (select p.entry_id from new_parts p)
      and m.kind = 'out' and m.for_kind in ('direct', 'supplier_payment', 'staff_loan', 'refund', 'loan_payment')
  loop
    continue when current_setting('corex.agreed', true) = e.id::text;
    perform {{schema}}.hold_expenses();
    v_worth := {{schema}}.expense_worth(e);
    continue when v_worth <= v_limit and v_worth + {{schema}}.same_expense(e) <= v_limit;
    -- Work of a device that waited for a person: booking it is agreeing to it.
    select d.made_by into v_made_by from {{schema}}.device_entries d where d.id = e.id and d.state = 'waiting' and d.kind = 'money';
    if found and {{schema}}.may_approve() and (v_made_by <> v_who or (select one_person from {{schema}}.business)) then
      insert into {{schema}}.expense_requests (id, kind, payload, entry_date, account_id, contact_id, currency, amount_minor,
        base_minor, limit_minor, memo, state, asked_by, asked_name, asked_at, decided_by, decided_name, decided_at, decided_alone)
      select e.id, 'money', d.payload, e.entry_date, e.account_id, e.contact_id, e.currency, e.amount_minor, e.base_minor, v_limit,
        e.memo, 'approved', d.made_by, d.made_name, d.happened_at, v_who, {{schema}}.my_name(), {{schema}}.clock(), d.made_by = v_who
      from {{schema}}.device_entries d where d.id = e.id;
      continue;
    end if;
    raise exception 'This is above the amount one person may spend alone. Somebody else has to agree.'
      using errcode = '23514', detail = 'needs_approval';
  end loop;
  return null;
end;
$$;

create or replace function {{schema}}.do_spend(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  case p ->> 'what'
    when 'money' then
      if p ->> 'replaces' is not null then
        perform {{schema}}.correct_money((p ->> 'replaces')::uuid, p ->> 'reason', p || jsonb_build_object('id', p_id));
      else
        perform {{schema}}.record_money(p_id, 'out', (p ->> 'date')::date, (p ->> 'account')::uuid, (p ->> 'amount')::bigint,
          p -> 'parts', (p ->> 'contact')::uuid, p ->> 'memo', p ->> 'reference', (p ->> 'rate')::numeric,
          coalesce((p ->> 'divides')::boolean, false),
          array(select f::uuid from jsonb_array_elements_text(coalesce(nullif(p -> 'files', 'null'), '[]')) f));
      end if;
    when 'supplier' then
      perform {{schema}}.pay_supplier_less_tax(p_id, p);
    when 'loan' then
      perform {{schema}}.give_staff_loan(p_id, p - 'what');
    when 'loan_payment' then
      perform {{schema}}.pay_loan(p_id, p - 'what');
    when 'refund' then
      perform {{schema}}.refund_customer(p_id, (p ->> 'credit')::uuid, (p ->> 'amount')::bigint, p ->> 'method', (p ->> 'account')::uuid,
        (p ->> 'date')::date, p ->> 'reference', (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false));
    else
      raise exception 'This kind of work is not known.' using errcode = '23514';
  end case;
end;
$$;

-- The forecast, the signs, the closing page and the history --------------------------------------------------------

alter function {{schema}}.expected_money(date) rename to expected_money_before;
create function {{schema}}.expected_money(p_to date)
returns table (day date, due date, kind text, source_id uuid, name text, amount bigint, counted boolean)
language sql stable security definer set search_path = '' as $$
  select * from {{schema}}.expected_money_before(p_to)
  union all
  -- What is late has to be paid now.
  select greatest(s.due_on, {{schema}}.business_today()), s.due_on, 'loan', l.id, l.name,
    -{{schema}}.worth_today(s.part_minor + s.interest_minor - s.paid_part - s.paid_interest, l.currency,
      {{schema}}.part_value(l.base_minor - l.back_base, s.part_minor - least(s.paid_part, s.part_minor), l.amount_minor - l.back_minor)), true
  from {{schema}}.loans l join {{schema}}.loan_steps s on s.loan_id = l.id and s.state = 'waiting'
  where l.state = 'running' and s.due_on <= greatest(p_to, {{schema}}.business_today());
$$;

create function {{schema}}.loans_waiting()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('late', count(*) filter (where s.due_on < t.today), 'soon', count(*) filter (where s.due_on between t.today and t.today + 7),
    'late_base', coalesce(sum(s.worth) filter (where s.due_on < t.today), 0), 'soon_base', coalesce(sum(s.worth) filter (where s.due_on between t.today and t.today + 7), 0))
  from (select x.due_on, round((x.part_minor + x.interest_minor - x.paid_part - x.paid_interest)::numeric
      * (l.base_minor - l.back_base) / greatest(l.amount_minor - l.back_minor, 1)) as worth
    from {{schema}}.loans l join {{schema}}.loan_steps x on x.loan_id = l.id and x.state = 'waiting' where l.state = 'running') s
  cross join (select {{schema}}.business_today() as today) t;
$$;
alter function {{schema}}.waiting_work() rename to waiting_work_before_loans;
create function {{schema}}.waiting_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select {{schema}}.waiting_work_before_loans() || jsonb_build_object('loans', {{schema}}.loans_waiting());
$$;

-- Good to know before closing: a loan payment nobody wrote down, and something that was bought to keep and is not on the list.
alter function {{schema}}.closing_check(date) rename to closing_check_before_loans;
create function {{schema}}.closing_check(p_month date)
returns table (what text, id uuid, name text, state text, about jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  return query select * from {{schema}}.closing_check_before_loans(p_month);
  return query
    select 'loans', null::uuid, null::text, 'info', jsonb_build_object('count', d.n)
    from (select count(*) as n from {{schema}}.loans l join {{schema}}.loan_steps s on s.loan_id = l.id and s.state = 'waiting'
      where l.state = 'running' and s.due_on <= v_last) d where d.n > 0;
  if {{schema}}.feature_on('things') and exists (select 1 from {{schema}}.things) then
    return query
      select 'things', null::uuid, null::text, 'info', jsonb_build_object('count', d.n)
      from (select count(*) as n from {{schema}}.kept_things() k where k.minor > k.listed and k.day <= v_last) d where d.n > 0;
  end if;
end;
$$;

alter function {{schema}}.set_feature(text, boolean) rename to set_feature_before;
create function {{schema}}.set_feature(p_id text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  if not p_on and p_id = 'things' and exists (select 1 from {{schema}}.things t join {{schema}}.thing_steps s on s.thing_id = t.id and s.state = 'waiting'
      where t.state = 'running') then
    raise exception 'Something you own still loses value every month. Take it off the list first.' using errcode = '23514';
  end if;
  if not p_on and p_id = 'loans' and exists (select 1 from {{schema}}.loans where state = 'running') then
    raise exception 'A loan is not paid back yet.' using errcode = '23514';
  end if;
  perform {{schema}}.set_feature_before(p_id, p_on);
end;
$$;

alter function {{schema}}.history_area(text, text) rename to history_area_before_loans;
create function {{schema}}.history_area(p_table text, p_action text)
returns text language sql immutable set search_path = '' as $$
  select case when p_table in ('things', 'loans') and p_action not in ('login', 'view') then 'kept'
    else {{schema}}.history_area_before_loans(p_table, p_action) end;
$$;

-- Access ----------------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['things', 'thing_steps', 'loans', 'loan_steps', 'loan_payments'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  -- Steps and payments follow from what is done with them.
  perform {{schema}}.enable_audit('{{schema}}.things');
  perform {{schema}}.enable_audit('{{schema}}.loans');
  foreach t in array array['thing_list', 'loan_list'] loop
    execute format('revoke all on {{schema}}.%I from anon, authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  foreach f in array array['chart_template_before_things(text)', 'expected_money_before(date)', 'closing_check_before_loans(date)', 'set_feature_before(text, boolean)'] loop
    execute 'revoke execute on function {{schema}}.' || f || ' from public, anon, authenticated, service_role';
  end loop;
  foreach f in array array['things_to_list()', 'run_months()', 'list_thing(uuid, jsonb)', 'change_thing(uuid, jsonb)', 'end_thing(uuid, jsonb)',
    'undo_thing(uuid, text)', 'things_on(date)', 'loans_open(date)', 'try_loan(text, bigint, numeric, text, int, date, bigint)', 'add_loan(uuid, jsonb)',
    'change_loan(uuid, jsonb)', 'waive_loan(uuid, date, text)', 'undo_loan(uuid, text)', 'loans_on(date)', 'loans_waiting()',
    'waiting_work()', 'closing_check(date)', 'set_feature(text, boolean)', 'history_area(text, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
