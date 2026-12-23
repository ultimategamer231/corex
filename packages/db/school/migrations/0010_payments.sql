-- One list of everything families paid: payments that count, payments that wait for a
-- check and rejected ones (S7 of docs/school-upgrade-plan.md). A confirmed check is its
-- payment (they share an id), so nothing is listed twice.

-- Runs as the signed-in member: the finance office, Admin and Principal see every line, a
-- family its own.
create view {{schema}}.payment_list
with (security_invoker = true)
as
select
  x.*,
  i.number as invoice_number,
  i.party_id as student_id,
  d.first_name,
  d.middle_name,
  d.last_name,
  d.class,
  -- Every word of a search must be in here; references also without spaces and dashes.
  lower(concat_ws(
    ' ', d.search_text, x.reference, regexp_replace(x.reference, '[^A-Za-z0-9]', '', 'g')
  )) as search_text
from (
  select
    p.id,
    p.invoice_id,
    p.amount_minor,
    p.currency,
    p.method,
    p.reference,
    p.received_at,
    case p.status when 'void' then 'void' else 'confirmed' end as status,
    p.void_reason as reason,
    coalesce(c.submitted_by, p.received_by) as entered_by,
    c.decided_by,
    c.decided_at,
    r.id as receipt_id,
    r.number as receipt_number
  from {{schema}}.payments p
  left join {{schema}}.payment_checks c on c.id = p.id
  left join {{schema}}.receipts r on r.payment_id = p.id
  union all
  select
    c.id,
    c.invoice_id,
    c.amount_minor,
    c.currency,
    c.method,
    c.reference,
    c.received_at,
    c.status,
    c.reject_reason,
    c.submitted_by,
    c.decided_by,
    c.decided_at,
    null,
    null
  from {{schema}}.payment_checks c
  where c.status <> 'confirmed'
) x
join {{schema}}.invoices i on i.id = x.invoice_id
left join {{schema}}.student_directory d on d.id = i.party_id;

grant select on {{schema}}.payment_list to authenticated;

-- How many payments there are in each state, and how much per currency.
create function {{schema}}.payment_counts()
returns table (status text, currency text, payments integer, amount_minor bigint)
language sql
stable
set search_path = ''
as $$
  select 'confirmed', p.currency, count(*)::integer, sum(p.amount_minor)::bigint
  from {{schema}}.payments p where p.status = 'posted' group by p.currency
  union all
  select c.status, c.currency, count(*)::integer, sum(c.amount_minor)::bigint
  from {{schema}}.payment_checks c where c.status <> 'confirmed' group by c.status, c.currency;
$$;

-- The names of the people who entered or checked payments, for those who may see money.
-- They cannot read the staff list, so this gives names and nothing else.
create function {{schema}}.payment_people(p_ids uuid[])
returns table (user_id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, min(m.display_name)
  from {{schema}}.memberships m
  where (select {{schema}}.can_see_money())
    and m.user_id = any (p_ids)
    and m.role not in ('student', 'parent')
  group by m.user_id;
$$;

revoke execute on function {{schema}}.payment_counts() from public;
revoke execute on function {{schema}}.payment_people(uuid[]) from public;
grant execute on function {{schema}}.payment_counts() to authenticated;
grant execute on function {{schema}}.payment_people(uuid[]) to authenticated;
