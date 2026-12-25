-- Corex Hotel, after the security audit (docs/audits/hotel.md).

-- The shared tables this product does not use. An Owner could otherwise write invoices and
-- receipts beside the bills of the house, which no page and no closed day would show.
do $$
declare
  t text;
  f record;
begin
  foreach t in array array['files', 'announcements', 'invoices', 'invoice_lines', 'payments',
    'receipts', 'invoice_balances']
  loop
    execute format('revoke all on {{schema}}.%I from authenticated', t);
  end loop;
  for f in
    select p.oid::regprocedure as fn from pg_proc p
    where p.pronamespace = '{{schema}}'::regnamespace and p.proname = any (array[
      'billing_roles', 'can_bill', 'issue_invoice', 'record_payment', 'void_payment', 'void_invoice'])
  loop
    execute format('revoke execute on function %s from authenticated', f.fn);
  end loop;
end;
$$;
