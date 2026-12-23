-- What waits for whom: the counts in the menu and on the dashboards. Both functions run
-- as the signed-in member, so nobody learns more than they may read.

create index period_scores_submitted_idx on {{schema}}.period_scores (section_subject_id, marking_period_id)
  where status = 'submitted';

create function {{schema}}.waiting_work()
returns table (grade_sheets integer, payments integer)
language sql
stable
set search_path = ''
as $$
  select
    (select count(*)::integer from (
      select distinct ps.section_subject_id, ps.marking_period_id
      from {{schema}}.period_scores ps
      where ps.status = 'submitted'
    ) sheets),
    (select count(*)::integer from {{schema}}.payment_checks pc where pc.status = 'waiting');
$$;

-- Classes of the year that includes the day, with students but without attendance that
-- day. None on a weekend or on a holiday in the calendar.
create function {{schema}}.classes_without_attendance(p_day date)
returns table (section_id uuid, class text, teacher_id uuid)
language sql
stable
set search_path = ''
as $$
  select s.id, gl.name || ' ' || s.name, s.homeroom_teacher_id
  from {{schema}}.sections s
  join {{schema}}.grade_levels gl on gl.id = s.grade_level_id
  join {{schema}}.academic_years y on y.id = s.academic_year_id
  where p_day between y.starts_on and y.ends_on
    and extract(isodow from p_day) < 6
    and not exists (
      select from {{schema}}.calendar_events e
      where e.kind = 'holiday' and p_day between e.starts_on and e.ends_on
    )
    and exists (select from {{schema}}.student_placements p where p.section_id = s.id)
    and not exists (
      select from {{schema}}.attendance a
      where a.class_ref_type = 'section' and a.class_ref_id = s.id and a.date = p_day
    )
  order by gl.sort_order, s.name;
$$;

grant execute on function {{schema}}.waiting_work() to authenticated;
grant execute on function {{schema}}.classes_without_attendance(date) to authenticated;
