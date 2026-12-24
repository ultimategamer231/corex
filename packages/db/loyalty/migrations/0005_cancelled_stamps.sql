-- Mistakes put right completely (security audit, December 2026).

-- A friend's first stamp that was cancelled and added again thanks the inviting guest again.
drop index {{schema}}.rewards_friend_idx;
create unique index rewards_friend_idx on {{schema}}.rewards (friend_id)
  where source = 'referral' and status <> 'cancelled';

create or replace function {{schema}}.void_visit(p_visit uuid, p_reason text)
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
  if exists (
    select 1 from {{schema}}.cards where id = v_visit.card_id and completed_at is not null
  ) then
    -- The next card may be open with only cancelled stamps; a guest has one open card.
    update {{schema}}.cards set completed_at = now()
    where guest_id = v_visit.guest_id and completed_at is null;
    update {{schema}}.cards set completed_at = null where id = v_visit.card_id;
  end if;
end;
$$;

create or replace function {{schema}}.use_reward(p_reward uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reward {{schema}}.rewards;
  v_today date := {{schema}}.today();
begin
  perform {{schema}}.require_staff();
  -- The guest first, as everywhere else, so a stamp is not cancelled at the same moment.
  perform 1 from {{schema}}.guests
  where id = (select guest_id from {{schema}}.rewards where id = p_reward) for update;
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
