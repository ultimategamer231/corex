-- Corex Finance, what comes back regularly (docs/finance-plan.md, block F6): repeating invoices and bills,
-- reminders, and what was sent. FIN-22, FIN-23.

-- A public demo never sends anything and never plans it.
create function {{schema}}.is_demo()
returns boolean language sql stable security definer set search_path = '' as $$
  select to_regprocedure('{{schema}}.demo_prepare()') is not null;
$$;

-- What was sent ----------------------------------------------------------------------------------------

-- One row for each message. An email waits here until the server hands it over; for WhatsApp the person
-- presses send, so the row only says that it was opened.
create table {{schema}}.messages (
  id uuid primary key,
  document_kind text not null check (document_kind in ('invoice', 'quote', 'credit_note', 'receipt', 'statement')),
  document_id uuid not null,
  -- The days of a statement.
  params jsonb not null default '{}',
  contact_id uuid not null references {{schema}}.counterparties (id),
  reminder boolean not null default false,
  -- The reminder rule it belongs to; empty when somebody sent it by hand.
  step_id uuid,
  channel text not null check (channel in ('email', 'whatsapp')),
  to_address text not null check (length(to_address) <= 254),
  subject text check (length(subject) <= 200),
  words text not null check (length(trim(words)) between 1 and 4000),
  state text not null default 'waiting' check (state in ('waiting', 'sending', 'sent', 'failed', 'opened', 'not_needed')),
  tries int not null default 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  problem text check (length(problem) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default {{schema}}.clock(),
  check (step_id is null or reminder),
  check (not reminder or document_kind = 'invoice'),
  check ((channel = 'whatsapp') = (state = 'opened'))
);
-- FIN-23: a rule reminds about an invoice once.
create unique index messages_step_idx on {{schema}}.messages (document_id, step_id) where step_id is not null;
create index messages_document_idx on {{schema}}.messages (document_id, created_at);
create index messages_waiting_idx on {{schema}}.messages (created_at) where state in ('waiting', 'sending');
create index messages_contact_idx on {{schema}}.messages (contact_id, created_at);

-- Reminders ----------------------------------------------------------------------------------------------

alter table {{schema}}.business
  -- 'list': the person sees who to remind. 'email': those with an address get it without anybody's help.
  add column reminders text not null default 'list' check (reminders in ('off', 'list', 'email'));
alter table {{schema}}.counterparties
  -- Some customers are never reminded.
  add column remind boolean not null default true;

create table {{schema}}.reminder_steps (
  id uuid primary key default gen_random_uuid(),
  -- Days after the last day to pay; below zero is before it.
  days int not null check (days between -30 and 180),
  subject text not null check (length(trim(subject)) between 1 and 200),
  words text not null check (length(trim(words)) between 1 and 2000),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index reminder_steps_days_idx on {{schema}}.reminder_steps (days) where active;
alter table {{schema}}.messages add foreign key (step_id) references {{schema}}.reminder_steps (id);
create index messages_steps_idx on {{schema}}.messages (step_id) where step_id is not null;

-- The words to start with. The client changes them.
create function {{schema}}.fill_reminder_steps()
returns void language sql security definer set search_path = '' as $$
  insert into {{schema}}.reminder_steps (days, subject, words)
  select x.days, x.subject, x.words from (values
    (-3, 'Invoice {number} is due on {day}',
      E'Hello {name},\n\nA short reminder: invoice {number} of {amount} is due on {day}.\n\nIf you have paid already, thank you. Then you can ignore this message.\n\n{business}'),
    (3, 'Invoice {number} was due on {day}',
      E'Hello {name},\n\nInvoice {number} was due on {day}, and {amount} is still open. Please pay it when you can.\n\nIf you have paid already, tell us how, so that we can find it.\n\n{business}'),
    (14, 'Please pay invoice {number}',
      E'Hello {name},\n\nInvoice {number} has been open since {day}. We are still waiting for {amount}.\n\nPlease pay it this week, or call us if something is wrong with the invoice.\n\n{business}')
  ) as x (days, subject, words)
  where not exists (select 1 from {{schema}}.reminder_steps);
$$;
select {{schema}}.fill_reminder_steps();

-- `p_steps`: [{id, days, subject, words}] is the whole list. A rule that is missing from it stops.
create function {{schema}}.save_reminders(p_mode text, p_steps jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) > 10 then
    raise exception 'Use at most ten reminders' using errcode = '23514';
  end if;
  if (select count(*) <> count(distinct x ->> 'days') from jsonb_array_elements(p_steps) x) then
    raise exception 'Two reminders go out on the same day' using errcode = '23514';
  end if;
  update {{schema}}.business set reminders = p_mode where id;
  update {{schema}}.reminder_steps set active = false where active;
  insert into {{schema}}.reminder_steps as r (id, days, subject, words, active)
  select coalesce((x ->> 'id')::uuid, gen_random_uuid()), (x ->> 'days')::int, trim(x ->> 'subject'), trim(x ->> 'words'), true
  from jsonb_array_elements(p_steps) x
  on conflict (id) do update set days = excluded.days, subject = excluded.subject, words = excluded.words, active = true;
end;
$$;

-- The invoices a rule asks to remind about now. Only the latest rule counts, and only in the week after its day:
-- switching reminders on never writes to everybody who is late since last year.
create function {{schema}}.due_reminders()
returns table (
  invoice_id uuid, step_id uuid, contact_id uuid, contact_name text, email text, phone text, due_date date,
  days int, subject text, words text
)
language sql stable security definer set search_path = '' as $$
  select i.id, s.id, c.id, c.name, nullif(trim(coalesce(c.email, '')), ''), nullif(trim(coalesce(c.phone, '')), ''),
    i.due_date, s.days, s.subject, s.words
  from {{schema}}.sales_invoices i
  join {{schema}}.counterparties c on c.id = i.contact_id and c.remind and c.active
  cross join (select {{schema}}.business_today() as today, b.reminders from {{schema}}.business b) t
  join lateral (
    select x.* from {{schema}}.reminder_steps x where x.active and i.due_date + x.days <= t.today
    order by x.days desc limit 1
  ) s on t.today - (i.due_date + s.days) <= 6
  where ((select auth.uid()) is null or (select {{schema}}.may_read_sales()))
    and i.status in ('issued', 'partially_paid') and t.reminders <> 'off'
    -- An invoice that was sent today is not reminded about today.
    and i.issue_date < t.today
    and not exists (select 1 from {{schema}}.messages m where m.document_id = i.id and m.step_id = s.id)
    -- Somebody has just written by hand.
    and not exists (select 1 from {{schema}}.messages m where m.document_id = i.id and m.reminder
      and m.state in ('sent', 'opened', 'sending', 'waiting') and m.created_at > {{schema}}.clock() - interval '2 days')
  order by i.due_date, i.id;
$$;

-- For the server: puts the emails of today into the list. Twice at once it is still one for each.
create function {{schema}}.plan_reminders()
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_n int;
begin
  if {{schema}}.is_demo() or (select reminders from {{schema}}.business) is distinct from 'email' then
    return 0;
  end if;
  insert into {{schema}}.messages (id, document_kind, document_id, contact_id, reminder, step_id, channel, to_address, subject, words)
  select gen_random_uuid(), 'invoice', d.invoice_id, d.contact_id, true, d.step_id, 'email', d.email, d.subject, d.words
  from {{schema}}.due_reminders() d where d.email is not null
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- A message somebody wrote. An email waits for the server; WhatsApp was opened by the person.
create function {{schema}}.write_message(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_doc jsonb;
  v_step uuid := (p ->> 'step')::uuid;
  v_reminder boolean := coalesce((p ->> 'reminder')::boolean, false);
  v_to text := trim(coalesce(p ->> 'to', ''));
begin
  perform {{schema}}.require_sales();
  if {{schema}}.is_demo() then
    raise exception 'Nothing is sent from the demo.' using errcode = 'P0001', detail = 'demo';
  end if;
  if exists (select 1 from {{schema}}.messages where id = p_id) then
    return;
  end if;
  v_doc := {{schema}}.document_data(p ->> 'kind', (p ->> 'document')::uuid, coalesce(p -> 'params', '{}'));
  if v_doc is null or v_doc ->> 'status' in ('draft', 'void') then
    raise exception 'Finish the document first.' using errcode = '23514';
  end if;
  if v_reminder and coalesce((v_doc ->> 'open')::bigint, 0) = 0 then
    raise exception 'This invoice is already paid.' using errcode = '23514';
  end if;
  if p ->> 'channel' = 'email' and v_to !~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$' then
    raise exception 'Enter an email address' using errcode = '23514';
  end if;
  if v_step is not null and exists (select 1 from {{schema}}.messages m
    where m.document_id = (p ->> 'document')::uuid and m.step_id = v_step) then
    raise exception 'This reminder went out already.' using errcode = '23505';
  end if;
  insert into {{schema}}.messages (id, document_kind, document_id, params, contact_id, reminder, step_id, channel, to_address,
    subject, words, state)
  values (p_id, p ->> 'kind', (p ->> 'document')::uuid, coalesce(p -> 'params', '{}'), (v_doc ->> 'contact')::uuid, v_reminder,
    v_step, p ->> 'channel', v_to, nullif(trim(coalesce(p ->> 'subject', '')), ''), trim(p ->> 'words'),
    case p ->> 'channel' when 'whatsapp' then 'opened' else 'waiting' end);
end;
$$;

-- For the server: takes one message to send, or the one with this id. Whoever takes it first sends it. What was
-- paid or cancelled in the meantime is not needed any more (FIN-23). A message that was taken and never
-- finished is taken again with the same id, which the email service knows.
create function {{schema}}.take_message(p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m {{schema}}.messages;
  v_doc jsonb;
  v_now timestamptz := {{schema}}.clock();
begin
  if {{schema}}.is_demo() then
    return null;
  end if;
  -- A mistake or a stolen password cannot send without end.
  if (select count(*) from {{schema}}.messages where channel = 'email' and claimed_at > v_now - interval '1 day') >= 300 then
    return null;
  end if;
  loop
    select * into m from {{schema}}.messages
    where channel = 'email' and (p_id is null or id = p_id) and (state = 'waiting'
      or (state = 'sending' and claimed_at between v_now - interval '20 hours' and v_now - interval '10 minutes' and tries < 3))
    order by created_at, id limit 1 for update skip locked;
    if not found then
      return null;
    end if;
    if m.document_kind = 'invoice' then
      -- A payment that is being saved is waited for.
      perform 1 from {{schema}}.sales_invoices where id = m.document_id for share;
    end if;
    v_doc := {{schema}}.document_data(m.document_kind, m.document_id, m.params);
    if v_doc is null or v_doc ->> 'status' in ('draft', 'void')
      or (m.reminder and (v_doc ->> 'status' = 'paid' or not (select c.remind from {{schema}}.counterparties c where c.id = m.contact_id)
        and m.step_id is not null)) then
      update {{schema}}.messages set state = 'not_needed' where id = m.id;
      if p_id is not null then
        return null;
      end if;
      continue;
    end if;
    update {{schema}}.messages set state = 'sending', claimed_at = v_now, tries = tries + 1 where id = m.id;
    return jsonb_build_object('id', m.id, 'to', m.to_address, 'subject', m.subject, 'words', m.words,
      'reminder', m.reminder, 'by_itself', m.created_by is null, 'params', m.params, 'document', v_doc);
  end loop;
end;
$$;

create function {{schema}}.finish_message(p_id uuid, p_sent boolean, p_problem text default null)
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.messages set state = case when p_sent then 'sent' else 'failed' end,
    sent_at = case when p_sent then {{schema}}.clock() end, problem = left(p_problem, 300)
  where id = p_id and state = 'sending';
$$;

-- An email that did not go out is tried again, to a better address when there is one.
create function {{schema}}.retry_message(p_id uuid, p_to text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_to text := nullif(trim(coalesce(p_to, '')), '');
begin
  perform {{schema}}.require_sales();
  if v_to !~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$' then
    raise exception 'Enter an email address' using errcode = '23514';
  end if;
  update {{schema}}.messages set state = 'waiting', problem = null, to_address = coalesce(v_to, to_address)
  where id = p_id and state = 'failed';
end;
$$;

-- Or it is not needed any more.
create function {{schema}}.forget_message(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_sales();
  update {{schema}}.messages set state = 'not_needed' where id = p_id and state = 'failed';
end;
$$;

-- Repeating -----------------------------------------------------------------------------------------------

create table {{schema}}.repeating (
  id uuid primary key,
  kind text not null check (kind in ('invoice', 'bill')),
  contact_id uuid not null references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  every text not null check (every in ('week', 'month', 'year')),
  every_count int not null default 1 check (every_count between 1 and 12),
  -- The first day, and how many periods after it the next one is. Counted from the first day each time, so the
  -- 31st comes back after February.
  starts_on date not null,
  next_n int not null default 0 check (next_n >= 0),
  next_on date not null,
  ends_on date,
  pay_days int check (pay_days between 0 and 365),
  -- It gets its number and goes into the books by itself; otherwise it waits as a draft.
  finish boolean not null default false,
  -- And the customer gets it by email.
  email boolean not null default false,
  notes text check (length(notes) <= 2000),
  reference text check (length(reference) <= 80),
  tax_included boolean not null default false,
  lines jsonb not null,
  state text not null default 'running' check (state in ('running', 'paused', 'ended')),
  -- Why the last one could not be made.
  problem text check (length(problem) <= 300),
  revision int not null default 1,
  request text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= starts_on),
  check (not email or (finish and kind = 'invoice'))
);
create index repeating_next_idx on {{schema}}.repeating (next_on) where state = 'running';
create index repeating_contact_idx on {{schema}}.repeating (contact_id);

-- What was made of it. One for each period, whoever asks and how often (FIN-22).
create table {{schema}}.repeating_made (
  repeating_id uuid not null references {{schema}}.repeating (id),
  period date not null,
  document_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (repeating_id, period)
);
create index repeating_made_document_idx on {{schema}}.repeating_made (document_id);

create function {{schema}}.period_day(p_start date, p_every text, p_count int, p_n int)
returns date language sql immutable set search_path = '' as $$
  select (p_start + case p_every when 'week' then make_interval(weeks => p_count * p_n)
    when 'month' then make_interval(months => p_count * p_n) else make_interval(years => p_count * p_n) end)::date;
$$;

-- `p`: {kind, contact, currency, every, count, start, ends, pay_days, finish, email, notes, reference, tax_included, lines,
-- revision}. `start` is the day of the next one; what was made already stays.
create function {{schema}}.save_repeating(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old {{schema}}.repeating;
  v_request text := md5((p - 'revision')::text);
  v_start date := (p ->> 'start')::date;
  v_last date;
begin
  perform {{schema}}.require_office();
  select * into v_old from {{schema}}.repeating where id = p_id for update;
  if found then
    if v_old.request = v_request then
      return p_id;
    end if;
    if (p ->> 'revision')::int <> v_old.revision then
      raise exception 'Somebody else changed this in the meantime.' using errcode = '40001', detail = 'changed';
    end if;
    if v_old.kind <> p ->> 'kind' then
      raise exception 'An invoice does not become a bill.' using errcode = '23514';
    end if;
  end if;
  if not exists (select 1 from {{schema}}.counterparties where id = (p ->> 'contact')::uuid) then
    raise exception '%', case p ->> 'kind' when 'bill' then 'Choose the supplier' else 'Choose a customer for the invoice' end
      using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p ->> 'currency') then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  if v_start is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  select max(period) into v_last from {{schema}}.repeating_made where repeating_id = p_id;
  if v_start <= v_last then
    raise exception 'One was already made for %. Choose a later day.', to_char(v_last, 'FMDD FMMonth YYYY') using errcode = '23514';
  end if;
  if v_start < {{schema}}.business_today() - 31 then
    raise exception 'The first day is more than a month ago.' using errcode = '23514';
  end if;
  if jsonb_typeof(p -> 'lines') is distinct from 'array' or jsonb_array_length(p -> 'lines') = 0 then
    raise exception 'Add at least one line' using errcode = '23514';
  end if;
  -- The same questions as for the real one, so a mistake is said now.
  if (select sum(x.amount_minor + x.tax_minor) from {{schema}}.price_lines(p -> 'lines',
    greatest(v_start, {{schema}}.business_today()), coalesce((p ->> 'tax_included')::boolean, false), p ->> 'kind' = 'bill') x) = 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  insert into {{schema}}.repeating as r (
    id, kind, contact_id, currency, every, every_count, starts_on, next_on, ends_on, pay_days, finish, email, notes, reference,
    tax_included, lines, request
  ) values (
    p_id, p ->> 'kind', (p ->> 'contact')::uuid, p ->> 'currency', p ->> 'every', coalesce((p ->> 'count')::int, 1), v_start, v_start,
    (p ->> 'ends')::date, (p ->> 'pay_days')::int, coalesce((p ->> 'finish')::boolean, false),
    coalesce((p ->> 'email')::boolean, false), nullif(trim(coalesce(p ->> 'notes', '')), ''),
    nullif(trim(coalesce(p ->> 'reference', '')), ''), coalesce((p ->> 'tax_included')::boolean, false), p -> 'lines', v_request
  )
  on conflict (id) do update set contact_id = excluded.contact_id, currency = excluded.currency, every = excluded.every,
    every_count = excluded.every_count, starts_on = excluded.starts_on, next_n = 0, next_on = excluded.next_on,
    ends_on = excluded.ends_on, pay_days = excluded.pay_days, finish = excluded.finish, email = excluded.email,
    notes = excluded.notes, reference = excluded.reference, tax_included = excluded.tax_included, lines = excluded.lines,
    state = case when r.state = 'paused' then 'paused' else 'running' end, problem = null, revision = r.revision + 1,
    request = excluded.request;
  return p_id;
end;
$$;

-- Pauses, goes on, or ends it. What was missed during a pause is not made later.
create function {{schema}}.set_repeating(p_id uuid, p_state text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.repeating;
begin
  perform {{schema}}.require_office();
  select * into r from {{schema}}.repeating where id = p_id for update;
  if not found then
    raise exception 'It was not found' using errcode = 'P0002';
  end if;
  if r.state = p_state then
    return;
  end if;
  if r.state = 'ended' then
    raise exception 'This has ended. Make a new one.' using errcode = '23514';
  end if;
  if p_state = 'running' then
    while r.next_on < {{schema}}.business_today() loop
      r.next_n := r.next_n + 1;
      r.next_on := {{schema}}.period_day(r.starts_on, r.every, r.every_count, r.next_n);
    end loop;
  end if;
  update {{schema}}.repeating set state = case when p_state = 'running' and r.next_on > r.ends_on then 'ended' else p_state end,
    next_n = r.next_n, next_on = r.next_on, problem = null, revision = revision + 1, request = null
  where id = p_id;
end;
$$;

-- Internal: one of them, for one period.
create function {{schema}}.make_repeating(r {{schema}}.repeating)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := md5(r.id::text || r.next_on::text)::uuid;
  v_today date := {{schema}}.business_today();
  -- After its month was closed it counts from today.
  v_date date := case when {{schema}}.month_is_open(r.next_on) then r.next_on else v_today end;
  -- One that is more than a month late is looked at first: nobody gets a pile of old invoices.
  v_finish boolean := r.finish and r.next_on >= v_today - 31;
  v_due date := v_date + r.pay_days;
  v_contact {{schema}}.counterparties;
begin
  insert into {{schema}}.repeating_made (repeating_id, period, document_id) values (r.id, r.next_on, v_id);
  if r.kind = 'bill' then
    perform {{schema}}.save_bill(v_id, jsonb_build_object('contact', r.contact_id, 'currency', r.currency, 'date', v_date,
      'due', v_due, 'notes', r.notes, 'tax_included', r.tax_included, 'lines', r.lines));
    if v_finish then
      perform {{schema}}.book_bill(v_id, true);
    end if;
    return;
  end if;
  perform {{schema}}.save_sales_invoice(v_id, r.contact_id, r.currency, v_due, r.notes, r.lines,
    jsonb_build_object('date', v_date, 'reference', r.reference, 'tax_included', r.tax_included));
  if not v_finish then
    return;
  end if;
  perform {{schema}}.issue_sales_invoice(v_id, v_date);
  select * into v_contact from {{schema}}.counterparties where id = r.contact_id;
  if r.email and not {{schema}}.is_demo() and v_contact.email ~ '^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$' then
    -- The words come from the server, as for every invoice that is sent.
    insert into {{schema}}.messages (id, document_kind, document_id, contact_id, channel, to_address, words)
    values (gen_random_uuid(), 'invoice', v_id, r.contact_id, 'email', trim(v_contact.email), '{invoice}');
  end if;
end;
$$;

-- Makes everything whose day has come, at most `p_limit` at once. Answers how many; the server asks again until it is
-- zero. What cannot be made says why and waits, without stopping the others.
create function {{schema}}.run_repeating(p_limit int default 25)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.business_today();
  v_claims text := current_setting('request.jwt.claims', true);
  v_sub text := current_setting('request.jwt.claim.sub', true);
  v_made int := 0;
  v_id uuid;
  r {{schema}}.repeating;
begin
  perform {{schema}}.require_office();
  -- Nobody made them: they come by themselves, whoever opened the page.
  perform set_config('request.jwt.claims', '', true), set_config('request.jwt.claim.sub', '', true);
  for v_id in select id from {{schema}}.repeating where state = 'running' and next_on <= v_today and problem is null order by id loop
    select * into r from {{schema}}.repeating where id = v_id for update;
    while r.state = 'running' and r.next_on <= v_today and r.problem is null and v_made < least(greatest(p_limit, 1), 200) loop
      begin
        perform {{schema}}.make_repeating(r);
        r.next_n := r.next_n + 1;
        r.next_on := {{schema}}.period_day(r.starts_on, r.every, r.every_count, r.next_n);
        if r.next_on > r.ends_on then
          r.state := 'ended';
        end if;
        v_made := v_made + 1;
      exception when others then
        r.problem := left(sqlerrm, 300);
      end;
      update {{schema}}.repeating set next_n = r.next_n, next_on = r.next_on, state = r.state, problem = r.problem where id = r.id;
    end loop;
    exit when v_made >= p_limit;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_claims, ''), true), set_config('request.jwt.claim.sub', coalesce(v_sub, ''), true);
  return v_made;
end;
$$;

-- Tries again what had a problem, after somebody looked at it.
create function {{schema}}.retry_repeating(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  update {{schema}}.repeating set problem = null where id = p_id and state = 'running';
end;
$$;

-- Access --------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['messages', 'reminder_steps', 'repeating', 'repeating_made'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    if t <> 'repeating_made' then
      execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    end if;
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.%s))',
      t || '_read', t, case when t in ('messages', 'reminder_steps') then 'may_read_sales()' else 'can_read_books()' end);
  end loop;
  foreach f in array array[
    'is_demo()',
    'save_reminders(text, jsonb)',
    'due_reminders()',
    'write_message(uuid, jsonb)',
    'retry_message(uuid, text)',
    'forget_message(uuid)',
    'save_repeating(uuid, jsonb)',
    'set_repeating(uuid, text)',
    'retry_repeating(uuid)',
    'run_repeating(int)'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['plan_reminders()', 'take_message(uuid)', 'finish_message(uuid, boolean, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to service_role';
  end loop;
end;
$$;
