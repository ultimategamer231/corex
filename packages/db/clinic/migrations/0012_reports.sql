-- Dashboards and reports (docs/clinic-plan.md, H10). Counts and sums only: the Admin sees how the
-- place runs, and never which patient had which test, medicine or reason for a stay (CLN-01).

-- What was billed in the days, by kind of work: the same bills, and the same totals, as the
-- report "Revenue by service". Void bills do not count, and what came off a bill is taken off.
create function {{schema}}.billed_by_kind(p_from date, p_to date)
returns table (kind text, currency text, amount_minor bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with bills as (
    select i.id, i.currency from {{schema}}.invoices i
    where i.issue_date between p_from and p_to and i.status not in ('draft', 'void')
      and ({{schema}}.is_admin() or {{schema}}.can_bill())
  ), lines as (
    select b.currency,
      l.amount_minor - coalesce((select sum(r.amount_minor) from {{schema}}.bill_reductions r
                                 where r.invoice_line_id = l.id), 0) as amount,
      case
        when c.source in ('product', 'medicine', 'night', 'consultation') then c.source
        when c.source in ('plan', 'plan_part') then 'plan'
        when s.id = (select t.consultation_service_id from {{schema}}.clinic_rules t) then 'consultation'
        when s.kind in ('lab', 'product') then s.kind
        else 'service'
      end as kind
    from bills b
    join {{schema}}.invoice_lines l on l.invoice_id = b.id
    -- A line of a plan paid in full belongs to one charge; so does every other line.
    left join lateral (select h.source, h.service_id from {{schema}}.charges h
                       where h.invoice_line_id = l.id limit 1) c on true
    -- A line without a charge was typed on the bill itself: it is known by its name,
    -- which the page writes with the code.
    left join lateral (select v.id, v.kind from {{schema}}.services v
                       where v.id = c.service_id or (c.service_id is null and l.description in (v.name, v.name || ' (' || v.code || ')'))
                       order by v.active desc, v.id limit 1) s on true
  ), discounts as (
    select b.currency, -sum(r.amount_minor) as amount
    from bills b
    join {{schema}}.bill_reductions r on r.invoice_id = b.id and r.kind = 'discount'
    group by b.currency
  )
  select l.kind, l.currency, sum(l.amount)::bigint from lines l
  group by l.kind, l.currency having sum(l.amount) <> 0
  union all
  select 'discount', d.currency, d.amount::bigint from discounts d
  order by 1, 2;
$$;
grant execute on function {{schema}}.billed_by_kind(date, date) to authenticated;

-- Bills with something still to pay, the oldest first.
create function {{schema}}.unpaid_bills()
returns table (
  invoice_id uuid, number integer, issue_date date, days integer, patient_id uuid,
  first_name text, middle_name text, last_name text, phone text, currency text,
  total_minor bigint, paid_minor bigint, in_ward boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.number::integer, i.issue_date, ({{schema}}.local_today() - i.issue_date)::integer,
    p.id, p.first_name, p.middle_name, p.last_name, p.phone, i.currency, b.total_minor, b.paid_minor,
    exists (select 1 from {{schema}}.admissions a where a.patient_id = p.id and a.status = 'in')
  from {{schema}}.invoices i
  join {{schema}}.invoice_balances b on b.invoice_id = i.id
  join {{schema}}.patients p on p.id = i.party_id
  where i.status in ('issued', 'partially_paid') and b.total_minor > b.paid_minor
    and ({{schema}}.is_admin() or {{schema}}.can_bill())
  order by i.issue_date, i.number, i.id;
$$;
grant execute on function {{schema}}.unpaid_bills() to authenticated;

-- Visits day by day, with how many different patients came. Row-level security decides who may
-- count: everybody who sees the patient list.
create function {{schema}}.visits_by_day(p_from date, p_to date)
returns table (day date, visits integer, patients integer)
language sql
stable
set search_path = ''
as $$
  with zone as (select s.timezone as tz from {{schema}}.settings s)
  select (e.opened_at at time zone z.tz)::date, count(*)::integer, count(distinct e.patient_id)::integer
  from zone z
  join {{schema}}.encounters e
    on e.opened_at >= (p_from::timestamp at time zone z.tz)
   and e.opened_at < ((p_to + 1)::timestamp at time zone z.tz)
  group by 1 order by 1;
$$;
grant execute on function {{schema}}.visits_by_day(date, date) to authenticated;

-- Visits doctor by doctor, and one row without a doctor for all of them together: a patient who
-- saw two doctors is one patient there. New patients had their first visit in these days.
create function {{schema}}.visits_by_doctor(p_from date, p_to date)
returns table (doctor_id uuid, name text, visits integer, patients integer, new_patients integer, minutes integer)
language sql
stable
security definer
set search_path = ''
as $$
  with zone as (select s.timezone as tz from {{schema}}.settings s),
  seen as (
    select e.clinician_id, e.patient_id,
      not exists (select 1 from {{schema}}.encounters o where o.patient_id = e.patient_id
                  and o.opened_at < (p_from::timestamp at time zone z.tz)) as is_new,
      -- A visit that stayed open for days says nothing about how long it took.
      case when e.closed_at - e.opened_at between interval '1 minute' and interval '6 hours'
           then extract(epoch from e.closed_at - e.opened_at) / 60 end as took
    from zone z
    join {{schema}}.encounters e
      on e.opened_at >= (p_from::timestamp at time zone z.tz)
     and e.opened_at < ((p_to + 1)::timestamp at time zone z.tz)
    where {{schema}}.sees_patient_list()
  )
  select t.clinician_id,
    (select min(m.display_name) from {{schema}}.memberships m where m.user_id = t.clinician_id),
    t.visits, t.patients, t.new_patients, t.minutes
  from (
    select s.clinician_id, count(*)::integer as visits, count(distinct s.patient_id)::integer as patients,
      (count(distinct s.patient_id) filter (where s.is_new))::integer as new_patients,
      round(percentile_cont(0.5) within group (order by s.took))::integer as minutes
    from seen s group by grouping sets ((s.clinician_id), ())
  ) t
  order by t.clinician_id is null desc, t.visits desc, t.clinician_id;
$$;
grant execute on function {{schema}}.visits_by_doctor(date, date) to authenticated;

-- How often each test was done, and how long the results took. No names, no results.
create function {{schema}}.lab_report(p_from timestamptz, p_to timestamptz)
returns table (test_name text, asked integer, sent integer, urgent integer, corrected integer, minutes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select r.test_name, count(*)::integer, count(r.sent_at)::integer,
    (count(*) filter (where r.urgent))::integer,
    (count(*) filter (where exists (select 1 from {{schema}}.lab_results x
                                    where x.request_id = r.id and x.version > 1)))::integer,
    round(extract(epoch from percentile_cont(0.5) within group (order by r.sent_at - r.asked_at)) / 60)::integer
  from {{schema}}.lab_requests r
  join {{schema}}.charges c on c.id = r.charge_id and c.cancelled_at is null
  where r.asked_at >= p_from and r.asked_at < p_to
    and ({{schema}}.is_admin() or {{schema}}.is_lab())
  group by r.test_name order by count(*) desc, r.test_name;
$$;
grant execute on function {{schema}}.lab_report(timestamptz, timestamptz) to authenticated;

-- Each ward in the days: who came and left, and how many of its beds were slept in. A night
-- belongs to the ward where the patient is at midnight (CLN-24); the night of today is not over.
create function {{schema}}.ward_report(p_from date, p_to date)
returns table (ward_id uuid, name text, beds integer, came integer, went integer, nights integer, bed_nights integer)
language sql
stable
security definer
set search_path = ''
as $$
  with zone as (select s.timezone as tz from {{schema}}.settings s),
  days as (
    select ((d + 1)::timestamp at time zone z.tz) as midnight
    from zone z, generate_series(0, least(p_to, {{schema}}.local_today() - 1) - p_from) n
    cross join lateral (select p_from + n as d) x
  )
  select w.id, w.name,
    (select count(*) from {{schema}}.beds b where b.ward_id = w.id and b.active)::integer,
    (select count(*) from {{schema}}.bed_stays t join {{schema}}.beds b on b.id = t.bed_id
     where b.ward_id = w.id and (t.from_at at time zone z.tz)::date between p_from and p_to)::integer,
    (select count(*) from {{schema}}.bed_stays t join {{schema}}.beds b on b.id = t.bed_id
     where b.ward_id = w.id and (t.until_at at time zone z.tz)::date between p_from and p_to)::integer,
    (select count(*) from days d
     join {{schema}}.bed_stays t on t.from_at < d.midnight and (t.until_at is null or t.until_at >= d.midnight)
     join {{schema}}.beds b on b.id = t.bed_id and b.ward_id = w.id)::integer,
    ((select count(*) from days)
     * (select count(*) from {{schema}}.beds b where b.ward_id = w.id and b.active))::integer
  from {{schema}}.wards w cross join zone z
  where {{schema}}.is_admin() and p_to - p_from between 0 and 3660
  order by w.name, w.id;
$$;
grant execute on function {{schema}}.ward_report(date, date) to authenticated;

-- What went out and came in, medicine by medicine, and what is left now.
create function {{schema}}.medicine_report(p_from timestamptz, p_to timestamptz)
returns table (
  medicine_id uuid, name text, form text, came integer, given integer, difference integer,
  in_stock integer, low_at integer, price_minor bigint, currency text
)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id, m.name, m.form, coalesce(x.came, 0)::integer, coalesce(-x.given, 0)::integer,
    coalesce(x.difference, 0)::integer, coalesce(b.left_now, 0)::integer, m.low_at,
    m.price_minor, m.currency
  from {{schema}}.medicines m
  left join lateral (
    select sum(s.quantity) filter (where s.kind = 'delivery') as came,
      -- What was taken back is not given.
      sum(s.quantity) filter (where s.kind in ('given', 'undo')) as given,
      sum(s.quantity) filter (where s.kind = 'count') as difference
    from {{schema}}.stock_moves s
    where s.medicine_id = m.id and s.moved_at >= p_from and s.moved_at < p_to
  ) x on true
  left join lateral (
    select sum(h.units_left) as left_now from {{schema}}.medicine_batches h
    where h.medicine_id = m.id and h.expires_on >= {{schema}}.local_today()
  ) b on true
  where ({{schema}}.is_admin() or {{schema}}.is_pharmacist())
    and (m.active or x.came is not null or x.given is not null or x.difference is not null)
  order by m.name, m.id;
$$;
grant execute on function {{schema}}.medicine_report(timestamptz, timestamptz) to authenticated;

-- A medicine that leaves the shelf in the same second as a patient's line is paid tells the Admin
-- who got what (CLN-01). The page "Stock changes" lists every change of stock without that.
create or replace function {{schema}}.audit_row_visible(p_table_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_table_name not in ('clinical_notes', 'vitals', 'referrals', 'lab_requests', 'lab_results',
                              'prescription_items', 'admission_details', 'medicine_times',
                              'medicine_doses', 'ward_orders', 'ward_notes', 'stay_summaries',
                              'dispensings', 'stock_moves', 'medicine_batches')
    or {{schema}}.has_role(array['clinician']);
$$;

-- What people did, newest first: one row for each step, however many records it touched. It runs
-- as the signed-in member, so row-level security leaves out what is medical (audit_row_visible).
-- `p_list`: `changes`, `views` for who opened which patient record, `sign_ins`.
create function {{schema}}.activity_log(
  p_list text default 'changes', p_from timestamptz default null, p_before timestamptz default null,
  p_actor uuid default null, p_tables text[] default null,
  p_limit integer default 50
)
returns table (at timestamptz, actor_id uuid, actor_name text, changes jsonb)
language sql
stable
set search_path = ''
as $$
  -- Not kept as a whole: the newest rows are read from the index until there are enough.
  with matching as not materialized (
    select a.* from {{schema}}.audit_events a
    where (p_from is null or a.created_at >= p_from)
      and (p_before is null or a.created_at < p_before)
      and (p_actor is null or a.actor_id = p_actor)
      and (p_tables is null or a.table_name = any (p_tables))
      and case p_list
            when 'views' then a.action = 'view'
            when 'sign_ins' then a.action = 'login'
            else a.action not in ('view', 'login')
          end
  ), happened as (
    select m.created_at, m.actor_id from matching m
    group by m.created_at, m.actor_id
    order by m.created_at desc, m.actor_id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
  )
  select h.created_at, h.actor_id,
    (select min(m.display_name) from {{schema}}.memberships m where m.user_id = h.actor_id),
    what.changes
  from happened h
  cross join lateral (
    select jsonb_agg(jsonb_build_object(
        'table', e.table_name, 'action', e.action, 'count', e.records, 'before', e.before,
        'after', e.after, 'reason', e.reason, 'record_id', e.record_id, 'patient_id', p.id,
        'patient', p.first_name || ' ' || p.last_name
      ) order by e.table_name, e.action) as changes
    from (
      select distinct on (m.table_name, m.action)
        m.table_name, m.action, m.record_id, m.before, m.after, m.reason,
        coalesce(m.after, m.before) as rec,
        count(*) over (partition by m.table_name, m.action) as records
      from matching m
      where m.created_at = h.created_at and m.actor_id is not distinct from h.actor_id
      order by m.table_name, m.action, m.id
    ) e
    left join {{schema}}.invoices i on i.id::text = e.rec ->> 'invoice_id'
    left join {{schema}}.encounters v on v.id::text =
      coalesce(case when e.table_name = 'encounters' then e.record_id end, e.rec ->> 'encounter_id')
    left join {{schema}}.patients p on p.id::text = coalesce(
      case when e.table_name = 'patients' then e.record_id end,
      e.rec ->> 'patient_id', e.rec ->> 'party_id', v.patient_id::text, i.party_id::text)
  ) what
  order by h.created_at desc, h.actor_id;
$$;
grant execute on function {{schema}}.activity_log(text, timestamptz, timestamptz, uuid, text[], integer)
  to authenticated;
