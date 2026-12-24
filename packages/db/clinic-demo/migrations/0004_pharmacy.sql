-- The Hospital & Clinic demo only: visitors give medicines out, take deliveries in, count and add
-- their own medicines. The names and prices of the sample medicines stay for the next visitor;
-- only a price that nobody has set yet may be set.
create function {{schema}}.demo_keep_medicines()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.is_seed and (select auth.uid()) is not null then
    raise exception 'You cannot change sample records in the demo. Add your own record to try this.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

select {{schema}}.demo_prepare();

create trigger demo_keep_medicines before update on {{schema}}.medicines
  for each row when ((new.name, new.form, new.low_at, new.active)
                       is distinct from (old.name, old.form, old.low_at, old.active)
                     or (old.price_minor is not null
                         and (new.price_minor, new.currency)
                           is distinct from (old.price_minor, old.currency)))
  execute function {{schema}}.demo_keep_medicines();
