-- Published grades keep the average families saw: a marking period keeps its weight and
-- its semester once a grade in it is published (docs/decisions.md, M-8). Reopening the
-- grades first, which needs a reason, makes the change possible again. Scripts without a
-- signed-in user are not held up, like the other School rules.
create function {{schema}}.marking_periods_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and exists (
    select 1 from {{schema}}.period_scores ps
    where ps.marking_period_id = old.id and ps.status = 'locked'
  ) then
    raise exception 'Grades of this marking period are published, so its weight cannot change'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke execute on function {{schema}}.marking_periods_guard() from authenticated;

create trigger marking_periods_guard before update of weight, term_id on {{schema}}.marking_periods
  for each row
  when (old.weight is distinct from new.weight or old.term_id is distinct from new.term_id)
  execute function {{schema}}.marking_periods_guard();
