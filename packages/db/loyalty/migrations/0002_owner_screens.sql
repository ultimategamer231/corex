-- Lists for the owner's and managers' screens. They run with the reader's own rights, so
-- the tables' row-level security applies: waiters get nothing (LOY-11).

create view {{schema}}.guest_list
with (security_invoker = true)
as
select
  g.id, g.code, g.name, g.phone, g.birthday_month, g.consent, g.created_at,
  s.stamps, p.card_size,
  -- The next reward on the card, and in how many visits it comes: 1 is the next visit.
  n.visit_no as next_visit_no, n.visit_no - s.stamps as next_in,
  n.kind as next_kind, n.percent as next_percent, n.amount_minor as next_amount_minor,
  n.item as next_item,
  v.visits, v.last_visit,
  r.stars as last_stars
from {{schema}}.guests g
left join {{schema}}.cards c on c.guest_id = g.id and c.completed_at is null
join {{schema}}.programs p on p.id = coalesce(
  c.program_id, (select x.id from {{schema}}.programs x order by x.version desc limit 1))
cross join lateral (
  select count(*)::int as stamps from {{schema}}.visits x
  where x.card_id = c.id and x.status = 'posted') s
left join lateral (
  select x.* from {{schema}}.program_rewards x
  where x.program_id = p.id and x.visit_no > s.stamps
  order by x.visit_no limit 1) n on true
cross join lateral (
  select count(*)::int as visits, max(x.date) as last_visit from {{schema}}.visits x
  where x.guest_id = g.id and x.status = 'posted') v
left join lateral (
  select x.stars from {{schema}}.ratings x
  where x.guest_id = g.id order by x.date desc limit 1) r on true
where g.erased_at is null;

create view {{schema}}.rewards_used
with (security_invoker = true)
as
select
  r.id, r.guest_id, g.name as guest_name, r.source, r.visit_no, r.kind, r.percent,
  r.amount_minor, r.item, r.code, r.used_at, r.used_by,
  (r.used_at at time zone s.timezone)::date as used_on,
  coalesce(v.bill_minor, 0) as bill_minor, coalesce(v.discount_minor, 0) as discount_minor
from {{schema}}.rewards r
join {{schema}}.guests g on g.id = r.guest_id
cross join {{schema}}.settings s
left join {{schema}}.visits v on v.reward_id = r.id and v.status = 'posted'
where r.status = 'used';

grant select on {{schema}}.guest_list to authenticated;
grant select on {{schema}}.rewards_used to authenticated;
