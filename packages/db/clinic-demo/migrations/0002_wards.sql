-- The Hospital & Clinic demo only: visitors give beds and move patients, but the wards, their
-- beds and what a night costs stay as they are for the next visitor.
create function {{schema}}.demo_keep_wards()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'You cannot change the wards in the demo.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger demo_keep_wards before insert or update on {{schema}}.wards
  for each row execute function {{schema}}.demo_keep_wards();
create trigger demo_keep_wards_insert before insert on {{schema}}.beds
  for each row execute function {{schema}}.demo_keep_wards();
-- Cleaning is part of the work, so only the bed itself is kept.
create trigger demo_keep_wards_update before update on {{schema}}.beds
  for each row when ((new.ward_id, new.name, new.active)
                     is distinct from (old.ward_id, old.name, old.active))
  execute function {{schema}}.demo_keep_wards();

select {{schema}}.demo_prepare();
