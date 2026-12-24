-- Corex Church, block C2: the member list and bringing members in from Excel.

-- A list from Excel often does not say since when somebody is a member. Empty means
-- "not known"; today's date would make everybody look new.
alter table {{schema}}.members alter column joined_on drop not null;

create view {{schema}}.member_list with (security_invoker = true) as
select m.id, m.branch_id, m.number, m.first_name, m.last_name,
  m.first_name || ' ' || m.last_name as name, m.gender, m.birth_date, m.phone, m.joined_on,
  m.status, m.no_messages, m.source, m.created_at,
  (select string_agg(d.name, ', ' order by d.name)
   from {{schema}}.department_members dm
   join {{schema}}.departments d on d.id = dm.department_id and d.active
   where dm.member_id = m.id) as departments,
  x.reason as excuse, x.until_date as excuse_until
from {{schema}}.members m
left join lateral (
  select e.reason, e.until_date from {{schema}}.excuses e
  where e.member_id = m.id and e.from_date <= {{schema}}.today()
    and (e.until_date is null or e.until_date >= {{schema}}.today())
  order by e.from_date desc, e.created_at desc limit 1) x on true
where m.erased_at is null;
revoke insert, update, delete on {{schema}}.member_list from authenticated;

-- Brings in the rows of an Excel file. Somebody already there is never added twice and
-- never overwritten: with `p_update` only details that are still empty are filled in.
-- Without `p_save` nothing changes, and the answer says what would happen.
-- result: added, filled, known, same_name (added, but somebody with this name and another
-- phone number is already a member). `other` is the number of the member found.
create function {{schema}}.import_members(
  p_branch uuid, p_rows jsonb, p_update boolean, p_save boolean)
returns table (line int, result text, other text)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  r record;
  v_found {{schema}}.members;
  v_same text;
  v_id uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_branch(p_branch);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'Bring in at most 2,000 people at a time.' using errcode = 'P0001';
  end if;
  -- Two people importing the same file at once would not see each other's rows.
  perform pg_advisory_xact_lock(hashtextextended('{{schema}}.import_members', 0));
  for r in
    select x.line, trim(x.first_name) as first_name, trim(x.last_name) as last_name, x.gender,
      x.birth_date, nullif(x.phone, '') as phone, nullif(trim(x.address), '') as address,
      x.joined_on, coalesce(x.departments, '{}') as departments
    from jsonb_to_recordset(p_rows) as x (line int, first_name text, last_name text, gender text,
      birth_date date, phone text, address text, joined_on date, departments text[])
    order by x.line
  loop
    if r.birth_date > {{schema}}.today() or r.joined_on > {{schema}}.today() then
      raise exception 'Row %: the date cannot be in the future.', r.line using errcode = 'P0001';
    end if;
    line := r.line;
    other := null;
    -- The same name, and nothing that says it is somebody else.
    select m.* into v_found from {{schema}}.members m
    where m.branch_id = p_branch and m.erased_at is null
      and lower(m.first_name) = lower(r.first_name) and lower(m.last_name) = lower(r.last_name)
      and (m.phone is null or r.phone is null or m.phone = r.phone)
      and (m.birth_date is null or r.birth_date is null or m.birth_date = r.birth_date)
    order by (m.phone = r.phone) desc nulls last, (m.birth_date = r.birth_date) desc nulls last,
      m.number
    limit 1;
    if v_found.id is not null then
      other := v_found.number;
      v_id := v_found.id;
      if p_update and (
        (v_found.gender is null and r.gender is not null)
        or (v_found.birth_date is null and r.birth_date is not null)
        or (v_found.phone is null and r.phone is not null)
        or (v_found.address is null and r.address is not null)
        or (v_found.joined_on is null and r.joined_on is not null)
        or exists (
          select 1 from unnest(r.departments) as n (name)
          where not exists (
            select 1 from {{schema}}.department_members dm
            join {{schema}}.departments d on d.id = dm.department_id and d.active
            where dm.member_id = v_id and lower(trim(d.name)) = lower(trim(n.name))))) then
        result := 'filled';
      else
        result := 'known';
      end if;
      if p_save and result = 'filled' then
        update {{schema}}.members m
        set gender = coalesce(m.gender, r.gender), birth_date = coalesce(m.birth_date, r.birth_date),
          phone = coalesce(m.phone, r.phone), address = coalesce(m.address, r.address),
          joined_on = coalesce(m.joined_on, r.joined_on)
        where m.id = v_id;
      end if;
    else
      select m.number into v_same from {{schema}}.members m
      where m.branch_id = p_branch and m.erased_at is null
        and lower(m.first_name) = lower(r.first_name) and lower(m.last_name) = lower(r.last_name)
      order by m.number limit 1;
      other := v_same;
      result := case when v_same is null then 'added' else 'same_name' end;
      if p_save then
        insert into {{schema}}.members (branch_id, number, code, first_name, last_name, gender,
          birth_date, phone, address, joined_on, source)
        values (p_branch, {{schema}}.new_member_number(), {{schema}}.new_member_code(), r.first_name,
          r.last_name, r.gender, r.birth_date, r.phone, r.address, r.joined_on, 'import')
        returning id into v_id;
      end if;
    end if;
    if p_save and result <> 'known' then
      insert into {{schema}}.departments (branch_id, name)
      select distinct on (lower(trim(n.name))) p_branch, trim(n.name)
      from unnest(r.departments) as n (name)
      where trim(n.name) <> '' and not exists (
        select 1 from {{schema}}.departments d
        where d.branch_id = p_branch and d.active and lower(trim(d.name)) = lower(trim(n.name)));
      insert into {{schema}}.department_members (department_id, member_id)
      select d.id, v_id from {{schema}}.departments d
      where d.branch_id = p_branch and d.active
        and lower(trim(d.name)) in (select lower(trim(n.name)) from unnest(r.departments) as n (name))
      on conflict do nothing;
    end if;
    return next;
  end loop;
end;
$$;
revoke execute on function {{schema}}.import_members(uuid, jsonb, boolean, boolean)
  from public, anon, authenticated;
grant execute on function {{schema}}.import_members(uuid, jsonb, boolean, boolean)
  to authenticated, service_role;

-- Ending an excuse on the day it began left the member excused for the rest of that day.
-- An excuse that never lasted a day is taken away instead.
create or replace function {{schema}}.end_excuse(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_member_row(p_member);
  delete from {{schema}}.excuses
  where member_id = p_member and from_date >= {{schema}}.today();
  update {{schema}}.excuses set until_date = {{schema}}.today() - 1
  where member_id = p_member and (until_date is null or until_date >= {{schema}}.today());
end;
$$;

create or replace function {{schema}}.save_excuse(
  p_member uuid, p_reason text, p_note text, p_from date, p_until date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_from date := coalesce(p_from, {{schema}}.today());
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_member_row(p_member);
  delete from {{schema}}.excuses
  where member_id = p_member and until_date is null and from_date >= v_from;
  update {{schema}}.excuses set until_date = v_from - 1
  where member_id = p_member and until_date is null;
  insert into {{schema}}.excuses (member_id, reason, note, from_date, until_date)
  values (p_member, p_reason, nullif(trim(p_note), ''), v_from, p_until)
  returning id into v_id;
  return v_id;
end;
$$;
