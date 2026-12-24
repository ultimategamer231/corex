-- Hospital & Clinic demo: a visitor cannot switch a feature off for everybody else who is
-- trying the demo. Other products have no such table.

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
        when 'features' then 'features'
        else 'users or roles'
      end
      using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

do $$
begin
  if to_regclass('{{schema}}.features') is not null then
    create trigger demo_locked before insert or update or delete on {{schema}}.features
      for each row execute function {{schema}}.demo_locked();
  end if;
end;
$$;
