-- Hospital & Clinic demo: a visitor cannot choose another consultation fee for everybody who
-- is trying the demo. Other products have no such table.

do $$
begin
  if to_regclass('{{schema}}.clinic_rules') is not null then
    create trigger demo_locked before insert or update or delete on {{schema}}.clinic_rules
      for each row execute function {{schema}}.demo_locked();
  end if;
end;
$$;

create or replace function {{schema}}.demo_locked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    raise exception 'You cannot change % in the demo.',
      case tg_table_name
        when 'settings' then 'settings'
        when 'clinic_rules' then 'settings'
        when 'features' then 'features'
        else 'users or roles'
      end
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
