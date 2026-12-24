-- Corex Church (docs/church-plan.md): members, families, departments and branches.
-- Staff write through the functions below, so the rules (CHU-01 to CHU-22) cannot be
-- skipped. Members have no sign-in; their phones come in a later migration.
-- Roles: admin (the head pastor), pastor (of a branch), secretary, treasurer, usher,
-- dept_head.

-- Branches -------------------------------------------------------------------------

create table {{schema}}.branches (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  address text check (length(trim(address)) between 1 and 160),
  is_main boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (active or not is_main)
);
create unique index branches_name_idx on {{schema}}.branches (lower(trim(name)));
create unique index branches_main_idx on {{schema}}.branches (is_main) where is_main;

-- What the church has ordered. Only Corex changes it, with the service role: more branches
-- cost more (docs/church.md).
create table {{schema}}.plan (
  id boolean primary key default true check (id),
  max_branches int not null default 1 check (max_branches between 1 and 500)
);

-- Which branches a staff member works in. A row without a branch means every branch.
-- No row means none: somebody forgotten sees nothing instead of everything (CHU-19).
create table {{schema}}.staff_branches (
  user_id uuid not null references auth.users (id) on delete cascade,
  branch_id uuid references {{schema}}.branches (id),
  unique nulls not distinct (user_id, branch_id)
);

-- People ---------------------------------------------------------------------------

create table {{schema}}.families (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table {{schema}}.members (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references {{schema}}.branches (id),
  -- Printed on cards and lists, for example CCC-0214. It opens nothing (CHU-15).
  number text not null unique check (number ~ '^[A-Z]{2,5}-[0-9]{4,}$'),
  -- In the QR code: random, so nobody can guess the next one.
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{12}$'),
  first_name text not null check (length(trim(first_name)) between 1 and 60),
  last_name text not null check (length(trim(last_name)) between 1 and 60),
  gender text check (gender in ('female', 'male')),
  birth_date date check (birth_date > '1900-01-01'),
  phone text check (phone ~ '^\+[1-9][0-9]{6,14}$'),
  address text check (length(trim(address)) between 1 and 160),
  joined_on date not null,
  status text not null default 'active' check (status in ('active', 'left', 'deceased')),
  family_id uuid references {{schema}}.families (id),
  family_role text check (family_role in ('husband', 'wife', 'parent', 'child', 'relative')),
  -- Asked not to get messages (CHU-17).
  no_messages boolean not null default false,
  source text not null default 'added' check (source in ('added', 'import', 'guest')),
  erased_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (family_role is null or family_id is not null)
);
create index members_branch_idx on {{schema}}.members (branch_id, last_name, first_name, id);
create index members_family_idx on {{schema}}.members (family_id) where family_id is not null;
create index members_phone_idx on {{schema}}.members (phone) where phone is not null;
create sequence {{schema}}.member_numbers;

-- Children too young to be members. They belong to a family and have no page.
create table {{schema}}.children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references {{schema}}.families (id),
  name text not null check (length(trim(name)) between 1 and 120),
  gender text check (gender in ('female', 'male')),
  birth_date date check (birth_date > '1900-01-01'),
  created_at timestamptz not null default now()
);
create index children_family_idx on {{schema}}.children (family_id);

-- Why somebody is away. An open excuse has no last day (CHU-03).
create table {{schema}}.excuses (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references {{schema}}.members (id),
  reason text not null check (reason in ('abroad', 'sick', 'school', 'work', 'family', 'other')),
  note text check (length(trim(note)) between 1 and 200),
  from_date date not null,
  until_date date,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (until_date is null or until_date >= from_date)
);
create index excuses_member_idx on {{schema}}.excuses (member_id, from_date desc);
create unique index excuses_open_idx on {{schema}}.excuses (member_id) where until_date is null;

create table {{schema}}.departments (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references {{schema}}.branches (id),
  name text not null check (length(trim(name)) between 1 and 60),
  -- When it meets, in the church's own words: "Thursdays, 5:00 pm".
  meets text check (length(trim(meets)) between 1 and 80),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index departments_name_idx on {{schema}}.departments (branch_id, lower(trim(name)))
  where active;

create table {{schema}}.department_members (
  department_id uuid not null references {{schema}}.departments (id),
  member_id uuid not null references {{schema}}.members (id),
  -- What they do there, for example Alto.
  part text check (length(trim(part)) between 1 and 40),
  created_at timestamptz not null default now(),
  primary key (department_id, member_id)
);
create index department_members_member_idx on {{schema}}.department_members (member_id);

create table {{schema}}.department_heads (
  department_id uuid not null references {{schema}}.departments (id),
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (department_id, user_id)
);

-- Helpers --------------------------------------------------------------------------

create function {{schema}}.today()
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia'))::date;
$$;

-- The branches the signed-in person works in (CHU-19).
create function {{schema}}.my_branches()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.id), '{}')
  from {{schema}}.branches b
  where {{schema}}.is_member() and (
    {{schema}}.has_role(array['admin'])
    or exists (
      select 1 from {{schema}}.staff_branches s
      where s.user_id = (select auth.uid()) and (s.branch_id is null or s.branch_id = b.id)));
$$;

create function {{schema}}.is_office()
returns boolean language sql stable set search_path = '' as $$
  select {{schema}}.has_role(array['admin', 'pastor', 'secretary']);
$$;

-- The departments the signed-in person leads (CHU-05).
create function {{schema}}.my_departments()
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(d.id), '{}')
  from {{schema}}.department_heads h
  join {{schema}}.departments d on d.id = h.department_id and d.active
  where h.user_id = (select auth.uid())
    and {{schema}}.has_role(array['dept_head'])
    and d.branch_id = any ({{schema}}.my_branches());
$$;

-- True when the signed-in person and `p_user` work in the same branch.
create function {{schema}}.shares_branch(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_user = (select auth.uid())
    or exists (
      select 1 from {{schema}}.staff_branches s
      where s.user_id = p_user
        and (s.branch_id is null or s.branch_id = any ({{schema}}.my_branches())))
    or exists (
      select 1 from {{schema}}.memberships m where m.user_id = p_user and m.role = 'admin');
$$;

create function {{schema}}.require_role(p_roles text[])
returns void language plpgsql stable set search_path = '' as $$
begin
  if not {{schema}}.has_role(p_roles) then
    raise exception 'Your role cannot do this.' using errcode = '42501';
  end if;
end;
$$;

-- The same words for a missing branch and somebody else's, so nothing is given away.
create function {{schema}}.require_branch(p_branch uuid)
returns void language plpgsql stable set search_path = '' as $$
begin
  if p_branch is null or not p_branch = any ({{schema}}.my_branches()) then
    raise exception 'This is not in your branch.' using errcode = '42501';
  end if;
end;
$$;

-- A member of one of the caller's branches, locked for a change.
create function {{schema}}.require_member_row(p_member uuid)
returns {{schema}}.members language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
begin
  select * into v_member from {{schema}}.members where id = p_member for update;
  perform {{schema}}.require_branch(v_member.branch_id);
  if v_member.erased_at is not null then
    raise exception 'This member''s details were removed.' using errcode = 'P0001';
  end if;
  return v_member;
end;
$$;

create function {{schema}}.new_member_code()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea := extensions.gen_random_bytes(12);
  v_code text := '';
begin
  -- 32 characters divide 256 evenly, so every code is equally likely.
  for v_i in 0..11 loop
    v_code := v_code || substr(v_alphabet, 1 + get_byte(v_bytes, v_i) % 32, 1);
  end loop;
  return v_code;
end;
$$;

-- CCC-0214: letters from the settings, or the first letters of the church's name.
create function {{schema}}.new_member_number()
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_prefix text;
  v_no text;
begin
  select coalesce(
    substring(upper(s.config ->> 'member_prefix') from '^[A-Z]{2,5}$'),
    (select left(string_agg(left(w, 1), '' order by i), 5)
     from unnest(string_to_array(regexp_replace(upper(s.org_name), '[^A-Z ]', '', 'g'), ' '))
       with ordinality as words (w, i)
     where w <> '' and w not in ('OF', 'THE', 'AND')))
  into v_prefix from {{schema}}.settings s;
  if v_prefix is null or length(v_prefix) < 2 then
    v_prefix := 'MEM';
  end if;
  v_no := nextval('{{schema}}.member_numbers')::text;
  return v_prefix || '-' || case when length(v_no) < 4 then lpad(v_no, 4, '0') else v_no end;
end;
$$;

-- Branches and staff ---------------------------------------------------------------

create function {{schema}}.save_branch(p_id uuid, p_name text, p_address text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform {{schema}}.require_role(array['admin']);
  update {{schema}}.branches
  set name = trim(p_name), address = nullif(trim(p_address), '')
  where id = p_id returning id into v_id;
  if v_id is null then
    -- Locked, so two people adding at once cannot pass the limit.
    perform 1 from {{schema}}.plan for update;
    if (select count(*) from {{schema}}.branches where active)
      >= (select max_branches from {{schema}}.plan) then
      raise exception 'All the branches of your plan are in use. Ask Corex to add one.'
        using errcode = 'P0001';
    end if;
    insert into {{schema}}.branches (id, name, address)
    values (coalesce(p_id, gen_random_uuid()), trim(p_name), nullif(trim(p_address), ''))
    returning id into v_id;
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'There is already a branch with this name.' using errcode = 'P0001';
end;
$$;

-- `p_branches` empty and `p_all` false: sees nothing until a branch is given.
create function {{schema}}.set_staff_branches(p_user uuid, p_all boolean, p_branches uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  if not exists (select 1 from {{schema}}.memberships where user_id = p_user) then
    raise exception 'This person has no sign-in here.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.staff_branches where user_id = p_user;
  if p_all then
    insert into {{schema}}.staff_branches (user_id, branch_id) values (p_user, null);
  else
    insert into {{schema}}.staff_branches (user_id, branch_id)
    select p_user, b.id from {{schema}}.branches b where b.id = any (p_branches);
  end if;
end;
$$;

-- A new user works in the only branch there is. With more branches, the head pastor chooses.
create function {{schema}}.memberships_first_branch()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into {{schema}}.staff_branches (user_id, branch_id)
  select new.user_id, b.id from {{schema}}.branches b
  where (select count(*) from {{schema}}.branches) = 1
  on conflict do nothing;
  return new;
end;
$$;
create trigger memberships_first_branch after insert on {{schema}}.memberships
  for each row execute function {{schema}}.memberships_first_branch();

-- Nobody changes their own access: a head pastor could otherwise make themselves
-- treasurer and read who gave what (CHU-14), or lock the church out.
create function {{schema}}.memberships_not_own()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.user_id = (select auth.uid())
    and (tg_op = 'INSERT' or new.role is distinct from old.role
      or new.status is distinct from old.status or new.user_id is distinct from old.user_id) then
    raise exception 'You cannot change your own role. Ask another head pastor or Corex.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger memberships_not_own before insert or update on {{schema}}.memberships
  for each row execute function {{schema}}.memberships_not_own();

-- Members --------------------------------------------------------------------------

-- Adds or changes a member. Saving the same new id twice changes the first one, so a
-- press repeated on a slow connection never makes two members.
create function {{schema}}.save_member(
  p_id uuid, p_branch uuid, p_first_name text, p_last_name text, p_gender text,
  p_birth_date date, p_phone text, p_address text, p_joined_on date, p_no_messages boolean)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  if p_birth_date > {{schema}}.today() or p_joined_on > {{schema}}.today() then
    raise exception 'The date cannot be in the future.' using errcode = 'P0001';
  end if;
  if exists (select 1 from {{schema}}.members where id = p_id) then
    v_member := {{schema}}.require_member_row(p_id);
    update {{schema}}.members
    set first_name = trim(p_first_name), last_name = trim(p_last_name), gender = p_gender,
      birth_date = p_birth_date, phone = nullif(p_phone, ''),
      address = nullif(trim(p_address), ''), joined_on = coalesce(p_joined_on, joined_on),
      no_messages = coalesce(p_no_messages, false)
    where id = p_id;
    return p_id;
  end if;
  perform {{schema}}.require_branch(p_branch);
  insert into {{schema}}.members (id, branch_id, number, code, first_name, last_name, gender,
    birth_date, phone, address, joined_on, no_messages)
  values (coalesce(p_id, gen_random_uuid()), p_branch, {{schema}}.new_member_number(),
    {{schema}}.new_member_code(), trim(p_first_name), trim(p_last_name), p_gender, p_birth_date,
    nullif(p_phone, ''), nullif(trim(p_address), ''), coalesce(p_joined_on, {{schema}}.today()),
    coalesce(p_no_messages, false))
  returning * into v_member;
  return v_member.id;
end;
$$;

create function {{schema}}.set_member_status(p_member uuid, p_status text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_member_row(p_member);
  update {{schema}}.members set status = p_status where id = p_member;
end;
$$;

-- A lost card: the old QR code stops working at once.
create function {{schema}}.new_card(p_member uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_code text := {{schema}}.new_member_code();
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_member_row(p_member);
  update {{schema}}.members set code = v_code where id = p_member;
  return v_code;
end;
$$;

-- Puts two members in one family; `p_role` is what the first is to the second.
create function {{schema}}.join_family(p_member uuid, p_other uuid, p_role text, p_other_role text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
  v_other {{schema}}.members;
  v_family uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  if p_member = p_other then
    raise exception 'Choose another member.' using errcode = 'P0001';
  end if;
  -- Always lock in the same order, so two people doing this at once cannot block each other.
  if p_member < p_other then
    v_member := {{schema}}.require_member_row(p_member);
    v_other := {{schema}}.require_member_row(p_other);
  else
    v_other := {{schema}}.require_member_row(p_other);
    v_member := {{schema}}.require_member_row(p_member);
  end if;
  if v_member.family_id is not null and v_other.family_id is not null
    and v_member.family_id <> v_other.family_id then
    raise exception 'They are already in different families. Take one out first.'
      using errcode = 'P0001';
  end if;
  v_family := coalesce(v_other.family_id, v_member.family_id);
  if v_family is null then
    insert into {{schema}}.families default values returning id into v_family;
  end if;
  update {{schema}}.members set family_id = v_family, family_role = p_role where id = p_member;
  update {{schema}}.members
  set family_id = v_family, family_role = coalesce(p_other_role, family_role) where id = p_other;
end;
$$;

-- The children stay with the rest of the family.
create function {{schema}}.leave_family(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_member := {{schema}}.require_member_row(p_member);
  if exists (select 1 from {{schema}}.children where family_id = v_member.family_id)
    and not exists (
      select 1 from {{schema}}.members where family_id = v_member.family_id and id <> p_member) then
    raise exception 'This is the only member with the children. Remove the children first.'
      using errcode = 'P0001';
  end if;
  update {{schema}}.members set family_id = null, family_role = null where id = p_member;
end;
$$;

create function {{schema}}.save_child(
  p_id uuid, p_member uuid, p_name text, p_gender text, p_birth_date date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
  v_id uuid;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_member := {{schema}}.require_member_row(p_member);
  if p_birth_date > {{schema}}.today() then
    raise exception 'The date cannot be in the future.' using errcode = 'P0001';
  end if;
  if v_member.family_id is null then
    insert into {{schema}}.families default values returning id into v_member.family_id;
    update {{schema}}.members set family_id = v_member.family_id where id = p_member;
  end if;
  insert into {{schema}}.children (id, family_id, name, gender, birth_date)
  values (coalesce(p_id, gen_random_uuid()), v_member.family_id, trim(p_name), p_gender, p_birth_date)
  on conflict (id) do update
    set name = excluded.name, gender = excluded.gender, birth_date = excluded.birth_date
    where {{schema}}.children.family_id = excluded.family_id
  returning id into v_id;
  if v_id is null then
    raise exception 'This child is in another family.' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create function {{schema}}.remove_child(p_child uuid, p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_member {{schema}}.members;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_member := {{schema}}.require_member_row(p_member);
  delete from {{schema}}.children where id = p_child and family_id = v_member.family_id;
end;
$$;

-- One open excuse at a time: a new one ends the one before it.
create function {{schema}}.save_excuse(
  p_member uuid, p_reason text, p_note text, p_from date, p_until date)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_from date := coalesce(p_from, {{schema}}.today());
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_member_row(p_member);
  update {{schema}}.excuses set until_date = greatest(from_date, v_from - 1)
  where member_id = p_member and until_date is null;
  insert into {{schema}}.excuses (member_id, reason, note, from_date, until_date)
  values (p_member, p_reason, nullif(trim(p_note), ''), v_from, p_until)
  returning id into v_id;
  return v_id;
end;
$$;

-- The member is back.
create function {{schema}}.end_excuse(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_member_row(p_member);
  update {{schema}}.excuses set until_date = greatest(from_date, {{schema}}.today() - 1)
  where member_id = p_member and (until_date is null or until_date >= {{schema}}.today());
end;
$$;

-- Removes a person's details for good, when they ask for it. What the church must keep
-- (attendance numbers, money) stays without a name.
create function {{schema}}.erase_member(p_member uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin']);
  perform {{schema}}.require_member_row(p_member);
  perform {{schema}}.leave_family(p_member);
  delete from {{schema}}.department_members where member_id = p_member;
  delete from {{schema}}.excuses where member_id = p_member;
  update {{schema}}.members
  set first_name = 'Removed', last_name = 'member', gender = null, birth_date = null, phone = null,
    address = null, no_messages = true, code = {{schema}}.new_member_code(), status = 'left',
    erased_at = now()
  where id = p_member;
end;
$$;

-- Departments ----------------------------------------------------------------------

create function {{schema}}.require_department(p_department uuid)
returns {{schema}}.departments language plpgsql volatile security definer set search_path = '' as $$
declare
  v_department {{schema}}.departments;
begin
  select * into v_department from {{schema}}.departments where id = p_department for update;
  perform {{schema}}.require_branch(v_department.branch_id);
  if not v_department.active then
    raise exception 'This department is closed.' using errcode = 'P0001';
  end if;
  return v_department;
end;
$$;

create function {{schema}}.save_department(p_id uuid, p_branch uuid, p_name text, p_meets text)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid := coalesce(p_id, gen_random_uuid());
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  if exists (select 1 from {{schema}}.departments where id = v_id) then
    perform {{schema}}.require_department(v_id);
    update {{schema}}.departments
    set name = trim(p_name), meets = nullif(trim(p_meets), '') where id = v_id;
  else
    perform {{schema}}.require_branch(p_branch);
    insert into {{schema}}.departments (id, branch_id, name, meets)
    values (v_id, p_branch, trim(p_name), nullif(trim(p_meets), ''));
  end if;
  return v_id;
exception when unique_violation then
  raise exception 'There is already a department with this name.' using errcode = 'P0001';
end;
$$;

-- A closed department keeps its history; its head loses access at once.
create function {{schema}}.close_department(p_department uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_department(p_department);
  update {{schema}}.departments set active = false where id = p_department;
end;
$$;

create function {{schema}}.set_department_member(
  p_department uuid, p_member uuid, p_in boolean, p_part text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_department {{schema}}.departments;
  v_member {{schema}}.members;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_department := {{schema}}.require_department(p_department);
  v_member := {{schema}}.require_member_row(p_member);
  if not p_in then
    delete from {{schema}}.department_members
    where department_id = p_department and member_id = p_member;
    return;
  end if;
  if v_member.branch_id <> v_department.branch_id then
    raise exception 'The member and the department are in different branches.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.department_members (department_id, member_id, part)
  values (p_department, p_member, nullif(trim(p_part), ''))
  on conflict (department_id, member_id) do update set part = excluded.part;
end;
$$;

create function {{schema}}.set_department_head(p_department uuid, p_user uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  perform {{schema}}.require_department(p_department);
  if not p_on then
    delete from {{schema}}.department_heads where department_id = p_department and user_id = p_user;
    return;
  end if;
  if not exists (
    select 1 from {{schema}}.memberships
    where user_id = p_user and role = 'dept_head' and status = 'active')
    or not {{schema}}.shares_branch(p_user) then
    raise exception 'Choose somebody with the Department head role in this branch.'
      using errcode = 'P0001';
  end if;
  insert into {{schema}}.department_heads (department_id, user_id) values (p_department, p_user)
  on conflict do nothing;
end;
$$;

-- What a department head sees of their own members, and nothing more (CHU-05).
create function {{schema}}.department_roster(p_department uuid)
returns table (id uuid, number text, first_name text, last_name text, part text, phone text,
  no_messages boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not p_department = any ({{schema}}.my_departments()) and not (
    {{schema}}.is_office() and exists (
      select 1 from {{schema}}.departments d
      where d.id = p_department and d.branch_id = any ({{schema}}.my_branches()))) then
    raise exception 'This is not your department.' using errcode = '42501';
  end if;
  return query
    select m.id, m.number, m.first_name, m.last_name, dm.part, m.phone, m.no_messages
    from {{schema}}.department_members dm
    join {{schema}}.members m on m.id = dm.member_id
    where dm.department_id = p_department and m.status = 'active'
    order by m.last_name, m.first_name, m.id;
end;
$$;

-- Names and numbers only, for the treasurer (docs/church-plan.md, Who can do what).
create function {{schema}}.member_names(p_text text)
returns table (id uuid, branch_id uuid, number text, first_name text, last_name text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_text text := regexp_replace(trim(coalesce(p_text, '')), '([\\%_])', '\\\1', 'g');
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary', 'treasurer']);
  if length(v_text) < 2 then
    return;
  end if;
  return query
    select m.id, m.branch_id, m.number, m.first_name, m.last_name
    from {{schema}}.members m
    where m.branch_id = any ({{schema}}.my_branches()) and m.erased_at is null
      and (m.first_name || ' ' || m.last_name ilike '%' || v_text || '%'
        or m.number ilike '%' || v_text || '%')
    order by m.last_name, m.first_name, m.id
    limit 20;
end;
$$;

-- Who may read -----------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['plan', 'branches', 'staff_branches', 'families', 'members', 'children',
    'excuses', 'departments', 'department_members', 'department_heads']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke insert, update, delete on {{schema}}.%I from authenticated', t);
  end loop;
end;
$$;
revoke all on sequence {{schema}}.member_numbers from authenticated;

create policy plan_read on {{schema}}.plan
  for select to authenticated using ((select {{schema}}.is_admin()));
create policy branches_read on {{schema}}.branches
  for select to authenticated using (id = any ((select {{schema}}.my_branches())::uuid[]));
create policy staff_branches_read on {{schema}}.staff_branches
  for select to authenticated
  using (user_id = (select auth.uid()) or (select {{schema}}.is_admin()));
create policy members_read on {{schema}}.members
  for select to authenticated
  using ((select {{schema}}.is_office()) and branch_id = any ((select {{schema}}.my_branches())::uuid[]));
create policy families_read on {{schema}}.families
  for select to authenticated
  using (exists (select 1 from {{schema}}.members m where m.family_id = families.id));
create policy children_read on {{schema}}.children
  for select to authenticated
  using (exists (select 1 from {{schema}}.members m where m.family_id = children.family_id));
create policy excuses_read on {{schema}}.excuses
  for select to authenticated
  using (exists (select 1 from {{schema}}.members m where m.id = excuses.member_id));
create policy departments_read on {{schema}}.departments
  for select to authenticated using (branch_id = any ((select {{schema}}.my_branches())::uuid[]));
create policy department_members_read on {{schema}}.department_members
  for select to authenticated
  using (department_id = any ((select {{schema}}.my_departments())::uuid[])
    or exists (select 1 from {{schema}}.members m where m.id = department_members.member_id));
create policy department_heads_read on {{schema}}.department_heads
  for select to authenticated
  using (exists (select 1 from {{schema}}.departments d where d.id = department_heads.department_id));
-- Names of colleagues in the same branch, for "recorded by" and choosing a head.
create policy memberships_colleagues_read on {{schema}}.memberships
  for select to authenticated
  using ((select {{schema}}.has_role(array['pastor', 'secretary', 'treasurer', 'dept_head']))
    and {{schema}}.shares_branch(user_id));

-- Functions: nothing for the public; staff get only what they call.
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as signature, p.proname as name
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = '{{schema}}' and p.proname = any (array[
      'today', 'my_branches', 'is_office', 'my_departments', 'shares_branch', 'require_role',
      'require_branch', 'require_member_row', 'require_department', 'new_member_code',
      'new_member_number', 'save_branch', 'set_staff_branches', 'memberships_first_branch',
      'memberships_not_own', 'save_member', 'set_member_status', 'new_card', 'join_family',
      'leave_family', 'save_child', 'remove_child', 'save_excuse', 'end_excuse', 'erase_member',
      'save_department', 'close_department', 'set_department_member', 'set_department_head',
      'department_roster', 'member_names'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.signature);
    execute format('grant execute on function %s to service_role', f.signature);
    if not f.name = any (array['require_member_row', 'require_department', 'new_member_code',
      'new_member_number', 'memberships_first_branch', 'memberships_not_own', 'require_role',
      'require_branch']) then
      execute format('grant execute on function %s to authenticated', f.signature);
    end if;
  end loop;
end;
$$;

-- Activity log -----------------------------------------------------------------------

-- The log is never changed, so it must not hold what a member may ask to have removed:
-- it says that a detail changed, without the detail (CORE-03, privacy).
create function {{schema}}.audit_private_row()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_private constant text[] := array['first_name', 'last_name', 'name', 'gender', 'birth_date',
    'phone', 'address', 'note', 'reason', 'code'];
  v_before jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) - v_private end;
  v_after jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) - v_private end;
begin
  if tg_op = 'UPDATE' then
    if to_jsonb(old) = to_jsonb(new) then
      return new;
    end if;
    v_after := v_after || jsonb_build_object('details_changed',
      (to_jsonb(old) - array(select jsonb_object_keys(v_before)))
        is distinct from (to_jsonb(new) - array(select jsonb_object_keys(v_before))));
  end if;
  insert into {{schema}}.audit_events (actor_id, action, table_name, record_id, before, after)
  values ((select auth.uid()),
    case tg_op when 'INSERT' then 'create' when 'DELETE' then 'delete' else 'update' end,
    tg_table_name, coalesce(v_after ->> 'id', v_before ->> 'id'), v_before, v_after);
  return coalesce(new, old);
end;
$$;
revoke execute on function {{schema}}.audit_private_row() from public, anon, authenticated;

create trigger audit_row after insert or update or delete on {{schema}}.members
  for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert or update or delete on {{schema}}.children
  for each row execute function {{schema}}.audit_private_row();
create trigger audit_row after insert or update or delete on {{schema}}.excuses
  for each row execute function {{schema}}.audit_private_row();

select {{schema}}.enable_audit('{{schema}}.plan');
select {{schema}}.enable_audit('{{schema}}.branches');
select {{schema}}.enable_audit('{{schema}}.staff_branches');
select {{schema}}.enable_audit('{{schema}}.departments');
select {{schema}}.enable_audit('{{schema}}.department_members');
select {{schema}}.enable_audit('{{schema}}.department_heads');

-- Every church starts with one branch. The app shows branches only from the second one on.
insert into {{schema}}.branches (name, is_main) values ('Main church', true);
insert into {{schema}}.plan default values;
