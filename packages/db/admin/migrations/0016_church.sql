-- Church Management (docs/church.md): contracts for it, its name on invoices, and visits
-- to its public demo.
alter table {{schema}}.contracts
  drop constraint contracts_product_check,
  add constraint contracts_product_check check (
    product in ('school_college', 'school_highschool', 'clinic', 'finance', 'loyalty', 'church', 'custom'));

alter table {{schema}}.demo_visits
  drop constraint demo_visits_demo_check,
  add constraint demo_visits_demo_check check (
    demo in ('college', 'highschool', 'clinic', 'finance', 'loyalty', 'church'));

create or replace function {{schema}}.product_label(p_product text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_product
    when 'school_college' then 'School: College'
    when 'school_highschool' then 'School: High School'
    when 'clinic' then 'Clinic Management'
    when 'finance' then 'Financial Management'
    when 'loyalty' then 'Customer Loyalty'
    when 'church' then 'Church Management'
    when 'custom' then 'Built on request'
    else coalesce(p_product, '')
  end;
$$;
