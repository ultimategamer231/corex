-- Corex Loyalty (docs/loyalty-plan.md): a stamp card for restaurants and other businesses.
-- Guests have no sign-in. Their pages run on the server with the service role and may call
-- only the guest_* functions below, which take the hash of a secret kept on the phone.
-- Staff work through functions too, so the rules (LOY-01 to LOY-09) cannot be skipped.

-- Tables ---------------------------------------------------------------------------

-- Each saved change of the card is a new version; started cards keep theirs (LOY-06).
create table {{schema}}.programs (
  id uuid primary key default gen_random_uuid(),
  version bigint generated always as identity unique,
  card_size int not null check (card_size between 2 and 20),
  min_bill_minor bigint not null default 0 check (min_bill_minor between 0 and 100000000),
  stamps_per_day int not null default 1 check (stamps_per_day between 1 and 3),
  reward_days int not null default 30 check (reward_days between 1 and 365),
  -- What a guest gets in the birthday month, and for bringing a friend. Null: off.
  birthday_item text check (length(trim(birthday_item)) between 1 and 80),
  referral_item text check (length(trim(referral_item)) between 1 and 80),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table {{schema}}.program_rewards (
  program_id uuid not null references {{schema}}.programs (id) on delete cascade,
  -- The visit the reward is for: 5 means after four stamps.
  visit_no int not null check (visit_no between 2 and 20),
  kind text not null check (kind in ('percent', 'amount', 'item')),
  percent int check (percent between 1 and 100),
  amount_minor bigint check (amount_minor between 1 and 100000000),
  item text check (length(trim(item)) between 1 and 80),
  -- The most the business gives on one bill (LOY-04). Null: no limit.
  max_minor bigint check (max_minor between 1 and 100000000),
  primary key (program_id, visit_no),
  check ((kind = 'percent') = (percent is not null)),
  check ((kind = 'amount') = (amount_minor is not null)),
  check ((kind = 'item') = (item is not null)),
  check (max_minor is null or kind = 'percent')
);

-- Every code given to a guest or a reward, so no two are ever the same.
create table {{schema}}.codes (
  code text primary key check (code ~ '^[A-Z]{2}-[A-Z0-9]{4,6}$')
);

create table {{schema}}.tables (
  id uuid primary key default gen_random_uuid(),
  label text not null unique check (length(trim(label)) between 1 and 40),
  -- In the address of the printed QR code.
  code text not null unique check (code ~ '^[a-z0-9]{6,12}$'),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table {{schema}}.guests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique references {{schema}}.codes (code),
  name text not null check (length(trim(name)) between 1 and 80),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  birthday_month int check (birthday_month between 1 and 12),
  -- Agreed to messages, and since when (LOY-09).
  consent boolean not null default false,
  consent_at timestamptz,
  -- In the "stop messages" link of an SMS.
  stop_token uuid not null default gen_random_uuid() unique,
  referred_by uuid references {{schema}}.guests (id),
  table_id uuid references {{schema}}.tables (id),
  added_by uuid,
  erased_at timestamptz,
  created_at timestamptz not null default now(),
  check (erased_at is not null or phone is not null)
);
create unique index guests_phone_idx on {{schema}}.guests (phone) where phone is not null;
create index guests_created_idx on {{schema}}.guests (created_at desc, id);
create index guests_referred_idx on {{schema}}.guests (referred_by) where referred_by is not null;

-- Phones that may open a guest's card. Only the hash of the secret is stored.
create table {{schema}}.guest_devices (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index guest_devices_guest_idx on {{schema}}.guest_devices (guest_id);

-- "Open my card on this phone" codes made by staff: ten minutes, once (LOY-08).
create table {{schema}}.guest_links (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table {{schema}}.cards (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id),
  program_id uuid not null references {{schema}}.programs (id),
  number int not null check (number > 0),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (guest_id, number)
);
create unique index cards_open_idx on {{schema}}.cards (guest_id) where completed_at is null;

create table {{schema}}.rewards (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id),
  source text not null check (source in ('card', 'birthday', 'referral')),
  card_id uuid references {{schema}}.cards (id),
  visit_no int,
  birthday_year int,
  friend_id uuid references {{schema}}.guests (id),
  kind text not null check (kind in ('percent', 'amount', 'item')),
  percent int check (percent between 1 and 100),
  amount_minor bigint check (amount_minor > 0),
  item text,
  max_minor bigint check (max_minor > 0),
  code text not null unique references {{schema}}.codes (code),
  valid_from date not null,
  valid_until date not null,
  status text not null default 'ready' check (status in ('ready', 'used', 'cancelled')),
  used_at timestamptz,
  used_by uuid,
  created_at timestamptz not null default now(),
  check (valid_until >= valid_from),
  check ((status = 'used') = (used_at is not null)),
  check ((source = 'card') = (card_id is not null and visit_no is not null)),
  check ((source = 'birthday') = (birthday_year is not null)),
  check ((source = 'referral') = (friend_id is not null))
);
create index rewards_guest_idx on {{schema}}.rewards (guest_id, status);
create index rewards_used_idx on {{schema}}.rewards (used_at desc) where status = 'used';
create unique index rewards_birthday_idx on {{schema}}.rewards (guest_id, birthday_year)
  where source = 'birthday';
create unique index rewards_friend_idx on {{schema}}.rewards (friend_id) where source = 'referral';
create unique index rewards_card_idx on {{schema}}.rewards (card_id, visit_no)
  where source = 'card' and status <> 'cancelled';

create table {{schema}}.visits (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id),
  card_id uuid not null references {{schema}}.cards (id),
  visit_no int not null check (visit_no > 0),
  date date not null,
  bill_minor bigint not null check (bill_minor between 0 and 100000000),
  discount_minor bigint not null default 0,
  reward_id uuid references {{schema}}.rewards (id),
  staff_id uuid not null,
  -- Saved on a device without internet and added later.
  late boolean not null default false,
  status text not null default 'posted' check (status in ('posted', 'void')),
  void_reason text,
  voided_by uuid,
  created_at timestamptz not null default now(),
  check (discount_minor between 0 and bill_minor),
  check (status <> 'void' or length(trim(coalesce(void_reason, ''))) > 0)
);
create unique index visits_card_no_idx on {{schema}}.visits (card_id, visit_no)
  where status = 'posted';
create index visits_guest_idx on {{schema}}.visits (guest_id, date desc);
create index visits_date_idx on {{schema}}.visits (date, id);
create index visits_staff_idx on {{schema}}.visits (staff_id, date);

create table {{schema}}.ratings (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id),
  date date not null,
  stars int not null check (stars between 1 and 5),
  comment text check (length(comment) <= 1000),
  created_at timestamptz not null default now(),
  unique (guest_id, date)
);
create index ratings_created_idx on {{schema}}.ratings (created_at desc, id);

create table {{schema}}.messages (
  id uuid primary key default gen_random_uuid(),
  guest_id uuid not null references {{schema}}.guests (id),
  kind text not null check (kind in ('reward', 'birthday', 'miss_you')),
  reward_id uuid references {{schema}}.rewards (id),
  channel text not null check (channel in ('whatsapp', 'sms')),
  body text not null check (length(body) between 1 and 1000),
  -- "sent" on WhatsApp means the staff member opened it to send.
  status text not null check (status in ('sent', 'skipped', 'failed')),
  sent_by uuid,
  created_at timestamptz not null default now()
);
create index messages_guest_idx on {{schema}}.messages (guest_id, created_at desc);
create index messages_created_idx on {{schema}}.messages (created_at desc, id);

create table {{schema}}.menu_items (
  id uuid primary key default gen_random_uuid(),
  section text not null check (length(trim(section)) between 1 and 40),
  name text not null check (length(trim(name)) between 1 and 80),
  description text check (length(description) <= 300),
  price_minor bigint not null check (price_minor between 0 and 100000000),
  tags text[] not null default '{}'
    check (tags <@ array['spicy', 'vegetarian', 'vegan', 'gluten-free', 'popular', 'alcoholic', 'kids']),
  allergens text[] not null default '{}'
    check (allergens <@ array['gluten', 'dairy', 'egg', 'peanut', 'nuts', 'fish', 'shellfish', 'sesame', 'soy']),
  available boolean not null default true,
  active boolean not null default true,
  position int not null default 0,
  created_at timestamptz not null default now()
);
create unique index menu_items_name_idx on {{schema}}.menu_items (lower(name)) where active;

-- Questions answered by live AI per month, against the plan's limit. No text is kept.
create table {{schema}}.assistant_usage (
  month date primary key,
  questions int not null default 0
);

-- Counters against abuse of the public guest pages; keys are hashes, never addresses.
create table {{schema}}.guest_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits int not null default 1
);

-- Helpers --------------------------------------------------------------------------

create function {{schema}}.today()
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia'))::date;
$$;

create function {{schema}}.is_staff()
returns boolean language sql stable set search_path = '' as $$
  select {{schema}}.has_role(array['owner', 'manager', 'waiter']);
$$;

create function {{schema}}.is_manager()
returns boolean language sql stable set search_path = '' as $$
  select {{schema}}.has_role(array['owner', 'manager']);
$$;

create function {{schema}}.require_staff()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not {{schema}}.is_staff() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
end;
$$;

create function {{schema}}.require_manager()
returns void language plpgsql stable set search_path = '' as $$
begin
  if not {{schema}}.is_manager() then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
end;
$$;

-- A short code such as MK-7K24: the guest's initials and characters nobody mixes up.
-- `codes` decides: a code already taken is skipped and another is drawn.
create function {{schema}}.new_code(p_name text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_letters text := regexp_replace(upper(p_name), '[^A-Z ]', '', 'g');
  v_words text[] := array_remove(string_to_array(trim(v_letters), ' '), '');
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_prefix text;
  v_bytes bytea;
  v_code text;
begin
  v_prefix := case
    when cardinality(v_words) >= 2 then left(v_words[1], 1) || left(v_words[cardinality(v_words)], 1)
    when cardinality(v_words) = 1 then rpad(left(v_words[1], 2), 2, 'X')
    else 'CX'
  end;
  for v_try in 1..60 loop
    v_bytes := extensions.gen_random_bytes(case when v_try > 40 then 6 else 4 end);
    v_code := v_prefix || '-';
    for v_i in 0..length(v_bytes) - 1 loop
      v_code := v_code || substr(v_alphabet, 1 + get_byte(v_bytes, v_i) % 31, 1);
    end loop;
    insert into {{schema}}.codes (code) values (v_code) on conflict do nothing;
    if found then
      return v_code;
    end if;
  end loop;
  raise exception 'Could not make a code. Try again.' using errcode = 'P0001';
end;
$$;

create function {{schema}}.current_program()
returns {{schema}}.programs language sql stable security definer set search_path = '' as $$
  select p from {{schema}}.programs p order by p.version desc limit 1;
$$;

-- The birthday treat appears two weeks before the month starts and lasts all month.
create function {{schema}}.ensure_birthday(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest {{schema}}.guests;
  v_program {{schema}}.programs := {{schema}}.current_program();
  v_today date := {{schema}}.today();
  v_start date;
begin
  select * into v_guest from {{schema}}.guests where id = p_guest;
  if v_program.birthday_item is null or v_guest.birthday_month is null
    or v_guest.erased_at is not null then
    return;
  end if;
  v_start := make_date(extract(year from v_today)::int, v_guest.birthday_month, 1);
  if v_today >= v_start + interval '1 month' then
    v_start := (v_start + interval '1 year')::date;
  end if;
  if v_today < v_start - 14 then
    return;
  end if;
  -- A treat is for people who come: joining with a birthday month this month is not enough.
  if not exists (
    select 1 from {{schema}}.visits v where v.guest_id = p_guest and v.status = 'posted'
  ) then
    return;
  end if;
  if exists (
    select 1 from {{schema}}.rewards r
    where r.guest_id = p_guest and r.source = 'birthday'
      and r.birthday_year = extract(year from v_start)::int
  ) then
    return;
  end if;
  insert into {{schema}}.rewards
    (guest_id, source, birthday_year, kind, item, code, valid_from, valid_until)
  values
    (p_guest, 'birthday', extract(year from v_start)::int, 'item', v_program.birthday_item,
     {{schema}}.new_code(v_guest.name), v_start, (v_start + interval '1 month')::date - 1)
  on conflict do nothing;
end;
$$;

-- What a guest's page and the waiter's screen show: the card, its rewards and the last visit.
create function {{schema}}.guest_snapshot(p_guest uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest {{schema}}.guests;
  v_card {{schema}}.cards;
  v_program {{schema}}.programs;
  v_today date := {{schema}}.today();
  v_stamps int;
begin
  select * into v_guest from {{schema}}.guests where id = p_guest;
  perform {{schema}}.ensure_birthday(p_guest);
  select * into v_card from {{schema}}.cards where guest_id = p_guest and completed_at is null;
  if v_card.id is null then
    v_program := {{schema}}.current_program();
  else
    select * into v_program from {{schema}}.programs where id = v_card.program_id;
  end if;
  select count(*) into v_stamps from {{schema}}.visits
  where card_id = v_card.id and status = 'posted';
  return jsonb_build_object(
    'id', v_guest.id,
    'name', v_guest.name,
    'code', v_guest.code,
    'birthday_month', v_guest.birthday_month,
    'consent', v_guest.consent,
    'today', v_today,
    'stamps', v_stamps,
    'card_size', v_program.card_size,
    'min_bill_minor', v_program.min_bill_minor,
    'referral_item', v_program.referral_item,
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'visit_no', r.visit_no, 'kind', r.kind, 'percent', r.percent,
        'amount_minor', r.amount_minor, 'item', r.item, 'max_minor', r.max_minor
      ) order by r.visit_no)
      from {{schema}}.program_rewards r where r.program_id = v_program.id), '[]'::jsonb),
    'rewards', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'source', r.source, 'visit_no', r.visit_no, 'kind', r.kind,
        'percent', r.percent, 'amount_minor', r.amount_minor, 'item', r.item,
        'max_minor', r.max_minor, 'code', r.code,
        'valid_from', r.valid_from, 'valid_until', r.valid_until
      ) order by r.valid_from, r.created_at)
      from {{schema}}.rewards r
      where r.guest_id = p_guest and r.status = 'ready' and r.valid_until >= v_today), '[]'::jsonb),
    'last_visit', (
      select max(v.date) from {{schema}}.visits v where v.guest_id = p_guest and v.status = 'posted'),
    'visits', (
      select count(*) from {{schema}}.visits v where v.guest_id = p_guest and v.status = 'posted'),
    'can_stamp_today', (
      select count(*) from {{schema}}.visits v
      where v.guest_id = p_guest and v.status = 'posted' and v.date = v_today
    ) < v_program.stamps_per_day,
    'rated_today', exists (
      select 1 from {{schema}}.ratings r where r.guest_id = p_guest and r.date = v_today)
  );
end;
$$;

-- Staff ----------------------------------------------------------------------------

-- Finds one guest by exact code (theirs or a reward's) or full phone number. Nothing is
-- listed, and the phone number itself is not returned (LOY-11).
create function {{schema}}.find_guest(p_text text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_code text := upper(trim(p_text));
  v_id uuid;
  v_reward uuid;
begin
  perform {{schema}}.require_staff();
  select id into v_id from {{schema}}.guests
  where erased_at is null and (code = v_code or phone = trim(p_text));
  if v_id is null then
    select r.guest_id, r.id into v_id, v_reward
    from {{schema}}.rewards r join {{schema}}.guests g on g.id = r.guest_id
    where r.code = v_code and g.erased_at is null;
  end if;
  if v_id is null then
    return null;
  end if;
  return {{schema}}.guest_snapshot(v_id) || jsonb_build_object(
    'found_reward', v_reward,
    'found_reward_status', (select status from {{schema}}.rewards where id = v_reward)
  );
end;
$$;

create function {{schema}}.staff_guest(p_guest uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_staff();
  if not exists (select 1 from {{schema}}.guests where id = p_guest and erased_at is null) then
    return null;
  end if;
  return {{schema}}.guest_snapshot(p_guest);
end;
$$;

-- The discount a reward gives on a bill (LOY-04).
create function {{schema}}.reward_discount(p_reward {{schema}}.rewards, p_bill_minor bigint)
returns bigint language sql immutable set search_path = '' as $$
  select case p_reward.kind
    when 'percent' then least(
      round(p_bill_minor::numeric * p_reward.percent / 100)::bigint,
      coalesce(p_reward.max_minor, p_bill_minor))
    when 'amount' then least(p_reward.amount_minor, p_bill_minor)
    else 0
  end;
$$;

-- One visit: the stamp, the bill, and the reward used on it. Saving the same visit again
-- (a double tap, or a device that synced twice) changes nothing.
create function {{schema}}.record_visit(
  p_id uuid, p_guest uuid, p_bill_minor bigint, p_reward uuid default null, p_date date default null
)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest {{schema}}.guests;
  v_card {{schema}}.cards;
  v_program {{schema}}.programs;
  v_reward {{schema}}.rewards;
  v_step {{schema}}.program_rewards;
  v_issued {{schema}}.rewards;
  v_visit {{schema}}.visits;
  v_today date := {{schema}}.today();
  v_date date := coalesce(p_date, v_today);
  v_no int;
  v_discount bigint := 0;
  v_first boolean;
begin
  perform {{schema}}.require_staff();
  -- Everything about one guest happens in turn, so two waiters cannot add two stamps.
  select * into v_guest from {{schema}}.guests where id = p_guest for update;
  if v_guest.id is null or v_guest.erased_at is not null then
    raise exception 'This guest was not found.' using errcode = 'P0002';
  end if;
  select * into v_visit from {{schema}}.visits where id = p_id;
  if v_visit.id is not null then
    if v_visit.guest_id <> p_guest then
      raise exception 'This visit is already saved for someone else.' using errcode = '23505';
    end if;
    return jsonb_build_object('visit_id', v_visit.id, 'visit_no', v_visit.visit_no,
      'discount_minor', v_visit.discount_minor, 'repeated', true);
  end if;
  if p_bill_minor is null or p_bill_minor < 0 then
    raise exception 'Enter the bill amount.' using errcode = '22023';
  end if;
  if v_date > v_today or v_date < v_today - 2 then
    raise exception 'A stamp can be added for today, or up to two days late.' using errcode = '22023';
  end if;

  select * into v_card from {{schema}}.cards where guest_id = p_guest and completed_at is null;
  if v_card.id is null then
    v_program := {{schema}}.current_program();
    if v_program.id is null then
      raise exception 'The stamp card is not set up yet.' using errcode = 'P0001';
    end if;
  else
    select * into v_program from {{schema}}.programs where id = v_card.program_id;
  end if;
  if p_bill_minor < v_program.min_bill_minor then
    raise exception 'This bill is below the smallest bill for a stamp.' using errcode = '22023';
  end if;
  if (select count(*) from {{schema}}.visits
      where guest_id = p_guest and status = 'posted' and date = v_date) >= v_program.stamps_per_day then
    raise exception 'This guest already has the stamp for this day.' using errcode = '23505';
  end if;

  if p_reward is not null then
    select * into v_reward from {{schema}}.rewards where id = p_reward for update;
    if v_reward.id is null or v_reward.guest_id <> p_guest then
      raise exception 'This reward belongs to someone else.' using errcode = '22023';
    end if;
    if v_reward.status <> 'ready' then
      raise exception 'This reward was already used.' using errcode = '22023';
    end if;
    if v_date < v_reward.valid_from or v_date > v_reward.valid_until then
      raise exception 'This reward is not valid today.' using errcode = '22023';
    end if;
    v_discount := {{schema}}.reward_discount(v_reward, p_bill_minor);
  end if;

  if v_card.id is null then
    insert into {{schema}}.cards (guest_id, program_id, number)
    select p_guest, v_program.id, coalesce(max(number), 0) + 1
    from {{schema}}.cards where guest_id = p_guest
    returning * into v_card;
  end if;
  v_first := not exists (
    select 1 from {{schema}}.visits where guest_id = p_guest and status = 'posted');
  select coalesce(max(visit_no), 0) + 1 into v_no
  from {{schema}}.visits where card_id = v_card.id and status = 'posted';

  insert into {{schema}}.visits
    (id, guest_id, card_id, visit_no, date, bill_minor, discount_minor, reward_id, staff_id, late)
  values
    (p_id, p_guest, v_card.id, v_no, v_date, p_bill_minor, v_discount, p_reward,
     (select auth.uid()), v_date < v_today);
  if p_reward is not null then
    update {{schema}}.rewards set status = 'used', used_at = now(), used_by = (select auth.uid())
    where id = p_reward;
  end if;
  if v_no >= v_program.card_size then
    update {{schema}}.cards set completed_at = now() where id = v_card.id;
  end if;

  select * into v_step from {{schema}}.program_rewards
  where program_id = v_program.id and visit_no = v_no + 1;
  if v_step.program_id is not null then
    insert into {{schema}}.rewards
      (guest_id, source, card_id, visit_no, kind, percent, amount_minor, item, max_minor, code,
       valid_from, valid_until)
    values
      (p_guest, 'card', v_card.id, v_no + 1, v_step.kind, v_step.percent, v_step.amount_minor,
       v_step.item, v_step.max_minor, {{schema}}.new_code(v_guest.name),
       v_date, v_date + v_program.reward_days)
    returning * into v_issued;
  end if;

  -- The friend's first stamp thanks the guest who invited them: at most five in 30 days.
  if v_first and v_guest.referred_by is not null and v_program.referral_item is not null
    and (select count(*) from {{schema}}.rewards r
         where r.guest_id = v_guest.referred_by and r.source = 'referral'
           and r.created_at > now() - interval '30 days') < 5 then
    insert into {{schema}}.rewards
      (guest_id, source, friend_id, kind, item, code, valid_from, valid_until)
    select g.id, 'referral', p_guest, 'item', v_program.referral_item,
      {{schema}}.new_code(g.name), v_date, v_date + v_program.reward_days
    from {{schema}}.guests g where g.id = v_guest.referred_by and g.erased_at is null
    on conflict do nothing;
  end if;

  return jsonb_build_object(
    'visit_id', p_id, 'visit_no', v_no, 'card_size', v_program.card_size,
    'discount_minor', v_discount, 'to_pay_minor', p_bill_minor - v_discount,
    'issued', v_issued.id is not null, 'completed', v_no >= v_program.card_size,
    'repeated', false);
end;
$$;

-- A free item (birthday, friend, or a card reward that is an item), given without a new stamp.
create function {{schema}}.use_reward(p_reward uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reward {{schema}}.rewards;
  v_today date := {{schema}}.today();
begin
  perform {{schema}}.require_staff();
  select * into v_reward from {{schema}}.rewards where id = p_reward for update;
  if v_reward.id is null then
    raise exception 'This reward was not found.' using errcode = 'P0002';
  end if;
  if v_reward.kind <> 'item' then
    raise exception 'Enter the bill to use this reward.' using errcode = '22023';
  end if;
  if v_reward.status <> 'ready' then
    raise exception 'This reward was already used.' using errcode = '22023';
  end if;
  if v_today < v_reward.valid_from or v_today > v_reward.valid_until then
    raise exception 'This reward is not valid today.' using errcode = '22023';
  end if;
  update {{schema}}.rewards set status = 'used', used_at = now(), used_by = (select auth.uid())
  where id = p_reward;
end;
$$;

-- Cancels a guest's latest visit (LOY-07). A manager may at any time; a waiter only their
-- own, on the same day. What the visit gave or used is put back.
create function {{schema}}.void_visit(p_visit uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_visit {{schema}}.visits;
begin
  perform {{schema}}.require_staff();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Say why this stamp is cancelled.' using errcode = '22023';
  end if;
  select * into v_visit from {{schema}}.visits where id = p_visit;
  if v_visit.id is null then
    raise exception 'This visit was not found.' using errcode = 'P0002';
  end if;
  perform 1 from {{schema}}.guests where id = v_visit.guest_id for update;
  select * into v_visit from {{schema}}.visits where id = p_visit for update;
  if not {{schema}}.is_manager()
    and (v_visit.staff_id <> (select auth.uid()) or v_visit.date <> {{schema}}.today()) then
    raise exception 'Ask the owner or a manager to cancel this stamp.' using errcode = 'P0001';
  end if;
  if v_visit.status = 'void' then
    raise exception 'This stamp is already cancelled.' using errcode = '22023';
  end if;
  if exists (
    select 1 from {{schema}}.visits v join {{schema}}.cards c on c.id = v.card_id
    where v.guest_id = v_visit.guest_id and v.status = 'posted'
      and (c.number, v.visit_no) >
        ((select number from {{schema}}.cards where id = v_visit.card_id), v_visit.visit_no)
  ) then
    raise exception 'Only the latest stamp can be cancelled.' using errcode = '22023';
  end if;
  if exists (
    select 1 from {{schema}}.rewards
    where card_id = v_visit.card_id and visit_no = v_visit.visit_no + 1 and status = 'used'
  ) then
    raise exception 'The reward from this stamp was already used.' using errcode = '22023';
  end if;
  update {{schema}}.visits
  set status = 'void', void_reason = trim(p_reason), voided_by = (select auth.uid())
  where id = p_visit;
  update {{schema}}.rewards set status = 'cancelled'
  where card_id = v_visit.card_id and visit_no = v_visit.visit_no + 1 and status = 'ready';
  -- A friend's reward goes too when the friend's only visit was a mistake.
  update {{schema}}.rewards set status = 'cancelled'
  where source = 'referral' and friend_id = v_visit.guest_id and status = 'ready'
    and not exists (
      select 1 from {{schema}}.visits v
      where v.guest_id = v_visit.guest_id and v.status = 'posted');
  update {{schema}}.rewards set status = 'ready', used_at = null, used_by = null
  where id = v_visit.reward_id;
  update {{schema}}.cards set completed_at = null
  where id = v_visit.card_id and completed_at is not null;
end;
$$;

-- What was done today, for the waiter's "Today" page: their own stamps, everyone's for managers.
create function {{schema}}.visits_today()
returns table (
  id uuid, guest_id uuid, guest_name text, visit_no int, card_size int, bill_minor bigint,
  discount_minor bigint, staff_id uuid, status text, late boolean, created_at timestamptz
) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_staff();
  return query
  select v.id, v.guest_id, g.name, v.visit_no, p.card_size, v.bill_minor, v.discount_minor,
    v.staff_id, v.status, v.late, v.created_at
  from {{schema}}.visits v
  join {{schema}}.guests g on g.id = v.guest_id
  join {{schema}}.cards c on c.id = v.card_id
  join {{schema}}.programs p on p.id = c.program_id
  where v.date = {{schema}}.today()
    and ({{schema}}.is_manager() or v.staff_id = (select auth.uid()))
  order by v.created_at desc
  limit 200;
end;
$$;

-- A code for the guest's (new) phone; the earlier phones stop working when it is used.
create function {{schema}}.create_guest_link(p_guest uuid, p_token_hash text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_staff();
  if not exists (select 1 from {{schema}}.guests where id = p_guest and erased_at is null) then
    raise exception 'This guest was not found.' using errcode = 'P0002';
  end if;
  update {{schema}}.guest_links set expires_at = now()
  where guest_id = p_guest and used_at is null and expires_at > now();
  insert into {{schema}}.guest_links (guest_id, token_hash, expires_at)
  values (p_guest, p_token_hash, now() + interval '10 minutes');
end;
$$;

create function {{schema}}.add_guest(
  p_name text, p_phone text, p_birthday_month int default null, p_consent boolean default false
)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform {{schema}}.require_staff();
  insert into {{schema}}.guests (code, name, phone, birthday_month, consent, consent_at, added_by)
  values ({{schema}}.new_code(p_name), trim(p_name), p_phone, p_birthday_month,
    coalesce(p_consent, false), case when p_consent then now() end, (select auth.uid()))
  returning id into v_id;
  return v_id;
exception
  when unique_violation then
    raise exception 'A guest with this phone number already exists.' using errcode = '23505';
end;
$$;

create function {{schema}}.update_guest(
  p_guest uuid, p_name text, p_phone text, p_birthday_month int, p_consent boolean
)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  update {{schema}}.guests
  set name = trim(p_name), phone = p_phone, birthday_month = p_birthday_month,
    consent_at = case
      when p_consent and not consent then now()
      when not p_consent then null
      else consent_at end,
    consent = p_consent
  where id = p_guest and erased_at is null;
  if not found then
    raise exception 'This guest was not found.' using errcode = 'P0002';
  end if;
exception
  when unique_violation then
    raise exception 'A guest with this phone number already exists.' using errcode = '23505';
end;
$$;

-- Removes who the guest is; the visits stay in the totals without a name.
create function {{schema}}.erase_guest(p_guest uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  update {{schema}}.guests
  set name = 'Removed guest', phone = null, birthday_month = null, consent = false,
    consent_at = null, erased_at = now()
  where id = p_guest and erased_at is null;
  if not found then
    raise exception 'This guest was not found.' using errcode = 'P0002';
  end if;
  delete from {{schema}}.guest_devices where guest_id = p_guest;
  delete from {{schema}}.guest_links where guest_id = p_guest;
  update {{schema}}.rewards set status = 'cancelled' where guest_id = p_guest and status = 'ready';
  update {{schema}}.messages set body = 'Removed' where guest_id = p_guest;
  update {{schema}}.ratings set comment = null where guest_id = p_guest;
end;
$$;

-- Saves the card as a new version (LOY-06). Rewards: [{visit_no, kind, percent, ...}].
create function {{schema}}.save_program(
  p_card_size int, p_min_bill_minor bigint, p_stamps_per_day int, p_reward_days int,
  p_birthday_item text, p_referral_item text, p_rewards jsonb
)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if not {{schema}}.is_admin() then
    raise exception 'Only the owner can change the stamp card.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rewards) <> 'array' or jsonb_array_length(p_rewards) = 0 then
    raise exception 'Add at least one reward.' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rewards) r
    where (r ->> 'visit_no')::int is null or (r ->> 'visit_no')::int not between 2 and p_card_size
  ) then
    raise exception 'A reward must be on a visit of the card, from the 2nd.' using errcode = '22023';
  end if;
  insert into {{schema}}.programs
    (card_size, min_bill_minor, stamps_per_day, reward_days, birthday_item, referral_item)
  values (p_card_size, p_min_bill_minor, p_stamps_per_day, p_reward_days,
    nullif(trim(p_birthday_item), ''), nullif(trim(p_referral_item), ''))
  returning id into v_id;
  insert into {{schema}}.program_rewards
    (program_id, visit_no, kind, percent, amount_minor, item, max_minor)
  select v_id, (r ->> 'visit_no')::int, r ->> 'kind', (r ->> 'percent')::int,
    (r ->> 'amount_minor')::bigint, nullif(trim(r ->> 'item'), ''), (r ->> 'max_minor')::bigint
  from jsonb_array_elements(p_rewards) r;
  return v_id;
exception
  when unique_violation then
    raise exception 'Give each reward its own visit.' using errcode = '23505';
end;
$$;

-- Any staff member can mark a dish sold out or back on the menu.
create function {{schema}}.set_menu_available(p_item uuid, p_available boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_staff();
  update {{schema}}.menu_items set available = p_available where id = p_item and active;
  if not found then
    raise exception 'This item was not found.' using errcode = 'P0002';
  end if;
end;
$$;

-- Messages -------------------------------------------------------------------------

-- Who could get a message now: one per guest, only those who agreed, none within a week of
-- the last one (LOY-09). A reward first, then a birthday, then "we miss you" after 3 weeks.
create function {{schema}}.messages_due_rows()
returns table (
  guest_id uuid, name text, phone text, code text, stop_token uuid, kind text, reward_id uuid,
  reward_kind text, percent int, amount_minor bigint, item text, visit_no int, reward_code text,
  valid_until date, last_visit date
) language plpgsql volatile security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.today();
begin
  perform {{schema}}.ensure_birthday(g.id)
  from {{schema}}.guests g
  where g.consent and g.erased_at is null
    and g.birthday_month in (extract(month from v_today)::int, extract(month from v_today + 14)::int);
  return query
  with latest as (
    select v.guest_id as id, max(v.date) as last_visit
    from {{schema}}.visits v where v.status = 'posted' group by v.guest_id
  ), open_guests as (
    select g.* from {{schema}}.guests g
    where g.consent and g.erased_at is null and g.phone is not null
      and not exists (
        select 1 from {{schema}}.messages m
        where m.guest_id = g.id and m.created_at > now() - interval '7 days'
          and m.status <> 'failed')
  ), options as (
    select g.id, case r.source when 'birthday' then 'birthday' else 'reward' end as kind,
      r.id as reward_id, case r.source when 'birthday' then 2 else 1 end as rank, r.valid_until
    from open_guests g join {{schema}}.rewards r on r.guest_id = g.id
    where r.status = 'ready' and r.valid_until >= v_today and r.valid_from <= v_today + 7
      and not exists (
        select 1 from {{schema}}.messages m where m.reward_id = r.id and m.status <> 'failed')
    union all
    select g.id, 'miss_you', null, 3, null
    from open_guests g join latest l on l.id = g.id
    where l.last_visit between v_today - 120 and v_today - 21
      and not exists (
        select 1 from {{schema}}.messages m
        where m.guest_id = g.id and m.kind = 'miss_you' and m.status <> 'failed'
          and m.created_at::date >= l.last_visit)
  ), chosen as (
    select distinct on (o.id) o.* from options o order by o.id, o.rank, o.valid_until
  )
  select g.id, g.name, g.phone, g.code, g.stop_token, c.kind, c.reward_id, r.kind, r.percent,
    r.amount_minor, r.item, r.visit_no, r.code, r.valid_until, l.last_visit
  from chosen c
  join {{schema}}.guests g on g.id = c.id
  left join {{schema}}.rewards r on r.id = c.reward_id
  left join latest l on l.id = c.id
  order by c.rank, r.valid_until nulls last, g.name;
end;
$$;

create function {{schema}}.messages_due()
returns table (
  guest_id uuid, name text, phone text, code text, stop_token uuid, kind text, reward_id uuid,
  reward_kind text, percent int, amount_minor bigint, item text, visit_no int, reward_code text,
  valid_until date, last_visit date
) language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  return query select * from {{schema}}.messages_due_rows() limit 200;
end;
$$;

-- Keeps what was sent or skipped. Refused unless the message is due, so two people (or a
-- person and the automatic texts) cannot both message a guest.
create function {{schema}}.log_message_row(
  p_guest uuid, p_kind text, p_reward uuid, p_channel text, p_body text, p_status text, p_by uuid
)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform 1 from {{schema}}.guests where id = p_guest for update;
  if not exists (
    select 1 from {{schema}}.messages_due_rows() d
    where d.guest_id = p_guest and d.kind = p_kind and d.reward_id is not distinct from p_reward
  ) then
    raise exception 'This message was already sent, or the guest no longer wants messages.'
      using errcode = '23505';
  end if;
  insert into {{schema}}.messages (guest_id, kind, reward_id, channel, body, status, sent_by)
  values (p_guest, p_kind, p_reward, p_channel, p_body, p_status, p_by)
  returning id into v_id;
  return v_id;
end;
$$;

create function {{schema}}.log_message(
  p_guest uuid, p_kind text, p_reward uuid, p_body text, p_status text
)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  if p_status not in ('sent', 'skipped') then
    raise exception 'Unknown status.' using errcode = '22023';
  end if;
  return {{schema}}.log_message_row(
    p_guest, p_kind, p_reward, 'whatsapp', p_body, p_status, (select auth.uid()));
end;
$$;

-- Guests (service role only) -------------------------------------------------------

create function {{schema}}.device_guest(p_token_hash text)
returns uuid language sql stable security definer set search_path = '' as $$
  select d.guest_id from {{schema}}.guest_devices d
  join {{schema}}.guests g on g.id = d.guest_id
  where d.token_hash = p_token_hash and d.revoked_at is null and g.erased_at is null;
$$;

-- Joins, unless the number already has a card: that card is never opened by typing the
-- number (LOY-08). Returns false then, and true when the phone is ready.
create function {{schema}}.guest_join(
  p_name text, p_phone text, p_birthday_month int, p_consent boolean, p_table_code text,
  p_friend_code text, p_token_hash text
)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if exists (select 1 from {{schema}}.guests where phone = p_phone) then
    return false;
  end if;
  insert into {{schema}}.guests
    (code, name, phone, birthday_month, consent, consent_at, referred_by, table_id)
  values ({{schema}}.new_code(p_name), trim(p_name), p_phone, p_birthday_month,
    coalesce(p_consent, false), case when p_consent then now() end,
    (select id from {{schema}}.guests where code = upper(p_friend_code) and erased_at is null),
    (select id from {{schema}}.tables where code = p_table_code and active))
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    return false;
  end if;
  insert into {{schema}}.guest_devices (guest_id, token_hash) values (v_id, p_token_hash);
  return true;
end;
$$;

create function {{schema}}.guest_state(p_token_hash text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := {{schema}}.device_guest(p_token_hash);
begin
  if v_id is null then
    return null;
  end if;
  return {{schema}}.guest_snapshot(v_id);
end;
$$;

-- Changes whenever the guest's card does, so an open page can ask cheaply for news.
create function {{schema}}.guest_version(p_token_hash text)
returns text language sql stable security definer set search_path = '' as $$
  select concat(
    (select count(*) from {{schema}}.visits v where v.guest_id = d.id and v.status = 'posted'), '.',
    (select count(*) from {{schema}}.visits v where v.guest_id = d.id and v.status = 'void'), '.',
    (select count(*) from {{schema}}.rewards r where r.guest_id = d.id and r.status = 'ready'), '.',
    (select count(*) from {{schema}}.rewards r where r.guest_id = d.id and r.status = 'used'), '.',
    (select max(v.date) from {{schema}}.visits v where v.guest_id = d.id))
  from (select {{schema}}.device_guest(p_token_hash) as id) d where d.id is not null;
$$;

create function {{schema}}.guest_open_link(p_link_hash text, p_token_hash text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_guest uuid;
begin
  update {{schema}}.guest_links l set used_at = now()
  where l.token_hash = p_link_hash and l.used_at is null and l.expires_at > now()
    and exists (select 1 from {{schema}}.guests g where g.id = l.guest_id and g.erased_at is null)
  returning l.guest_id into v_guest;
  if v_guest is null then
    return false;
  end if;
  update {{schema}}.guest_devices set revoked_at = now()
  where guest_id = v_guest and revoked_at is null;
  insert into {{schema}}.guest_devices (guest_id, token_hash) values (v_guest, p_token_hash);
  return true;
end;
$$;

create function {{schema}}.guest_rate(p_token_hash text, p_stars int, p_comment text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := {{schema}}.device_guest(p_token_hash);
begin
  if v_id is null then
    return false;
  end if;
  insert into {{schema}}.ratings (guest_id, date, stars, comment)
  values (v_id, {{schema}}.today(), p_stars, nullif(trim(p_comment), ''))
  on conflict (guest_id, date) do update
  set stars = excluded.stars, comment = excluded.comment, created_at = now();
  return true;
end;
$$;

create function {{schema}}.guest_consent(p_token_hash text, p_consent boolean)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := {{schema}}.device_guest(p_token_hash);
begin
  update {{schema}}.guests
  set consent = p_consent, consent_at = case when p_consent then now() end
  where id = v_id;
  return found;
end;
$$;

create function {{schema}}.guest_forget_device(p_token_hash text)
returns void language sql volatile security definer set search_path = '' as $$
  update {{schema}}.guest_devices set revoked_at = now()
  where token_hash = p_token_hash and revoked_at is null;
$$;

create function {{schema}}.guest_stop_messages(p_stop_token uuid)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update {{schema}}.guests set consent = false, consent_at = null where stop_token = p_stop_token;
  return found;
end;
$$;

-- What the public pages need: the business, the table, who invited, the menu.
create function {{schema}}.guest_welcome(p_table_code text, p_friend_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_program {{schema}}.programs := {{schema}}.current_program();
begin
  return jsonb_build_object(
    'org_name', (select org_name from {{schema}}.settings),
    'currency', (select base_currency from {{schema}}.settings),
    'timezone', (select timezone from {{schema}}.settings),
    'config', (select config from {{schema}}.settings),
    'table', (select label from {{schema}}.tables where code = p_table_code and active),
    'friend', (select split_part(name, ' ', 1) from {{schema}}.guests
      where code = upper(p_friend_code) and erased_at is null),
    'card_size', v_program.card_size,
    'steps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'visit_no', r.visit_no, 'kind', r.kind, 'percent', r.percent,
        'amount_minor', r.amount_minor, 'item', r.item, 'max_minor', r.max_minor
      ) order by r.visit_no)
      from {{schema}}.program_rewards r where r.program_id = v_program.id), '[]'::jsonb),
    'birthday_item', v_program.birthday_item,
    'referral_item', v_program.referral_item);
end;
$$;

create function {{schema}}.guest_menu()
returns table (
  id uuid, section text, name text, description text, price_minor bigint, tags text[],
  allergens text[], available boolean
) language sql stable security definer set search_path = '' as $$
  select m.id, m.section, m.name, m.description, m.price_minor, m.tags, m.allergens, m.available
  from {{schema}}.menu_items m where m.active order by m.position, m.name limit 500;
$$;

-- True while `p_key` stays within the limit of its window.
create function {{schema}}.guest_limit_hit(p_key text, p_limit int, p_window_seconds int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_hits int;
begin
  if random() < 0.01 then
    delete from {{schema}}.guest_limits where window_start < now() - interval '2 days';
  end if;
  insert into {{schema}}.guest_limits as l (key) values (p_key)
  on conflict (key) do update set
    hits = case when l.window_start < now() - make_interval(secs => p_window_seconds)
      then 1 else l.hits + 1 end,
    window_start = case when l.window_start < now() - make_interval(secs => p_window_seconds)
      then now() else l.window_start end
  returning l.hits into v_hits;
  return v_hits <= p_limit;
end;
$$;

-- Counts one live AI answer; false once the month's limit is reached.
create function {{schema}}.assistant_allowed(p_limit int)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_questions int;
begin
  insert into {{schema}}.assistant_usage as u (month, questions)
  select date_trunc('month', {{schema}}.today())::date, 1 where p_limit > 0
  on conflict (month) do update set questions = u.questions + 1 where u.questions < p_limit
  returning u.questions into v_questions;
  return v_questions is not null;
end;
$$;

-- Dashboard ------------------------------------------------------------------------

create function {{schema}}.dashboard()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.today();
  v_month date := date_trunc('month', v_today)::date;
begin
  perform {{schema}}.require_manager();
  return (
    with posted as (
      select * from {{schema}}.visits where status = 'posted'
    ), per_guest as (
      select guest_id, count(distinct date) as days from posted group by guest_id
    )
    select jsonb_build_object(
      'today', v_today,
      'guests', (select count(*) from {{schema}}.guests where erased_at is null),
      'joined_week', (select count(*) from {{schema}}.guests
        where erased_at is null and created_at > now() - interval '7 days'),
      'agreed', (select count(*) from {{schema}}.guests where erased_at is null and consent),
      'visited', (select count(*) from per_guest),
      'came_back', (select count(*) from per_guest where days >= 2),
      'stamps_week', (select count(*) from posted where date > v_today - 7),
      'rating_average', (select round(avg(stars), 1) from {{schema}}.ratings),
      'rating_count', (select count(*) from {{schema}}.ratings),
      'days', (select jsonb_agg(jsonb_build_object('date', d::date, 'stamps', (
          select count(*) from posted where date = d::date)) order by d)
        from generate_series(v_today - 6, v_today, interval '1 day') d),
      'bills_month', (select coalesce(sum(bill_minor), 0) from posted where date >= v_month),
      'discount_month', (select coalesce(sum(discount_minor), 0) from posted where date >= v_month),
      'rewards_month', coalesce((
        select jsonb_agg(x order by x ->> 'source', (x ->> 'visit_no')::int nulls last) from (
          select jsonb_build_object('source', r.source, 'visit_no', r.visit_no,
            'used', count(*), 'discount_minor', coalesce(sum(v.discount_minor), 0)) as x
          from {{schema}}.rewards r left join posted v on v.reward_id = r.id
          where r.status = 'used'
            and (r.used_at at time zone (select timezone from {{schema}}.settings))::date >= v_month
          group by r.source, r.visit_no
        ) t), '[]'::jsonb)
    )
  );
end;
$$;

-- Access ---------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['programs', 'program_rewards', 'codes', 'tables', 'guests',
    'guest_devices', 'guest_links', 'cards', 'rewards', 'visits', 'ratings', 'messages',
    'menu_items', 'assistant_usage', 'guest_limits']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
  end loop;
end;
$$;

-- Nobody signed in reads secrets, codes or counters; writes go through the functions.
revoke all on {{schema}}.codes, {{schema}}.guest_devices, {{schema}}.guest_links,
  {{schema}}.guest_limits from authenticated;
revoke insert, update, delete on {{schema}}.programs, {{schema}}.program_rewards,
  {{schema}}.guests, {{schema}}.cards, {{schema}}.rewards, {{schema}}.visits,
  {{schema}}.ratings, {{schema}}.messages, {{schema}}.assistant_usage from authenticated;
revoke delete on {{schema}}.tables, {{schema}}.menu_items from authenticated;

create policy programs_read on {{schema}}.programs
  for select to authenticated using ((select {{schema}}.is_staff()));
create policy program_rewards_read on {{schema}}.program_rewards
  for select to authenticated using ((select {{schema}}.is_staff()));
create policy tables_read on {{schema}}.tables
  for select to authenticated using ((select {{schema}}.is_staff()));
create policy tables_insert on {{schema}}.tables
  for insert to authenticated with check ((select {{schema}}.is_manager()));
create policy tables_update on {{schema}}.tables
  for update to authenticated
  using ((select {{schema}}.is_manager())) with check ((select {{schema}}.is_manager()));
create policy menu_read on {{schema}}.menu_items
  for select to authenticated using ((select {{schema}}.is_staff()));
create policy menu_insert on {{schema}}.menu_items
  for insert to authenticated with check ((select {{schema}}.is_manager()));
create policy menu_update on {{schema}}.menu_items
  for update to authenticated
  using ((select {{schema}}.is_manager())) with check ((select {{schema}}.is_manager()));
create policy guests_read on {{schema}}.guests
  for select to authenticated using ((select {{schema}}.is_manager()));
create policy cards_read on {{schema}}.cards
  for select to authenticated using ((select {{schema}}.is_manager()));
create policy rewards_read on {{schema}}.rewards
  for select to authenticated using ((select {{schema}}.is_manager()));
create policy visits_read on {{schema}}.visits
  for select to authenticated using ((select {{schema}}.is_manager()));
create policy ratings_read on {{schema}}.ratings
  for select to authenticated using ((select {{schema}}.is_manager()));
create policy messages_read on {{schema}}.messages
  for select to authenticated using ((select {{schema}}.is_manager()));
create policy usage_read on {{schema}}.assistant_usage
  for select to authenticated using ((select {{schema}}.is_manager()));
-- Managers see the names of the staff on stamps and reports.
create policy memberships_manager_read on {{schema}}.memberships
  for select to authenticated using ((select {{schema}}.is_manager()));

-- Functions: nothing for the public; each group gets only its own.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname as name
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = '{{schema}}' and p.proname = any (array[
      'today', 'is_staff', 'is_manager', 'require_staff', 'require_manager', 'new_code',
      'current_program', 'ensure_birthday', 'guest_snapshot', 'find_guest', 'staff_guest',
      'reward_discount', 'record_visit', 'use_reward', 'void_visit', 'visits_today',
      'create_guest_link', 'add_guest', 'update_guest', 'erase_guest', 'save_program',
      'set_menu_available', 'messages_due_rows', 'messages_due', 'log_message_row', 'log_message',
      'device_guest', 'guest_join', 'guest_state', 'guest_version', 'guest_open_link',
      'guest_rate', 'guest_consent', 'guest_forget_device', 'guest_stop_messages',
      'guest_welcome', 'guest_menu', 'guest_limit_hit', 'assistant_allowed', 'dashboard'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if f.name = any (array['today', 'is_staff', 'is_manager', 'find_guest', 'staff_guest',
      'record_visit', 'use_reward', 'void_visit', 'visits_today', 'create_guest_link',
      'add_guest', 'update_guest', 'erase_guest', 'save_program', 'set_menu_available',
      'messages_due', 'log_message', 'dashboard']) then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end;
$$;

-- Activity log ---------------------------------------------------------------------

-- The log is never changed, so it must not hold what a guest may ask to have removed:
-- names, phone numbers, messages and comments are left out (CORE-03, privacy).
create function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['name', 'phone', 'stop_token', 'body', 'comment'];
  v_before jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - v_private end;
  v_after jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - v_private end;
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(old) = to_jsonb(new) then
      return new;
    end if;
    -- Say that a hidden detail changed, without the detail.
    v_after := v_after || jsonb_build_object('details_changed',
      (to_jsonb(old) - array(select jsonb_object_keys(v_before)))
        is distinct from (to_jsonb(new) - array(select jsonb_object_keys(v_before))));
  end if;
  insert into {{schema}}.audit_events (actor_id, action, table_name, record_id, before, after)
  values ((select auth.uid()),
    case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'update' end,
    tg_table_name, coalesce(v_after ->> 'id', v_before ->> 'id'), v_before, v_after);
  return coalesce(new, old);
end;
$$;
revoke execute on function {{schema}}.audit_private_row() from public, anon, authenticated;

create trigger audit_row after insert or update or delete on {{schema}}.guests
  for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert or update or delete on {{schema}}.messages
  for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert or update or delete on {{schema}}.ratings
  for each row execute function {{schema}}.audit_private_row();

select {{schema}}.enable_audit('{{schema}}.programs');
select {{schema}}.enable_audit('{{schema}}.program_rewards');
select {{schema}}.enable_audit('{{schema}}.tables');
select {{schema}}.enable_audit('{{schema}}.cards');
select {{schema}}.enable_audit('{{schema}}.rewards');
select {{schema}}.enable_audit('{{schema}}.visits');
select {{schema}}.enable_audit('{{schema}}.menu_items');

-- A card to start with, so stamps work from the first day; the owner changes it in the app.
with card as (
  insert into {{schema}}.programs (card_size, birthday_item, referral_item)
  values (10, 'Free dessert', 'Free drink')
  returning id
)
insert into {{schema}}.program_rewards (program_id, visit_no, kind, percent)
select card.id, r.visit_no, 'percent', r.percent
from card, (values (5, 50), (10, 90)) as r (visit_no, percent);
