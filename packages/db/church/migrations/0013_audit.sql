-- Corex Church, after the security audit (docs/audits/church.md).

-- The shared tables this product does not use, or uses only through its own functions. A
-- head pastor could otherwise add a "receipt" to an expense in the treasurer's name.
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

-- One gift, one waiting correction: the second would take the same difference away again.
-- `ask_correction` holds the gift, so two people asking at once wait for each other.
create function {{schema}}.corrections_one_waiting()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.corrections
    where gift_id = new.gift_id and status = 'waiting' and id <> new.id) then
    raise exception 'A correction of this gift is waiting already. Take it back first.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger corrections_one_waiting before insert on {{schema}}.corrections
  for each row when (new.gift_id is not null) execute function {{schema}}.corrections_one_waiting();

-- Counting again and again would find out the other person's count line by line (CHU-08).
create function {{schema}}.offering_counts_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from {{schema}}.offering_counts
    where day_id = new.day_id and counted_by = new.counted_by) >= 30 then
    raise exception 'You counted this offering 30 times. Let somebody else count it.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger offering_counts_limit before insert on {{schema}}.offering_counts
  for each row execute function {{schema}}.offering_counts_limit();

-- Forgetting somebody forgets their phone number too, wherever it was written. Only a number
-- that asked for no messages stays on that list, so nobody writes to it by mistake.
create function {{schema}}.forget_phone(p_phone text, p_name text)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_phone is null then
    return;
  end if;
  with gone as (
    update {{schema}}.guests
    set name = 'Removed guest', phone = null, invited_by = null, invited_by_member = null
    where phone = p_phone and lower(trim(name)) = lower(trim(p_name))
    returning id)
  delete from {{schema}}.messages where guest_id in (select id from gone);
  delete from {{schema}}.contacts
  where phone = p_phone and lower(trim(name)) = lower(trim(p_name)) and stage <> 'joined';
  delete from {{schema}}.message_phones
  where phone = p_phone and stopped_at is null
    and not exists (select 1 from {{schema}}.members where phone = p_phone)
    and not exists (select 1 from {{schema}}.guests where phone = p_phone)
    and not exists (select 1 from {{schema}}.contacts where phone = p_phone);
end;
$$;

create function {{schema}}.members_forgotten()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.forget_phone(old.phone, old.first_name || ' ' || old.last_name);
  return null;
end;
$$;
create trigger members_forgotten after update of erased_at on {{schema}}.members
  for each row when (old.erased_at is null and new.erased_at is not null)
  execute function {{schema}}.members_forgotten();

create or replace function {{schema}}.erase_contact(p_contact uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact {{schema}}.contacts;
begin
  perform {{schema}}.require_role(array['admin', 'pastor', 'secretary']);
  v_contact := {{schema}}.require_contact(p_contact);
  if v_contact.stage = 'joined' then
    raise exception 'This person is a member now. Remove them there.' using errcode = 'P0001';
  end if;
  delete from {{schema}}.messages where guest_id = v_contact.guest_id;
  update {{schema}}.guests
  set name = 'Removed guest', phone = null, invited_by = null, invited_by_member = null
  where id = v_contact.guest_id;
  delete from {{schema}}.contacts where id = p_contact;
  perform {{schema}}.forget_phone(v_contact.phone, v_contact.name);
end;
$$;

-- A closed branch is empty and has no open money (0011): nothing new may start there, or it
-- would be missing from every list that shows the open branches.
create function {{schema}}.open_branch_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Waits for somebody who is closing the branch at this moment.
  perform 1 from {{schema}}.branches where id = new.branch_id and active for share;
  if not found then
    raise exception 'This branch is closed. Open it again first.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger open_branch_only before insert on {{schema}}.giving_days
  for each row execute function {{schema}}.open_branch_only();
create trigger open_branch_only before insert on {{schema}}.expenses
  for each row execute function {{schema}}.open_branch_only();
create trigger open_branch_only before insert on {{schema}}.campaigns
  for each row execute function {{schema}}.open_branch_only();
-- Not for cash: a day that was closed can still be corrected.
create trigger open_branch_only before insert on {{schema}}.gifts
  for each row when (new.day_id is null) execute function {{schema}}.open_branch_only();
create trigger open_branch_only before insert or update of status, branch_id on {{schema}}.members
  for each row when (new.status = 'active' and new.erased_at is null)
  execute function {{schema}}.open_branch_only();

revoke execute on function {{schema}}.corrections_one_waiting(), {{schema}}.offering_counts_limit(),
  {{schema}}.forget_phone(text, text), {{schema}}.members_forgotten(),
  {{schema}}.open_branch_only()
  from public, anon, authenticated, service_role;
