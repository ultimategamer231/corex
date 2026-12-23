-- Totals added up in the database. The API returns at most 1,000 rows, so a page that
-- adds rows up itself is slow in a large school, or wrong without an error. Everything
-- here runs as the signed-in member: row-level security decides what is counted.

-- One grade sheet: a class subject in a marking period. The least advanced score
-- decides its status; `scores` below `students` means some are missing.
create view {{schema}}.grade_sheets
with (security_invoker = true)
as
select
  ss.id as section_subject_id,
  mp.id as marking_period_id,
  mp.term_id,
  ss.section_id,
  ss.teacher_id,
  coalesce(p.students, 0) as students,
  coalesce(x.scores, 0) as scores,
  case
    when x.scores is null then 'not started'
    when x.drafts > 0 then 'draft'
    when x.submitted > 0 then 'submitted'
    when x.approved > 0 then 'approved'
    else 'locked'
  end as status,
  x.submitted_at,
  x.sent_back_reason
from {{schema}}.section_subjects ss
join {{schema}}.sections s on s.id = ss.section_id
join {{schema}}.terms t on t.academic_year_id = s.academic_year_id
join {{schema}}.marking_periods mp on mp.term_id = t.id
left join (
  select pl.section_id, count(*)::integer as students
  from {{schema}}.student_placements pl
  group by pl.section_id
) p on p.section_id = ss.section_id
left join (
  select
    ps.section_subject_id,
    ps.marking_period_id,
    count(*)::integer as scores,
    count(*) filter (where ps.status = 'draft') as drafts,
    count(*) filter (where ps.status = 'submitted') as submitted,
    count(*) filter (where ps.status = 'approved') as approved,
    max(ps.submitted_at) as submitted_at,
    max(ps.sent_back_reason) filter (where ps.status = 'draft') as sent_back_reason
  from {{schema}}.period_scores ps
  group by ps.section_subject_id, ps.marking_period_id
) x on x.section_subject_id = ss.id and x.marking_period_id = mp.id;

grant select on {{schema}}.grade_sheets to authenticated;

-- Students per grade level and year.
create view {{schema}}.level_counts
with (security_invoker = true)
as
select s.academic_year_id, gl.id as grade_level_id, gl.name, gl.sort_order, count(*)::integer as students
from {{schema}}.student_placements p
join {{schema}}.students st on st.id = p.student_id and st.status = 'active'
join {{schema}}.sections s on s.id = p.section_id
join {{schema}}.grade_levels gl on gl.id = s.grade_level_id
group by s.academic_year_id, gl.id;

grant select on {{schema}}.level_counts to authenticated;

create function {{schema}}.attendance_by_day(p_from date, p_to date)
returns table (day date, present integer, late integer, absent integer, excused integer)
language sql
stable
set search_path = ''
as $$
  select
    a.date,
    count(*) filter (where a.status = 'present')::integer,
    count(*) filter (where a.status = 'late')::integer,
    count(*) filter (where a.status = 'absent')::integer,
    count(*) filter (where a.status = 'excused')::integer
  from {{schema}}.attendance a
  where a.date between p_from and p_to
  group by a.date
  order by a.date;
$$;

-- Fees received per calendar month (YYYY-MM) and currency.
create function {{schema}}.fees_by_month(p_since date)
returns table (month text, currency text, collected_minor bigint)
language sql
stable
set search_path = ''
as $$
  select to_char(p.received_at at time zone 'UTC', 'YYYY-MM'), p.currency, sum(p.amount_minor)::bigint
  from {{schema}}.payments p
  where p.status = 'posted' and p.received_at >= p_since::timestamp at time zone 'UTC'
  group by 1, 2
  order by 1, 2;
$$;

-- How many students owe something, in any currency.
create function {{schema}}.students_owing()
returns integer
language sql
stable
set search_path = ''
as $$
  select count(distinct b.student_id)::integer from {{schema}}.student_balances b where b.balance_minor > 0;
$$;

grant execute on function {{schema}}.attendance_by_day(date, date) to authenticated;
grant execute on function {{schema}}.fees_by_month(date) to authenticated;
grant execute on function {{schema}}.students_owing() to authenticated;

create index attendance_date_idx on {{schema}}.attendance (date);
