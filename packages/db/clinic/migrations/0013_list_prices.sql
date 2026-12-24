-- Security audit (docs/clinic-plan.md, H13). CLN-32: prices come from the price list and only the
-- Admin gives a discount. The app always did this; now the database does too, so a cashier who
-- writes to the API without the app cannot put a service on a bill for less.

create function {{schema}}.invoice_lines_direct_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_price bigint;
begin
  -- Bills made from charges, products and plans are written by functions with their own prices.
  if current_user <> 'authenticated' then
    return new;
  end if;
  select s.price_minor into v_price
  from {{schema}}.services s
  join {{schema}}.invoices i on i.id = new.invoice_id and i.currency = s.currency
  where s.active and s.name || ' (' || s.code || ')' = new.description;
  if not found then
    raise exception 'Choose a service from the price list' using errcode = '23514';
  end if;
  if new.quantity <> trunc(new.quantity) or new.quantity not between 1 and 999 then
    raise exception 'Enter a whole number from 1 to 999' using errcode = '23514';
  end if;
  new.unit_amount_minor := v_price;
  return new;
end;
$$;

-- Runs before invoice_lines_guard, which works out the amount.
create trigger invoice_lines_direct_guard
  before insert on {{schema}}.invoice_lines
  for each row execute function {{schema}}.invoice_lines_direct_guard();

-- A line is added or taken off, never changed.
drop policy invoice_lines_billing_update on {{schema}}.invoice_lines;
revoke update on {{schema}}.invoice_lines from authenticated;

-- A bill gets its date when it is made final, and keeps the name of who started it. Written
-- directly, an old date would hide a bill from today's report.
create function {{schema}}.invoices_direct_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' then
    new.issue_date := null;
    new.created_by := case when tg_op = 'INSERT' then (select auth.uid()) else old.created_by end;
  end if;
  return new;
end;
$$;

create trigger invoices_direct_guard
  before insert or update on {{schema}}.invoices
  for each row execute function {{schema}}.invoices_direct_guard();
