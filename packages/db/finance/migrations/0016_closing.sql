-- Corex Finance, closing a month and a year (docs/finance-plan.md, block F10). FIN-32 to FIN-37 and FIN-85.
-- hold_month() of 0002 already keeps every entry out of a closed month, also one of the server. Here a month
-- is closed after a checklist, its figures are kept as they were, and only the Owner opens it again. It also
-- has entries written by hand, and those of the outside accountant at the end of a year.

-- What is kept ------------------------------------------------------------------------------------------

-- The figures of a month as they were when it closed. A month that was opened again, or that a year-end entry
-- changed, gets one more; the ones before stay (FIN-35, FIN-85).
create table {{schema}}.month_reports (
  id uuid primary key default gen_random_uuid(),
  month date not null references {{schema}}.months (month),
  version int not null check (version > 0),
  -- closed: by a person. by_itself: the days it was open again were over. year_end: an entry for the year
  -- before changed what this month began or ended with.
  cause text not null check (cause in ('closed', 'by_itself', 'year_end')),
  -- Every account with its name of that day: what it moved in the month, and its balance on the last day.
  -- Debit is positive. Income and costs count from the first day of the business year.
  figures jsonb not null,
  -- The fingerprint of every entry of the month, and how many there were.
  print text not null,
  entries int not null,
  -- What was not done when it closed, and why that was accepted: {what, id, name, about, reason}.
  exceptions jsonb not null default '[]' check (jsonb_typeof(exceptions) = 'array'),
  entry_id uuid references {{schema}}.journal_entries (id),
  made_by uuid default auth.uid(),
  made_name text not null default '',
  made_at timestamptz not null default {{schema}}.clock(),
  unique (month, version),
  check ((cause = 'year_end') = (entry_id is not null))
);

-- Somebody of the office asks the Owner to open a month again.
create table {{schema}}.month_requests (
  id uuid primary key,
  month date not null references {{schema}}.months (month),
  reason text not null check (length(trim(reason)) between 1 and 500),
  state text not null default 'waiting' check (state in ('waiting', 'opened', 'declined')),
  asked_by uuid default auth.uid(),
  asked_name text not null default '',
  asked_at timestamptz not null default now(),
  answer text check (length(answer) <= 500),
  answered_by uuid,
  answered_name text,
  answered_at timestamptz,
  check ((state = 'waiting') = (answered_at is null))
);
create unique index month_requests_waiting_idx on {{schema}}.month_requests (month) where state = 'waiting';

-- Every time a closed month was opened again. `report_id` is the report before.
create table {{schema}}.month_openings (
  id uuid primary key default gen_random_uuid(),
  month date not null references {{schema}}.months (month),
  report_id uuid not null references {{schema}}.month_reports (id),
  request_id uuid references {{schema}}.month_requests (id),
  reason text not null check (length(trim(reason)) between 1 and 500),
  opened_by uuid not null default auth.uid(),
  opened_name text not null default '',
  opened_at timestamptz not null default clock_timestamp(),
  open_until timestamptz not null
);
create index month_openings_month_idx on {{schema}}.month_openings (month, opened_at);

create trigger month_reports_fixed before update or delete on {{schema}}.month_reports
  for each row execute function {{schema}}.never_change();
create trigger month_reports_kept before truncate on {{schema}}.month_reports
  for each statement execute function {{schema}}.never_change();
create trigger month_openings_fixed before update or delete on {{schema}}.month_openings
  for each row execute function {{schema}}.never_change();
create trigger month_openings_kept before truncate on {{schema}}.month_openings
  for each statement execute function {{schema}}.never_change();

-- The nightly check found other entries in a closed month than the ones that were there when it closed.
alter table {{schema}}.months add column changed_at timestamptz;

-- FIN-36: a closed year stays closed, whoever asks.
create function {{schema}}.year_stays_closed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'business_years' then
    if old.state = 'closed' and new is distinct from old then
      raise exception 'A closed year is never opened again.' using errcode = '23514', detail = 'year_closed';
    end if;
  elsif old.state = 'closed' and new.state <> 'closed'
    and exists (select 1 from {{schema}}.business_years y where y.id = old.year_id and y.state = 'closed') then
    raise exception 'A closed year is never opened again.' using errcode = '23514', detail = 'year_closed';
  end if;
  return new;
end;
$$;
create trigger business_years_stay_closed before update on {{schema}}.business_years
  for each row execute function {{schema}}.year_stays_closed();
create trigger months_stay_closed before update on {{schema}}.months
  for each row execute function {{schema}}.year_stays_closed();

-- The password, once more -------------------------------------------------------------------------------

-- The server of the app checks a password with the sign-in service and writes the result down here. It gives
-- a key for one action on one thing, for two minutes and one time. The key is kept as a hash only.
create table {{schema}}.password_checks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  action text not null check (action in ('open_month', 'close_year')),
  what text not null check (length(what) between 1 and 60),
  state text not null default 'asked' check (state in ('asked', 'right', 'used')),
  key_hash text unique check (length(key_hash) = 64),
  asked_at timestamptz not null default clock_timestamp(),
  right_at timestamptz,
  check ((state = 'asked') = (key_hash is null))
);
create index password_checks_user_idx on {{schema}}.password_checks (user_id, asked_at);

-- For the server alone. Called before the password is tried: five wrong ones, and it waits 15 minutes.
create function {{schema}}.ask_password(p_user_id uuid, p_action text, p_what text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  perform pg_advisory_xact_lock(hashtext('{{schema}}.password:' || p_user_id));
  if (select count(*) from {{schema}}.password_checks c where c.user_id = p_user_id and c.state = 'asked'
    and c.asked_at > clock_timestamp() - interval '15 minutes'
    and c.asked_at > coalesce((select max(x.right_at) from {{schema}}.password_checks x where x.user_id = p_user_id),
      '-infinity')) >= 5 then
    raise exception 'Too many wrong passwords. Wait 15 minutes and try again.' using errcode = '23514', detail = 'too_many';
  end if;
  insert into {{schema}}.password_checks (user_id, action, what) values (p_user_id, p_action, p_what) returning id into v;
  return v;
end;
$$;
create function {{schema}}.password_was_right(p_id uuid, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if length(coalesce(p_key, '')) < 32 then
    raise exception 'The key is too short' using errcode = '23514';
  end if;
  update {{schema}}.password_checks set state = 'right', key_hash = {{schema}}.secret_hash(p_key), right_at = clock_timestamp()
  where id = p_id and state = 'asked' and asked_at > clock_timestamp() - interval '2 minutes';
  if not found then
    raise exception 'Enter your password again' using errcode = '42501', detail = 'password';
  end if;
end;
$$;
-- Internal: uses the key up, in the same step as the action itself.
create function {{schema}}.use_password(p_key text, p_action text, p_what text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update {{schema}}.password_checks set state = 'used'
  where key_hash = {{schema}}.secret_hash(coalesce(p_key, '')) and user_id = (select auth.uid()) and state = 'right'
    and action = p_action and what = p_what and right_at > clock_timestamp() - interval '2 minutes';
  if not found then
    raise exception 'Enter your password again' using errcode = '42501', detail = 'password';
  end if;
end;
$$;

-- Internal: the Owner in person. Not an Admin, and not the server without anybody signed in.
create function {{schema}}.require_owner()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not {{schema}}.has_role(array['owner']) then
    raise exception 'Only the Owner can do this.' using errcode = '42501';
  end if;
end;
$$;

-- The figures of a month --------------------------------------------------------------------------------

-- Internal: one text for every entry of a month. One cent, one day or one account changed gives another one.
create function {{schema}}.month_print(p_month date)
returns text language sql stable security definer set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(string_agg(x.line, E'\n' order by x.entry_no, x.part, x.line_no, x.source), ''), 'UTF8')), 'hex')
  from (
    select e.entry_no, 1 as part, l.line_no, '' as source,
      concat_ws('|', e.entry_no, e.entry_date, e.kind, e.source_kind, e.source_id, e.created_by, l.line_no, l.account_id, l.currency,
        l.debit_minor, l.credit_minor, l.base_debit_minor, l.base_credit_minor, l.contact_id, l.document_id, l.only_billed) as line
    from {{schema}}.journal_entries e join {{schema}}.journal_lines l on l.entry_id = e.id
    where e.entry_date >= p_month and e.entry_date < p_month + interval '1 month'
    union all
    select e.entry_no, 2, p.line_no, p.source_line_id::text,
      concat_ws('|', e.entry_no, p.line_no, p.source_line_id, p.account_id, p.base_debit_minor, p.base_credit_minor)
    from {{schema}}.journal_entries e join {{schema}}.paid_lines p on p.entry_id = e.id
    where e.entry_date >= p_month and e.entry_date < p_month + interval '1 month'
  ) x;
$$;

-- Internal: every account of a month, and what the month comes to.
create function {{schema}}.month_figures(p_month date)
returns jsonb language sql stable security definer set search_path = '' as $$
  with days as (select (p_month + interval '1 month')::date - 1 as last),
  moved as (
    select l.account_id, sum(l.base_debit_minor - l.base_credit_minor)::bigint as amount
    from {{schema}}.journal_lines l, days d where l.entry_date between p_month and d.last group by l.account_id
  ),
  figures as (
    select c.*, coalesce(m.amount, 0) as moved, coalesce(b.balance, 0) as balance
    from {{schema}}.chart_accounts c
    left join moved m on m.account_id = c.id
    left join (select x.* from days d, {{schema}}.balances_on(d.last) x) b on b.account_id = c.id
    where coalesce(m.amount, 0) <> 0 or coalesce(b.balance, 0) <> 0
  )
  select jsonb_build_object(
    'currency', {{schema}}.main_currency(),
    'earned', coalesce(-sum(f.moved) filter (where f.type = 'income'), 0),
    'spent', coalesce(sum(f.moved) filter (where f.type = 'cost'), 0),
    'assets', coalesce(sum(f.balance) filter (where f.type = 'asset'), 0),
    'customers', coalesce(sum(f.balance) filter (where f.key = 'customers'), 0),
    'suppliers', coalesce(-sum(f.balance) filter (where f.key = 'suppliers'), 0),
    'accounts', coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'code', f.code, 'name', f.name, 'type', f.type,
      'section', f.section, 'moved', f.moved, 'balance', f.balance) order by f.code), '[]'))
  from figures f;
$$;

-- Internal: keeps the figures of a month as they are now.
create function {{schema}}.keep_month(p_month date, p_cause text, p_exceptions jsonb default '[]', p_entry_id uuid default null)
returns uuid language sql security definer set search_path = '' as $$
  insert into {{schema}}.month_reports (month, version, cause, figures, print, entries, exceptions, entry_id, made_by, made_name)
  select p_month, coalesce((select max(r.version) from {{schema}}.month_reports r where r.month = p_month), 0) + 1, p_cause,
    {{schema}}.month_figures(p_month), {{schema}}.month_print(p_month),
    (select count(*) from {{schema}}.journal_entries e where e.entry_date >= p_month and e.entry_date < p_month + interval '1 month'),
    p_exceptions, p_entry_id,
    case when p_cause <> 'by_itself' then (select auth.uid()) end,
    case when p_cause <> 'by_itself' then {{schema}}.my_name() else '' end
  returning id;
$$;

-- For the page before closing: the same figures, and the last entry they are made of. The closing gets that
-- number back and refuses when something was entered in the meantime.
create function {{schema}}.month_now(p_month date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  return {{schema}}.month_figures(date_trunc('month', p_month)::date) - 'accounts'
    || jsonb_build_object('seen', {{schema}}.last_entry_up_to((date_trunc('month', p_month) + interval '1 month')::date - 1));
end;
$$;
create function {{schema}}.last_entry_up_to(p_day date)
returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(max(e.entry_no), 0) from {{schema}}.journal_entries e where e.entry_date <= p_day;
$$;

-- The checklist (FIN-33) --------------------------------------------------------------------------------

-- One row for each thing to look at, and one for each bank, cash box and device. done: in order. open: an
-- exception needs a reason. must: there is no exception. info: good to know.
create function {{schema}}.closing_check(p_month date)
returns table (what text, id uuid, name text, state text, about jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_last date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  v_next timestamptz := (v_last + 1)::timestamp at time zone coalesce((select s.timezone from {{schema}}.settings s), 'Africa/Monrovia');
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  -- Bank and mobile money: the finished report reaches the last day.
  return query
    select 'bank', a.id, a.name,
      case when u.up_to >= v_last then 'done' else 'open' end,
      jsonb_build_object('up_to', u.up_to, 'lines',
        (select count(*) from {{schema}}.bank_open_lines(a.id, v_last) o where o.state = 'open'))
    from {{schema}}.accounts a
    cross join lateral (select {{schema}}.matched_up_to(a.id) as up_to) u
    where a.type in ('bank', 'mobile_money')
      -- One that is new, or that is closed and was matched to its end, has nothing to match.
      and exists (select 1 from {{schema}}.journal_lines l where l.account_id = a.id and l.entry_date <= v_last
        and (a.active or l.entry_date > coalesce(u.up_to, '-infinity'::date)))
    order by a.name, a.id;
  -- Cash: counted, and nothing came or went between that day and the end of the month. An entry with an
  -- earlier day that came after the counting makes it wrong too.
  return query
    select 'cash', a.id, a.name,
      case when c.day is not null and x.after = 0 then 'done' else 'open' end,
      jsonb_build_object('counted', c.day, 'after', x.after)
    from {{schema}}.accounts a
    left join lateral (select k.id, k.day, k.last_entry_no from {{schema}}.cash_counts k where k.account_id = a.id
      order by k.day desc, k.counted_at desc limit 1) c on true
    cross join lateral (
      select count(distinct l.entry_id) as after from {{schema}}.journal_lines l
      join {{schema}}.journal_entries e on e.id = l.entry_id
      where l.account_id = a.id and l.debit_minor + l.credit_minor > 0
        and l.entry_date <= v_last and (c.day is null or l.entry_date > c.day or e.entry_no > c.last_entry_no)
    ) x
    where a.type = 'cash'
      and exists (select 1 from {{schema}}.journal_lines l where l.account_id = a.id and l.entry_date <= v_last)
      and (a.active or x.after > 0)
    order by a.name, a.id;
  -- Drafts of this month or earlier.
  return query
    select 'invoices', null::uuid, null::text, case when d.n > 0 then 'open' else 'done' end, jsonb_build_object('count', d.n)
    from (select count(*) as n from {{schema}}.sales_invoices i
      where i.status = 'draft' and coalesce(i.issue_date, {{schema}}.business_day(i.created_at)) <= v_last) d;
  return query
    select 'bills', null::uuid, null::text, case when d.n > 0 then 'open' else 'done' end, jsonb_build_object('count', d.n)
    from (select count(*) as n from {{schema}}.bills i
      where i.status = 'draft' and coalesce(i.bill_date, {{schema}}.business_day(i.created_at)) <= v_last) d;
  return query
    select 'payroll', null::uuid, null::text, case when d.n > 0 then 'open' else 'done' end, jsonb_build_object('count', d.n)
    from (select count(*) as n from {{schema}}.payroll_runs r where r.status = 'draft' and r.period_month <= v_month) d;
  -- Days of other Corex systems.
  return query
    select 'days', null::uuid, null::text, case when d.n > 0 then 'open' else 'done' end, jsonb_build_object('count', d.n)
    from (select count(*) as n from {{schema}}.day_totals t where t.status = 'waiting' and t.day <= v_last) d
    where exists (select 1 from {{schema}}.day_shops);
  -- What a silent device still holds, nobody here can know: each one is named.
  return query
    select 'device', d.id, d.name, case when d.seen_at >= v_next then 'done' else 'open' end,
      jsonb_build_object('seen', d.seen_at)
    from {{schema}}.devices d where d.blocked_at is null and d.created_at < v_next order by d.name, d.id;
  return query
    select 'device_work', null::uuid, null::text, case when d.n > 0 then 'open' else 'done' end, jsonb_build_object('count', d.n)
    from (select count(*) as n from {{schema}}.device_entries e
      where e.state = 'waiting' and coalesce((e.payload ->> 'date')::date, {{schema}}.business_day(e.made_at)) <= v_last) d
    where exists (select 1 from {{schema}}.devices);
  -- Foreign money needs its value on the last day. That is one step, so there is no exception. An earlier month
  -- that closes with this one can go without it: the difference then stands in the later month.
  return query
    select 'values', null::uuid, null::text,
      case when v.months is null then 'done' when v.months ? v_month::text then 'must' else 'open' end,
      jsonb_build_object('months', coalesce(v.months, '[]'))
    from (select jsonb_agg(x.month order by x.month) as months from {{schema}}.months_to_value() x where x.month <= v_month) v
    where exists (select 1 from {{schema}}.currencies c where c.used and c.code <> {{schema}}.main_currency());
  -- The tax return of a period that ends in this month or earlier.
  return query
    select 'tax', null::uuid, null::text, case when p.to_date <= v_last then 'info' else 'done' end,
      jsonb_build_object('from', p.from_date, 'to', p.to_date)
    from {{schema}}.next_tax_period() p where p.to_date is not null;
end;
$$;

-- Closing -----------------------------------------------------------------------------------------------

-- Internal: a month that was opened again closes by itself when its time is over (FIN-34). hold_month() keeps
-- entries out from that very second; here the month gets its new report, the next time anybody looks.
create function {{schema}}.settle_months()
returns int language plpgsql security definer set search_path = '' as $$
declare
  m record;
  v_count int := 0;
begin
  for m in
    select x.month, x.open_until from {{schema}}.months x
    where x.state = 'open' and x.open_until <= clock_timestamp() order by x.month for update
  loop
    perform {{schema}}.keep_month(m.month, 'by_itself',
      (select coalesce(jsonb_agg(jsonb_build_object('what', c.what, 'id', c.id, 'name', c.name, 'about', c.about, 'reason', null)), '[]')
        from {{schema}}.closing_check(m.month) c where c.state in ('open', 'must')));
    update {{schema}}.months set state = 'closed', open_until = null, closed_at = m.open_until, closed_by = null
    where month = m.month;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- FIN-32 and FIN-33. Closes a month and every earlier one that is still open. `p_seen` is the number from
-- month_now(), `p_reasons` {"bank:<id>": "why", "invoices": "why"} has a reason for each exception.
create function {{schema}}.close_month(p_month date, p_seen bigint, p_reasons jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_last date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  v_first date := (select date_trunc('month', b.books_start)::date from {{schema}}.business b);
  v_exceptions jsonb := '[]';
  v_reason text;
  v_id uuid;
  c record;
  m record;
begin
  perform {{schema}}.require_office();
  if v_first is null or v_month is null or v_month < v_first then
    raise exception 'The books start later than this month.' using errcode = '23514';
  end if;
  if v_last >= {{schema}}.business_today() then
    raise exception 'The month is not over yet.' using errcode = '23514';
  end if;
  perform {{schema}}.ensure_month(g::date) from generate_series(v_first::timestamp, v_month, interval '1 month') g;
  -- Alone from here on: entries that are being saved are waited for, and later ones find the month closed.
  perform 1 from {{schema}}.months x where x.month <= v_month order by x.month for update;
  perform {{schema}}.settle_months();
  if (select x.state from {{schema}}.months x where x.month = v_month) = 'closed' then
    raise exception '% is closed already.', to_char(v_month, 'FMMonth YYYY') using errcode = '23514', detail = 'closed';
  end if;
  if p_seen is distinct from {{schema}}.last_entry_up_to(v_last) then
    raise exception 'Something was entered in the meantime. Look at the figures again.' using errcode = '23514', detail = 'changed';
  end if;
  for c in select * from {{schema}}.closing_check(v_month) x where x.state in ('open', 'must') loop
    if c.state = 'must' then
      raise exception 'Enter the exchange rates of the last day first.' using errcode = '23514', detail = c.what;
    end if;
    v_reason := trim(coalesce(p_reasons ->> (c.what || coalesce(':' || c.id, '')), ''));
    if length(v_reason) = 0 then
      raise exception 'Finish what is open, or write down why the month closes without it.' using errcode = '23514',
        detail = c.what || coalesce(':' || c.id, '');
    end if;
    v_exceptions := v_exceptions || jsonb_build_object('what', c.what, 'id', c.id, 'name', c.name, 'about', c.about,
      'reason', left(v_reason, 500));
  end loop;
  for m in select x.month from {{schema}}.months x where x.month <= v_month and x.state = 'open' order by x.month loop
    v_id := {{schema}}.keep_month(m.month, 'closed', case when m.month = v_month then v_exceptions else '[]' end);
    update {{schema}}.months set state = 'closed', open_until = null, closed_at = {{schema}}.clock(), closed_by = (select auth.uid())
    where month = m.month;
  end loop;
  return v_id;
end;
$$;

-- Opening it again (FIN-34) -----------------------------------------------------------------------------

-- Internal: the only month that can be opened again, or nothing.
create function {{schema}}.month_to_open()
returns date language sql stable security definer set search_path = '' as $$
  select m.month from {{schema}}.months m join {{schema}}.business_years y on y.id = m.year_id
  where m.state = 'closed' and y.state = 'open'
    and not exists (select 1 from {{schema}}.months x where x.month > m.month and (x.state = 'closed' or x.open_until is not null))
  order by m.month desc limit 1;
$$;

-- Somebody of the office asks the Owner.
create function {{schema}}.ask_to_open(p_id uuid, p_month date, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
begin
  perform {{schema}}.require_office();
  if exists (select 1 from {{schema}}.month_requests where id = p_id) then
    return;
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.months where month = v_month for share;
  if v_month is distinct from {{schema}}.month_to_open() then
    raise exception 'Only the latest closed month can be opened again. Book the correction in an open month.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.month_requests where month = v_month and state = 'waiting') then
    raise exception 'The Owner was asked already.' using errcode = '23505';
  end if;
  insert into {{schema}}.month_requests (id, month, reason, asked_name) values (p_id, v_month, trim(p_reason), {{schema}}.my_name());
end;
$$;

create function {{schema}}.decline_to_open(p_id uuid, p_answer text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_owner();
  update {{schema}}.month_requests set state = 'declined', answer = nullif(trim(coalesce(p_answer, '')), ''),
    answered_by = (select auth.uid()), answered_name = {{schema}}.my_name(), answered_at = {{schema}}.clock()
  where id = p_id and state = 'waiting';
  if not found then
    raise exception 'This was answered already.' using errcode = '23514';
  end if;
end;
$$;

-- For three whole days, by the clock of the server: until the end of the third day after today.
create function {{schema}}.open_month(p_month date, p_reason text, p_key text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_zone text := coalesce((select s.timezone from {{schema}}.settings s), 'Africa/Monrovia');
  v_until timestamptz := (((clock_timestamp() at time zone v_zone)::date + 4)::timestamp at time zone v_zone);
  v_request uuid;
begin
  perform {{schema}}.require_owner();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform 1 from {{schema}}.months x where x.month >= v_month order by x.month for update;
  perform {{schema}}.settle_months();
  if exists (select 1 from {{schema}}.months m join {{schema}}.business_years y on y.id = m.year_id
    where m.month = v_month and y.state = 'closed') then
    raise exception 'A closed year is never opened again.' using errcode = '23514', detail = 'year_closed';
  end if;
  if v_month is distinct from {{schema}}.month_to_open() then
    raise exception 'Only the latest closed month can be opened again. Book the correction in an open month.' using errcode = '23514';
  end if;
  perform {{schema}}.use_password(p_key, 'open_month', v_month::text);
  update {{schema}}.month_requests set state = 'opened', answered_by = (select auth.uid()),
    answered_name = {{schema}}.my_name(), answered_at = {{schema}}.clock()
  where month = v_month and state = 'waiting' returning id into v_request;
  insert into {{schema}}.month_openings (month, report_id, request_id, reason, opened_name, open_until)
  values (v_month, (select r.id from {{schema}}.month_reports r where r.month = v_month order by r.version desc limit 1),
    v_request, trim(p_reason), {{schema}}.my_name(), v_until);
  update {{schema}}.months set state = 'open', open_until = v_until where month = v_month;
  return v_until;
end;
$$;

-- Entries written by hand --------------------------------------------------------------------------------

-- What no document says: a cost that belongs to this month and has no bill yet, a loss of value, a mistake in
-- the choice of an account. The ones for the end of a year wait until the Owner approves them (FIN-36).
create table {{schema}}.hand_entries (
  id uuid primary key,
  kind text not null check (kind in ('normal', 'year_end')),
  entry_date date not null,
  memo text not null check (length(trim(memo)) between 1 and 300),
  -- {account, debit, credit, memo} in the main currency.
  lines jsonb not null check (jsonb_typeof(lines) = 'array' and length(lines::text) <= 100000),
  -- It is booked back on this day: the first one of the next month.
  back_on date check (back_on is null or (kind = 'normal' and back_on > entry_date)),
  state text not null check (state in ('waiting', 'booked', 'declined', 'cancelled')),
  entry_id uuid references {{schema}}.journal_entries (id),
  request text not null,
  made_by uuid default auth.uid(),
  made_name text not null default '',
  made_at timestamptz not null default {{schema}}.clock(),
  -- Approved or declined by the Owner, or taken back.
  decided_by uuid,
  decided_name text,
  decided_at timestamptz,
  reason text check (length(reason) <= 500)
);
create index hand_entries_date_idx on {{schema}}.hand_entries (entry_date, made_at);

-- What was written stays; only what became of it is added.
create function {{schema}}.hand_entry_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_free text[] := array['state', 'entry_id', 'decided_by', 'decided_name', 'decided_at', 'reason'];
begin
  if tg_op = 'DELETE' or to_jsonb(new) - v_free is distinct from to_jsonb(old) - v_free
    or old.state in ('declined', 'cancelled') then
    raise exception 'What was written stays. Write a new entry.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger hand_entries_fixed before update or delete on {{schema}}.hand_entries
  for each row execute function {{schema}}.hand_entry_fixed();

-- Accounts that a list stands behind: money, invoices, bills, credit and tax. An entry by hand would make the
-- list and the account differ (FIN-11), so these change only through their own pages.
create function {{schema}}.written_by_hand(c {{schema}}.chart_accounts)
returns boolean language sql stable security definer set search_path = '' as $$
  select c.active and c.section <> 'money' and not exists (select 1 from {{schema}}.accounts a where a.id = c.id)
    and coalesce(c.key, '') not in ('customers', 'suppliers', 'staff_money', 'supplier_deposits', 'customer_credit', 'tax_paid',
      'tax_paid_waiting', 'tax_refund', 'tax_collected', 'tax_collected_waiting', 'tax_due');
$$;
-- The accounts to choose from, in the order of the chart.
create function {{schema}}.hand_accounts()
returns table (id uuid, code text, name text, type text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.code, c.name, c.type from {{schema}}.chart_accounts c
  where (select {{schema}}.can_read_books()) and {{schema}}.written_by_hand(c) order by c.code, c.id;
$$;

-- The only door for a year-end entry into a closed month. approve_entry() sets the setting for its own step,
-- and the row says that the Owner approved it and that it is not booked yet.
create or replace function {{schema}}.hold_month(p_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_month date;
  v_row {{schema}}.months;
begin
  v_month := {{schema}}.ensure_month(p_date);
  select * into v_row from {{schema}}.months where month = v_month for share;
  if v_row.state = 'closed'
    or (v_row.open_until is not null and clock_timestamp() >= v_row.open_until) then
    if exists (select 1 from {{schema}}.hand_entries h
      where h.id = nullif(current_setting('corex.year_end', true), '')::uuid and h.kind = 'year_end'
        and h.state = 'booked' and h.entry_id is null and h.entry_date = p_date) then
      return;
    end if;
    raise exception '% is closed.', to_char(v_month, 'FMMonth YYYY') using errcode = 'P0001', detail = 'month_closed';
  end if;
end;
$$;

-- `p` {kind, date, memo, back, lines: [{account, debit, credit, memo}]}. A normal one is booked at once.
create function {{schema}}.write_entry(p_id uuid, p jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare
  h {{schema}}.hand_entries;
  v_kind text := p ->> 'kind';
  v_day date := (p ->> 'date')::date;
  v_back date;
  v_debit numeric;
  v_credit numeric;
  v_count int;
  v_bad text;
  y record;
begin
  perform {{schema}}.require_office();
  select * into h from {{schema}}.hand_entries where id = p_id;
  if found then
    if h.request <> md5(p::text) then
      raise exception 'This entry was already saved with other details.' using errcode = '23505';
    end if;
    return h.state;
  end if;
  if v_day is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  if length(trim(coalesce(p ->> 'memo', ''))) = 0 then
    raise exception 'Write down what it is for' using errcode = '23514';
  end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' or jsonb_array_length(p -> 'lines') not between 2 and 100 then
    raise exception 'An entry has at least two lines' using errcode = '23514';
  end if;
  select sum(coalesce((l ->> 'debit')::bigint, 0)), sum(coalesce((l ->> 'credit')::bigint, 0)),
    count(*) filter (where coalesce((l ->> 'debit')::bigint, 0) < 0 or coalesce((l ->> 'credit')::bigint, 0) < 0
      or (coalesce((l ->> 'debit')::bigint, 0) > 0) = (coalesce((l ->> 'credit')::bigint, 0) > 0))
    into v_debit, v_credit, v_count
  from jsonb_array_elements(p -> 'lines') l;
  if v_count > 0 then
    raise exception 'Each line has one amount, on one of the two sides' using errcode = '23514';
  end if;
  if v_debit <> v_credit then
    raise exception 'The two sides are not equal' using errcode = '23514', detail = 'sides';
  end if;
  if v_debit > 9007199254740991 then
    raise exception 'The amount is too large' using errcode = '23514';
  end if;
  select coalesce(c.name, '') into v_bad from jsonb_array_elements(p -> 'lines') l
  left join {{schema}}.chart_accounts c on c.id = (l ->> 'account')::uuid
  where c.id is null or not {{schema}}.written_by_hand(c) limit 1;
  if found then
    raise exception '%', case when v_bad = '' then 'Choose an account'
      else 'The account "' || v_bad || '" cannot be used in an entry by hand.' end using errcode = '23514';
  end if;

  if v_kind = 'year_end' then
    select s.starts_on, s.ends_on into y from (select {{schema}}.year_start(v_day) as starts_on,
      ({{schema}}.year_start(v_day) + interval '1 year')::date - 1 as ends_on) s;
    v_day := y.ends_on;
    if v_day >= {{schema}}.business_today() then
      raise exception 'This business year is not over yet.' using errcode = '23514';
    end if;
    if y.ends_on < (select books_start from {{schema}}.business) then
      raise exception 'The books start later than this year.' using errcode = '23514';
    end if;
    perform {{schema}}.year_takes_entries(v_day);
    insert into {{schema}}.hand_entries (id, kind, entry_date, memo, lines, state, request, made_name)
    values (p_id, 'year_end', v_day, trim(p ->> 'memo'), p -> 'lines', 'waiting', md5(p::text), {{schema}}.my_name());
    return 'waiting';
  elsif v_kind is distinct from 'normal' then
    raise exception 'Unknown kind of entry' using errcode = '23514';
  end if;

  if coalesce((p ->> 'back')::boolean, false) then
    v_back := (date_trunc('month', v_day) + interval '1 month')::date;
  end if;
  -- Always the earlier month first.
  perform {{schema}}.hold_month(v_day);
  if v_back is not null then
    perform {{schema}}.hold_month(v_back);
  end if;
  insert into {{schema}}.hand_entries (id, kind, entry_date, memo, lines, back_on, state, request, made_name)
  values (p_id, 'normal', v_day, trim(p ->> 'memo'), p -> 'lines', v_back, 'booked', md5(p::text), {{schema}}.my_name());
  update {{schema}}.hand_entries set entry_id = {{schema}}.book(v_day, 'by_hand', p_id, p -> 'lines', trim(p ->> 'memo'))
  where id = p_id returning * into h;
  if v_back is not null then
    perform {{schema}}.book_reversal(h.entry_id, 'Booked back on the first day of the next month', v_back, 'back');
  end if;
  return 'booked';
end;
$$;

-- Internal: an outside accountant finishes a year long after it is over. Its entries are taken until the year
-- after it is closed, because that year began with these figures.
create function {{schema}}.year_takes_entries(p_last_day date)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.business_years y where y.starts_on > p_last_day and y.state = 'closed') then
    raise exception 'The year after it is closed. Book it in an open month.' using errcode = '23514', detail = 'year_closed';
  end if;
end;
$$;

-- FIN-36 and FIN-85: the Owner approves. Every closed month from the last one of that year on keeps a report
-- after it, beside the one before.
create function {{schema}}.approve_entry(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  h {{schema}}.hand_entries;
  v_month date;
  v_bad text;
  v_entry uuid;
  m record;
begin
  perform {{schema}}.require_owner();
  select * into h from {{schema}}.hand_entries where id = p_id;
  if not found then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  v_month := {{schema}}.ensure_month(h.entry_date);
  perform 1 from {{schema}}.months x where x.month >= v_month order by x.month for update;
  perform {{schema}}.settle_months();
  select * into h from {{schema}}.hand_entries where id = p_id for update;
  if h.state <> 'waiting' then
    raise exception 'This was answered already.' using errcode = '23514';
  end if;
  perform {{schema}}.year_takes_entries(h.entry_date);
  select c.name into v_bad from jsonb_array_elements(h.lines) l
  join {{schema}}.chart_accounts c on c.id = (l ->> 'account')::uuid where not {{schema}}.written_by_hand(c) limit 1;
  if found then
    raise exception 'The account "%" cannot be used in an entry by hand.', v_bad using errcode = '23514';
  end if;
  update {{schema}}.hand_entries set state = 'booked', decided_by = (select auth.uid()),
    decided_name = {{schema}}.my_name(), decided_at = {{schema}}.clock() where id = p_id;
  perform set_config('corex.year_end', p_id::text, true);
  v_entry := {{schema}}.book(h.entry_date, 'by_hand', p_id, h.lines, h.memo, 'year_end');
  perform set_config('corex.year_end', '', true);
  update {{schema}}.hand_entries set entry_id = v_entry where id = p_id;
  for m in select x.month from {{schema}}.months x where x.month >= v_month and x.state = 'closed' order by x.month loop
    perform {{schema}}.keep_month(m.month, 'year_end', '[]', v_entry);
  end loop;
  return v_entry;
end;
$$;

-- The Owner says no to a year-end entry.
create function {{schema}}.decline_entry(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_owner();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  update {{schema}}.hand_entries set state = 'declined', reason = trim(p_reason), decided_by = (select auth.uid()),
    decided_name = {{schema}}.my_name(), decided_at = {{schema}}.clock() where id = p_id and state = 'waiting';
  if not found then
    raise exception 'This was answered already.' using errcode = '23514';
  end if;
end;
$$;

-- Takes an entry back. One that waits was never in the books. A booked one gets its opposite, today when its
-- month is closed. A year-end entry is corrected with another one, so the Owner sees that too.
create function {{schema}}.take_back_entry(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  h {{schema}}.hand_entries;
  v_back uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into h from {{schema}}.hand_entries where id = p_id;
  if not found then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  if h.kind = 'year_end' and h.state = 'booked' then
    raise exception 'A year-end entry is corrected with another one.' using errcode = '23514';
  end if;
  if h.state = 'booked' then
    -- The months it goes into, the earlier one first.
    perform {{schema}}.hold_month(d.day) from (
      select distinct case when {{schema}}.month_is_open(x) then x else {{schema}}.business_today() end as day
      from unnest(array_remove(array[h.entry_date, h.back_on], null)) x order by 1) d;
  end if;
  select * into h from {{schema}}.hand_entries where id = p_id for update;
  if h.state in ('declined', 'cancelled') then
    raise exception 'This entry was taken back already.' using errcode = '23514';
  end if;
  update {{schema}}.hand_entries set state = 'cancelled', reason = trim(p_reason), decided_by = (select auth.uid()),
    decided_name = {{schema}}.my_name(), decided_at = {{schema}}.clock() where id = p_id;
  if h.state = 'booked' then
    perform {{schema}}.book_reversal(h.entry_id, trim(p_reason), null, 'reversal');
    select e.id into v_back from {{schema}}.journal_entries e
    where e.source_kind = 'by_hand' and e.source_id = p_id and e.purpose = 'back';
    if found then
      perform {{schema}}.book_reversal(v_back, trim(p_reason), null, 'reversal_back');
    end if;
  end if;
end;
$$;

-- What year-end entries changed between two days, for the reports without them. Debit is positive.
create function {{schema}}.year_end_amounts(p_from date, p_to date)
returns table (account_id uuid, amount bigint)
language sql stable security invoker set search_path = '' as $$
  select l.account_id, sum(l.base_debit_minor - l.base_credit_minor)::bigint
  from {{schema}}.journal_entries e join {{schema}}.journal_lines l on l.entry_id = e.id
  where e.kind = 'year_end' and e.entry_date between p_from and p_to
  group by l.account_id having sum(l.base_debit_minor - l.base_credit_minor) <> 0;
$$;

-- What is behind a figure (0013), now also of a report without the year-end entries.
create or replace function {{schema}}.entries_behind(
  p_report text, p_id uuid, p_from date, p_to date, p_basis text default 'billed', p_part text default null
)
returns table (
  entry_no bigint, entry_id uuid, entry_date date, source_kind text, source_id uuid, memo text, contact text, amount bigint,
  -- All of them together, on every row: the figure somebody opened.
  total bigint
)
language sql stable security invoker set search_path = '' as $$
  with behind as (
    select l.entry_id, l.contact_id, l.amount from {{schema}}.profit_lines(p_from, p_to, p_basis) l
    where p_report = 'profit' and l.account_id = p_id
    union all
    select l.entry_id, l.contact_id, l.amount * case when c.type in ('asset', 'cost') then 1 else -1 end
    from {{schema}}.balance_lines(p_to) l join {{schema}}.chart_accounts c on c.id = l.account_id
    where p_report = 'balance' and l.account_id = p_id
    union all
    select l.entry_id, l.contact_id, l.amount from {{schema}}.cash_lines(p_from, p_to) l
    where p_report = 'cash' and l.account_id = p_id and l.part = p_part
    union all
    select l.entry_id, l.contact_id, (l.base_debit_minor - l.base_credit_minor) * case p_report when 'suppliers' then -1 else 1 end
    from {{schema}}.journal_lines l
    where p_report in ('customers', 'suppliers') and l.entry_date <= p_to and l.document_id is not distinct from p_id
      and l.account_id = (select c.id from {{schema}}.chart_accounts c where c.key = p_report)
    union all
    select l.entry_id, l.contact_id, l.amount from {{schema}}.sales_parts(p_from, p_to, p_basis) l
    where (p_report = 'sales_customer' and l.contact_id is not distinct from p_id)
      or (p_report = 'sales_item' and l.item_id is not distinct from p_id)
  )
  select e.entry_no, e.id, e.entry_date, e.source_kind, e.source_id, e.memo, min(x.name), sum(b.amount)::bigint,
    (sum(sum(b.amount)) over ())::bigint
  from behind b
  join {{schema}}.journal_entries e on e.id = b.entry_id
  left join {{schema}}.counterparties x on x.id = b.contact_id
  -- Without the entries at the end of the year the figure is about.
  where p_part is distinct from 'without_year_end' or e.kind <> 'year_end'
    or e.entry_date < case when p_report = 'profit' then p_from else {{schema}}.year_start(p_to) end
  group by e.id having sum(b.amount) <> 0;
$$;

-- Closing a year (FIN-36) -------------------------------------------------------------------------------

-- Its last step: from now on no month of it opens again. The Owner does it, with the password.
create function {{schema}}.close_year(p_year_id uuid, p_key text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  y {{schema}}.business_years;
  v_first date;
begin
  perform {{schema}}.require_owner();
  select * into y from {{schema}}.business_years where id = p_year_id;
  if not found then
    raise exception 'Year not found' using errcode = 'P0002';
  end if;
  if y.ends_on >= {{schema}}.business_today() then
    raise exception 'This business year is not over yet.' using errcode = '23514';
  end if;
  select greatest(date_trunc('month', b.books_start)::date, y.starts_on) into v_first from {{schema}}.business b;
  perform {{schema}}.ensure_month(g::date) from generate_series(v_first::timestamp, y.ends_on, interval '1 month') g;
  perform 1 from {{schema}}.months x where x.year_id = p_year_id order by x.month for update;
  perform {{schema}}.settle_months();
  select * into y from {{schema}}.business_years where id = p_year_id for update;
  if y.state = 'closed' then
    raise exception 'This year is closed already.' using errcode = '23514', detail = 'closed';
  end if;
  if exists (select 1 from {{schema}}.business_years x where x.ends_on < y.starts_on and x.state = 'open'
    and x.ends_on >= (select b.books_start from {{schema}}.business b)) then
    raise exception 'Close the year before it first.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.months x where x.year_id = p_year_id and x.month >= v_first and x.state = 'open') then
    raise exception 'Close every month of the year first.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.hand_entries h where h.kind = 'year_end' and h.state = 'waiting' and h.entry_date = y.ends_on) then
    raise exception 'A year-end entry waits for an answer.' using errcode = '23514';
  end if;
  perform {{schema}}.use_password(p_key, 'close_year', p_year_id::text);
  update {{schema}}.business_years set state = 'closed', closed_at = {{schema}}.clock(), closed_by = (select auth.uid())
  where id = p_year_id;
end;
$$;

-- What waits, and the nightly check ---------------------------------------------------------------------

-- Every closed month is compared with the fingerprint it got when it closed. A difference can only come from
-- somebody who got around the rules, with full rights on the database itself.
create function {{schema}}.check_closed_months()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v jsonb;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.settle_months();
  update {{schema}}.months m set changed_at = case when x.wrong then {{schema}}.clock() end
  from (
    select r.month, {{schema}}.month_print(r.month) <> r.print as wrong
    from (select distinct on (q.month) q.month, q.print from {{schema}}.month_reports q order by q.month, q.version desc) r
    join {{schema}}.months c on c.month = r.month and c.state = 'closed'
  ) x
  where x.month = m.month and x.wrong <> (m.changed_at is not null);
  select coalesce(jsonb_agg(m.month order by m.month), '[]') into v from {{schema}}.months m where m.changed_at is not null;
  return v;
end;
$$;

-- For the pages: which month is next, what was opened again, and what waits for the Owner.
create function {{schema}}.closing_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  with days as (
    select date_trunc('month', {{schema}}.business_today())::date as this, (select date_trunc('month', b.books_start)::date from {{schema}}.business b) as first,
      -- A month whose time is over counts as closed at once.
      (select max(m.month) from {{schema}}.months m where m.state = 'closed' or m.open_until <= clock_timestamp()) as closed
  )
  select jsonb_build_object(
    'closed_to', d.closed,
    -- Who never closed a month begins with the last one that is over; the earlier ones close with it.
    'next', case when n.month < d.this and n.month >= d.first then n.month end,
    'opened', (select jsonb_build_object('month', m.month, 'until', m.open_until) from {{schema}}.months m
      where m.state = 'open' and m.open_until > clock_timestamp() order by m.month desc limit 1),
    'can_open', {{schema}}.month_to_open(),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'month', r.month, 'name', r.asked_name, 'reason', r.reason,
      'at', r.asked_at) order by r.asked_at) from {{schema}}.month_requests r where r.state = 'waiting'), '[]'),
    'entries', (select count(*) from {{schema}}.hand_entries h where h.state = 'waiting'),
    'changed', coalesce((select jsonb_agg(m.month order by m.month) from {{schema}}.months m where m.changed_at is not null), '[]'))
  from days d cross join lateral (
    select coalesce((d.closed + interval '1 month')::date, (d.this - interval '1 month')::date) as month) n
  where (select {{schema}}.can_read_books());
$$;

-- Access ------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['month_reports', 'month_requests', 'month_openings', 'hand_entries'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
  end loop;
  -- Nobody reads these, the server neither.
  execute 'alter table {{schema}}.password_checks enable row level security';
  execute 'revoke all on {{schema}}.password_checks from authenticated, service_role';
  foreach f in array array[
    'month_now(date)', 'closing_check(date)', 'close_month(date, bigint, jsonb)', 'ask_to_open(uuid, date, text)',
    'decline_to_open(uuid, text)', 'open_month(date, text, text)', 'hand_accounts()', 'write_entry(uuid, jsonb)',
    'approve_entry(uuid)', 'decline_entry(uuid, text)', 'take_back_entry(uuid, text)', 'year_end_amounts(date, date)',
    'close_year(uuid, text)', 'check_closed_months()', 'closing_work()', 'month_to_open()'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['ask_password(uuid, text, text)', 'password_was_right(uuid, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to service_role';
  end loop;
end;
$$;
