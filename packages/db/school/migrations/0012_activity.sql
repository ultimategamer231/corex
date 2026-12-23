-- The Activity page and the reports (S9 of docs/school-upgrade-plan.md). Everything here
-- runs as the signed-in member, so row-level security decides what is returned: the
-- activity log is for administrators, money for those who may see it, and so on.

-- Whose record an entry is about: most tables name the student, invoices the party.
create index audit_events_student_idx on {{schema}}.audit_events (
  (coalesce(after ->> 'student_id', before ->> 'student_id', after ->> 'party_id', before ->> 'party_id'))
);

-- What people did, newest first: one row per transaction (saving a grade sheet of 30
-- students is one thing that happened, not 30). `changes` has one entry per table and
-- action, with how many records it touched, one of them as an example, and the names
-- behind its ids. Sign-ins are listed only when asked for.
create function {{schema}}.activity_log(
  p_from timestamptz default null,
  p_before timestamptz default null,
  p_actor uuid default null,
  p_tables text[] default null,
  p_student uuid default null,
  p_sign_ins boolean default false,
  p_limit integer default 50
)
returns table (at timestamptz, actor_id uuid, actor_name text, actor_roles text[], changes jsonb)
language sql
stable
set search_path = ''
as $$
  with matching as (
    select a.*
    from {{schema}}.audit_events a
    where (p_from is null or a.created_at >= p_from)
      and (p_before is null or a.created_at < p_before)
      and (p_actor is null or a.actor_id = p_actor)
      and (p_tables is null or a.table_name = any (p_tables))
      and (a.action = 'login') = p_sign_ins
      -- An unfinished admission is saved at every step; those are listed only when the
      -- reader asks for students and admissions.
      and (p_tables is not null or a.table_name <> 'admission_drafts' or a.action <> 'update')
      and (
        p_student is null
        or coalesce(a.after ->> 'student_id', a.before ->> 'student_id', a.after ->> 'party_id', a.before ->> 'party_id')
          = p_student::text
        or (a.table_name = 'students' and a.record_id = p_student::text)
        or (
          a.table_name in ('payments', 'payment_checks')
          and coalesce(a.after, a.before) ->> 'invoice_id'
            in (select i.id::text from {{schema}}.invoices i where i.party_id = p_student)
        )
      )
  ),
  happened as (
    select m.created_at, m.actor_id
    from matching m
    group by m.created_at, m.actor_id
    order by m.created_at desc, m.actor_id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
  )
  select
    h.created_at,
    h.actor_id,
    who.name,
    who.roles,
    what.changes
  from happened h
  left join lateral (
    select min(m.display_name) as name, array_agg(m.role order by m.role) as roles
    from {{schema}}.memberships m
    where m.user_id = h.actor_id
  ) who on true
  cross join lateral (
    select jsonb_agg(
      jsonb_build_object(
        'table', e.table_name,
        'action', e.action,
        'count', e.records,
        'before', e.before,
        'after', e.after,
        'reason', e.reason,
        'student_id', st.id,
        'student', st.first_name || ' ' || st.last_name,
        'class', gl.name || ' ' || se.name,
        'subject', su.name,
        'period', mp.name
      )
      order by e.table_name, e.action
    ) as changes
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
    left join {{schema}}.students st on st.id::text = coalesce(
      case when e.table_name = 'students' then e.record_id end,
      e.rec ->> 'student_id', e.rec ->> 'party_id', i.party_id::text
    )
    left join {{schema}}.section_subjects ss on ss.id::text = e.rec ->> 'section_subject_id'
    left join {{schema}}.subjects su on su.id = ss.subject_id
    left join {{schema}}.sections se on se.id::text = coalesce(
      e.rec ->> 'section_id',
      case when e.rec ->> 'class_ref_type' = 'section' then e.rec ->> 'class_ref_id' end,
      ss.section_id::text
    )
    left join {{schema}}.grade_levels gl on gl.id = se.grade_level_id
    left join {{schema}}.marking_periods mp on mp.id::text = e.rec ->> 'marking_period_id'
  ) what
  order by h.created_at desc, h.actor_id;
$$;

grant execute on function {{schema}}.activity_log(timestamptz, timestamptz, uuid, text[], uuid, boolean, integer)
  to authenticated;

-- Days in school per student between two dates, for the attendance report. The class is
-- the one the attendance was taken in.
create function {{schema}}.attendance_by_student(p_from date, p_to date, p_section uuid default null)
returns table (
  section_id uuid,
  student_id uuid,
  student_number text,
  first_name text,
  middle_name text,
  last_name text,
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
    a.class_ref_id,
    st.id, st.student_number, st.first_name, st.middle_name, st.last_name,
    count(*) filter (where a.status = 'present')::integer,
    count(*) filter (where a.status = 'late')::integer,
    count(*) filter (where a.status = 'absent')::integer,
    count(*) filter (where a.status = 'excused')::integer
  from {{schema}}.attendance a
  join {{schema}}.students st on st.id = a.student_id
  where a.date between p_from and p_to
    and a.class_ref_type = 'section'
    and (p_section is null or a.class_ref_id = p_section)
  group by a.class_ref_id, st.id
  order by st.last_name, st.first_name, st.id, a.class_ref_id;
$$;

grant execute on function {{schema}}.attendance_by_student(date, date, uuid) to authenticated;

-- Averages of the published grades per class for a semester, for the grades report.
create function {{schema}}.averages_by_class(p_term uuid)
returns table (section_id uuid, students integer, average numeric, below integer)
language sql
stable
set search_path = ''
as $$
  with pass as (
    select coalesce((select (config ->> 'pass_mark')::numeric from {{schema}}.settings limit 1), 70) as mark
  ),
  subject_avg as (
    select ss.section_id, ps.student_id, sum(ps.score * mp.weight) / sum(mp.weight) as average
    from {{schema}}.period_scores ps
    join {{schema}}.marking_periods mp on mp.id = ps.marking_period_id
    join {{schema}}.section_subjects ss on ss.id = ps.section_subject_id
    where mp.term_id = p_term and ps.status = 'locked'
    group by ss.section_id, ps.student_id, ps.section_subject_id
  ),
  student_avg as (
    select
      s.section_id, s.student_id,
      avg(round(s.average, 2)) as average,
      bool_or(round(s.average, 2) < pass.mark) as below
    from subject_avg s cross join pass
    group by s.section_id, s.student_id
  )
  select
    a.section_id,
    count(*)::integer,
    round(avg(round(a.average, 2)), 2),
    (count(*) filter (where a.below))::integer
  from student_avg a
  group by a.section_id
  order by a.section_id;
$$;

grant execute on function {{schema}}.averages_by_class(uuid) to authenticated;
