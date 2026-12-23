-- Attendance by class, and the timetable with the names people know (S6 of
-- docs/school-upgrade-plan.md).

-- One row per class with students, for the year that includes the day. Runs as the
-- signed-in member: a teacher sees counts for their own classes only.
create function {{schema}}.attendance_by_class(p_day date)
returns table (
  section_id uuid,
  class text,
  teacher_id uuid,
  students integer,
  present integer,
  late integer,
  absent integer,
  excused integer
)
language sql
stable
set search_path = ''
as $$
  select
    s.id,
    gl.name || ' ' || s.name,
    s.homeroom_teacher_id,
    (select count(*)::integer from {{schema}}.student_placements p where p.section_id = s.id),
    count(a.id) filter (where a.status = 'present')::integer,
    count(a.id) filter (where a.status = 'late')::integer,
    count(a.id) filter (where a.status = 'absent')::integer,
    count(a.id) filter (where a.status = 'excused')::integer
  from {{schema}}.sections s
  join {{schema}}.grade_levels gl on gl.id = s.grade_level_id
  join {{schema}}.academic_years y on y.id = s.academic_year_id
  left join {{schema}}.attendance a
    on a.class_ref_type = 'section' and a.class_ref_id = s.id and a.date = p_day
  where p_day between y.starts_on and y.ends_on
    and exists (select from {{schema}}.student_placements p where p.section_id = s.id)
  group by s.id, gl.id
  order by gl.sort_order, s.name;
$$;

-- The week of one class or of one teacher. The lessons are open to every member already;
-- this adds the teacher's name, which only the office may read from the staff list. It is
-- what a timetable on the classroom door shows.
create function {{schema}}.timetable(p_year uuid, p_section uuid default null, p_teacher uuid default null)
returns table (
  id uuid,
  weekday integer,
  school_period_id uuid,
  section_subject_id uuid,
  class text,
  subject text,
  teacher text,
  room text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    t.id,
    t.weekday,
    t.school_period_id,
    t.section_subject_id,
    gl.name || ' ' || s.name,
    su.name,
    (select m.display_name from {{schema}}.memberships m where m.user_id = t.teacher_id limit 1),
    t.room
  from {{schema}}.timetable_slots t
  join {{schema}}.section_subjects ss on ss.id = t.section_subject_id
  join {{schema}}.subjects su on su.id = ss.subject_id
  join {{schema}}.sections s on s.id = t.section_id
  join {{schema}}.grade_levels gl on gl.id = s.grade_level_id
  where (select {{schema}}.is_member())
    and t.academic_year_id = p_year
    and (p_section is not null or p_teacher is not null)
    and (p_section is null or t.section_id = p_section)
    and (p_teacher is null or t.teacher_id = p_teacher)
  order by t.weekday, t.school_period_id;
$$;

revoke execute on function {{schema}}.attendance_by_class(date) from public;
revoke execute on function {{schema}}.timetable(uuid, uuid, uuid) from public;
grant execute on function {{schema}}.attendance_by_class(date) to authenticated;
grant execute on function {{schema}}.timetable(uuid, uuid, uuid) to authenticated;
