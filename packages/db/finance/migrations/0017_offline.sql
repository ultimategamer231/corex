-- Corex Finance, work without internet: every kind of work, numbers of invoices, who may keep the
-- books on which device, and what happens with a lost one (docs/finance-plan.md, "What works
-- without internet"). FIN-18, FIN-38, FIN-40, FIN-42, FIN-43, FIN-86, OFF-03. The thin line of
-- 0010 was never offered to anybody, so its functions are replaced here.

-- The rules of the devices --------------------------------------------------------------------

create table {{schema}}.device_rules (
  id boolean primary key default true check (id),
  -- How long a copy stays on a device after its last contact.
  keep_days int not null default 14 check (keep_days in (1, 7, 14, 30)),
  -- A series of invoice numbers for each device, or one series without gaps for everybody.
  numbers text not null default 'device' check (numbers in ('device', 'one')),
  -- The one device that holds the single series and can give its numbers without internet.
  holder_id uuid references {{schema}}.devices (id),
  -- What comes after it: a holder first sends everything and gives the series back.
  asked_back boolean not null default false,
  next_numbers text check (next_numbers in ('device', 'one')),
  next_holder_id uuid references {{schema}}.devices (id),
  -- How many devices the client has. Only Corex changes it.
  most int not null default 3 check (most between 0 and 500),
  check (holder_id is null or numbers = 'one'),
  check (asked_back = (next_numbers is not null)),
  check (not asked_back or holder_id is not null)
);
insert into {{schema}}.device_rules default values;

alter table {{schema}}.devices
  -- Somebody asks on the device; the Owner answers from any other one.
  add column state text not null default 'allowed' check (state in ('asked', 'allowed', 'refused')),
  add column asked_name text not null default '',
  add column answered_by uuid,
  add column answered_at timestamptz,
  -- The last contact. `seen_at` is the last contact at which nothing waited on it any more.
  add column heard_at timestamptz,
  add column closed_reason text check (length(closed_reason) <= 500),
  -- The last number that had arrived when the device was closed. What comes later is marked.
  add column closed_invoice bigint;

-- A person on a device: their own line of work and the key of their copy. The key goes only to
-- this person on this device while they are signed in, and to the server for a backup file.
create table {{schema}}.device_people (
  device_id uuid not null references {{schema}}.devices (id),
  user_id uuid not null,
  name text not null default '',
  copy_key text not null check (length(copy_key) = 64),
  last_seq bigint not null default 0,
  -- When the last piece of work of this line happened, by the clock of the server.
  last_happened timestamptz,
  heard_at timestamptz,
  -- What the device says is still on it.
  waiting int not null default 0 check (waiting >= 0),
  oldest timestamptz,
  -- How the copy opens without internet: finger, password, pin, or not at all yet.
  opens_with text check (opens_with in ('finger', 'password', 'pin')),
  primary key (device_id, user_id)
);

alter table {{schema}}.device_entries
  drop constraint device_entries_device_id_seq_key,
  drop constraint device_entries_kind_check,
  drop constraint device_entries_state_check,
  drop constraint device_entries_check,
  -- 'aside': the office decided not to book it. It stays here with the reason.
  add constraint device_entries_state_check check (state in ('booked', 'waiting', 'aside')),
  add constraint device_entries_why_check check (state = 'booked' or problem is not null),
  add constraint device_entries_kind_check check (kind in
    ('money', 'count', 'contact', 'quote', 'invoice', 'payment', 'bill')),
  -- Whose line it is. Sent by the Owner from a backup file, `created_by` is the Owner.
  add column made_by uuid not null,
  add column made_name text not null default '',
  add column way text not null default 'device' check (way in ('device', 'file', 'no_access')),
  add column happened_at timestamptz not null,
  -- What the database itself said, for Corex when somebody asks for help.
  add column cause text,
  -- The clock of the device was changed since its last contact, or says something impossible.
  add column clock_wrong boolean not null default false,
  -- An invoice number of a device that was already closed.
  add column after_closing boolean not null default false,
  -- It is booked, and the office should look at it: for example a payment of an invoice that
  -- somebody else had already paid (FIN-41).
  add column question text,
  -- Who decided about it, why, and what was booked when it was corrected first.
  add column settled_by uuid,
  add column settled_name text,
  add column settled_at timestamptz,
  add column reason text,
  add column booked_as jsonb,
  add constraint device_entries_line_key unique (device_id, made_by, seq);
create index device_entries_waiting_idx on {{schema}}.device_entries (created_at)
  where state = 'waiting' or question is not null;

-- An invoice that is finished and gets its number from the device that holds the series.
create table {{schema}}.waiting_numbers (
  invoice_id uuid primary key references {{schema}}.sales_invoices (id) on delete cascade,
  issue_date date,
  rate numeric,
  rate_divides boolean not null default false,
  asked_by uuid default auth.uid(),
  asked_at timestamptz not null default clock_timestamp(),
  problem text
);

-- Photos follow their work in pieces, and go on where the line was cut.
create table {{schema}}.device_photos (
  id uuid primary key,
  device_id uuid not null references {{schema}}.devices (id),
  work_id uuid not null references {{schema}}.device_entries (id),
  type text not null check (type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  parts int not null check (parts between 1 and 40),
  file_id uuid references {{schema}}.files (id),
  created_at timestamptz not null default now()
);
create index device_photos_work_idx on {{schema}}.device_photos (work_id);
create table {{schema}}.device_photo_parts (
  photo_id uuid not null references {{schema}}.device_photos (id) on delete cascade,
  part int not null check (part >= 1),
  data bytea not null check (octet_length(data) between 1 and 262144),
  primary key (photo_id, part)
);

drop function {{schema}}.allow_device(uuid, text, text);
drop function {{schema}}.block_device(uuid);
drop function {{schema}}.receive_device_work(text, uuid, bigint, text, jsonb, timestamptz, timestamptz);

-- Who may keep the books ------------------------------------------------------------------------

-- Internal: the next free letters. A series is never used again, also after its device is gone.
create function {{schema}}.free_series()
returns text language sql volatile security definer set search_path = '' as $$
  select x.letters from (
    select n, case when n <= 26 then chr(64 + n)
      else chr(64 + (n - 1) / 26) || chr(65 + (n - 1) % 26) end as letters
    from generate_series(1, 702) n
  ) x
  where not exists (select 1 from {{schema}}.devices d where d.series = x.letters)
  order by x.n limit 1;
$$;

-- Internal: never more devices than the client has.
create function {{schema}}.require_free_device()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_most int := (select most from {{schema}}.device_rules);
begin
  if (select count(*) from {{schema}}.devices where state = 'allowed' and blocked_at is null) >= v_most then
    raise exception 'You have % % that can work without internet. Close one that is not used, or ask Corex for more.',
      v_most, case v_most when 1 then 'device' else 'devices' end using errcode = '23514', detail = 'too_many_devices';
  end if;
end;
$$;

-- On the device itself: the Owner allows it at once, anybody else asks for it. The same id twice is the same device.
create function {{schema}}.add_device(p_id uuid, p_name text, p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  v_owner boolean := {{schema}}.has_role(array['owner']);
begin
  if (select auth.uid()) is null or not {{schema}}.has_role(array['owner', 'admin', 'accountant', 'staff']) then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  if length(coalesce(p_secret, '')) < 32 then
    raise exception 'The secret of the device is too short' using errcode = '23514';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Enter a name for this device' using errcode = '23514';
  end if;
  perform pg_advisory_xact_lock(hashtext('{{schema}}.devices'));
  select * into d from {{schema}}.devices where id = p_id;
  if not found then
    if v_owner then
      perform {{schema}}.require_free_device();
    elsif (select count(*) from {{schema}}.devices where state = 'asked') >= 20 then
      raise exception 'Many devices wait for an answer already. Ask the Owner to look at them.' using errcode = '23514';
    end if;
    insert into {{schema}}.devices (id, name, series, secret_hash, state, asked_name, answered_by, answered_at)
    values (p_id, trim(p_name), {{schema}}.free_series(), {{schema}}.secret_hash(p_secret),
      case when v_owner then 'allowed' else 'asked' end, {{schema}}.my_name(),
      case when v_owner then auth.uid() end, case when v_owner then {{schema}}.clock() end)
    returning * into d;
  elsif d.secret_hash <> {{schema}}.secret_hash(p_secret) then
    raise exception 'This device is known already.' using errcode = '23505';
  end if;
  return jsonb_build_object('id', d.id, 'name', d.name, 'series', d.series, 'state', d.state);
end;
$$;

create function {{schema}}.answer_device(p_id uuid, p_yes boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
begin
  perform {{schema}}.require_role(array['owner']);
  perform pg_advisory_xact_lock(hashtext('{{schema}}.devices'));
  select * into d from {{schema}}.devices where id = p_id for update;
  if not found or p_yes is null then
    raise exception 'This device was not found' using errcode = 'P0002';
  end if;
  if d.state <> 'asked' then
    return;
  end if;
  if p_yes then
    perform {{schema}}.require_free_device();
  end if;
  update {{schema}}.devices set state = case when p_yes then 'allowed' else 'refused' end,
    answered_by = auth.uid(), answered_at = {{schema}}.clock() where id = p_id;
end;
$$;

create function {{schema}}.rename_device(p_id uuid, p_name text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner']);
  if length(trim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Enter a name for this device' using errcode = '23514';
  end if;
  update {{schema}}.devices set name = trim(p_name) where id = p_id;
end;
$$;

-- A lost, sold or old device: from now on it gets nothing and sends nothing, and its series ends
-- here with a written reason. Its backup file can still bring what was never sent.
create function {{schema}}.close_device(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.device_rules;
begin
  perform {{schema}}.require_role(array['owner']);
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  update {{schema}}.devices set blocked_at = {{schema}}.clock(), blocked_by = auth.uid(),
    closed_reason = left(trim(p_reason), 500), closed_invoice = last_invoice
  where id = p_id and blocked_at is null;
  if not found then
    return;
  end if;
  select * into r from {{schema}}.device_rules for update;
  if r.holder_id = p_id then
    perform {{schema}}.pass_numbers_on();
  elsif r.next_holder_id = p_id then
    update {{schema}}.device_rules set next_holder_id = null where id;
  end if;
end;
$$;

-- Invoice numbers -------------------------------------------------------------------------------

-- Internal: the holder has given the series back, or is gone.
create function {{schema}}.pass_numbers_on()
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.device_rules set numbers = coalesce(next_numbers, numbers), holder_id = next_holder_id,
    asked_back = false, next_numbers = null, next_holder_id = null where id;
$$;

-- While a device holds the single series, only that device gives numbers. It may have given some
-- without internet, so a change waits until it has sent everything.
create function {{schema}}.set_device_rules(p_keep_days int, p_numbers text, p_holder_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.device_rules;
  v_holder uuid := case when p_numbers = 'one' then p_holder_id end;
begin
  perform {{schema}}.require_role(array['owner']);
  if p_keep_days is null or p_keep_days not in (1, 7, 14, 30) or p_numbers is null or p_numbers not in ('device', 'one') then
    raise exception 'Choose one of the answers' using errcode = '23514';
  end if;
  select * into r from {{schema}}.device_rules for update;
  if v_holder is not null and not exists (select 1 from {{schema}}.devices
    where id = v_holder and state = 'allowed' and blocked_at is null) then
    raise exception 'Choose a device that may keep the books' using errcode = '23514';
  end if;
  update {{schema}}.device_rules set keep_days = p_keep_days where id;
  if r.holder_id is null then
    update {{schema}}.device_rules set numbers = p_numbers, holder_id = v_holder where id;
  elsif p_numbers = r.numbers and v_holder is not distinct from r.holder_id then
    update {{schema}}.device_rules set asked_back = false, next_numbers = null, next_holder_id = null where id;
  else
    update {{schema}}.device_rules set asked_back = true, next_numbers = p_numbers, next_holder_id = v_holder where id;
  end if;
end;
$$;

-- Finishes a draft. Pressed twice, it answers with the same number. When a device holds the
-- series the invoice waits for its number, and the answer is empty.
create or replace function {{schema}}.issue_sales_invoice(
  p_id uuid, p_date date default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.device_rules;
  i {{schema}}.sales_invoices;
begin
  perform {{schema}}.require_sales();
  select * into r from {{schema}}.device_rules for share;
  if r.holder_id is null then
    return {{schema}}.number_sales_invoice(p_id, p_date, p_rate, p_rate_divides, '', null);
  end if;
  select * into i from {{schema}}.sales_invoices where id = p_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if i.status = 'void' then
    raise exception 'This invoice is cancelled.' using errcode = '23514';
  end if;
  if i.status <> 'draft' then
    return i.number;
  end if;
  if not exists (select 1 from {{schema}}.sales_lines where invoice_id = p_id) then
    raise exception 'An invoice needs at least one line' using errcode = '23514';
  end if;
  insert into {{schema}}.waiting_numbers (invoice_id, issue_date, rate, rate_divides)
  values (p_id, coalesce(p_date, i.issue_date, {{schema}}.business_today()), p_rate, coalesce(p_rate_divides, false))
  on conflict (invoice_id) do update set issue_date = excluded.issue_date, rate = excluded.rate,
    rate_divides = excluded.rate_divides, asked_by = excluded.asked_by, problem = null;
  return null;
end;
$$;

-- The device that holds the series asks what comes next. `p_last` is the last number it gave. As
-- long as invoices of it are on the way, nothing is given to anybody else. Then those that wait
-- get their numbers, and it hears the new last one. From asking until the answer the device gives
-- no number itself, so an answer that is lost can never lead to the same number twice.
create function {{schema}}.take_numbers(p_secret text, p_last bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  r {{schema}}.device_rules;
  w {{schema}}.waiting_numbers;
  v_last bigint;
  v_me text := coalesce(current_setting('request.jwt.claims', true), '');
begin
  if not {{schema}}.has_role(array['owner', 'admin', 'accountant', 'staff']) then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  d := {{schema}}.device_with(p_secret);
  select * into r from {{schema}}.device_rules for update;
  if r.holder_id is distinct from d.id then
    return jsonb_build_object('mine', false);
  end if;
  v_last := coalesce((select last_number from {{schema}}.number_sequences where name = 'sales_invoice'), 0);
  if coalesce(p_last, 0) > v_last then
    return jsonb_build_object('mine', true, 'last', null);
  end if;
  if r.asked_back then
    perform {{schema}}.pass_numbers_on();
    return jsonb_build_object('mine', false);
  end if;
  for w in select * from {{schema}}.waiting_numbers order by asked_at, invoice_id limit 200 loop
    begin
      -- The device only gives the number: the invoice is finished by the person who finished it.
      perform set_config('request.jwt.claims', case when w.asked_by is null then ''
        else jsonb_build_object('sub', w.asked_by, 'role', 'authenticated')::text end, true);
      perform {{schema}}.number_sales_invoice(w.invoice_id, w.issue_date, w.rate, w.rate_divides, '', null);
      delete from {{schema}}.waiting_numbers where invoice_id = w.invoice_id;
    exception
      when serialization_failure or deadlock_detected or lock_not_available or query_canceled then
        raise;
      when others then
        update {{schema}}.waiting_numbers set problem = left(sqlerrm, 500) where invoice_id = w.invoice_id;
    end;
    perform set_config('request.jwt.claims', v_me, true);
  end loop;
  return jsonb_build_object('mine', true,
    'last', coalesce((select last_number from {{schema}}.number_sequences where name = 'sales_invoice'), 0));
end;
$$;

-- As in 0006, and not while a device holds the numbers.
create or replace function {{schema}}.set_next_number(p_kind text, p_next bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := case p_kind when 'invoice' then 'sales_invoice' when 'quote' then 'quote'
    when 'credit_note' then 'credit_note' when 'receipt' then 'receipt' end;
begin
  perform {{schema}}.require_manager();
  if v_name is null or p_next is null or p_next < 1 or p_next > 999999999 then
    raise exception 'Enter the next number' using errcode = '23514';
  end if;
  if v_name = 'sales_invoice' then
    perform 1 from {{schema}}.device_rules where holder_id is not null for share;
    if found then
      raise exception 'A device holds the invoice numbers now. Take them back first, in the settings of the devices.'
        using errcode = '23514';
    end if;
  end if;
  insert into {{schema}}.number_sequences as n (name, last_number) values (v_name, p_next - 1)
  on conflict (name) do update set last_number = excluded.last_number where n.last_number <= excluded.last_number;
  if not found then
    raise exception 'This number was used already. Choose a higher one.' using errcode = '23514';
  end if;
end;
$$;

-- As in 0008. An invoice that waits for its number is still to be sent.
create or replace function {{schema}}.take_message(p_id uuid default null)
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
      and not exists (select 1 from {{schema}}.waiting_numbers w where w.invoice_id = messages.document_id)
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

-- The contact of a device -------------------------------------------------------------------------

-- Internal: the device with this secret, held so that its work goes in one after the other.
create or replace function {{schema}}.device_with(p_secret text)
returns {{schema}}.devices language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
begin
  select * into d from {{schema}}.devices where secret_hash = {{schema}}.secret_hash(p_secret) for update;
  if not found or d.blocked_at is not null or d.state <> 'allowed' then
    raise exception 'This device may not keep the books.' using errcode = '42501', detail = 'device_blocked';
  end if;
  return d;
end;
$$;

-- Internal: the line of a person on a device.
create function {{schema}}.device_line(p_device_id uuid, p_user_id uuid)
returns {{schema}}.device_people language plpgsql security definer set search_path = '' as $$
declare
  l {{schema}}.device_people;
begin
  insert into {{schema}}.device_people (device_id, user_id, name, copy_key) values (p_device_id, p_user_id,
    coalesce((select min(trim(m.display_name)) from {{schema}}.memberships m where m.user_id = p_user_id), ''),
    encode(sha256(convert_to(gen_random_uuid()::text || gen_random_uuid() || gen_random_uuid(), 'UTF8')), 'hex'))
  on conflict (device_id, user_id) do nothing;
  select * into l from {{schema}}.device_people where device_id = p_device_id and user_id = p_user_id for update;
  return l;
end;
$$;

-- Every contact of a device begins here. `p`: {opens_with, lost, waiting: {person: {count, oldest}}}.
-- `lost`: the browser threw the storage of this device away. Nobody knows which numbers it had given, so
-- it goes on as a new device with a series of its own, and the old series ends here (FIN-18). It
-- answers what the device needs to know, with the key of this person's copy and the time of the
-- server, or that it still waits for the Owner.
create function {{schema}}.device_contact(p_secret text, p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  l {{schema}}.device_people;
  r {{schema}}.device_rules;
  v_now timestamptz := {{schema}}.clock();
begin
  if (select auth.uid()) is null or not {{schema}}.has_role(array['owner', 'admin', 'accountant', 'staff']) then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  select * into d from {{schema}}.devices where secret_hash = {{schema}}.secret_hash(p_secret);
  if found and d.state = 'asked' and d.blocked_at is null then
    return jsonb_build_object('state', 'asked', 'id', d.id, 'name', d.name);
  end if;
  d := {{schema}}.device_with(p_secret);
  if (p ->> 'lost')::boolean then
    perform pg_advisory_xact_lock(hashtext('{{schema}}.devices'));
    update {{schema}}.devices set blocked_at = v_now, blocked_by = auth.uid(), closed_invoice = last_invoice,
      closed_reason = 'The storage of this browser was emptied.', secret_hash = {{schema}}.secret_hash(gen_random_uuid()::text || gen_random_uuid())
    where id = d.id;
    select * into r from {{schema}}.device_rules for update;
    if r.holder_id = d.id then
      perform {{schema}}.pass_numbers_on();
    elsif r.next_holder_id = d.id then
      update {{schema}}.device_rules set next_holder_id = null where id;
    end if;
    insert into {{schema}}.devices (name, series, secret_hash, asked_name, answered_by, answered_at)
    values (d.name, {{schema}}.free_series(), {{schema}}.secret_hash(p_secret), {{schema}}.my_name(), d.answered_by, d.answered_at)
    returning * into d;
  end if;
  l := {{schema}}.device_line(d.id, auth.uid());
  update {{schema}}.device_people set heard_at = v_now, name = {{schema}}.my_name(),
    opens_with = coalesce(p ->> 'opens_with', opens_with)
  where device_id = d.id and user_id = auth.uid();
  if jsonb_typeof(p -> 'waiting') = 'object' then
    update {{schema}}.device_people x set
      waiting = least(greatest(coalesce((p -> 'waiting' -> x.user_id::text ->> 'count')::int, 0), 0), 100000),
      oldest = (p -> 'waiting' -> x.user_id::text ->> 'oldest')::timestamptz
    where x.device_id = d.id;
  end if;
  update {{schema}}.devices set heard_at = v_now, seen_at = case
    when exists (select 1 from {{schema}}.device_people x where x.device_id = d.id and x.waiting > 0) then seen_at else v_now end
  where id = d.id;
  select * into r from {{schema}}.device_rules;
  return jsonb_build_object('state', 'allowed', 'id', d.id, 'name', d.name, 'series', d.series, 'key', l.copy_key,
    'seq', l.last_seq, 'invoice', d.last_invoice, 'now', v_now, 'keep_days', r.keep_days, 'numbers', r.numbers,
    'holds', r.holder_id is not distinct from d.id and r.holder_id is not null, 'wanted_back', r.asked_back and r.holder_id = d.id);
end;
$$;

-- For the server alone: the key of a person's copy, to read a backup file of this device.
create function {{schema}}.device_copy_key(p_device_id uuid, p_user_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select copy_key from {{schema}}.device_people where device_id = p_device_id and user_id = p_user_id;
$$;

-- Work that arrives ---------------------------------------------------------------------------------

-- Internal: books one piece of work by the same rules as everything else, or says what is wrong.
-- FIN-41: somebody else may have received money for the same invoice meanwhile. The money is
-- there all the same: what an invoice does not need any more becomes credit of the customer.
create function {{schema}}.uses_left(p_uses jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('invoice', x.u ->> 'invoice', 'amount',
    least((x.u ->> 'amount')::bigint, i.total_minor - i.paid_minor - i.credited_minor)) order by x.n), '[]')
  from jsonb_array_elements(coalesce(p_uses, '[]')) with ordinality as x (u, n)
  join {{schema}}.sales_invoices i on i.id = (x.u ->> 'invoice')::uuid
  where i.status in ('issued', 'partially_paid') and i.total_minor - i.paid_minor - i.credited_minor > 0;
$$;

create function {{schema}}.book_device_work(d {{schema}}.devices, p_id uuid, p_kind text, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date := (p ->> 'date')::date;
  v_rate numeric := (p ->> 'rate')::numeric;
  v_divides boolean := coalesce((p ->> 'divides')::boolean, false);
  v_finish boolean := coalesce((p ->> 'finish')::boolean, false);
  v_number bigint := case when p_kind = 'invoice' then (p ->> 'number')::bigint end;
  v_series text := coalesce(p ->> 'series', '');
  v_total bigint;
  v_uses jsonb;
begin
  if p_kind <> 'contact' then
    if v_date is null then
      raise exception 'Enter the date' using errcode = '23514';
    end if;
    if v_date > {{schema}}.business_today() then
      raise exception 'This day has not come yet' using errcode = '23514', detail = 'future';
    end if;
    -- Nothing slips into a month that was closed in the meantime (FIN-37), a bill neither.
    perform {{schema}}.hold_month(v_date);
  end if;

  if p_kind = 'contact' then
    perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
    insert into {{schema}}.counterparties (id, name, type, phone, email, address, tax_number, note)
    values (p_id, p ->> 'name', p ->> 'type', p ->> 'phone', p ->> 'email', p ->> 'address', p ->> 'tax_number', p ->> 'note')
    on conflict (id) do nothing;
  elsif p_kind = 'money' then
    perform {{schema}}.record_money(p_id, p ->> 'kind', v_date, (p ->> 'account')::uuid, (p ->> 'amount')::bigint,
      p -> 'parts', (p ->> 'contact')::uuid, p ->> 'memo', p ->> 'reference', v_rate, v_divides);
  elsif p_kind = 'count' then
    perform {{schema}}.count_cash(p_id, (p ->> 'account')::uuid, v_date, (p ->> 'counted')::bigint, (p ->> 'seen')::bigint,
      p ->> 'reason', nullif(p -> 'pieces', 'null'::jsonb), v_rate, v_divides);
  elsif p_kind = 'payment' then
    -- Two devices at the same moment: the second one waits here and then sees the first.
    perform 1 from {{schema}}.sales_invoices i
    where i.id in (select (x ->> 'invoice')::uuid from jsonb_array_elements(p -> 'uses') x) order by i.id for update;
    v_uses := {{schema}}.uses_left(p -> 'uses');
    if (select coalesce(sum((x ->> 'amount')::bigint), 0) from jsonb_array_elements(v_uses) x)
      < (select coalesce(sum((x ->> 'amount')::bigint), 0) from jsonb_array_elements(p -> 'uses') x) then
      perform set_config('corex.question', 'paid_twice', true);
      -- An invoice in another currency is paid whole or not at all.
      if exists (select 1 from jsonb_array_elements(p -> 'uses') x
        join {{schema}}.sales_invoices i on i.id = (x ->> 'invoice')::uuid
        join {{schema}}.accounts a on a.id = (p ->> 'account')::uuid where i.currency <> a.currency) then
        v_uses := '[]';
      end if;
    end if;
    perform {{schema}}.receive_customer_money(p_id, (p ->> 'contact')::uuid, (p ->> 'amount')::bigint, p ->> 'method',
      (p ->> 'account')::uuid, v_date, v_uses, p ->> 'reference', v_rate, v_divides);
  elsif p_kind = 'quote' then
    perform {{schema}}.save_quote(p_id, (p ->> 'contact')::uuid, p ->> 'currency', (p ->> 'until')::date, p ->> 'notes',
      p -> 'lines', jsonb_build_object('date', v_date, 'reference', p ->> 'reference', 'tax_included', p -> 'tax_included'));
    if v_finish then
      perform {{schema}}.send_quote(p_id, v_date);
    end if;
    select total_minor into v_total from {{schema}}.quotes where id = p_id;
  elsif p_kind = 'bill' then
    perform {{schema}}.save_bill(p_id, p - array['finish', 'rate', 'divides', 'total', 'sure']);
    if v_finish then
      -- Only the office says that a bill much like another one is a bill of its own (0018).
      perform {{schema}}.book_bill(p_id, coalesce((p ->> 'sure')::boolean, false), v_rate, v_divides);
    end if;
    select total_minor into v_total from {{schema}}.bills where id = p_id;
  elsif p_kind = 'invoice' then
    perform {{schema}}.save_sales_invoice(p_id, (p ->> 'contact')::uuid, p ->> 'currency', (p ->> 'due')::date, p ->> 'notes',
      p -> 'lines', jsonb_build_object('date', v_date, 'reference', p ->> 'reference', 'tax_included', p -> 'tax_included'));
    if v_number is not null then
      if v_number <= 0 or v_series not in ('', d.series) then
        raise exception 'The number of this invoice is not one of this device.' using errcode = '23514';
      end if;
      if v_series = '' and not exists (select 1 from {{schema}}.device_rules r where r.holder_id = d.id) then
        raise exception 'This device does not hold the invoice numbers any more.' using errcode = '23514', detail = 'numbers';
      end if;
      if exists (select 1 from {{schema}}.sales_invoices i where i.series = v_series and i.number = v_number and i.id <> p_id) then
        raise exception 'Another invoice has this number already.' using errcode = '23505', detail = 'numbers';
      end if;
      perform {{schema}}.number_sales_invoice(p_id, v_date, v_rate, v_divides, v_series, v_number);
      if v_series = '' then
        insert into {{schema}}.number_sequences as n (name, last_number) values ('sales_invoice', v_number)
        on conflict (name) do update set last_number = greatest(n.last_number, excluded.last_number);
      end if;
    elsif v_finish then
      perform {{schema}}.issue_sales_invoice(p_id, v_date, v_rate, v_divides);
    end if;
    select total_minor into v_total from {{schema}}.sales_invoices where id = p_id;
  else
    raise exception 'This kind of work is not known.' using errcode = '23514';
  end if;
  -- The customer has the paper already, so the books never say something else in silence.
  if p ->> 'total' is not null and v_total is distinct from (p ->> 'total')::bigint then
    raise exception 'The total on the device was another one. A tax changed in the meantime.' using errcode = '23514',
      detail = jsonb_build_object('total', v_total)::text;
  end if;
end;
$$;

-- Internal: stores one piece of work and books it then. What cannot be booked is never lost: it
-- waits for a person with the reason. A line comes strictly in order: before a missing piece
-- nothing later is taken.
create function {{schema}}.take_device_work(
  d {{schema}}.devices, p_user_id uuid, p_way text, p_id uuid, p_seq bigint, p_kind text, p_payload jsonb,
  p_made_at timestamptz, p_clock_off interval, p_sent_at timestamptz, p_problem text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o {{schema}}.device_entries;
  l {{schema}}.device_people;
  v_now timestamptz := {{schema}}.clock();
  v_happened timestamptz := p_made_at + p_clock_off;
  v_clock text;
  v_problem text := left(p_problem, 500);
  v_cause text;
  v_question text;
  v_number bigint;
begin
  select * into o from {{schema}}.device_entries where id = p_id;
  if found then
    if o.device_id <> d.id or o.made_by <> p_user_id or o.kind <> p_kind or o.payload <> p_payload then
      raise exception 'This work already arrived with other details.' using errcode = '23505';
    end if;
    -- An old version of the app on a device knows these two answers.
    return jsonb_build_object('state', case o.state when 'booked' then 'booked' else 'waiting' end, 'problem', o.problem);
  end if;
  l := {{schema}}.device_line(d.id, p_user_id);
  if p_seq is distinct from l.last_seq + 1 then
    return jsonb_build_object('state', 'gap', 'expected', l.last_seq + 1);
  end if;

  -- FIN-43. The device keeps how far its clock was off at the last contact, and uses the right
  -- time since. When its clock was changed after that, nobody knows when this happened.
  v_clock := case
    when v_happened is null or v_happened > v_now + interval '5 minutes' then 'future'
    when v_happened < v_now - interval '90 days' then 'long ago'
    when p_sent_at is not null and abs(extract(epoch from (v_now - p_sent_at) - p_clock_off)) > 600 then 'changed'
    when v_happened < l.last_happened - interval '10 minutes' then 'back'
  end;
  if v_problem is null and v_clock is not null then
    v_problem := case v_clock when 'long ago' then 'This was written down more than 90 days ago. Look at it first.'
      else 'The clock of this device was wrong. Look at the day first.' end;
  end if;

  if v_problem is null then
    begin
      perform set_config('corex.device_id', d.id::text, true);
      perform set_config('corex.happened_at', v_happened::text, true);
      perform set_config('corex.question', '', true);
      perform {{schema}}.book_device_work(d, p_id, p_kind, p_payload - 'sure');
      v_question := nullif(current_setting('corex.question', true), '');
    exception
      -- These pass when it is tried again, so the device keeps the work and sends it once more.
      when serialization_failure or deadlock_detected or lock_not_available or query_canceled
        or admin_shutdown or crash_shutdown or disk_full or out_of_memory or too_many_connections then
        raise;
      when others then
        v_cause := left(sqlstate || ' ' || sqlerrm, 500);
        -- Our own rules say what to do; the words of the database itself help nobody.
        v_problem := case when sqlstate in ('P0001', 'P0002', '23514', '23505', '42501') and sqlerrm !~ '(violates|permission denied)'
          then left(sqlerrm, 500) else 'This could not be saved as it is. Look at it and correct it.' end;
    end;
    perform set_config('corex.device_id', '', true);
    perform set_config('corex.happened_at', '', true);
  end if;

  if p_kind = 'invoice' and p_payload ->> 'series' = d.series and p_payload ->> 'number' ~ '^\d{1,15}$' then
    v_number := (p_payload ->> 'number')::bigint;
  end if;
  insert into {{schema}}.device_entries (id, device_id, seq, kind, payload, made_at, clock_off, state, problem, made_by,
    made_name, way, happened_at, clock_wrong, after_closing, cause, question)
  values (p_id, d.id, p_seq, p_kind, p_payload, p_made_at, p_clock_off,
    case when v_problem is null then 'booked' else 'waiting' end, v_problem, p_user_id, l.name, p_way,
    coalesce(v_happened, v_now), v_clock is not null,
    d.blocked_at is not null and coalesce(v_number > d.closed_invoice, false), v_cause, v_question);
  update {{schema}}.device_people set last_seq = p_seq, waiting = greatest(waiting - 1, 0),
    last_happened = case when v_clock is null then v_happened else last_happened end
  where device_id = d.id and user_id = p_user_id;
  update {{schema}}.devices set last_seq = last_seq + 1, last_invoice = greatest(last_invoice, coalesce(v_number, 0))
  where id = d.id;
  return jsonb_build_object('state', case when v_problem is null then 'booked' else 'waiting' end, 'problem', v_problem);
end;
$$;

-- What a device sends for the person who is signed in (FIN-38). `p_problem`: the server could not
-- even read it. It is kept like everything else.
create function {{schema}}.receive_device_work(
  p_secret text, p_id uuid, p_seq bigint, p_kind text, p_payload jsonb, p_made_at timestamptz, p_clock_off interval,
  p_sent_at timestamptz, p_problem text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  if (select auth.uid()) is null then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  return {{schema}}.take_device_work({{schema}}.device_with(p_secret), auth.uid(), 'device', p_id, p_seq, p_kind, p_payload,
    p_made_at, p_clock_off, p_sent_at, p_problem);
end;
$$;

-- What somebody else made: from a backup file, by the Owner, also of a device that is closed or
-- lost. And for the server: work of a person who lost their access meanwhile. It is stored and
-- shown to the Owner, and nothing is booked (OFF-03).
create function {{schema}}.receive_kept_work(
  p_device_id uuid, p_user_id uuid, p_id uuid, p_seq bigint, p_kind text, p_payload jsonb, p_made_at timestamptz,
  p_clock_off interval, p_problem text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.devices;
  v_server boolean := (select auth.uid()) is null;
begin
  perform {{schema}}.require_role(array['owner']);
  select * into d from {{schema}}.devices where id = p_device_id for update;
  if not found or not exists (select 1 from {{schema}}.device_people where device_id = p_device_id and user_id = p_user_id) then
    raise exception 'This file is not from a device of this business.' using errcode = 'P0002';
  end if;
  return {{schema}}.take_device_work(d, p_user_id, case when v_server then 'no_access' else 'file' end, p_id, p_seq, p_kind,
    p_payload, p_made_at, p_clock_off, null,
    case when v_server then 'The person who wrote this may not work in these books any more.' else p_problem end);
end;
$$;

-- For the server alone: the person of a device whose access ended, and which device it is.
create function {{schema}}.device_of_secret(p_secret text)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from {{schema}}.devices where secret_hash = {{schema}}.secret_hash(p_secret) and state = 'allowed' and blocked_at is null;
$$;

-- Photos --------------------------------------------------------------------------------------------

-- Internal: the work a photo belongs to, for the person who made it and for the Owner.
create function {{schema}}.photo_work(p_work_id uuid)
returns {{schema}}.device_entries language plpgsql stable security definer set search_path = '' as $$
declare
  e {{schema}}.device_entries;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'staff']);
  select * into e from {{schema}}.device_entries where id = p_work_id;
  if not found or (e.made_by is distinct from (select auth.uid()) and not {{schema}}.has_role(array['owner'])) then
    raise exception 'The entry of this photo has not arrived yet.' using errcode = 'P0002', detail = 'too_early';
  end if;
  return e;
end;
$$;

-- One piece of a photo. Without a piece it only answers which ones are still missing.
create function {{schema}}.keep_photo_part(p_id uuid, p_work_id uuid, p_type text, p_parts int, p_part int default null, p_data text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e {{schema}}.device_entries := {{schema}}.photo_work(p_work_id);
  f {{schema}}.device_photos;
begin
  insert into {{schema}}.device_photos (id, device_id, work_id, type, parts) values (p_id, e.device_id, p_work_id, p_type, p_parts)
  on conflict (id) do nothing;
  select * into f from {{schema}}.device_photos where id = p_id for update;
  if f.work_id <> p_work_id or f.parts <> p_parts or f.type <> p_type then
    raise exception 'This photo already arrived with other details.' using errcode = '23505';
  end if;
  if (select count(*) from {{schema}}.device_photos where work_id = p_work_id) > 8 then
    raise exception 'These are too many photos for one entry.' using errcode = '23514';
  end if;
  if f.file_id is null and p_part between 1 and p_parts and p_data is not null then
    insert into {{schema}}.device_photo_parts (photo_id, part, data) values (p_id, p_part, decode(p_data, 'base64'))
    on conflict (photo_id, part) do nothing;
  end if;
  return jsonb_build_object('done', f.file_id is not null, 'missing', case when f.file_id is not null then '[]'::jsonb else
    coalesce((select jsonb_agg(n order by n) from generate_series(1, p_parts) n
      where not exists (select 1 from {{schema}}.device_photo_parts x where x.photo_id = p_id and x.part = n)), '[]') end);
end;
$$;

-- The whole photo, for the server that puts it into the store.
create function {{schema}}.photo_content(p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select encode(string_agg(x.data, ''::bytea order by x.part), 'base64') from {{schema}}.device_photo_parts x where x.photo_id = p_id;
$$;

-- Internal: the photos of work that is booked belong to its entry or bill.
create function {{schema}}.join_photos(p_work_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into {{schema}}.money_files (entry_id, file_id)
  select m.id, f.file_id from {{schema}}.device_photos f join {{schema}}.money_entries m on m.id = f.work_id
  where f.work_id = p_work_id and f.file_id is not null on conflict do nothing;
  insert into {{schema}}.bill_files (bill_id, file_id)
  select b.id, f.file_id from {{schema}}.device_photos f join {{schema}}.bills b on b.id = f.work_id
  where f.work_id = p_work_id and f.file_id is not null on conflict do nothing;
end;
$$;

-- For the server: the photo is a file now and belongs to its entry. Of work that still waits, it waits too.
create function {{schema}}.finish_photo(p_id uuid, p_file_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  f {{schema}}.device_photos;
  e {{schema}}.device_entries;
begin
  select * into f from {{schema}}.device_photos where id = p_id for update;
  if not found or f.file_id is not null then
    return;
  end if;
  select * into e from {{schema}}.device_entries where id = f.work_id;
  update {{schema}}.device_photos set file_id = p_file_id where id = p_id;
  delete from {{schema}}.device_photo_parts where photo_id = p_id;
  perform {{schema}}.join_photos(e.id);
end;
$$;

-- What the Owner sees ---------------------------------------------------------------------------------

create function {{schema}}.device_list()
returns table (
  id uuid, name text, series text, state text, asked_name text, created_at timestamptz, heard_at timestamptz, seen_at timestamptz,
  closed_at timestamptz, closed_reason text, last_invoice bigint, missing bigint[], missing_count int, holds boolean,
  people jsonb, waiting_here int
)
language sql stable security definer set search_path = '' as $$
  select d.id, d.name, d.series, d.state, d.asked_name, d.created_at, d.heard_at, d.seen_at, d.blocked_at, d.closed_reason,
    d.last_invoice, coalesce(m.numbers, '{}'), coalesce(m.n, 0)::int, r.holder_id is not distinct from d.id and r.holder_id is not null,
    coalesce((select jsonb_agg(jsonb_build_object('user', x.user_id, 'name', x.name, 'heard', x.heard_at, 'waiting', x.waiting, 'oldest', x.oldest,
      'opens_with', x.opens_with) order by x.heard_at desc nulls last, x.name) from {{schema}}.device_people x where x.device_id = d.id), '[]'),
    (select count(*) from {{schema}}.device_entries e where e.device_id = d.id and e.state = 'waiting')::int
  from {{schema}}.devices d cross join {{schema}}.device_rules r
  left join lateral (
    -- A number the device gave and that is not in the books: it was cut off while saving, or waits for a person.
    select (array_agg(n order by n))[1:20] as numbers, count(*) as n from generate_series(1, d.last_invoice) n
    where not exists (select 1 from {{schema}}.sales_invoices i where i.series = d.series and i.number = n)
  ) m on true
  where (select {{schema}}.has_role(array['owner', 'admin'])) or (select auth.uid()) is null
  -- What is asked first, then what is in use, the newest on top.
  order by d.state <> 'asked', d.state = 'refused' or d.blocked_at is not null, d.created_at desc, d.id;
$$;

-- Access ------------------------------------------------------------------------------------------------

-- A device says every minute that it is there. Only what a person decides is history.
drop trigger audit_row on {{schema}}.devices;
create trigger audit_row after insert or update of name, state, blocked_at, closed_reason on {{schema}}.devices
  for each row execute function {{schema}}.audit_row();
select {{schema}}.enable_audit('{{schema}}.device_rules');

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['device_rules', 'device_people', 'waiting_numbers', 'device_photos', 'device_photo_parts'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
  end loop;
  foreach f in array array[
    'add_device(uuid, text, text)', 'answer_device(uuid, boolean)', 'rename_device(uuid, text)', 'close_device(uuid, text)',
    'set_device_rules(int, text, uuid)', 'take_numbers(text, bigint)', 'device_contact(text, jsonb)',
    'receive_device_work(text, uuid, bigint, text, jsonb, timestamptz, interval, timestamptz, text)',
    'receive_kept_work(uuid, uuid, uuid, bigint, text, jsonb, timestamptz, interval, text)',
    'keep_photo_part(uuid, uuid, text, int, int, text)', 'device_list()'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
  foreach f in array array['device_copy_key(uuid, uuid)', 'device_of_secret(text)', 'photo_content(uuid)', 'finish_photo(uuid, uuid)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to service_role';
  end loop;
end;
$$;
grant select on {{schema}}.device_rules, {{schema}}.waiting_numbers to authenticated, service_role;
create policy device_rules_read on {{schema}}.device_rules for select to authenticated using ((select {{schema}}.is_member()));
create policy waiting_numbers_read on {{schema}}.waiting_numbers for select to authenticated
  using (exists (select 1 from {{schema}}.sales_invoices i where i.id = invoice_id));
grant select (state, asked_name, answered_by, answered_at, heard_at, closed_reason, closed_invoice) on {{schema}}.devices to authenticated, service_role;
revoke select on {{schema}}.device_entries from authenticated, service_role;
grant select (id, device_id, seq, kind, payload, made_at, happened_at, clock_wrong, after_closing, state, problem, made_by, made_name, way,
  created_by, created_at, question, settled_by, settled_name, settled_at, reason, booked_as) on {{schema}}.device_entries to authenticated, service_role;
drop policy device_entries_read on {{schema}}.device_entries;
create policy device_entries_read on {{schema}}.device_entries for select to authenticated
  using ((select {{schema}}.can_read_books()) or (made_by = (select auth.uid()) and (select {{schema}}.is_member())));
