-- Corex Finance, the figures of the home pages (docs/finance-plan.md, block F3). Each page
-- asks once and gets everything added up here. The functions run with the rights of the
-- reader: Staff, who do not see the books, get nothing.

-- What was open on every sent invoice, also in the main currency at the rate of the invoice.
-- Added up it is what the books say that customers owe.
create view {{schema}}.open_invoices with (security_invoker = true) as
select i.id, i.number, i.prefix, i.series, i.old_number, i.contact_id, i.currency, i.issue_date, i.due_date,
  i.total_minor - i.paid_minor - i.credited_minor as open_minor,
  i.base_minor - coalesce((select sum(a.base_minor) from {{schema}}.allocations a
    where a.invoice_id = i.id and a.status = 'posted'), 0)::bigint as open_base
from {{schema}}.sales_invoices i
where i.status in ('issued', 'partially_paid');
revoke all on {{schema}}.open_invoices from authenticated, service_role;
grant select on {{schema}}.open_invoices to authenticated, service_role;

-- What waits for the office: for the signs in the menu and the list "For you to do".
create function {{schema}}.waiting_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'late', (select jsonb_build_object('count', count(*), 'base', coalesce(sum(o.open_base), 0))
      from {{schema}}.open_invoices o where o.due_date < {{schema}}.business_today()),
    'drafts', (select count(*) from {{schema}}.sales_invoices where status = 'draft'),
    'bills', (select jsonb_build_object(
        'late', count(*) filter (where o.due_date < t.today),
        'late_base', coalesce(sum(o.open_base) filter (where o.due_date < t.today), 0),
        'soon', count(*) filter (where o.due_date between t.today and t.today + 7),
        'soon_base', coalesce(sum(o.open_base) filter (where o.due_date between t.today and t.today + 7), 0))
      from {{schema}}.open_bills o cross join (select {{schema}}.business_today() as today) t),
    'bill_drafts', (select count(*) from {{schema}}.bills where status = 'draft'),
    -- Whom to remind now, emails that did not go out, and what could not be made by itself.
    'reminders', (select count(*) from {{schema}}.due_reminders()),
    'failed', (select count(*) from {{schema}}.messages where state = 'failed'),
    'stuck', (select count(*) from {{schema}}.repeating where state = 'running' and problem is not null),
    -- Customers who wrote "I have paid", and payment details a second person has to confirm.
    'messages', (select count(*) from {{schema}}.paid_messages where done_at is null),
    'pay_details', (select count(*) from {{schema}}.pay_details where state = 'waiting'),
    'payrolls', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'month', r.period_month, 'status', r.status,
        'people', (select count(*) from {{schema}}.payslips p where p.payroll_run_id = r.id))
        order by r.period_month)
      from {{schema}}.payroll_runs r where r.status in ('draft', 'approved')), '[]'),
    'values', coalesce((select jsonb_agg(v.month order by v.month) from {{schema}}.months_to_value() v), '[]'),
    'staff', (select jsonb_build_object('people', count(distinct coalesce(b.holder_id::text, lower(b.holder_name))),
        'base', coalesce(sum(b.base), 0), 'since', min(b.since))
      from (
        select a.holder_id, a.holder_name, sum(l.base_debit_minor - l.base_credit_minor) as base,
          max(l.entry_date) as since
        from {{schema}}.accounts a join {{schema}}.journal_lines l on l.account_id = a.id
        where a.type = 'staff' group by a.id having sum(l.debit_minor - l.credit_minor) <> 0
      ) b)
  );
$$;

-- The owner's home. Money of a month counts when it entered or left the business: moving it
-- between two own accounts, starting balances and new values of a currency are neither. A
-- cancelled entry makes the side smaller that it was on, and so does change that staff bring back.
create function {{schema}}.owner_home(p_months int default 6)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with days as (
    select {{schema}}.business_today() as today,
      (date_trunc('month', {{schema}}.business_today())
        - make_interval(months => least(greatest(p_months, 1), 24) - 1))::date as first
  ),
  months as (
    select m::date as month from days, generate_series(days.first, days.today, interval '1 month') m
  ),
  entries as (
    select l.entry_id, date_trunc('month', l.entry_date)::date as month, l.entry_date < d.first as before,
      sum(l.base_debit_minor - l.base_credit_minor) as net,
      exists (select 1 from {{schema}}.journal_lines s join {{schema}}.accounts h on h.id = s.account_id
        where s.entry_id = l.entry_id and h.type = 'staff') as staff
    from {{schema}}.journal_lines l
    join {{schema}}.accounts a on a.id = l.account_id and a.type <> 'staff'
    cross join days d
    where l.entry_date <= d.today
    group by 1, 2, 3
  ),
  moved as (
    select x.month, sum(x.net) as net,
      sum(case when not x.counts then 0 when x.on_in then x.net else 0 end) as money_in,
      sum(case when not x.counts then 0 when x.on_in then 0 else -x.net end) as money_out
    from (
      select n.month, n.net, e.kind not in ('opening', 'revaluation', 'settled_rate') as counts,
        not n.staff and (n.net > 0) <> (e.kind = 'correction') as on_in
      from entries n join {{schema}}.journal_entries e on e.id = n.entry_id
      where not n.before
    ) x
    group by x.month
  ),
  start as (select coalesce(sum(net), 0) as net from entries where before)
  select jsonb_build_object(
    'today', d.today,
    'months', (
      select jsonb_agg(jsonb_build_object('month', y.month, 'in', y.money_in, 'out', y.money_out,
        'have', y.have) order by y.month)
      from (
        select m.month, coalesce(v.money_in, 0)::bigint as money_in, coalesce(v.money_out, 0)::bigint as money_out,
          ((select s.net from start s) + sum(coalesce(v.net, 0)) over (order by m.month))::bigint as have
        from months m left join moved v on v.month = m.month
      ) y),
    'owed', (
      select jsonb_build_object(
        'total', coalesce(sum(o.open_base), 0),
        'parts', jsonb_build_array(
          coalesce(sum(o.open_base) filter (where o.late <= 0), 0),
          coalesce(sum(o.open_base) filter (where o.late between 1 and 30), 0),
          coalesce(sum(o.open_base) filter (where o.late between 31 and 60), 0),
          coalesce(sum(o.open_base) filter (where o.late > 60), 0)))
      from (select open_base, coalesce(d.today - due_date, 0) as late from {{schema}}.open_invoices) o),
    'latest', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.late desc, c.name)
      from (
        select i.contact_id as id, x.name, sum(i.open_base)::bigint as base,
          max(d.today - i.due_date) as late, count(*) as invoices,
          (array_agg(i.id order by i.due_date, i.number))[1] as invoice
        from {{schema}}.open_invoices i
        join {{schema}}.counterparties x on x.id = i.contact_id
        where i.due_date < d.today
        group by i.contact_id, x.name
        order by late desc, x.name limit 3
      ) c), '[]'),
    -- What the business owes suppliers, and the bills to pay next.
    'owe', (select jsonb_build_object('total', coalesce(sum(o.open_base), 0),
        'late', coalesce(sum(o.open_base) filter (where o.due_date < d.today), 0)) from {{schema}}.open_bills o),
    'next', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.due_date, n.name, n.id)
      from (
        select o.id, x.name, o.due_date, o.open_base::bigint as base
        from {{schema}}.open_bills o join {{schema}}.counterparties x on x.id = o.contact_id
        where o.due_date is not null order by o.due_date, x.name, o.id limit 3
      ) n), '[]')
  )
  from days d;
$$;

grant execute on function {{schema}}.waiting_work() to authenticated, service_role;
grant execute on function {{schema}}.owner_home(int) to authenticated, service_role;
