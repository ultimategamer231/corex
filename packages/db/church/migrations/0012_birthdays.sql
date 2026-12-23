-- Who has a birthday between two days, for the dashboard. 29 February is kept on the 28th
-- in other years.
create function {{schema}}.birthdays(p_from date, p_until date)
returns table (id uuid, branch_id uuid, name text, on_date date)
language sql stable security definer set search_path = '' as $$
  select m.id, m.branch_id, m.first_name || ' ' || m.last_name, d.day::date
  from generate_series(p_from, least(p_until, p_from + 31), interval '1 day') as d (day)
  join {{schema}}.members m on to_char(m.birth_date, 'MM-DD') = to_char(d.day, 'MM-DD')
    or (to_char(m.birth_date, 'MM-DD') = '02-29' and to_char(d.day, 'MM-DD') = '02-28'
      and to_char(d.day + interval '1 day', 'MM-DD') = '03-01')
  where {{schema}}.is_office() and m.branch_id = any ({{schema}}.my_branches())
    and m.status = 'active' and m.erased_at is null;
$$;
revoke execute on function {{schema}}.birthdays(date, date) from public, anon;
grant execute on function {{schema}}.birthdays(date, date) to authenticated;
