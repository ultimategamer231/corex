-- Found by the audit of release 1 (docs/audits/finance.md).

-- Staff see the names of the cash boxes and banks, to choose one, but never what is in them. What was
-- in an account on its first day is in the books; this column stood open to everybody who signs in.
-- A column added to this table later needs its own grant.
revoke select on {{schema}}.accounts from authenticated;
grant select (id, name, type, currency, opened_on, active, created_at, holder_id, holder_name)
  on {{schema}}.accounts to authenticated;

-- An Admin adds and stops people, but not an Owner. Otherwise an Admin could make themselves an Owner,
-- and then change where customers pay or switch off the rules that need a second person.
create function {{schema}}.guard_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null
    and ((tg_op <> 'INSERT' and old.role = 'owner') or (tg_op <> 'DELETE' and new.role = 'owner'))
    and not {{schema}}.has_role(array['owner']) then
    raise exception 'Only the Owner can add or stop an Owner.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke execute on function {{schema}}.guard_owner() from public, anon, authenticated;
create trigger memberships_guard_owner before insert or update or delete on {{schema}}.memberships
  for each row execute function {{schema}}.guard_owner();

-- The latest rate of each currency in use against the main one. A form asks again when a typed rate
-- is far from it.
create function {{schema}}.latest_rates()
returns table (currency text, rate numeric, divides boolean, date date)
language sql stable security definer set search_path = '' as $$
  select c.code, r.rate, r.from_currency = {{schema}}.main_currency(), r.date
  from {{schema}}.currencies c
  cross join lateral (
    select x.rate, x.from_currency, x.date from {{schema}}.exchange_rates x
    where (x.from_currency = c.code and x.to_currency = {{schema}}.main_currency())
      or (x.from_currency = {{schema}}.main_currency() and x.to_currency = c.code)
    order by x.date desc, x.created_at desc, x.id limit 1
  ) r
  where c.used and c.code <> {{schema}}.main_currency() and (select {{schema}}.is_member());
$$;
grant execute on function {{schema}}.latest_rates() to authenticated, service_role;
