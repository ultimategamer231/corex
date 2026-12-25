-- Hotel & Guesthouse Management (docs/hotel-plan.md): contracts for it, its name on invoices,
-- visits to its public demo, and the demo beside a file of the Business Hub.
alter table {{schema}}.contracts
  drop constraint contracts_product_check,
  add constraint contracts_product_check check (
    product in ('school_college', 'school_highschool', 'clinic', 'finance', 'loyalty', 'church', 'hotel',
      'custom'));

alter table {{schema}}.demo_visits
  drop constraint demo_visits_demo_check,
  add constraint demo_visits_demo_check check (
    demo in ('college', 'highschool', 'clinic', 'finance', 'loyalty', 'church', 'hotel'));

create or replace function {{schema}}.product_label(p_product text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_product
    when 'school_college' then 'School: College'
    when 'school_highschool' then 'School: High School'
    when 'clinic' then 'Hospital & Clinic Management'
    when 'finance' then 'Financial Management'
    when 'loyalty' then 'Customer Loyalty'
    when 'church' then 'Church Management'
    when 'hotel' then 'Hotel & Guesthouse Management'
    when 'custom' then 'Built on request'
    else coalesce(p_product, '')
  end;
$$;

alter table {{schema}}.hub_tools
  drop constraint hub_tools_demo_check,
  add constraint hub_tools_demo_check check (demo in ('demo-college', 'demo-school', 'demo-clinic',
    'demo-finance', 'demo-loyalty', 'demo-church', 'demo-hotel'));
