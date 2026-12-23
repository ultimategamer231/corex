-- One row per student, guardian or staff member with what the lists show, so that they
-- can be searched, filtered, sorted and paged in the database. The views run as the
-- signed-in member: a column the member may not read (balances, attendance) is empty.

create view {{schema}}.student_directory
with (security_invoker = true)
as
select
  st.id,
  st.student_number,
  st.first_name,
  st.middle_name,
  st.last_name,
  st.sex,
  st.date_of_birth,
  st.status,
  p.section_id,
  gl.name || ' ' || s.name as class,
  gl.sort_order as level_order,
  -- The main contact.
  (
    select jsonb_build_object(
      'name', g.first_name || ' ' || g.last_name, 'relationship', g.relationship, 'phone', g.phone
    )
    from {{schema}}.student_guardians sg
    join {{schema}}.guardians g on g.id = sg.guardian_id
    where sg.student_id = st.id
    order by sg.is_primary desc, g.last_name, g.first_name, g.id
    limit 1
  ) as guardian,
  -- Percent of this year's records that are present or late.
  (
    select round(100.0 * count(*) filter (where a.status in ('present', 'late')) / nullif(count(*), 0), 1)
    from {{schema}}.attendance a
    where a.student_id = st.id and a.date between y.starts_on and y.ends_on
  )::double precision as attendance_rate,
  -- What is left to pay per currency, in cents; null when nothing is.
  o.balances,
  coalesce(o.balances is not null, false) as owes,
  -- Every word of a search must be in here.
  lower(concat_ws(' ', st.first_name, st.middle_name, st.last_name, st.student_number)) as search_text
from {{schema}}.students st
left join lateral (
  select ay.* from {{schema}}.academic_years ay order by ay.is_current desc, ay.starts_on desc limit 1
) y on true
left join {{schema}}.student_placements p on p.student_id = st.id and p.academic_year_id = y.id
left join {{schema}}.sections s on s.id = p.section_id
left join {{schema}}.grade_levels gl on gl.id = s.grade_level_id
left join (
  select b.student_id, jsonb_object_agg(b.currency, b.balance_minor) as balances
  from {{schema}}.student_balances b
  where b.balance_minor > 0
  group by b.student_id
) o on o.student_id = st.id;

create view {{schema}}.guardian_directory
with (security_invoker = true)
as
select
  g.id,
  g.first_name,
  g.last_name,
  g.relationship,
  g.phone,
  g.whatsapp,
  g.email,
  g.user_id is not null as has_sign_in,
  coalesce(c.children, '[]'::jsonb) as children,
  coalesce(c.child_count, 0) as child_count,
  -- Phones are also there as digits only, so "0770111222" finds "0770 111 222".
  lower(concat_ws(
    ' ', g.first_name, g.last_name, g.phone, g.whatsapp, regexp_replace(g.phone, '\D', '', 'g'),
    regexp_replace(g.whatsapp, '\D', '', 'g'), c.names
  )) as search_text
from {{schema}}.guardians g
left join (
  select
    sg.guardian_id,
    count(*)::integer as child_count,
    string_agg(d.first_name || ' ' || d.last_name, ' ') as names,
    jsonb_agg(
      jsonb_build_object(
        'id', d.id, 'name', d.first_name || ' ' || d.last_name, 'class', d.class, 'status', d.status
      )
      order by d.level_order desc nulls last, d.first_name, d.id
    ) as children
  from {{schema}}.student_guardians sg
  join {{schema}}.student_directory d on d.id = sg.student_id
  group by sg.guardian_id
) c on c.guardian_id = g.id;

grant select on {{schema}}.student_directory to authenticated;
grant select on {{schema}}.guardian_directory to authenticated;

-- Who works here. Members normally see only their own membership, so this function hands
-- the office the names and roles of active staff and nothing else.
create function {{schema}}.staff_directory()
returns table (user_id uuid, display_name text, roles text[])
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, min(m.display_name), array_agg(m.role order by m.role)
  from {{schema}}.memberships m
  where m.status = 'active'
    and m.role not in ('student', 'parent')
    and {{schema}}.has_role(array['super_admin', 'principal', 'registrar'])
  group by m.user_id
  order by min(m.display_name), m.user_id;
$$;

grant execute on function {{schema}}.staff_directory() to authenticated;
