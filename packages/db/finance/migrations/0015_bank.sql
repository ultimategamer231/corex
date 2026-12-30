-- Corex Finance, bank, mobile money and cash (docs/finance-plan.md, block F9). A statement comes in line by
-- line, from a file or later from a connected bank, always through take_statement(). Its lines are matched
-- with the lines of the ledger on the same account. A finished matching is kept as it was (FIN-27, FIN-28).
-- A cash box has no statement: somebody counts it (FIN-71).

-- The name of the person at work now, for papers that keep it as it was.
create function {{schema}}.my_name()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(min(trim(m.display_name)), '') from {{schema}}.memberships m where m.user_id = (select auth.uid());
$$;

-- What comes in ---------------------------------------------------------------------------------------

-- Which column of the file is what, remembered for each account.
create table {{schema}}.bank_columns (
  account_id uuid primary key references {{schema}}.accounts (id),
  -- The headings of the file, to see that the bank changed them.
  header text not null check (length(header) <= 4000),
  columns jsonb not null check (jsonb_typeof(columns) = 'object' and length(columns::text) <= 4000),
  saved_by uuid default auth.uid(),
  saved_at timestamptz not null default now()
);

-- Where the matching of an account begins: what the bank said it had when this day began.
create table {{schema}}.bank_starts (
  account_id uuid primary key references {{schema}}.accounts (id),
  first_day date not null,
  balance_minor bigint not null check (abs(balance_minor) <= 9007199254740991)
);

create table {{schema}}.statements (
  id uuid primary key,
  account_id uuid not null references {{schema}}.accounts (id),
  -- What wrote it: the same kind of file with the same headings, or a connected company.
  source text not null check (source ~ '^(file|connection):[a-z0-9_:.-]{1,120}$'),
  file_name text check (length(file_name) <= 200),
  from_day date not null,
  to_day date not null,
  opening_minor bigint,
  closing_minor bigint,
  lines int not null,
  new_lines int not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (from_day <= to_day)
);
create index statements_account_idx on {{schema}}.statements (account_id, created_at desc, id);

create table {{schema}}.statement_lines (
  id uuid primary key default gen_random_uuid(),
  n bigint generated always as identity,
  account_id uuid not null references {{schema}}.accounts (id),
  day date not null,
  -- More than zero came in, less than zero went out.
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 9007199254740991),
  text text not null default '' check (length(text) <= 500),
  reference text check (length(reference) <= 120),
  -- A line that will never be in the books, for example a mistake of the bank.
  left_out_reason text check (length(left_out_reason) <= 500),
  left_out_by uuid,
  left_out_at timestamptz,
  check ((left_out_reason is null) = (left_out_at is null))
);
create index statement_lines_account_idx on {{schema}}.statement_lines (account_id, day, amount_minor);

-- Every arrival of a line. A line that arrives again, also from somewhere else, is one line.
create table {{schema}}.statement_seen (
  statement_id uuid not null references {{schema}}.statements (id) on delete cascade
    deferrable initially deferred,
  line_id uuid not null references {{schema}}.statement_lines (id),
  source text not null,
  -- The number the bank gave it, and its text without spaces and signs.
  bank_ref text check (length(bank_ref) <= 200),
  key text not null,
  primary key (statement_id, line_id)
);
create index statement_seen_line_idx on {{schema}}.statement_seen (line_id);
create index statement_seen_ref_idx on {{schema}}.statement_seen (source, bank_ref) where bank_ref is not null;

-- What belongs together -----------------------------------------------------------------------------------

-- A finished matching. `figures` is everything the report shows; it never changes.
create table {{schema}}.bank_reports (
  id uuid primary key,
  account_id uuid not null references {{schema}}.accounts (id),
  up_to date not null,
  bank_minor bigint not null,
  books_minor bigint not null,
  figures jsonb not null,
  reason text check (length(reason) <= 500),
  finished_by uuid default auth.uid(),
  finished_name text not null default {{schema}}.my_name(),
  finished_at timestamptz not null default {{schema}}.clock(),
  taken_back_reason text check (length(taken_back_reason) <= 500),
  taken_back_by uuid,
  taken_back_name text,
  taken_back_at timestamptz,
  check ((taken_back_reason is null) = (taken_back_at is null))
);
create unique index bank_reports_one_idx on {{schema}}.bank_reports (account_id, up_to) where taken_back_at is null;

create table {{schema}}.bank_matches (
  id uuid primary key,
  account_id uuid not null references {{schema}}.accounts (id),
  how text not null check (how in ('person', 'suggested', 'entered')),
  -- Set when the matching is finished: from then on it stays.
  report_id uuid references {{schema}}.bank_reports (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default clock_timestamp()
);
create index bank_matches_account_idx on {{schema}}.bank_matches (account_id, created_at desc, id);
create table {{schema}}.bank_match_lines (
  match_id uuid not null references {{schema}}.bank_matches (id) on delete cascade,
  line_id uuid primary key references {{schema}}.statement_lines (id)
);
create index bank_match_lines_match_idx on {{schema}}.bank_match_lines (match_id);
create table {{schema}}.bank_match_entries (
  match_id uuid not null references {{schema}}.bank_matches (id) on delete cascade,
  entry_id uuid not null,
  line_no int not null,
  primary key (entry_id, line_no),
  foreign key (entry_id, line_no) references {{schema}}.journal_lines (entry_id, line_no)
);
create index bank_match_entries_match_idx on {{schema}}.bank_match_entries (match_id);

-- "Everything with this text is a bank charge." A rule only suggests; a person says yes.
create table {{schema}}.bank_rules (
  id uuid primary key,
  contains text not null check (length(trim(contains)) between 2 and 120),
  direction text not null check (direction in ('in', 'out')),
  -- For one account, or for all.
  account_id uuid references {{schema}}.accounts (id),
  category_id uuid not null references {{schema}}.chart_accounts (id),
  contact_id uuid references {{schema}}.counterparties (id),
  memo text check (length(memo) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- A counted cash box. Never changed: a wrong count is followed by a new one.
create table {{schema}}.cash_counts (
  id uuid primary key,
  account_id uuid not null references {{schema}}.accounts (id),
  day date not null,
  counted_minor bigint not null check (counted_minor between 0 and 9007199254740991),
  books_minor bigint not null,
  difference_minor bigint not null,
  reason text check (length(reason) <= 500),
  -- Notes and coins, when they were written down: [{value, pieces}].
  pieces jsonb,
  entry_id uuid references {{schema}}.journal_entries (id),
  -- The last entry of the journal at that moment, to show what was added later for a day before.
  last_entry_no bigint not null,
  counted_by uuid default auth.uid(),
  counted_name text not null default {{schema}}.my_name(),
  counted_at timestamptz not null default {{schema}}.clock(),
  check (difference_minor = counted_minor - books_minor),
  check (difference_minor = 0 or length(trim(coalesce(reason, ''))) > 0),
  check ((difference_minor = 0) = (entry_id is null))
);
create index cash_counts_account_idx on {{schema}}.cash_counts (account_id, day desc, counted_at desc);

-- The connection point (FIN-62). A company that hands over lines can be put behind it later. The key is
-- encrypted by the server, stands in a table of its own, and is left out of the activity log.
create table {{schema}}.connections (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references {{schema}}.accounts (id),
  company text not null check (company ~ '^[a-z0-9_]{2,40}$'),
  state text not null default 'on' check (state in ('on', 'off')),
  last_at timestamptz,
  problem text check (length(problem) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create table {{schema}}.connection_keys (
  connection_id uuid primary key references {{schema}}.connections (id) on delete cascade,
  cipher text not null check (cipher ~ '^v1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')
);

create function {{schema}}.bank_report_fixed()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' or old.taken_back_at is not null
    or (to_jsonb(new) - array['taken_back_reason', 'taken_back_by', 'taken_back_name', 'taken_back_at'])
      <> (to_jsonb(old) - array['taken_back_reason', 'taken_back_by', 'taken_back_name', 'taken_back_at']) then
    raise exception 'A finished report never changes.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger bank_reports_fixed before update or delete on {{schema}}.bank_reports
  for each row execute function {{schema}}.bank_report_fixed();
create trigger cash_counts_fixed before update or delete on {{schema}}.cash_counts
  for each row execute function {{schema}}.never_change();

-- Helpers ------------------------------------------------------------------------------------------------

-- Internal: one person at a time for one account, and only a bank or mobile money.
create function {{schema}}.hold_account(p_account_id uuid, p_types text[] default array['bank', 'mobile_money'])
returns {{schema}}.accounts language plpgsql security definer set search_path = '' as $$
declare
  v {{schema}}.accounts;
begin
  select * into v from {{schema}}.accounts where id = p_account_id for no key update;
  if not found or not v.type = any (p_types) then
    raise exception '%', case when 'cash' = any (p_types) then 'Choose a cash box'
      else 'Choose a bank or mobile money' end using errcode = '23514';
  end if;
  return v;
end;
$$;

-- The last day that is finished.
create function {{schema}}.matched_up_to(p_account_id uuid)
returns date language sql stable security invoker set search_path = '' as $$
  select max(up_to) from {{schema}}.bank_reports where account_id = p_account_id and taken_back_at is null;
$$;

-- Internal: a text the way it is compared.
create function {{schema}}.bank_key(p_text text)
returns text language sql immutable set search_path = '' as $$
  select left(regexp_replace(lower(coalesce(p_text, '')), '[^[:alnum:]]+', '', 'g'), 200);
$$;

-- A statement arrives ---------------------------------------------------------------------------------------

-- FIN-27. `p`: {source, file_name, from, to, opening, closing, header, columns, lines: [{day, amount, text,
-- reference, ref}]}. A line counts once, however it arrives:
--   the same number of the bank from the same source, with the same amount and nearly the same day, is the
--     same line ("RENT" next month is another one);
--   from the same source, the same day, amount and text are the same line, as often as one file has them;
--   from another source, whose texts differ, the same day and amount are enough.
create function {{schema}}.take_statement(p_id uuid, p_account_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_source text := p ->> 'source';
  v_from date := (p ->> 'from')::date;
  v_to date := (p ->> 'to')::date;
  v_opening bigint := (p ->> 'opening')::bigint;
  v_closing bigint := (p ->> 'closing')::bigint;
  v_old {{schema}}.statements;
  v_start {{schema}}.bank_starts;
  v_done date;
  v_sum numeric;
  v_used uuid[] := '{}';
  v_doubles text[];
  v_new int := 0;
  v_known int := 0;
  v_late int := 0;
  v_news int := 0;
  v_gap bigint;
  v_line uuid;
  v_ref text;
  v_key text;
  l record;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_account(p_account_id);
  select * into v_old from {{schema}}.statements where id = p_id;
  if found then
    return jsonb_build_object('id', p_id, 'new', v_old.new_lines, 'known', v_old.lines - v_old.new_lines,
      'late', 0, 'repeated', true);
  end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' or jsonb_array_length(p -> 'lines') not between 1 and 5000 then
    raise exception 'A statement has between 1 and 5,000 lines' using errcode = '23514';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'lines') x
    where x ->> 'day' is null or coalesce((x ->> 'amount')::bigint, 0) = 0) then
    raise exception 'Every line needs a day and an amount' using errcode = '23514';
  end if;
  select least(v_from, min((x ->> 'day')::date)), greatest(v_to, max((x ->> 'day')::date)), sum((x ->> 'amount')::numeric)
    into v_from, v_to, v_sum from jsonb_array_elements(p -> 'lines') x;
  if v_to > {{schema}}.business_today() + 1 then
    raise exception 'This statement has a day that has not come yet. Check the order of day and month.'
      using errcode = '23514';
  end if;
  if v_opening is not null and v_closing is not null and v_opening + v_sum <> v_closing then
    raise exception 'The lines do not add up to the balance of the statement.' using errcode = '23514',
      detail = jsonb_build_object('off', v_closing - v_opening - v_sum)::text;
  end if;

  v_done := {{schema}}.matched_up_to(p_account_id);
  select * into v_start from {{schema}}.bank_starts where account_id = p_account_id;
  if not found then
    if v_opening is null then
      raise exception 'Enter the balance before the first line' using errcode = '23514', detail = 'opening';
    end if;
    insert into {{schema}}.bank_starts (account_id, first_day, balance_minor) values (p_account_id, v_from, v_opening);
  elsif v_from < v_start.first_day then
    if v_done is null then
      if v_opening is null then
        raise exception 'Enter the balance before the first line' using errcode = '23514', detail = 'opening';
      end if;
      update {{schema}}.bank_starts set first_day = v_from, balance_minor = v_opening where account_id = p_account_id;
    end if;
  elsif v_opening is not null then
    -- What the lines before it add up to. A difference means that a statement in between is missing.
    v_gap := v_opening - v_start.balance_minor - coalesce((select sum(s.amount_minor) from {{schema}}.statement_lines s
      where s.account_id = p_account_id and s.day < v_from), 0);
  end if;

  -- Some banks write the same number on several lines; then it says nothing.
  select array_agg(r) into v_doubles from (
    select x ->> 'ref' as r from jsonb_array_elements(p -> 'lines') x
    where x ->> 'ref' is not null group by 1 having count(*) > 1) d;

  for l in
    select (x ->> 'day')::date as day, (x ->> 'amount')::bigint as amount, left(trim(coalesce(x ->> 'text', '')), 500) as text,
      left(nullif(trim(coalesce(x ->> 'reference', '')), ''), 120) as reference, nullif(trim(coalesce(x ->> 'ref', '')), '') as ref
    from jsonb_array_elements(p -> 'lines') with ordinality as y (x, n) order by n
  loop
    v_ref := case when l.ref = any (v_doubles) then null else left(l.ref, 200) end;
    v_key := {{schema}}.bank_key(l.text || coalesce(l.reference, ''));
    v_line := null;
    if v_ref is not null then
      select s.id into v_line from {{schema}}.statement_seen a join {{schema}}.statement_lines s on s.id = a.line_id
      where a.source = v_source and a.bank_ref = v_ref and s.account_id = p_account_id and s.id <> all (v_used)
        and s.amount_minor = l.amount and abs(s.day - l.day) <= 10 order by abs(s.day - l.day), s.n limit 1;
    end if;
    if v_line is null then
      select s.id into v_line from {{schema}}.statement_lines s
      where s.account_id = p_account_id and s.day = l.day and s.amount_minor = l.amount and s.id <> all (v_used)
        and not exists (select 1 from {{schema}}.statement_seen a where a.line_id = s.id and a.source = v_source
          and ((v_ref is not null and a.bank_ref is not null) or a.key <> v_key))
      order by exists (select 1 from {{schema}}.statement_seen a where a.line_id = s.id and a.key = v_key) desc, s.n
      limit 1;
    end if;
    if v_line is null then
      if l.day <= v_done then
        v_late := v_late + 1;
        continue;
      end if;
      insert into {{schema}}.statement_lines (account_id, day, amount_minor, text, reference)
      values (p_account_id, l.day, l.amount, l.text, l.reference) returning id into v_line;
      v_new := v_new + 1;
    else
      v_known := v_known + 1;
    end if;
    v_used := v_used || v_line;
    if not exists (select 1 from {{schema}}.statement_seen a where a.line_id = v_line and a.source = v_source
      and a.key = v_key and a.bank_ref is not distinct from v_ref) then
      insert into {{schema}}.statement_seen (statement_id, line_id, source, bank_ref, key)
      values (p_id, v_line, v_source, v_ref, v_key) on conflict do nothing;
      v_news := v_news + 1;
    end if;
  end loop;

  if p -> 'columns' is not null and jsonb_typeof(p -> 'columns') = 'object' then
    insert into {{schema}}.bank_columns as c (account_id, header, columns)
    values (p_account_id, left(coalesce(p ->> 'header', ''), 4000), p -> 'columns')
    on conflict (account_id) do update set header = excluded.header, columns = excluded.columns,
      saved_by = auth.uid(), saved_at = now()
    where (c.header, c.columns) is distinct from (excluded.header, excluded.columns);
  end if;
  -- Nothing new: as if it was never uploaded.
  if v_news > 0 then
    insert into {{schema}}.statements (id, account_id, source, file_name, from_day, to_day, opening_minor,
      closing_minor, lines, new_lines)
    values (p_id, p_account_id, v_source, left(nullif(trim(coalesce(p ->> 'file_name', '')), ''), 200), v_from, v_to,
      v_opening, v_closing, v_new + v_known, v_new);
  end if;
  return jsonb_build_object('id', p_id, 'new', v_new, 'known', v_known, 'late', v_late, 'gap', v_gap, 'repeated', false);
end;
$$;

-- An upload on the wrong account is taken back, as long as nothing was done with its lines.
create function {{schema}}.take_back_statement(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s {{schema}}.statements;
  v_lines uuid[];
begin
  perform {{schema}}.require_office();
  select * into s from {{schema}}.statements where id = p_id;
  if not found then
    return;
  end if;
  perform {{schema}}.hold_account(s.account_id);
  -- The lines only this one brought.
  select array_agg(a.line_id) into v_lines from {{schema}}.statement_seen a where a.statement_id = p_id
    and not exists (select 1 from {{schema}}.statement_seen o where o.line_id = a.line_id and o.statement_id <> p_id);
  if exists (select 1 from {{schema}}.bank_match_lines m where m.line_id = any (v_lines)) then
    raise exception 'Some of its lines are matched already. Undo that first.' using errcode = '23514';
  end if;
  if s.from_day <= {{schema}}.matched_up_to(s.account_id) then
    raise exception 'A report with this statement is finished.' using errcode = '23514';
  end if;
  delete from {{schema}}.statement_seen where statement_id = p_id;
  delete from {{schema}}.statement_lines where id = any (v_lines);
  delete from {{schema}}.statements where id = p_id;
  if not exists (select 1 from {{schema}}.statements where account_id = s.account_id) then
    delete from {{schema}}.bank_starts where account_id = s.account_id;
  end if;
end;
$$;

-- Where the matching stands ----------------------------------------------------------------------------------

-- The lines of the books on an account that the bank does not have on a day. An entry and its
-- cancellation, both without the bank, are nothing. `twice`: there is another one just like it.
create function {{schema}}.bank_open_entries(p_account_id uuid, p_day date default null)
returns table (
  entry_id uuid, line_no int, entry_no bigint, entry_date date, amount bigint, memo text, contact text,
  source_kind text, source_id uuid, cancels boolean, twice boolean, later boolean
)
language sql stable security invoker set search_path = '' as $$
  with s as (
    select b.first_day, coalesce(p_day, 'infinity'::date) as day from {{schema}}.bank_starts b
    where b.account_id = p_account_id
  ),
  -- Matches that are not complete on that day.
  waiting as (
    select m.id from {{schema}}.bank_matches m cross join s
    where p_day is not null and m.account_id = p_account_id and (
      exists (select 1 from {{schema}}.bank_match_lines x join {{schema}}.statement_lines y on y.id = x.line_id
        where x.match_id = m.id and y.day > s.day)
      or exists (select 1 from {{schema}}.bank_match_entries x join {{schema}}.journal_lines y using (entry_id, line_no)
        where x.match_id = m.id and y.entry_date > s.day))
  ),
  own as (
    select l.entry_id, l.line_no, e.entry_no, l.entry_date, l.debit_minor - l.credit_minor as amount,
      coalesce(l.memo, e.memo) as memo, e.source_kind, e.source_id, e.corrects_id, x.match_id is not null as later
    from {{schema}}.journal_lines l
    cross join s
    join {{schema}}.journal_entries e on e.id = l.entry_id
    left join {{schema}}.bank_match_entries x on x.entry_id = l.entry_id and x.line_no = l.line_no
    where l.account_id = p_account_id and l.entry_date <= s.day and l.debit_minor + l.credit_minor > 0
      and case when x.match_id is null
        then l.entry_date > s.first_day or (l.entry_date = s.first_day and e.kind <> 'opening')
        else x.match_id in (select id from waiting) end
  )
  select o.entry_id, o.line_no, o.entry_no, o.entry_date, o.amount, o.memo,
    (select min(c.name) from {{schema}}.journal_lines z join {{schema}}.counterparties c on c.id = z.contact_id
      where z.entry_id = o.entry_id),
    o.source_kind, o.source_id, o.corrects_id is not null,
    o.corrects_id is null and exists (
      select 1 from {{schema}}.journal_lines z join {{schema}}.journal_entries f on f.id = z.entry_id
      where z.account_id = p_account_id and z.entry_date between o.entry_date - 3 and o.entry_date + 3
        and z.debit_minor - z.credit_minor = o.amount and z.entry_id <> o.entry_id and f.corrects_id is null
        and f.source_kind = o.source_kind and lower(coalesce(f.memo, '')) = lower(coalesce(o.memo, ''))
        and not exists (select 1 from {{schema}}.journal_entries r where r.corrects_id = f.id)),
    o.later
  from own o
  where o.later or not (
    exists (select 1 from own x where x.entry_id = o.corrects_id and not x.later)
    or exists (select 1 from own x where x.corrects_id = o.entry_id and not x.later));
$$;

-- The lines of the bank that the books do not have on a day: `open`, `left_out` with a reason, or `later`
-- (matched with something of a later day).
create function {{schema}}.bank_open_lines(p_account_id uuid, p_day date default null)
returns table (id uuid, n bigint, day date, amount bigint, text text, reference text, state text, reason text)
language sql stable security invoker set search_path = '' as $$
  select l.id, l.n, l.day, l.amount_minor, l.text, l.reference,
    case when x.match_id is not null then 'later' when l.left_out_at is not null then 'left_out' else 'open' end,
    l.left_out_reason
  from {{schema}}.statement_lines l
  left join {{schema}}.bank_match_lines x on x.line_id = l.id
  where l.account_id = p_account_id and l.day <= coalesce(p_day, 'infinity'::date) and (x.match_id is null
    or p_day is not null and (
      exists (select 1 from {{schema}}.bank_match_lines a join {{schema}}.statement_lines b on b.id = a.line_id
        where a.match_id = x.match_id and b.day > p_day)
      or exists (select 1 from {{schema}}.bank_match_entries a join {{schema}}.journal_lines b using (entry_id, line_no)
        where a.match_id = x.match_id and b.entry_date > p_day)));
$$;

-- Both balances on a day and every step between them:
--   books = bank + entries the bank does not have - lines the books do not have + what was off at the start.
create function {{schema}}.bank_state(p_account_id uuid, p_day date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'first_day', s.first_day,
    'bank', s.balance_minor + coalesce((select sum(l.amount_minor) from {{schema}}.statement_lines l
      where l.account_id = p_account_id and l.day <= p_day), 0),
    'books', coalesce((select sum(l.debit_minor - l.credit_minor) from {{schema}}.journal_lines l
      where l.account_id = p_account_id and l.entry_date <= p_day), 0),
    -- What the books had before the first day and the bank did not, without what was matched since.
    'start_off', coalesce((select sum(l.debit_minor - l.credit_minor) from {{schema}}.journal_lines l
      join {{schema}}.journal_entries e on e.id = l.entry_id
      where l.account_id = p_account_id and l.entry_date <= s.first_day
        and (l.entry_date < s.first_day or e.kind = 'opening')
        and not exists (select 1 from {{schema}}.bank_match_entries x where x.entry_id = l.entry_id
          and x.line_no = l.line_no)), 0) - s.balance_minor,
    'entries', coalesce((select sum(o.amount) from {{schema}}.bank_open_entries(p_account_id, p_day) o), 0),
    'open', coalesce((select sum(o.amount) from {{schema}}.bank_open_lines(p_account_id, p_day) o where o.state = 'open'), 0),
    'open_count', (select count(*) from {{schema}}.bank_open_lines(p_account_id, p_day) o where o.state = 'open'),
    'left_out', coalesce((select sum(o.amount) from {{schema}}.bank_open_lines(p_account_id, p_day) o
      where o.state = 'left_out'), 0),
    'later', coalesce((select sum(o.amount) from {{schema}}.bank_open_lines(p_account_id, p_day) o
      where o.state = 'later'), 0))
  from {{schema}}.bank_starts s where s.account_id = p_account_id;
$$;

-- Matching ------------------------------------------------------------------------------------------------------

-- Lines of the bank with lines of the books that make the same sum. `p_entries`: [{entry, line}]. Lines of one
-- side alone may also cancel each other: a mistake of the bank and its correction.
create function {{schema}}.match_lines(
  p_id uuid, p_account_id uuid, p_line_ids uuid[], p_entries jsonb default '[]', p_how text default 'person'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_lines uuid[] := array(select distinct unnest(p_line_ids));
  v_bank numeric;
  v_books numeric;
  v_count int;
  v_wanted int;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_account(p_account_id);
  if exists (select 1 from {{schema}}.bank_matches where id = p_id) then
    return p_id;
  end if;
  if jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'Choose what belongs together' using errcode = '23514';
  end if;
  select count(*), coalesce(sum(amount_minor), 0) into v_count, v_bank from {{schema}}.statement_lines
  where id = any (v_lines) and account_id = p_account_id and left_out_at is null;
  if v_count <> cardinality(v_lines) then
    raise exception 'A line of the statement is not there any more. Open the page again.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.bank_match_lines where line_id = any (v_lines)) then
    raise exception 'A line of the statement is matched already. Open the page again.' using errcode = '23505';
  end if;
  -- Whoever cancels one of these entries now waits until this is done, and undoes it then.
  perform 1 from {{schema}}.journal_entries e
  where e.id in (select (x ->> 'entry')::uuid from jsonb_array_elements(p_entries) x) order by e.id for update;
  select count(distinct (x ->> 'entry', x ->> 'line')) into v_wanted from jsonb_array_elements(p_entries) x;
  select count(*), coalesce(sum(l.debit_minor - l.credit_minor), 0) into v_count, v_books
  from {{schema}}.journal_lines l
  where l.account_id = p_account_id and l.debit_minor + l.credit_minor > 0
    and (l.entry_id, l.line_no) in (select (x ->> 'entry')::uuid, (x ->> 'line')::int from jsonb_array_elements(p_entries) x);
  if v_count <> v_wanted then
    raise exception 'An entry is not on this account' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.bank_match_entries m where (m.entry_id, m.line_no) in
    (select (x ->> 'entry')::uuid, (x ->> 'line')::int from jsonb_array_elements(p_entries) x)) then
    raise exception 'An entry is matched already. Open the page again.' using errcode = '23505';
  end if;
  if exists (select 1 from jsonb_array_elements(p_entries) x
    join {{schema}}.journal_entries r on r.corrects_id = (x ->> 'entry')::uuid) then
    raise exception 'This entry was cancelled in the meantime.' using errcode = '23514';
  end if;
  if cardinality(v_lines) + v_wanted < 2 then
    raise exception 'Choose what belongs together' using errcode = '23514';
  end if;
  if v_bank <> v_books then
    raise exception 'The amounts are not the same.' using errcode = '23514',
      detail = jsonb_build_object('off', v_bank - v_books)::text;
  end if;
  insert into {{schema}}.bank_matches (id, account_id, how) values (p_id, p_account_id, p_how);
  insert into {{schema}}.bank_match_lines (match_id, line_id) select p_id, unnest(v_lines);
  insert into {{schema}}.bank_match_entries (match_id, entry_id, line_no)
  select distinct p_id, (x ->> 'entry')::uuid, (x ->> 'line')::int from jsonb_array_elements(p_entries) x;
  return p_id;
end;
$$;

create function {{schema}}.undo_match(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m {{schema}}.bank_matches;
begin
  perform {{schema}}.require_office();
  select * into m from {{schema}}.bank_matches where id = p_id;
  if not found then
    return;
  end if;
  perform {{schema}}.hold_account(m.account_id);
  if exists (select 1 from {{schema}}.bank_matches where id = p_id and report_id is not null) then
    raise exception 'This belongs to a finished report.' using errcode = '23514';
  end if;
  delete from {{schema}}.bank_matches where id = p_id;
end;
$$;

-- An entry that is cancelled is not at the bank any more, unless the report is finished: then the report
-- stays, and the cancellation stands open in the next one.
create function {{schema}}.undo_matches_of_cancelled()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from {{schema}}.bank_matches m using {{schema}}.bank_match_entries x
  where x.entry_id = new.corrects_id and m.id = x.match_id and m.report_id is null;
  return null;
end;
$$;
create trigger journal_entries_undo_matches after insert on {{schema}}.journal_entries
  for each row when (new.corrects_id is not null) execute function {{schema}}.undo_matches_of_cancelled();

-- A line that never comes into the books needs a reason; null takes it in again.
create function {{schema}}.leave_out_line(p_line_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.statement_lines;
begin
  perform {{schema}}.require_office();
  select * into l from {{schema}}.statement_lines where id = p_line_id;
  if not found then
    raise exception 'A line of the statement is not there any more. Open the page again.' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_account(l.account_id);
  if l.day <= {{schema}}.matched_up_to(l.account_id) then
    raise exception 'This belongs to a finished report.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.bank_match_lines where line_id = p_line_id) then
    raise exception 'A line of the statement is matched already. Open the page again.' using errcode = '23505';
  end if;
  if p_reason is not null and length(trim(p_reason)) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  update {{schema}}.statement_lines set left_out_reason = trim(p_reason),
    left_out_by = case when p_reason is not null then auth.uid() end,
    left_out_at = case when p_reason is not null then {{schema}}.clock() end
  where id = p_line_id;
end;
$$;

-- What a line probably is ----------------------------------------------------------------------------------------

-- Internal: how many words of the first text stand in the second one. Words every payment has do not count.
create function {{schema}}.shared_words(p_words text, p_text text)
returns int language sql immutable set search_path = '' as $$
  select count(distinct w)::int from regexp_split_to_table(lower(coalesce(p_words, '')), '[^[:alnum:]]+') w
  where length(w) >= 4 and position(w in lower(coalesce(p_text, ''))) > 0
    and w not in ('payment', 'invoice', 'bill', 'from', 'with', 'bank', 'cash', 'mobile', 'money', 'transfer',
      'transaction', 'deposit', 'account', 'customer', 'supplier', 'company', 'limited', 'enterprise', 'services',
      'group', 'paid', 'received', 'refund', 'charge', 'this', 'that', 'the');
$$;

-- For every open line of the bank the one thing it most likely is. `entry`: the same amount in the books, at
-- most 60 days before or 10 days after. `rule`: one of the client's rules. `invoice` and `bill`: an open one of
-- that amount. `different`: an entry that looks the same with another amount. `sure` when nothing else fits.
create function {{schema}}.bank_suggestions(p_account_id uuid)
returns table (
  line_id uuid, kind text, sure boolean, entry_id uuid, line_nos int[], rule_id uuid, document_id uuid
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_lines uuid[] := '{}';
  v_entries uuid[] := '{}';
  -- The parts of entries that a line has already: "entry number".
  v_parts text[] := '{}';
  hit record;
begin
  if (select auth.uid()) is not null and not {{schema}}.can_read_books() then
    return;
  end if;
  for hit in
    with open_lines as materialized (
      select o.id, o.day, o.amount, o.text || ' ' || coalesce(o.reference, '') as text
      from {{schema}}.bank_open_lines(p_account_id) o where o.state = 'open'
    ),
    span as (select min(day) as first, max(day) as last from open_lines),
    -- One line of an entry, or all its lines on this account together (an amount and its fee).
    entries as materialized (
      select l.entry_id, array[l.line_no] as nos, l.entry_date, l.debit_minor - l.credit_minor as amount
      from {{schema}}.journal_lines l cross join span s
      where l.account_id = p_account_id and l.entry_date between s.first - 60 and s.last + 10
        and l.debit_minor + l.credit_minor > 0
      union all
      select l.entry_id, array_agg(l.line_no order by l.line_no), l.entry_date, sum(l.debit_minor - l.credit_minor)::bigint
      from {{schema}}.journal_lines l cross join span s
      where l.account_id = p_account_id and l.entry_date between s.first - 60 and s.last + 10
        and l.debit_minor + l.credit_minor > 0
      group by l.entry_id, l.entry_date having count(*) > 1
    ),
    pairs as (
      select o.id, o.day, e.entry_id, e.nos, e.entry_date, abs(o.day - e.entry_date) as days, o.text
      from open_lines o join entries e on e.amount = o.amount and e.entry_date between o.day - 60 and o.day + 10
      where not exists (select 1 from {{schema}}.bank_match_entries m where m.entry_id = e.entry_id and m.line_no = any (e.nos))
        and not exists (select 1 from {{schema}}.journal_entries r where r.corrects_id = e.entry_id)
    ),
    rated as (
      select p.*, j.entry_no, j.corrects_id, {{schema}}.shared_words(concat_ws(' ', j.memo, m.reference, (
          select string_agg(distinct k.name, ' ') from {{schema}}.journal_lines z
          join {{schema}}.counterparties k on k.id = z.contact_id where z.entry_id = p.entry_id)), p.text) as words
      from pairs p join {{schema}}.journal_entries j on j.id = p.entry_id
      left join {{schema}}.money_entries m on j.source_kind = 'money' and m.id = j.source_id
    )
    select r.id, r.entry_id, r.nos,
      -- Each part of an entry can have its own line of the bank, but the whole of it only alone.
      count(*) over (partition by r.id) = 1 and count(*) over (partition by r.entry_id, r.nos) = 1
        and (count(*) filter (where cardinality(r.nos) > 1) over (partition by r.entry_id) = 0
          or count(*) over (partition by r.entry_id) = 1)
        and (r.days <= 5 or r.words > 0)
      -- Words decide between several of the same amount.
      or r.words > 0 and r.days <= 5 and rank() over (partition by r.id order by r.words desc) = 1
        and count(*) filter (where r.words > 0) over (partition by r.id) = 1
        and count(*) filter (where r.words > 0) over (partition by r.entry_id, r.nos) = 1
        and (count(*) filter (where cardinality(r.nos) > 1) over (partition by r.entry_id) = 0
          or count(*) over (partition by r.entry_id) = 1) as sure
    from rated r
    -- The cancellation of a matched entry is a line like any other; of an open one it is nothing.
    where r.corrects_id is null or exists (select 1 from {{schema}}.bank_match_entries m where m.entry_id = r.corrects_id)
    order by least(r.words, 3) * 10 - r.days desc, r.day, r.id, r.entry_no
  loop
    if hit.id = any (v_lines) or v_parts && array(select concat_ws(' ', hit.entry_id, no) from unnest(hit.nos) no) then
      continue;
    end if;
    v_parts := v_parts || array(select concat_ws(' ', hit.entry_id, no) from unnest(hit.nos) no);
    v_lines := v_lines || hit.id;
    v_entries := v_entries || hit.entry_id;
    line_id := hit.id;
    kind := 'entry';
    sure := hit.sure;
    entry_id := hit.entry_id;
    line_nos := hit.nos;
    return next;
  end loop;

  return query
  with rest as materialized (
    select o.id, o.day, o.amount, o.text || ' ' || coalesce(o.reference, '') as text, a.currency
    from {{schema}}.bank_open_lines(p_account_id) o join {{schema}}.accounts a on a.id = p_account_id
    where o.state = 'open' and o.id <> all (v_lines)
  ),
  ruled as (
    select distinct on (r.id) r.id, b.id as rule from rest r
    join {{schema}}.bank_rules b on (b.account_id is null or b.account_id = p_account_id)
      and b.direction = case when r.amount > 0 then 'in' else 'out' end
      and position(lower(trim(b.contains)) in lower(r.text)) > 0
    order by r.id, length(b.contains) desc, b.created_at, b.id
  ),
  papers as (
    select r.id, 'invoice'::text as what, i.id as paper,
      {{schema}}.shared_words(concat_ws(' ', c.name, i.number::text, i.prefix || lpad(i.number::text, 6, '0')), r.text) as words
    from rest r join {{schema}}.open_invoices i on r.amount > 0 and i.open_minor = r.amount and i.currency = r.currency
      and i.issue_date <= r.day + 10
    join {{schema}}.counterparties c on c.id = i.contact_id
    union all
    select r.id, 'bill', b.id, {{schema}}.shared_words(concat_ws(' ', c.name, b.number), r.text)
    from rest r join {{schema}}.open_bills o on r.amount < 0 and o.open_minor = -r.amount and o.currency = r.currency
    join {{schema}}.bills b on b.id = o.id
    join {{schema}}.counterparties c on c.id = b.contact_id
  ),
  best as (
    select distinct on (p.id) p.id, p.what, p.paper, p.words,
      count(*) over (partition by p.id) as many, count(*) over (partition by p.paper) as lines
    from papers p order by p.id, p.words desc, p.paper
  ),
  -- The same day or nearly, the same words, another amount.
  other as (
    select distinct on (r.id) r.id, l.entry_id, l.line_no
    from rest r
    join {{schema}}.journal_lines l on l.account_id = p_account_id and l.entry_date between r.day - 10 and r.day + 5
      and l.debit_minor + l.credit_minor > 0 and sign(l.debit_minor - l.credit_minor) = sign(r.amount)
      and l.debit_minor - l.credit_minor <> r.amount
    join {{schema}}.journal_entries e on e.id = l.entry_id and e.corrects_id is null
    left join {{schema}}.money_entries m on e.source_kind = 'money' and m.id = e.source_id
    where l.entry_id <> all (v_entries)
      and not exists (select 1 from {{schema}}.bank_match_entries x where x.entry_id = l.entry_id and x.line_no = l.line_no)
      and not exists (select 1 from {{schema}}.journal_entries x where x.corrects_id = e.id)
      and {{schema}}.shared_words(concat_ws(' ', e.memo, m.reference, (
        select string_agg(distinct k.name, ' ') from {{schema}}.journal_lines z
        join {{schema}}.counterparties k on k.id = z.contact_id where z.entry_id = e.id)), r.text) > 0
    order by r.id, abs(r.day - l.entry_date), abs(abs(r.amount) - (l.debit_minor + l.credit_minor)), e.entry_no
  )
  select r.id,
    case when b.words > 0 then b.what when u.rule is not null then 'rule' when t.entry_id is not null then 'different'
      else b.what end,
    case when b.words > 0 then b.many = 1 and b.lines = 1 else u.rule is not null end,
    case when coalesce(b.words, 0) = 0 and u.rule is null then t.entry_id end,
    case when coalesce(b.words, 0) = 0 and u.rule is null and t.entry_id is not null then array[t.line_no] end,
    case when coalesce(b.words, 0) = 0 then u.rule end,
    case when b.words > 0 or (u.rule is null and t.entry_id is null) then b.paper end
  from rest r
  left join ruled u on u.id = r.id
  left join best b on b.id = r.id
  left join other t on t.id = r.id
  where u.rule is not null or b.paper is not null or t.entry_id is not null;
end;
$$;

-- Says yes to every suggestion that is sure and only needs a match. Rules and payments book something, so
-- a person looks at each of them.
create function {{schema}}.match_sure(p_account_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v int := 0;
  x record;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_account(p_account_id);
  for x in select * from {{schema}}.bank_suggestions(p_account_id) b where b.kind = 'entry' and b.sure loop
    perform {{schema}}.match_lines(gen_random_uuid(), p_account_id, array[x.line_id], (
      select jsonb_agg(jsonb_build_object('entry', x.entry_id, 'line', n)) from unnest(x.line_nos) n), 'suggested');
    v := v + 1;
  end loop;
  return v;
end;
$$;

-- Into the books --------------------------------------------------------------------------------------------------

-- A line of the bank that the books do not have is entered and matched in one step. `p`: {as, date, ...}:
--   money: {parts: [{account, amount, tax, ...}], contact, memo, rate, divides}
--   move: {account, amount (in the currency of that account)}
--   invoice, bill: {document}
--   difference: {entries: [{entry, line}], account, memo}: entries that nearly fit, and what is missing
create function {{schema}}.enter_line(p_id uuid, p_line_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.statement_lines;
  a {{schema}}.accounts;
  o {{schema}}.accounts;
  b {{schema}}.bills;
  v_day date;
  v_amount bigint;
  v_side text;
  v_memo text := coalesce(nullif(trim(coalesce(p ->> 'memo', '')), ''), null);
  v_rate numeric := (p ->> 'rate')::numeric;
  v_divides boolean := coalesce((p ->> 'divides')::boolean, false);
  v_entries jsonb := '[]';
  v_books bigint;
begin
  perform {{schema}}.require_office();
  select * into l from {{schema}}.statement_lines where id = p_line_id;
  if not found then
    raise exception 'A line of the statement is not there any more. Open the page again.' using errcode = 'P0002';
  end if;
  v_day := coalesce((p ->> 'date')::date, l.day);
  perform {{schema}}.hold_month(v_day);
  a := {{schema}}.hold_account(l.account_id);
  if exists (select 1 from {{schema}}.bank_matches where id = p_id) then
    return p_id;
  end if;
  if exists (select 1 from {{schema}}.bank_match_lines where line_id = p_line_id) then
    raise exception 'A line of the statement is matched already. Open the page again.' using errcode = '23505';
  end if;
  v_amount := abs(l.amount_minor);
  v_side := case when l.amount_minor > 0 then 'in' else 'out' end;
  v_memo := coalesce(v_memo, nullif(left(l.text, 500), ''));

  case p ->> 'as'
  when 'money' then
    perform {{schema}}.record_money(p_id, v_side, v_day, a.id, v_amount, p -> 'parts', (p ->> 'contact')::uuid,
      v_memo, l.reference, v_rate, v_divides);
  when 'move' then
    select * into o from {{schema}}.accounts where id = (p ->> 'account')::uuid;
    if v_side = 'in' then
      perform {{schema}}.move_money(p_id, v_day, o.id, a.id,
        case when o.currency = a.currency then v_amount else (p ->> 'amount')::bigint end, v_memo, v_rate, v_divides, v_amount);
    else
      perform {{schema}}.move_money(p_id, v_day, a.id, o.id, v_amount, v_memo, v_rate, v_divides,
        case when o.currency = a.currency then v_amount else (p ->> 'amount')::bigint end);
    end if;
  when 'invoice' then
    if v_side <> 'in' then
      raise exception 'Only money that came in pays an invoice' using errcode = '23514';
    end if;
    perform {{schema}}.record_sales_payment(p_id, (p ->> 'document')::uuid, v_amount, a.type, a.id, v_day,
      l.reference, v_rate, v_divides, true);
  when 'bill' then
    if v_side <> 'out' then
      raise exception 'Only money that went out pays a bill' using errcode = '23514';
    end if;
    select * into b from {{schema}}.bills where id = (p ->> 'document')::uuid;
    perform {{schema}}.pay_supplier(p_id, b.contact_id, v_amount, a.type, a.id, v_day,
      jsonb_build_array(jsonb_build_object('bill', b.id, 'amount', v_amount)), l.reference, v_rate, v_divides);
  when 'difference' then
    v_entries := p -> 'entries';
    select sum(j.debit_minor - j.credit_minor) into v_books from {{schema}}.journal_lines j
    where j.account_id = a.id and (j.entry_id, j.line_no) in
      (select (x ->> 'entry')::uuid, (x ->> 'line')::int from jsonb_array_elements(v_entries) x);
    if v_books is null or v_books = l.amount_minor then
      raise exception 'Choose what belongs together' using errcode = '23514';
    end if;
    v_amount := abs(l.amount_minor - v_books);
    perform {{schema}}.record_money(p_id, case when l.amount_minor > v_books then 'in' else 'out' end, v_day, a.id,
      v_amount, jsonb_build_array(jsonb_build_object('account', p ->> 'account', 'amount', v_amount)), null,
      v_memo, l.reference, v_rate, v_divides);
  else
    raise exception 'Choose what this line is' using errcode = '23514';
  end case;

  -- The new entry on this account: its amount, not a fee that was entered with it.
  select v_entries || jsonb_agg(jsonb_build_object('entry', j.entry_id, 'line', j.line_no)) into v_entries
  from {{schema}}.journal_lines j join {{schema}}.journal_entries e on e.id = j.entry_id
  where e.source_kind = 'money' and e.source_id = p_id and e.purpose = 'booking' and j.account_id = a.id
    and j.debit_minor + j.credit_minor > 0;
  return {{schema}}.match_lines(p_id, a.id, array[p_line_id], v_entries, 'entered');
end;
$$;

create function {{schema}}.save_bank_rule(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_in boolean := p ->> 'direction' = 'in';
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p ->> 'contains', ''))) < 2 then
    raise exception 'Enter at least two letters of the text' using errcode = '23514';
  end if;
  if not {{schema}}.fits_money((p ->> 'category')::uuid, case when v_in then 'in' else 'out' end) then
    raise exception 'Choose a category' using errcode = '23514';
  end if;
  insert into {{schema}}.bank_rules as r (id, contains, direction, account_id, category_id, contact_id, memo)
  values (p_id, trim(p ->> 'contains'), case when v_in then 'in' else 'out' end, (p ->> 'account')::uuid,
    (p ->> 'category')::uuid, (p ->> 'contact')::uuid, nullif(trim(coalesce(p ->> 'memo', '')), ''))
  on conflict (id) do update set contains = excluded.contains, direction = excluded.direction,
    account_id = excluded.account_id, category_id = excluded.category_id, contact_id = excluded.contact_id,
    memo = excluded.memo;
  return p_id;
end;
$$;
create function {{schema}}.delete_bank_rule(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  delete from {{schema}}.bank_rules where id = p_id;
end;
$$;

-- Finishing -----------------------------------------------------------------------------------------------------------

-- FIN-28. `p_bank_minor` is what the bank says for the end of that day. It must be what the lines add up to, every
-- line must be matched or left out with a reason, and what was off at the start needs a reason as well. What
-- the books have and the bank does not is listed line by line.
create function {{schema}}.finish_matching(p_id uuid, p_account_id uuid, p_day date, p_bank_minor bigint, p_reason text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a {{schema}}.accounts;
  v_done date;
  f jsonb;
begin
  perform {{schema}}.require_office();
  a := {{schema}}.hold_account(p_account_id);
  if exists (select 1 from {{schema}}.bank_reports where id = p_id) then
    return p_id;
  end if;
  if p_day is null or p_bank_minor is null then
    raise exception 'Enter the day and the balance of the bank' using errcode = '23514';
  end if;
  if p_day > {{schema}}.business_today() then
    raise exception 'This day has not come yet' using errcode = '23514';
  end if;
  v_done := {{schema}}.matched_up_to(p_account_id);
  if p_day <= v_done then
    raise exception 'This account is finished up to % already.', to_char(v_done, 'FMDD FMMonth YYYY') using errcode = '23514';
  end if;
  -- One question, so everything in the report is from the same moment.
  select {{schema}}.bank_state(p_account_id, p_day) || jsonb_build_object(
    'account', a.name, 'currency', a.currency,
    'lines', (select count(*) from {{schema}}.statement_lines l where l.account_id = p_account_id
      and l.day <= p_day and (v_done is null or l.day > v_done)),
    'entry_list', coalesce((select jsonb_agg(jsonb_build_object('no', o.entry_no, 'day', o.entry_date, 'memo', o.memo,
        'contact', o.contact, 'amount', o.amount) order by o.entry_date, o.entry_no, o.line_no)
      from {{schema}}.bank_open_entries(p_account_id, p_day) o), '[]'),
    'line_list', coalesce((select jsonb_agg(jsonb_build_object('day', o.day, 'text', o.text, 'amount', o.amount,
        'state', o.state, 'reason', o.reason) order by o.day, o.n)
      from {{schema}}.bank_open_lines(p_account_id, p_day) o where o.state <> 'open'), '[]')) into f;
  if f is null or p_day < (f ->> 'first_day')::date then
    raise exception 'There is no statement for this day yet' using errcode = '23514';
  end if;
  if (f ->> 'open_count')::int > 0 then
    raise exception '% of the statement are not in the books yet.', case when (f ->> 'open_count')::int = 1
      then '1 line' else (f ->> 'open_count') || ' lines' end using errcode = '23514', detail = 'open';
  end if;
  if (f ->> 'bank')::bigint <> p_bank_minor then
    raise exception 'The lines of the statement do not add up to this balance.' using errcode = '23514',
      detail = jsonb_build_object('lines', (f ->> 'bank')::bigint)::text;
  end if;
  if (f ->> 'start_off')::bigint <> 0 and length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Before the first statement, the books and the bank were not the same. Write down why.'
      using errcode = '23514', detail = 'start';
  end if;
  -- Never seen: the steps between the two balances always add up.
  if (f ->> 'books')::bigint <> (f ->> 'bank')::bigint + (f ->> 'start_off')::bigint + (f ->> 'entries')::bigint
    - (f ->> 'open')::bigint - (f ->> 'left_out')::bigint - (f ->> 'later')::bigint then
    raise exception 'The difference cannot be explained. Tell Corex.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.bank_reports (id, account_id, up_to, bank_minor, books_minor, figures, reason)
  values (p_id, p_account_id, p_day, p_bank_minor, (f ->> 'books')::bigint, f, nullif(trim(coalesce(p_reason, '')), ''));
  update {{schema}}.bank_matches m set report_id = p_id
  where m.account_id = p_account_id and m.report_id is null and (
    exists (select 1 from {{schema}}.bank_match_lines x join {{schema}}.statement_lines l on l.id = x.line_id
      where x.match_id = m.id and l.day <= p_day)
    or not exists (select 1 from {{schema}}.bank_match_lines x where x.match_id = m.id)
      and not exists (select 1 from {{schema}}.bank_match_entries x join {{schema}}.journal_lines l using (entry_id, line_no)
        where x.match_id = m.id and l.entry_date > p_day));
  return p_id;
end;
$$;

-- Only the last report, with a reason. It is kept, marked as taken back.
create function {{schema}}.take_back_matching(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.bank_reports;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into r from {{schema}}.bank_reports where id = p_id;
  if not found then
    raise exception 'This report was not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(r.up_to);
  perform {{schema}}.hold_account(r.account_id);
  select * into r from {{schema}}.bank_reports where id = p_id;
  if r.taken_back_at is not null then
    raise exception 'This report was taken back already.' using errcode = '23514';
  end if;
  if r.up_to <> {{schema}}.matched_up_to(r.account_id) then
    raise exception 'Only the latest report can be taken back.' using errcode = '23514';
  end if;
  update {{schema}}.bank_matches set report_id = null where report_id = p_id;
  update {{schema}}.bank_reports set taken_back_reason = trim(p_reason), taken_back_by = auth.uid(),
    taken_back_name = {{schema}}.my_name(), taken_back_at = {{schema}}.clock() where id = p_id;
end;
$$;

-- Counting cash ---------------------------------------------------------------------------------------------------------

-- What the books say is in a cash box at the end of a day.
create function {{schema}}.balance_of(p_account_id uuid, p_day date default null)
returns bigint language sql stable security invoker set search_path = '' as $$
  select coalesce(sum(l.debit_minor - l.credit_minor), 0)::bigint from {{schema}}.journal_lines l
  where l.account_id = p_account_id and l.entry_date <= coalesce(p_day, 'infinity'::date);
$$;

-- FIN-71. `p_books_seen` is what the person saw as the balance of the books. When something was entered in the
-- meantime, by another count too, it is refused and shown again: nothing is booked for a difference nobody saw.
create function {{schema}}.count_cash(
  p_id uuid, p_account_id uuid, p_day date, p_counted_minor bigint, p_books_seen bigint, p_reason text default null,
  p_pieces jsonb default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  a {{schema}}.accounts;
  v_books bigint;
  v_off bigint;
  v_entry uuid;
  v_rate record;
  v_no bigint;
begin
  perform {{schema}}.require_office();
  if p_day is null or coalesce(p_counted_minor, -1) < 0 then
    raise exception 'Enter what you counted' using errcode = '23514';
  end if;
  if p_day > {{schema}}.business_today() then
    raise exception 'This day has not come yet' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(p_day);
  a := {{schema}}.hold_account(p_account_id, array['cash']);
  if exists (select 1 from {{schema}}.cash_counts where id = p_id) then
    return p_id;
  end if;
  if exists (select 1 from {{schema}}.cash_counts where account_id = p_account_id and day > p_day) then
    raise exception 'This cash box was counted after that day already.' using errcode = '23514';
  end if;
  -- Nobody books between the look at the balance and the difference.
  insert into {{schema}}.number_sequences as n (name, last_number) values ('journal', 0)
  on conflict (name) do update set last_number = n.last_number returning n.last_number into v_no;
  v_books := {{schema}}.balance_of(p_account_id, p_day);
  if v_books is distinct from p_books_seen then
    raise exception 'Something was entered in the meantime. Look at the difference again.' using errcode = '23514',
      detail = jsonb_build_object('books', v_books)::text;
  end if;
  v_off := p_counted_minor - v_books;
  if v_off <> 0 then
    if length(trim(coalesce(p_reason, ''))) = 0 then
      raise exception 'Write down why there is a difference' using errcode = '23514', detail = 'reason';
    end if;
    v_rate := {{schema}}.rate_on(a.currency, p_day, p_rate, p_rate_divides);
    v_entry := {{schema}}.book(p_day, 'cash_count', p_id, jsonb_build_array(
      jsonb_build_object('account', a.id, 'currency', a.currency, 'rate', v_rate.rate, 'divides', v_rate.divides,
        case when v_off > 0 then 'debit' else 'credit' end, abs(v_off)),
      jsonb_build_object('key', 'cash_difference', 'currency', a.currency, 'rate', v_rate.rate, 'divides', v_rate.divides,
        case when v_off > 0 then 'credit' else 'debit' end, abs(v_off))), trim(p_reason));
    v_no := v_no + 1;
  end if;
  insert into {{schema}}.cash_counts (id, account_id, day, counted_minor, books_minor, difference_minor, reason, pieces,
    entry_id, last_entry_no)
  values (p_id, p_account_id, p_day, p_counted_minor, v_books, v_off, nullif(trim(coalesce(p_reason, '')), ''),
    p_pieces, v_entry, v_no);
  return p_id;
end;
$$;

-- What was entered after a count for that day or a day before it. The report stays, and the next count shows it.
create function {{schema}}.after_count(p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('entries', count(distinct l.entry_id), 'amount', coalesce(sum(l.debit_minor - l.credit_minor), 0))
  from {{schema}}.cash_counts c
  join {{schema}}.journal_lines l on l.account_id = c.account_id and l.entry_date <= c.day and l.debit_minor + l.credit_minor > 0
  join {{schema}}.journal_entries e on e.id = l.entry_id and e.entry_no > c.last_entry_no
  where c.id = p_id;
$$;

-- What waits: for the page of the accounts, the home page and later the closing of a month.
create function {{schema}}.bank_work()
returns table (
  account_id uuid, name text, type text, open_lines int, first_open date, up_to date, last_line date, last_count date, moves boolean
)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.name, a.type,
    (select count(*) from {{schema}}.bank_open_lines(a.id) o where o.state = 'open')::int,
    (select min(o.day) from {{schema}}.bank_open_lines(a.id) o where o.state = 'open'),
    {{schema}}.matched_up_to(a.id),
    (select max(l.day) from {{schema}}.statement_lines l where l.account_id = a.id),
    (select max(c.day) from {{schema}}.cash_counts c where c.account_id = a.id),
    -- Anything entered since the last time it was matched or counted.
    exists (select 1 from {{schema}}.journal_lines l where l.account_id = a.id
      and l.entry_date > coalesce({{schema}}.matched_up_to(a.id),
        (select max(c.day) from {{schema}}.cash_counts c where c.account_id = a.id), '-infinity'::date))
  from {{schema}}.accounts a
  where a.type <> 'staff' and a.active and (select {{schema}}.can_read_books());
$$;

-- The connection point ------------------------------------------------------------------------------------------------------

-- Only the server calls these. The key arrives encrypted and never goes back to a person.
create function {{schema}}.save_connection(p_account_id uuid, p_company text, p_cipher text, p_actor uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  perform {{schema}}.hold_account(p_account_id);
  insert into {{schema}}.connections as c (account_id, company, created_by) values (p_account_id, p_company, p_actor)
  on conflict (account_id) do update set company = excluded.company, state = 'on', problem = null
  returning c.id into v;
  insert into {{schema}}.connection_keys as k (connection_id, cipher) values (v, p_cipher)
  on conflict (connection_id) do update set cipher = excluded.cipher;
  return v;
end;
$$;
create function {{schema}}.connections_to_ask(p_account_id uuid default null)
returns table (id uuid, account_id uuid, company text, cipher text, last_day date, currency text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.account_id, c.company, k.cipher,
    (select max(l.day) from {{schema}}.statement_lines l where l.account_id = c.account_id), a.currency
  from {{schema}}.connections c join {{schema}}.connection_keys k on k.connection_id = c.id
  join {{schema}}.accounts a on a.id = c.account_id
  where c.state = 'on' and a.active and (p_account_id is null or c.account_id = p_account_id)
  order by c.last_at nulls first, c.id limit 50;
$$;
create function {{schema}}.connection_asked(p_id uuid, p_problem text default null)
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.connections set last_at = {{schema}}.clock(), problem = left(p_problem, 200) where id = p_id;
$$;
-- Ending it forgets the key at once.
create function {{schema}}.end_connection(p_account_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  delete from {{schema}}.connection_keys k using {{schema}}.connections c
  where c.id = k.connection_id and c.account_id = p_account_id;
  update {{schema}}.connections set state = 'off', problem = null where account_id = p_account_id;
end;
$$;

-- Access ------------------------------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['bank_columns', 'bank_starts', 'statements', 'statement_lines', 'statement_seen',
    'bank_reports', 'bank_matches', 'bank_match_lines', 'bank_match_entries', 'bank_rules', 'cash_counts', 'connections'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  -- Nobody reads the keys, the server neither: it gets them from its function.
  execute 'alter table {{schema}}.connection_keys enable row level security';
  execute 'revoke all on {{schema}}.connection_keys from authenticated, service_role';
  -- The lines of a statement are not work of a person; the statement is.
  foreach t in array array['bank_starts', 'statements', 'bank_reports', 'bank_matches', 'bank_rules', 'cash_counts', 'connections'] loop
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
  end loop;
  foreach f in array array[
    'take_statement(uuid, uuid, jsonb)', 'take_back_statement(uuid)', 'matched_up_to(uuid)',
    'bank_open_entries(uuid, date)', 'bank_open_lines(uuid, date)', 'bank_state(uuid, date)',
    'match_lines(uuid, uuid, uuid[], jsonb, text)', 'undo_match(uuid)', 'leave_out_line(uuid, text)',
    'bank_suggestions(uuid)', 'match_sure(uuid)', 'enter_line(uuid, uuid, jsonb)', 'save_bank_rule(uuid, jsonb)',
    'delete_bank_rule(uuid)', 'finish_matching(uuid, uuid, date, bigint, text)', 'take_back_matching(uuid, text)',
    'balance_of(uuid, date)', 'count_cash(uuid, uuid, date, bigint, bigint, text, jsonb, numeric, boolean)',
    'after_count(uuid)', 'bank_work()', 'end_connection(uuid)'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['save_connection(uuid, text, text, uuid)', 'connections_to_ask(uuid)', 'connection_asked(uuid, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to service_role';
  end loop;
end;
$$;
