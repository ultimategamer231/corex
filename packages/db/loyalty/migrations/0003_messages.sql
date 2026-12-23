-- Messages, ratings and invitations (block L4).

-- An invitation is passed on and may end up in public. It has its own code, because staff
-- find a guest and their rewards by `code`.
alter table {{schema}}.guests add column invite_code text not null
  default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
create unique index guests_invite_idx on {{schema}}.guests (invite_code);

create or replace function {{schema}}.guest_welcome(p_table_code text, p_friend_code text)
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
      where invite_code = lower(p_friend_code) and erased_at is null),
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

create or replace function {{schema}}.guest_join(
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
    (select id from {{schema}}.guests where invite_code = lower(p_friend_code) and erased_at is null),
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

create or replace function {{schema}}.guest_snapshot(p_guest uuid)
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
    'invite_code', v_guest.invite_code,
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

-- Only a guest who came can rate a visit.
create or replace function {{schema}}.guest_rate(p_token_hash text, p_stars int, p_comment text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := {{schema}}.device_guest(p_token_hash);
begin
  if v_id is null then
    return false;
  end if;
  if not exists (
    select 1 from {{schema}}.visits v where v.guest_id = v_id and v.status = 'posted'
  ) then
    return false;
  end if;
  insert into {{schema}}.ratings (guest_id, date, stars, comment)
  values (v_id, {{schema}}.today(), p_stars, nullif(trim(p_comment), ''))
  on conflict (guest_id, date) do update
  set stars = excluded.stars, comment = excluded.comment, created_at = now();
  return true;
end;
$$;

-- A message that was opened in WhatsApp but not sent, or skipped by mistake, goes back to
-- the list. Text messages left the building and stay as they are.
create function {{schema}}.put_message_back(p_message uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  update {{schema}}.messages set status = 'failed'
  where id = p_message and channel = 'whatsapp' and status in ('sent', 'skipped')
    and created_at > now() - interval '1 day';
  if not found then
    raise exception 'This message can no longer be put back.' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function {{schema}}.put_message_back(uuid) from public, anon;
grant execute on function {{schema}}.put_message_back(uuid) to authenticated, service_role;
