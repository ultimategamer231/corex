-- Student photos (SPEC.md 7.5). The picture lives in the school's private bucket and its
-- file record belongs to the student. One call swaps the photo, so the old record never
-- stays behind; the caller then deletes the old picture itself.

-- The people who may look up any student see the photo. Teachers, families and other
-- schools do not. The Admin already reads every file record (core).
create policy files_student_photo_read on {{schema}}.files
  for select to authenticated
  using (owner_table = 'students' and (select {{schema}}.is_school_office()));

-- Sets the photo, or removes it when no path is given. Returns the path of the picture it
-- replaced. The path must be this student's own folder, so a record can never point at
-- another file of the school.
create function {{schema}}.set_student_photo(
  p_student_id uuid,
  p_path text default null,
  p_size_bytes bigint default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
  v_old_path text;
  v_new uuid;
begin
  if not {{schema}}.is_registrar() then
    raise exception 'Only the Registrar and administrators change student photos' using errcode = '42501';
  end if;
  select photo_file_id into v_old from {{schema}}.students where id = p_student_id for update;
  if not found then
    raise exception 'Student not found' using errcode = '23503';
  end if;
  if p_path is not null then
    if p_path !~ ('^students/' || p_student_id::text || '/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$') then
      raise exception 'The photo is not in this student''s folder' using errcode = '23514';
    end if;
    insert into {{schema}}.files (bucket_path, owner_table, owner_id, mime_type, size_bytes)
    values (p_path, 'students', p_student_id, 'image/jpeg', coalesce(p_size_bytes, 0))
    returning id into v_new;
  end if;
  update {{schema}}.students set photo_file_id = v_new
  where id = p_student_id and photo_file_id is distinct from v_new;
  delete from {{schema}}.files
  where id = v_old and owner_table = 'students' and owner_id = p_student_id
  returning bucket_path into v_old_path;
  return v_old_path;
end;
$$;

revoke execute on function {{schema}}.set_student_photo(uuid, text, bigint) from public, anon;
grant execute on function {{schema}}.set_student_photo(uuid, text, bigint) to authenticated, service_role;
