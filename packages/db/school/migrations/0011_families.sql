-- Report card remarks and the class teacher's name for families (S8 of
-- docs/school-upgrade-plan.md).

-- The class teacher's name. Any member may know it: it is on the timetable already.
create function {{schema}}.class_teacher(p_section uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.display_name
  from {{schema}}.sections s
  join {{schema}}.memberships m on m.user_id = s.homeroom_teacher_id
  where s.id = p_section and (select {{schema}}.is_member())
  limit 1;
$$;

-- What the report cards of a class show for each student: the average of the published
-- grades and how many subjects are below the pass mark, with the remarks so far. For the
-- people who write remarks: the class teacher (no other teacher) and the Principal; the
-- Registrar and the Admin look.
create function {{schema}}.class_report(p_section uuid, p_term uuid)
returns table (
  student_id uuid,
  student_number text,
  first_name text,
  middle_name text,
  last_name text,
  average numeric,
  subjects integer,
  below integer,
  class_teacher_remark text,
  principal_remark text
)
language sql
stable
security definer
set search_path = ''
as $$
  with allowed as (
    select 1
    where {{schema}}.is_registrar() or {{schema}}.is_principal() or {{schema}}.is_homeroom_teacher(p_section)
  ),
  pass as (
    select coalesce((select (config ->> 'pass_mark')::numeric from {{schema}}.settings limit 1), 70) as mark
  ),
  subject_avg as (
    select ps.student_id, round(sum(ps.score * mp.weight) / sum(mp.weight), 2) as average
    from {{schema}}.period_scores ps
    join {{schema}}.marking_periods mp on mp.id = ps.marking_period_id
    join {{schema}}.section_subjects ss on ss.id = ps.section_subject_id
    where mp.term_id = p_term and ss.section_id = p_section and ps.status = 'locked'
    group by ps.student_id, ps.section_subject_id
  )
  select
    s.id, s.student_number, s.first_name, s.middle_name, s.last_name,
    (select round(avg(a.average), 2) from subject_avg a where a.student_id = s.id),
    (select count(*)::integer from subject_avg a where a.student_id = s.id),
    (select count(*)::integer from subject_avg a, pass where a.student_id = s.id and a.average < pass.mark),
    (select r.remark from {{schema}}.report_remarks r
      where r.student_id = s.id and r.term_id = p_term and r.author = 'class_teacher'),
    (select r.remark from {{schema}}.report_remarks r
      where r.student_id = s.id and r.term_id = p_term and r.author = 'principal')
  from {{schema}}.student_placements p
  join {{schema}}.students s on s.id = p.student_id
  join {{schema}}.terms t on t.id = p_term and t.academic_year_id = p.academic_year_id
  where p.section_id = p_section and exists (select from allowed)
  order by s.last_name, s.first_name, s.id;
$$;

-- The Principal, who approves the grades, sees the rank on a report card too.
create or replace function {{schema}}.student_rank(p_student_id uuid, p_term_id uuid)
returns table (rank integer, out_of integer)
language sql
stable
security definer
set search_path = ''
as $$
  with placement as (
    select p.section_id
    from {{schema}}.student_placements p
    join {{schema}}.terms t on t.academic_year_id = p.academic_year_id
    where p.student_id = p_student_id and t.id = p_term_id
  ),
  subject_avg as (
    select ps.student_id, round(sum(ps.score * mp.weight) / sum(mp.weight), 2) as average
    from {{schema}}.period_scores ps
    join {{schema}}.marking_periods mp on mp.id = ps.marking_period_id
    join {{schema}}.section_subjects ss on ss.id = ps.section_subject_id
    where mp.term_id = p_term_id and ps.status = 'locked'
      and ss.section_id = (select section_id from placement)
    group by ps.student_id, ps.section_subject_id
  ),
  overall as (
    select student_id, round(avg(average), 2) as average from subject_avg group by student_id
  ),
  ranked as (
    select student_id, rank() over (order by average desc) as r, count(*) over () as n from overall
  )
  select r::integer, n::integer from ranked
  where student_id = p_student_id
    and (
      p_student_id in (select {{schema}}.my_student_ids())
      or {{schema}}.is_registrar()
      or {{schema}}.is_principal()
    );
$$;

revoke execute on function {{schema}}.class_teacher(uuid) from public;
revoke execute on function {{schema}}.class_report(uuid, uuid) from public;
grant execute on function {{schema}}.class_teacher(uuid) to authenticated;
grant execute on function {{schema}}.class_report(uuid, uuid) to authenticated;
