-- The Clinic product is now Hospital & Clinic Management (docs/clinic-plan.md, M-22). Invoices
-- that are already sent keep the words they were sent with.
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
    when 'custom' then 'Built on request'
    else coalesce(p_product, '')
  end;
$$;
