-- Corex Finance, stock and purchase orders (docs/finance-plan.md, block F18): items that are counted, what they
-- cost on average, deliveries with and without a bill, counting, goods used or lost, and purchase orders.
-- FIN-54, FIN-105 to FIN-108.

-- Accounts --------------------------------------------------------------------------------------------------

-- Three accounts more for every kind of business. "Stock" (1300) stays for who writes it down by hand and for the
-- day totals of a shop; "Goods in stock" is only written by the functions below, so it is always the stock list.
alter function {{schema}}.chart_template(text) rename to chart_template_before;
create function {{schema}}.chart_template(p_kind text)
returns table (code text, name text, type text, section text, cash_flow text, key text, everyday boolean)
language sql immutable set search_path = '' as $$
  select * from {{schema}}.chart_template_before(p_kind)
  union all
  values ('1310', 'Goods in stock', 'asset', 'stock', 'daily', 'items_in_stock', false),
    ('2160', 'Goods that came without a bill', 'liability', 'we_owe', 'daily', 'goods_received', false),
    ('5090', 'Goods lost or found when counting', 'cost', 'goods', 'daily', 'stock_differences', false);
$$;
-- For books that have started already. A code that is taken gets the next free one.
insert into {{schema}}.chart_accounts (code, name, type, section, cash_flow, key, everyday)
select (select n::text from generate_series(t.code::int, t.code::int + 400) n
    where not exists (select 1 from {{schema}}.chart_accounts c where c.code = n::text) order by n limit 1),
  t.name, t.type, t.section, t.cash_flow, t.key, t.everyday
from {{schema}}.chart_template('shop') t
where t.key in ('items_in_stock', 'goods_received', 'stock_differences')
  and exists (select 1 from {{schema}}.chart_accounts c where c.key = 'suppliers')
  and not exists (select 1 from {{schema}}.chart_accounts c where c.key = t.key);

create or replace function {{schema}}.written_by_hand(c {{schema}}.chart_accounts)
returns boolean language sql stable security definer set search_path = '' as $$
  select c.active and c.section <> 'money' and not exists (select 1 from {{schema}}.accounts a where a.id = c.id)
    and coalesce(c.key, '') not in ('customers', 'suppliers', 'staff_money', 'supplier_deposits', 'customer_credit', 'tax_paid',
      'tax_paid_waiting', 'tax_refund', 'tax_collected', 'tax_collected_waiting', 'tax_due', 'items_in_stock', 'goods_received');
$$;

create or replace function {{schema}}.feature_list()
returns table (id text, package text, needs text)
language sql immutable set search_path = '' as $$
  values ('payroll', 'business', null), ('paying', 'business', null), ('approvals', 'business', null), ('kept_tax', 'business', null),
    ('budgets', 'business', null), ('forecast', 'business', null), ('spreading', 'business', null),
    ('projects', 'business', null), ('branches', 'business', null), ('hours', 'business', null),
    ('stock', 'business', null);
$$;
select {{schema}}.fill_features();

-- Who may ---------------------------------------------------------------------------------------------------

-- Counting, taking in deliveries, and writing down what broke. They never see what goods cost.
alter table {{schema}}.staff_rights add column stock boolean not null default false;

create function {{schema}}.may_keep_stock()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.is_finance_manager() or ({{schema}}.has_role(array['staff']) and exists (
    select 1 from {{schema}}.staff_rights r where r.user_id = (select auth.uid()) and r.stock));
$$;
create function {{schema}}.require_stock()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.may_keep_stock() then
    raise exception 'You cannot do this with stock.' using errcode = '42501';
  end if;
end;
$$;

create or replace function {{schema}}.set_staff_right(p_user_id uuid, p_right text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner']);
  if not exists (select 1 from {{schema}}.memberships m where m.user_id = p_user_id and m.role = 'staff') then
    raise exception 'Choose somebody of the staff' using errcode = '23514';
  end if;
  if p_right not in ('sell', 'buy', 'stock') or p_right is null or p_on is null then
    raise exception 'Choose what this person may do' using errcode = '23514';
  end if;
  insert into {{schema}}.staff_rights as r (user_id, sell, buy, stock)
  values (p_user_id, p_right = 'sell' and p_on, p_right = 'buy' and p_on, p_right = 'stock' and p_on)
  on conflict (user_id) do update set
    sell = case when p_right = 'sell' then p_on else r.sell end,
    buy = case when p_right = 'buy' then p_on else r.buy end,
    stock = case when p_right = 'stock' then p_on else r.stock end;
end;
$$;

-- Items that are counted ------------------------------------------------------------------------------------

alter table {{schema}}.items
  add column tracked boolean not null default false,
  -- Bag, piece, litre: only a word.
  add column unit text check (length(trim(unit)) between 1 and 20),
  -- At this number or below it is time to order.
  add column low_at numeric(14, 4) check (low_at >= 0);

-- What is there now, one line for each item. Whoever changes the stock of an item holds its line.
create table {{schema}}.stock_now (
  item_id uuid primary key references {{schema}}.items (id),
  quantity numeric(16, 4) not null default 0,
  value_minor bigint not null default 0,
  unit_cost numeric not null default 0
);

-- Everything that came, went or was counted, in the order it happened. A later delivery with an earlier day takes
-- its place in that order, and what was sold after it gets its real cost.
create table {{schema}}.stock_moves (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references {{schema}}.items (id),
  moved_on date not null,
  at timestamptz not null,
  seq bigint generated always as identity,
  kind text not null check (kind in ('start', 'bill', 'delivery', 'supplier_return', 'sale', 'return', 'count', 'change', 'undo')),
  -- What came is positive. For a count it is the difference, worked out again when something earlier arrives.
  quantity numeric(16, 4) not null,
  counted numeric(16, 4) check (counted >= 0),
  -- A paper says what it is worth. Otherwise the average does, or the move it takes back.
  priced boolean not null default false,
  origin_id uuid references {{schema}}.stock_moves (id),
  source_kind text not null,
  source_id uuid not null,
  line_id uuid,
  -- What stands after it.
  value_minor bigint not null default 0,
  after_quantity numeric(16, 4) not null default 0,
  after_value bigint not null default 0,
  unit_cost numeric not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((kind = 'count') = (counted is not null)),
  check (kind not in ('return', 'undo', 'supplier_return') or origin_id is not null)
);
create index stock_moves_order_idx on {{schema}}.stock_moves (item_id, moved_on, at, seq);
create index stock_moves_source_idx on {{schema}}.stock_moves (source_id);
create index stock_moves_line_idx on {{schema}}.stock_moves (line_id) where line_id is not null;
create index stock_moves_origin_idx on {{schema}}.stock_moves (origin_id) where origin_id is not null;

-- What the ledger says about each move. Added up to any day it is the balance of "Goods in stock" on that day.
create table {{schema}}.stock_values (
  id bigint generated always as identity primary key,
  move_id uuid not null references {{schema}}.stock_moves (id),
  item_id uuid not null references {{schema}}.items (id),
  entry_id uuid not null references {{schema}}.journal_entries (id),
  entry_date date not null,
  amount bigint not null check (amount <> 0),
  -- From a paper: a bill, a delivery, credit of a supplier, or what was there at the start.
  given boolean not null default false
);
create index stock_values_move_idx on {{schema}}.stock_values (move_id);
create index stock_values_entry_idx on {{schema}}.stock_values (entry_id);
create index stock_values_day_idx on {{schema}}.stock_values (item_id, entry_date);
create trigger stock_values_fixed before update or delete on {{schema}}.stock_values
  for each row execute function {{schema}}.never_change();
create trigger stock_moves_kept before delete on {{schema}}.stock_moves
  for each row execute function {{schema}}.never_delete();

-- FIN-54: nothing reaches "Goods in stock" without a line in the list of stock, whoever writes it.
create function {{schema}}.stock_is_ledger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.chart_accounts c where c.id = new.account_id and c.key = 'items_in_stock')
    and (select sum(l.base_debit_minor - l.base_credit_minor) from {{schema}}.journal_lines l
      where l.entry_id = new.entry_id and l.account_id = new.account_id)
      is distinct from coalesce((select sum(v.amount) from {{schema}}.stock_values v where v.entry_id = new.entry_id), 0) then
    raise exception 'Goods in stock are changed with bills, invoices, deliveries and counts.' using errcode = '23514', detail = 'stock';
  end if;
  return null;
end;
$$;
create constraint trigger stock_is_ledger after insert on {{schema}}.journal_lines
  deferrable initially deferred for each row execute function {{schema}}.stock_is_ledger();

-- Internal: holds the items, always in the same order and before any number is taken. The open months from that day
-- come first, because what is sold later may get another cost.
create function {{schema}}.hold_stock(p_items uuid[], p_from date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m date;
begin
  for m in select d::date from generate_series(date_trunc('month', p_from), date_trunc('month', {{schema}}.business_today()), interval '1 month') d loop
    if {{schema}}.month_is_open(m) then
      perform {{schema}}.hold_month(m);
    end if;
  end loop;
  insert into {{schema}}.stock_now (item_id) select distinct x from unnest(p_items) x order by 1 on conflict do nothing;
  perform 1 from {{schema}}.stock_now n where n.item_id = any (p_items) order by n.item_id for update;
end;
$$;

-- Internal: the name of the paper behind a move.
create function {{schema}}.stock_paper(p_kind text, p_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'sales_invoice' then (select 'Goods sold, invoice ' || {{schema}}.invoice_number(i) from {{schema}}.sales_invoices i where i.id = p_id)
    when 'credit_note' then (select 'Goods back, credit note ' || {{schema}}.full_number(n.prefix, n.number) from {{schema}}.credit_notes n where n.id = p_id)
    when 'bill' then (select 'Cost of goods, bill ' || {{schema}}.bill_name(b) from {{schema}}.bills b where b.id = p_id)
    when 'supplier_note' then 'Cost of goods, credit of a supplier'
    when 'delivery' then 'Cost of goods, delivery'
    when 'stock_count' then 'Stock count'
    when 'stock_costs' then 'Cost of goods, worked out again'
    else 'Goods in stock' end;
$$;

-- Internal: works out what every move from a day on is worth, in the order things happened, and books what changed
-- (FIN-54). `p_items` are held already. Goods leave at the average of that moment. Goods that were sold before they came
-- take the cost of the ones that arrive. What belongs to a closed month is booked today. Each paper gets its own entry.
-- A purchase that is written down very late can change thousands of sales: then there is one entry for each day.
create function {{schema}}.work_out_stock(p_items uuid[], p_from date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_today date := {{schema}}.business_today();
  v_sold uuid := {{schema}}.account_for('goods_sold');
  v_lost uuid := {{schema}}.account_for('stock_differences');
  v_item uuid;
  m record;
  o record;
  h numeric;
  v bigint;
  c numeric;
  h2 numeric;
  v2 bigint;
  q numeric;
  v_changes jsonb[] := '{}';
  v_run uuid := gen_random_uuid();
  d record;
  v_entry uuid;
begin
  for v_item in select distinct x from unnest(p_items) x order by 1 loop
    select x.after_quantity, x.after_value, x.unit_cost into h, v, c from {{schema}}.stock_moves x
    where x.item_id = v_item and x.moved_on < p_from order by x.moved_on desc, x.at desc, x.seq desc limit 1;
    h := coalesce(h, 0);
    v := coalesce(v, 0);
    c := coalesce(c, 0);
    for m in
      select x.*, coalesce(b.booked, 0)::bigint as booked, coalesce(b.given, 0)::bigint as given
      from {{schema}}.stock_moves x
      left join lateral (select sum(y.amount) as booked, sum(y.amount) filter (where y.given) as given
        from {{schema}}.stock_values y where y.move_id = x.id) b on true
      where x.item_id = v_item and x.moved_on >= p_from order by x.moved_on, x.at, x.seq
    loop
      q := case when m.kind = 'count' then m.counted - h else m.quantity end;
      h2 := h + q;
      if m.priced then
        if h < 0 and q > 0 then
          c := m.given / q;
          v2 := round(h2 * c);
        elsif h2 <= 0 then
          v2 := round(h2 * c);
        else
          v2 := greatest(v + m.given, 0);
        end if;
      elsif h2 = 0 then
        v2 := 0;
      elsif q = 0 then
        v2 := v;
      elsif h2 < 0 then
        v2 := round(h2 * c);
      elsif m.origin_id is not null then
        select x.value_minor, x.quantity into o from {{schema}}.stock_moves x where x.id = m.origin_id;
        v2 := greatest(v + case when o.quantity = 0 then 0 else round(o.value_minor * q / o.quantity) end, 0);
      elsif h > 0 and q < 0 then
        v2 := v + round(v * q / h);
      else
        v2 := round(h2 * c);
      end if;
      if h2 > 0 then
        c := v2 / h2;
      end if;
      if (m.quantity, m.value_minor, m.after_quantity, m.after_value, m.unit_cost) is distinct from (q, v2 - v, h2, v2, c) then
        update {{schema}}.stock_moves set quantity = q, value_minor = v2 - v, after_quantity = h2, after_value = v2, unit_cost = c where id = m.id;
      end if;
      if v2 - v <> m.booked then
        v_changes := v_changes || (
          select jsonb_build_object('date', case when {{schema}}.month_is_open(m.moved_on) then m.moved_on else v_today end,
            'kind', m.source_kind, 'id', m.source_id, 'move', m.id, 'item', v_item, 'amount', v2 - v - m.booked,
            -- Where the other side stands, and for which project and branch.
            'account', case when m.kind = 'count' then v_lost else coalesce(g.account_id, v_sold) end,
            'project', coalesce(l.project_id, g.project_id), 'branch', coalesce(l.branch_id, g.branch_id))
          from (select 1) one
          left join {{schema}}.sales_lines l on m.source_kind in ('sales_invoice', 'credit_note') and l.id = m.line_id
          left join {{schema}}.stock_changes g on m.source_kind = 'stock_change' and g.id = m.source_id and not m.priced);
      end if;
      h := h2;
      v := v2;
    end loop;
    update {{schema}}.stock_now set quantity = h, value_minor = v, unit_cost = c where item_id = v_item;
  end loop;

  if cardinality(v_changes) > 200 then
    v_changes := array(select x || jsonb_build_object('kind', 'stock_costs', 'id', v_run) from unnest(v_changes) x);
  end if;
  for d in
    select (x ->> 'date')::date as day, x ->> 'kind' as kind, (x ->> 'id')::uuid as id, jsonb_agg(x) as list
    from unnest(v_changes) x group by 1, 2, 3 order by 1, 2, 3
  loop
    v_entry := {{schema}}.book(d.day, d.kind, d.id, (
      select jsonb_agg(y.line order by y.part, y.line ->> 'account', y.line ->> 'project', y.line ->> 'branch', y.line ->> 'debit') from (
        select 1 as part, jsonb_build_object('key', 'items_in_stock', case when sum((x ->> 'amount')::bigint) > 0 then 'debit' else 'credit' end,
          abs(sum((x ->> 'amount')::bigint))) as line
        from jsonb_array_elements(d.list) x group by x ->> 'item', (x ->> 'amount')::bigint > 0
        union all
        select 2, jsonb_build_object('account', x ->> 'account', case when sum((x ->> 'amount')::bigint) > 0 then 'credit' else 'debit' end,
          abs(sum((x ->> 'amount')::bigint)), 'project', x ->> 'project', 'branch', x ->> 'branch')
        from jsonb_array_elements(d.list) x
        group by x ->> 'account', x ->> 'project', x ->> 'branch', (x ->> 'amount')::bigint > 0) y),
      {{schema}}.stock_paper(d.kind, d.id), 'normal', 'cost:' || (
        select count(*) + 1 from {{schema}}.journal_entries e where e.source_kind = d.kind and e.source_id = d.id and e.purpose like 'cost:%'));
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount)
    select (x ->> 'move')::uuid, (x ->> 'item')::uuid, v_entry, d.day, (x ->> 'amount')::bigint from jsonb_array_elements(d.list) x;
  end loop;
end;
$$;

-- Internal: takes back what a paper did to the stock, after its entry was taken back with `p_back`. What came or went
-- moves the other way; what only changed a value changes it back.
create function {{schema}}.take_stock_back(p_kind text, p_id uuid, p_day date, p_entry uuid default null, p_back uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m record;
  v_id uuid;
  v_items uuid[] := '{}';
  v_from date := p_day;
begin
  for m in select * from {{schema}}.stock_moves x where x.source_kind = p_kind and x.source_id = p_id and x.kind <> 'undo'
    and not exists (select 1 from {{schema}}.stock_moves u where u.origin_id = x.id and u.kind = 'undo') order by x.seq loop
    insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, priced, origin_id, source_kind, source_id, line_id)
    values (m.item_id, p_day, case when p_day = m.moved_on then m.at else {{schema}}.work_time() end, 'undo', -m.quantity, m.priced, m.id,
      p_kind, p_id, m.line_id) returning id into v_id;
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
    select v_id, m.item_id, p_back, p_day, -sum(v.amount), true from {{schema}}.stock_values v
    where v.move_id = m.id and v.entry_id = p_entry and v.given having sum(v.amount) <> 0;
    v_items := v_items || m.item_id;
  end loop;
  for m in
    select v.move_id, v.item_id, sum(v.amount) as amount, min(x.moved_on) as moved_on
    from {{schema}}.stock_values v join {{schema}}.stock_moves x on x.id = v.move_id
    where v.entry_id = p_entry and v.given and x.source_id <> p_id group by v.move_id, v.item_id having sum(v.amount) <> 0
  loop
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
    values (m.move_id, m.item_id, p_back, p_day, -m.amount, true);
    v_items := v_items || m.item_id;
    v_from := least(v_from, m.moved_on);
  end loop;
  if cardinality(v_items) > 0 then
    perform {{schema}}.work_out_stock(v_items, v_from);
  end if;
end;
$$;

-- Internal: holds what a paper touched, before it is taken back.
create function {{schema}}.hold_stock_of(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_items uuid[];
  v_from date;
begin
  select array_agg(distinct x.item_id), min(x.moved_on) into v_items, v_from from (
    select m.item_id, m.moved_on from {{schema}}.stock_moves m where m.source_id = p_id
    union all
    select m.item_id, m.moved_on from {{schema}}.journal_entries e join {{schema}}.stock_values v on v.entry_id = e.id and v.given
      join {{schema}}.stock_moves m on m.id = v.move_id where e.source_id = p_id) x;
  if v_items is not null then
    perform {{schema}}.hold_stock(v_items, v_from);
  end if;
end;
$$;
create function {{schema}}.entry_of(p_kind text, p_id uuid, p_purpose text)
returns {{schema}}.journal_entries language sql stable security definer set search_path = '' as $$
  select e.* from {{schema}}.journal_entries e where e.source_kind = p_kind and e.source_id = p_id and e.purpose = p_purpose;
$$;

-- Counting an item, or not any more. It starts with nothing there; a count or change_stock() says what is.
create function {{schema}}.set_item_stock(p_id uuid, p_tracked boolean, p_unit text default null, p_low numeric default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_was boolean;
begin
  perform {{schema}}.require_office();
  select i.tracked into v_was from {{schema}}.items i where i.id = p_id for update;
  if v_was is null then
    raise exception 'Item not found' using errcode = 'P0002';
  end if;
  if p_tracked and not v_was then
    perform {{schema}}.require_feature('stock');
  end if;
  if v_was and not coalesce(p_tracked, false) then
    perform 1 from {{schema}}.stock_now n where n.item_id = p_id for update;
    if exists (select 1 from {{schema}}.stock_now n where n.item_id = p_id and (n.quantity <> 0 or n.value_minor <> 0)) then
      raise exception 'There is still something in stock of this. Count it to zero first.' using errcode = '23514', detail = 'tracked';
    end if;
  end if;
  update {{schema}}.items i set tracked = x.tracked, unit = x.unit, low_at = x.low
  from (select coalesce(p_tracked, false) as tracked, nullif(trim(coalesce(p_unit, '')), '') as unit, case when p_tracked then p_low end as low) x
  where i.id = p_id and (i.tracked, i.unit, i.low_at) is distinct from (x.tracked, x.unit, x.low);
end;
$$;

-- Selling ---------------------------------------------------------------------------------------------------

alter function {{schema}}.book_sales_invoice(uuid, text) rename to book_sales_invoice_only;
create function {{schema}}.book_sales_invoice(p_id uuid, p_kind text default 'normal')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_items uuid[];
  v_day date;
  v_entry uuid;
begin
  select array_agg(distinct l.item_id), min(i.issue_date) into v_items, v_day
  from {{schema}}.sales_invoices i join {{schema}}.sales_lines l on l.invoice_id = i.id
  join {{schema}}.items x on x.id = l.item_id and x.tracked where i.id = p_id;
  if v_items is not null then
    perform {{schema}}.hold_stock(v_items, v_day);
  end if;
  v_entry := {{schema}}.book_sales_invoice_only(p_id, p_kind);
  if v_items is not null then
    insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, source_kind, source_id, line_id)
    select l.item_id, v_day, {{schema}}.work_time(), 'sale', -l.quantity, 'sales_invoice', p_id, l.id
    from {{schema}}.sales_lines l where l.invoice_id = p_id and l.item_id = any (v_items) order by l.line_no;
    perform {{schema}}.work_out_stock(v_items, v_day);
  end if;
  return v_entry;
end;
$$;

alter function {{schema}}.cancel_sales_invoice(uuid, text) rename to cancel_sales_invoice_only;
create function {{schema}}.cancel_sales_invoice(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
begin
  perform {{schema}}.require_office();
  select * into i from {{schema}}.sales_invoices where id = p_id;
  if i.issue_date is not null then
    perform {{schema}}.hold_month(case when {{schema}}.month_is_open(i.issue_date) then i.issue_date else {{schema}}.business_today() end);
    perform 1 from {{schema}}.sales_invoices where id = p_id for update;
    perform {{schema}}.hold_stock_of(p_id);
  end if;
  perform {{schema}}.cancel_sales_invoice_only(p_id, p_reason);
  perform {{schema}}.take_stock_back('sales_invoice', p_id,
    case when {{schema}}.month_is_open(i.issue_date) then i.issue_date else {{schema}}.business_today() end);
end;
$$;

-- As before, and `p_lines` may say for each line how many came back into stock: `goods`, also with an amount, and 0 when they
-- did not. Otherwise it is the quantity. What comes back is worth what it cost when it was sold.
alter function {{schema}}.credit_invoice(uuid, uuid, date, text, jsonb) rename to credit_invoice_only;
create function {{schema}}.credit_invoice(p_id uuid, p_invoice_id uuid, p_date date, p_reason text, p_lines jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_day date := coalesce(p_date, {{schema}}.business_today());
  v_items uuid[];
  v_number bigint;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_day);
  perform 1 from {{schema}}.sales_invoices where id = p_invoice_id for update;
  if not exists (select 1 from {{schema}}.credit_notes n where n.id = p_id) and jsonb_typeof(p_lines) = 'array' then
    select array_agg(distinct m.item_id) into v_items
    from jsonb_array_elements(p_lines) x join {{schema}}.stock_moves m on m.line_id = (x ->> 'line')::uuid and m.kind = 'sale'
    where m.source_id = p_invoice_id and coalesce(x ->> 'goods', x ->> 'quantity')::numeric > 0;
  end if;
  if v_items is not null then
    perform {{schema}}.hold_stock(v_items, v_day);
  end if;
  v_number := {{schema}}.credit_invoice_only(p_id, p_invoice_id, p_date, p_reason, p_lines);
  if v_items is not null then
    insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, origin_id, source_kind, source_id, line_id)
    select m.item_id, v_day, {{schema}}.work_time(), 'return', coalesce(x ->> 'goods', x ->> 'quantity')::numeric, m.id, 'credit_note', p_id, m.line_id
    from jsonb_array_elements(p_lines) x join {{schema}}.stock_moves m on m.line_id = (x ->> 'line')::uuid and m.kind = 'sale'
    where m.source_id = p_invoice_id and coalesce(x ->> 'goods', x ->> 'quantity')::numeric > 0 order by m.seq;
    if exists (select 1 from {{schema}}.stock_moves m where m.source_id = p_invoice_id and m.kind = 'sale' and -m.quantity < (
      select sum(r.quantity) from {{schema}}.stock_moves r where r.origin_id = m.id and r.kind = 'return'
        and not exists (select 1 from {{schema}}.stock_moves u where u.origin_id = r.id and u.kind = 'undo'))) then
      raise exception 'More came back than was sold.' using errcode = '23514', detail = 'quantity';
    end if;
    perform {{schema}}.work_out_stock(v_items, v_day);
  end if;
  return v_number;
end;
$$;

alter function {{schema}}.cancel_credit_note(uuid, text) rename to cancel_credit_note_only;
create function {{schema}}.cancel_credit_note(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.credit_notes;
begin
  perform {{schema}}.require_office();
  select * into k from {{schema}}.credit_notes where id = p_id;
  if k.id is not null then
    perform {{schema}}.hold_month(case when {{schema}}.month_is_open(k.issue_date) then k.issue_date else {{schema}}.business_today() end);
    perform 1 from {{schema}}.sales_invoices where id = k.invoice_id for update;
    perform {{schema}}.hold_stock_of(p_id);
  end if;
  perform {{schema}}.cancel_credit_note_only(p_id, p_reason);
  perform {{schema}}.take_stock_back('credit_note', p_id, ({{schema}}.entry_of('credit_note', p_id, 'reversal')).entry_date);
end;
$$;

-- Purchase orders -------------------------------------------------------------------------------------------

-- An order is never booked. It says what was asked for, at which price, and when it should come.
create table {{schema}}.purchase_orders (
  id uuid primary key,
  number bigint unique check (number > 0),
  contact_id uuid not null references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  status text not null default 'draft' check (status in ('draft', 'sent', 'done', 'cancelled')),
  order_date date,
  expected_on date,
  notes text check (length(notes) <= 2000),
  tax_included boolean not null default false,
  total_minor bigint not null default 0 check (total_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and total_minor),
  paper jsonb,
  -- Why it ended before everything came.
  end_reason text check (length(end_reason) <= 500),
  revision int not null default 1,
  request text not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'draft') = (number is null))
);
create index purchase_orders_state_idx on {{schema}}.purchase_orders (status, expected_on);
create index purchase_orders_contact_idx on {{schema}}.purchase_orders (contact_id, order_date);

create table {{schema}}.order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references {{schema}}.purchase_orders (id),
  line_no int not null check (line_no > 0),
  item_id uuid references {{schema}}.items (id),
  description text not null check (length(trim(description)) between 1 and 500),
  note text check (length(note) <= 1000),
  quantity numeric(14, 4) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 9007199254740991),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  tax_id uuid references {{schema}}.taxes (id),
  tax_name text,
  tax_percent numeric(7, 4),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and 9007199254740991),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  project_id uuid references {{schema}}.projects (id),
  branch_id uuid references {{schema}}.branches (id),
  unique (order_id, line_no)
);
create index order_lines_item_idx on {{schema}}.order_lines (item_id) where item_id is not null;

create function {{schema}}.order_name(o {{schema}}.purchase_orders)
returns text language sql immutable set search_path = '' as $$
  select {{schema}}.full_number('PO-', o.number);
$$;

create function {{schema}}.order_line_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.purchase_orders o
    where o.id = case when tg_op = 'DELETE' then old.order_id else new.order_id end and o.status <> 'draft') then
    raise exception 'An order that was sent does not change. Cancel it and write a new one.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger order_lines_fixed before insert or update or delete on {{schema}}.order_lines
  for each row execute function {{schema}}.order_line_fixed();

-- Internal: a category for the lines of items that are counted; nobody chooses it.
create function {{schema}}.stock_lines(p_lines jsonb)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p_lines) = 'array' then coalesce((
    select jsonb_agg(case when i.id is not null then x.l || jsonb_build_object('account', {{schema}}.account_for('items_in_stock')) else x.l end order by x.n)
    from jsonb_array_elements(p_lines) with ordinality x (l, n)
    left join {{schema}}.items i on i.id = (x.l ->> 'item')::uuid and i.tracked), '[]') else p_lines end;
$$;

-- "Goods in stock" is a category of a bill too: with an item, or for freight and customs that belong to the goods of
-- another bill. Which of them is right is checked when the bill is booked.
create or replace function {{schema}}.fits_line(p_account_id uuid, p_buying boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_account_id is null then not p_buying else exists (
    select 1 from {{schema}}.chart_accounts c where c.id = p_account_id and c.active and case
      when not p_buying then c.type = 'income'
      when c.key = 'items_in_stock' then true
      else (c.type = 'cost' or (c.type = 'asset' and c.section in ('stock', 'keep', 'other')
          and c.key is distinct from 'value_lost_so_far'))
        and (c.everyday or (select auth.uid()) is null or {{schema}}.is_finance_manager()) end) end;
$$;

-- `p`: {contact, currency, date, expected, notes, tax_included, lines, revision}. Lines as in a bill.
create function {{schema}}.save_order(p_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  o {{schema}}.purchase_orders;
  v_day date := coalesce((p ->> 'date')::date, {{schema}}.business_today());
  v_request text := md5((p - 'revision')::text);
  v_included boolean := coalesce((p ->> 'tax_included')::boolean, false);
begin
  perform {{schema}}.require_buying();
  perform {{schema}}.require_feature('stock');
  select * into o from {{schema}}.purchase_orders where id = p_id for update;
  if o.id is not null then
    if o.status <> 'draft' then
      if o.request = v_request then
        return p_id;
      end if;
      raise exception 'An order that was sent does not change. Cancel it and write a new one.' using errcode = '23514';
    end if;
    if (p ->> 'revision')::int is distinct from o.revision then
      if o.request = v_request then
        return p_id;
      end if;
      raise exception 'Somebody changed this draft in the meantime.' using errcode = '23514', detail = 'changed';
    end if;
  end if;
  if not exists (select 1 from {{schema}}.counterparties c where c.id = (p ->> 'contact')::uuid and c.type in ('vendor', 'both')) then
    raise exception 'Choose a supplier' using errcode = '23514', detail = 'contact';
  end if;
  if (p ->> 'expected')::date < v_day then
    raise exception 'The goods cannot come before the order.' using errcode = '23514', detail = 'expected';
  end if;
  insert into {{schema}}.purchase_orders as x (id, contact_id, currency, order_date, expected_on, notes, tax_included, request)
  values (p_id, (p ->> 'contact')::uuid, p ->> 'currency', v_day, (p ->> 'expected')::date, nullif(trim(coalesce(p ->> 'notes', '')), ''), v_included, v_request)
  on conflict (id) do update set contact_id = excluded.contact_id, currency = excluded.currency, order_date = excluded.order_date,
    expected_on = excluded.expected_on, notes = excluded.notes, tax_included = excluded.tax_included, request = excluded.request,
    revision = x.revision + 1;
  delete from {{schema}}.order_lines where order_id = p_id;
  insert into {{schema}}.order_lines (order_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id,
    tax_name, tax_percent, amount_minor, tax_minor, account_id, project_id, branch_id)
  select p_id, x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id, x.tax_name,
    x.tax_percent, x.amount_minor, x.tax_minor, x.account_id, (y.l ->> 'project')::uuid, (y.l ->> 'branch')::uuid
  from {{schema}}.price_lines({{schema}}.stock_lines(p -> 'lines'), v_day, v_included, true) x
  join jsonb_array_elements(p -> 'lines') with ordinality y (l, n) on y.n = x.line_no;
  update {{schema}}.purchase_orders set
    total_minor = {{schema}}.check_minor(coalesce((select sum(l.amount_minor + l.tax_minor) from {{schema}}.order_lines l where l.order_id = p_id), 0)),
    tax_minor = coalesce((select sum(l.tax_minor) from {{schema}}.order_lines l where l.order_id = p_id), 0)
  where id = p_id;
  return p_id;
end;
$$;

-- Gives the order its number. Twice is once.
create function {{schema}}.send_order(p_id uuid)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  o {{schema}}.purchase_orders;
begin
  perform {{schema}}.require_buying();
  perform {{schema}}.require_feature('stock');
  select * into o from {{schema}}.purchase_orders where id = p_id for update;
  if o.id is null then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if o.status <> 'draft' then
    return o.number;
  end if;
  if not exists (select 1 from {{schema}}.order_lines l where l.order_id = p_id) then
    raise exception 'An order needs at least one line' using errcode = '23514';
  end if;
  update {{schema}}.purchase_orders set number = {{schema}}.next_number('purchase_order'), status = 'sent',
    paper = {{schema}}.paper_of(o.contact_id) where id = p_id returning number into o.number;
  return o.number;
end;
$$;

create function {{schema}}.delete_order_draft(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_buying();
  perform 1 from {{schema}}.purchase_orders where id = p_id and status = 'draft' for update;
  if not found then
    raise exception 'Only a draft can be deleted.' using errcode = '23514';
  end if;
  delete from {{schema}}.order_lines where order_id = p_id;
  delete from {{schema}}.purchase_orders where id = p_id;
end;
$$;

-- Ends an order: nothing came, so it is cancelled; or something came and the rest will not.
create function {{schema}}.end_order(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  o {{schema}}.purchase_orders;
begin
  perform {{schema}}.require_buying();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  select * into o from {{schema}}.purchase_orders where id = p_id for update;
  if o.id is null or o.status <> 'sent' then
    raise exception 'Only an order that is open can be ended.' using errcode = '23514';
  end if;
  update {{schema}}.purchase_orders set end_reason = left(trim(p_reason), 500), status = case when exists (
    select 1 from {{schema}}.deliveries d where d.order_id = p_id and d.status = 'booked') then 'done' else 'cancelled' end where id = p_id;
end;
$$;

-- Deliveries ------------------------------------------------------------------------------------------------

-- Goods that came. Without a bill they count at the price of the order, and stand under "Goods that came without a bill"
-- until the bill is there (FIN-105).
create table {{schema}}.deliveries (
  id uuid primary key,
  order_id uuid references {{schema}}.purchase_orders (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  came_on date not null,
  currency text not null references {{schema}}.currencies (code),
  rate numeric(24, 10) not null,
  rate_divides boolean not null default false,
  -- The number on the paper of the driver.
  paper_no text check (length(trim(paper_no)) between 1 and 80),
  note text check (length(note) <= 1000),
  base_minor bigint not null default 0 check (base_minor between 0 and 9007199254740991),
  status text not null default 'booked' check (status in ('booked', 'void')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  request text not null,
  created_by uuid default auth.uid(),
  created_name text,
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index deliveries_order_idx on {{schema}}.deliveries (order_id) where order_id is not null;
create index deliveries_day_idx on {{schema}}.deliveries (came_on desc, id);
create index deliveries_contact_idx on {{schema}}.deliveries (contact_id);

create table {{schema}}.delivery_lines (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references {{schema}}.deliveries (id),
  line_no int not null check (line_no > 0),
  order_line_id uuid references {{schema}}.order_lines (id),
  item_id uuid references {{schema}}.items (id),
  description text not null check (length(trim(description)) between 1 and 500),
  quantity numeric(14, 4) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 9007199254740991),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  -- What it counts for in the main currency until the bill is there. Zero for what is not counted.
  base_minor bigint not null default 0 check (base_minor between 0 and 9007199254740991),
  -- The bill that has this line.
  bill_id uuid references {{schema}}.bills (id),
  unique (delivery_id, line_no)
);
create index delivery_lines_order_idx on {{schema}}.delivery_lines (order_line_id) where order_line_id is not null;
create index delivery_lines_bill_idx on {{schema}}.delivery_lines (bill_id) where bill_id is not null;
create index delivery_lines_open_idx on {{schema}}.delivery_lines (delivery_id) where bill_id is null;
alter table {{schema}}.bill_lines add column delivery_line_id uuid references {{schema}}.delivery_lines (id);
create index bill_lines_delivery_idx on {{schema}}.bill_lines (delivery_line_id) where delivery_line_id is not null;

create function {{schema}}.delivery_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := case tg_table_name when 'deliveries' then array['status', 'void_reason', 'voided_at', 'voided_by', 'base_minor']
    else array['bill_id', 'base_minor'] end;
begin
  if tg_op = 'DELETE' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'A delivery does not change. Cancel it and write it down again.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger deliveries_fixed before update or delete on {{schema}}.deliveries for each row execute function {{schema}}.delivery_fixed();
create trigger delivery_lines_fixed before update or delete on {{schema}}.delivery_lines for each row execute function {{schema}}.delivery_fixed();

-- `p`: {order, contact, currency, date, paper, note, rate, divides, lines: [{order_line, item, description, quantity, price}]}.
-- With an order its supplier, currency and prices count, whatever the form says: who takes in goods does not see prices.
create function {{schema}}.take_delivery(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.deliveries;
  o {{schema}}.purchase_orders;
  v_day date := coalesce((p ->> 'date')::date, {{schema}}.business_today());
  v_request text := md5(p::text);
  v_contact uuid := (p ->> 'contact')::uuid;
  v_currency text := p ->> 'currency';
  v_rate record;
  v_items uuid[];
  v_entry uuid;
  v_total bigint;
begin
  perform {{schema}}.require_stock();
  perform {{schema}}.require_feature('stock');
  if v_day > {{schema}}.business_today() then
    raise exception 'This day has not come yet' using errcode = '23514', detail = 'date';
  end if;
  perform {{schema}}.hold_month(v_day);
  if p ->> 'order' is not null then
    select * into o from {{schema}}.purchase_orders where id = (p ->> 'order')::uuid for update;
    if o.id is null then
      raise exception 'Order not found' using errcode = 'P0002';
    end if;
  end if;
  select * into d from {{schema}}.deliveries where id = p_id;
  if d.id is not null then
    if d.request <> v_request then
      raise exception 'This delivery was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  if o.id is not null then
    if o.status <> 'sent' then
      raise exception 'This order is not open.' using errcode = '23514', detail = 'order';
    end if;
    v_contact := o.contact_id;
    v_currency := o.currency;
    if exists (select 1 from jsonb_array_elements(p -> 'lines') x where not exists (
      select 1 from {{schema}}.order_lines l where l.id = (x ->> 'order_line')::uuid and l.order_id = o.id))
      or (select count(*) <> count(distinct x ->> 'order_line') from jsonb_array_elements(p -> 'lines') x) then
      raise exception 'Choose the lines of this order' using errcode = '23514', detail = 'lines';
    end if;
  else
    -- Without an order there is no price to go by, so somebody who sees prices writes it.
    perform {{schema}}.require_office();
    if not exists (select 1 from {{schema}}.counterparties c where c.id = v_contact and c.type in ('vendor', 'both')) then
      raise exception 'Choose a supplier' using errcode = '23514', detail = 'contact';
    end if;
    if exists (select 1 from jsonb_array_elements(p -> 'lines') x where not exists (
      select 1 from {{schema}}.items i where i.id = (x ->> 'item')::uuid and i.tracked)) then
      raise exception 'Choose goods that are counted' using errcode = '23514', detail = 'lines';
    end if;
  end if;
  if coalesce(jsonb_array_length(p -> 'lines'), 0) not between 1 and 200 then
    raise exception 'Write down what came' using errcode = '23514', detail = 'lines';
  end if;
  v_rate := {{schema}}.rate_on(v_currency, v_day, (p ->> 'rate')::numeric, coalesce((p ->> 'divides')::boolean, false));
  insert into {{schema}}.deliveries (id, order_id, contact_id, came_on, currency, rate, rate_divides, paper_no, note, request, created_name)
  values (p_id, o.id, v_contact, v_day, v_currency, v_rate.rate, v_rate.divides, nullif(trim(coalesce(p ->> 'paper', '')), ''),
    nullif(trim(coalesce(p ->> 'note', '')), ''), v_request, {{schema}}.my_name());
  insert into {{schema}}.delivery_lines (delivery_id, line_no, order_line_id, item_id, description, quantity, unit_price_minor, discount_percent, base_minor)
  select p_id, x.n, l.id, i.id, coalesce(l.description, i.name), (x.l ->> 'quantity')::numeric, q.price, q.discount,
    case when i.tracked then {{schema}}.convert_minor({{schema}}.check_minor(case
        -- The price of the order without its tax.
        when l.id is not null then {{schema}}.divide_rounded(l.amount_minor * (x.l ->> 'quantity')::numeric, l.quantity)
        else {{schema}}.divide_rounded((x.l ->> 'quantity')::numeric * q.price * (100 - q.discount), 100) end),
      v_currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides) else 0 end
  from jsonb_array_elements(p -> 'lines') with ordinality x (l, n)
  left join {{schema}}.order_lines l on l.id = (x.l ->> 'order_line')::uuid and l.order_id = o.id
  left join {{schema}}.items i on i.id = coalesce(l.item_id, case when l.id is null then (x.l ->> 'item')::uuid end)
  cross join lateral (select coalesce(l.unit_price_minor, (x.l ->> 'price')::bigint, 0) as price, coalesce(l.discount_percent, 0) as discount) q;
  select array_agg(distinct l.item_id), sum(l.base_minor) into v_items, v_total
  from {{schema}}.delivery_lines l join {{schema}}.items i on i.id = l.item_id and i.tracked where l.delivery_id = p_id;
  if v_items is not null then
    perform {{schema}}.hold_stock(v_items, v_day);
    if v_total > 0 then
      v_entry := {{schema}}.book(v_day, 'delivery', p_id, jsonb_build_array(jsonb_build_object('key', 'items_in_stock', 'debit', v_total),
        jsonb_build_object('key', 'goods_received', 'credit', v_total, 'contact', v_contact)),
        'Delivery without a bill' || coalesce(', ' || {{schema}}.order_name(o), ''));
    end if;
    insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, priced, source_kind, source_id, line_id)
    select l.item_id, v_day, {{schema}}.work_time(), 'delivery', l.quantity, true, 'delivery', p_id, l.id
    from {{schema}}.delivery_lines l where l.delivery_id = p_id and l.item_id = any (v_items) order by l.line_no;
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
    select m.id, m.item_id, v_entry, v_day, l.base_minor, true
    from {{schema}}.stock_moves m join {{schema}}.delivery_lines l on l.id = m.line_id where m.source_id = p_id and l.base_minor > 0;
    update {{schema}}.deliveries set base_minor = v_total where id = p_id;
    perform {{schema}}.work_out_stock(v_items, v_day);
  end if;
  if o.id is not null and not exists (
    select 1 from {{schema}}.order_lines l where l.order_id = o.id and l.quantity > coalesce((
      select sum(x.quantity) from {{schema}}.delivery_lines x join {{schema}}.deliveries y on y.id = x.delivery_id and y.status = 'booked'
      where x.order_line_id = l.id), 0)) then
    update {{schema}}.purchase_orders set status = 'done' where id = o.id;
  end if;
end;
$$;

create function {{schema}}.cancel_delivery(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.deliveries;
  v_day date;
  v_entry uuid;
  v_back uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  select * into d from {{schema}}.deliveries where id = p_id;
  if d.id is null then
    raise exception 'Delivery not found' using errcode = 'P0002';
  end if;
  v_day := case when {{schema}}.month_is_open(d.came_on) then d.came_on else {{schema}}.business_today() end;
  perform {{schema}}.hold_month(v_day);
  if d.order_id is not null then
    perform 1 from {{schema}}.purchase_orders where id = d.order_id for update;
  end if;
  select * into d from {{schema}}.deliveries where id = p_id for update;
  if d.status = 'void' then
    raise exception 'This delivery is already cancelled.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.delivery_lines l where l.delivery_id = p_id and l.bill_id is not null) then
    raise exception 'The bill of these goods is here already. Cancel the bill first.' using errcode = '23514', detail = 'billed';
  end if;
  perform {{schema}}.hold_stock_of(p_id);
  update {{schema}}.deliveries set status = 'void', void_reason = left(trim(p_reason), 500), voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  v_entry := ({{schema}}.entry_of('delivery', p_id, 'booking')).id;
  if v_entry is not null then
    v_back := {{schema}}.book_reversal(v_entry, trim(p_reason), v_day, 'reversal');
  end if;
  perform {{schema}}.take_stock_back('delivery', p_id, v_day, v_entry, v_back);
  -- What did not come is still expected, unless somebody ended the order.
  update {{schema}}.purchase_orders set status = 'sent' where id = d.order_id and status = 'done' and end_reason is null;
end;
$$;

-- Bills -----------------------------------------------------------------------------------------------------

-- As before, with the items that are counted, and the line of the delivery a line belongs to.
create or replace function {{schema}}.fill_bill_lines(p_id uuid, p_lines jsonb, p_date date, p_included boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_was jsonb;
  v_lines jsonb := {{schema}}.stock_lines(p_lines);
begin
  if exists (select 1 from jsonb_array_elements(case when jsonb_typeof(p_lines) = 'array' then p_lines else '[]' end) l
    where coalesce((l ->> 'claim')::numeric, 100) not between 0 and 100) then
    raise exception 'The part of a tax you may claim back is between 0 and 100 percent' using errcode = '23514';
  end if;
  select jsonb_object_agg(l.line_no, jsonb_build_object('project', l.project_id, 'branch', l.branch_id, 'delivery', l.delivery_line_id)) into v_was
  from {{schema}}.bill_lines l where l.bill_id = p_id;
  delete from {{schema}}.bill_lines where bill_id = p_id;
  insert into {{schema}}.bill_lines (
    bill_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id, tax_rate_id,
    tax_name, tax_percent, amount_minor, tax_minor, tax_typed, claim_percent, cost_tax_minor, account_id,
    project_id, branch_id, delivery_line_id
  )
  select p_id, x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id,
    x.tax_rate_id, x.tax_name, x.tax_percent, x.amount_minor, x.tax_minor, (l ->> 'tax_amount') is not null, c.claim,
    x.tax_minor - {{schema}}.divide_rounded(x.tax_minor * c.claim, 100)::bigint, x.account_id,
    (case when l ? 'project' then l ->> 'project' else v_was -> x.line_no::text ->> 'project' end)::uuid,
    (case when l ? 'branch' then l ->> 'branch' else v_was -> x.line_no::text ->> 'branch' end)::uuid,
    (case when l ? 'delivery' then l ->> 'delivery' else v_was -> x.line_no::text ->> 'delivery' end)::uuid
  from {{schema}}.price_lines(v_lines, p_date, p_included, true) x
  join jsonb_array_elements(v_lines) with ordinality as y (l, n) on y.n = x.line_no
  left join {{schema}}.taxes t on t.id = x.tax_id
  cross join lateral (select round(coalesce((l ->> 'claim')::numeric, t.claim_percent, 100), 2) as claim) c;
  -- Goods that came into stock are settled there, also when the item is not counted any more. Stock has no project.
  update {{schema}}.bill_lines l set account_id = {{schema}}.account_for('items_in_stock'), project_id = null, branch_id = null
  where l.bill_id = p_id and (exists (select 1 from {{schema}}.items i where i.id = l.item_id and i.tracked)
    or exists (select 1 from {{schema}}.stock_moves m where m.line_id = l.delivery_line_id));
  update {{schema}}.bills set
    total_minor = {{schema}}.check_minor(coalesce((
      select sum(l.amount_minor + l.tax_minor) from {{schema}}.bill_lines l where l.bill_id = p_id), 0)),
    tax_minor = coalesce((select sum(l.tax_minor) from {{schema}}.bill_lines l where l.bill_id = p_id), 0)
  where id = p_id;
end;
$$;

-- Internal: what a line of a bill brought into stock: with the bill, or with the delivery before it.
create function {{schema}}.goods_of_line(l {{schema}}.bill_lines)
returns {{schema}}.stock_moves language sql stable security definer set search_path = '' as $$
  select m.* from {{schema}}.stock_moves m where m.line_id in (l.id, l.delivery_line_id) and m.kind in ('bill', 'delivery')
  order by m.seq limit 1;
$$;

-- Internal: what each line put on "Goods in stock" with one entry, to the cent.
create function {{schema}}.stock_shares(p_entry uuid, p_lines uuid[], p_weights numeric[])
returns table (line_id uuid, base bigint) language sql stable security definer set search_path = '' as $$
  select u.line_id, u.base from (
    select sum(l.base_debit_minor - l.base_credit_minor)::bigint as total from {{schema}}.journal_lines l
    where l.entry_id = p_entry and l.account_id = {{schema}}.account_for('items_in_stock')) t
  cross join lateral unnest(p_lines, {{schema}}.split_minor(abs(t.total), p_weights)) as x (line_id, base)
  cross join lateral (select x.line_id, (sign(t.total) * x.base)::bigint as base) u
  where t.total <> 0;
$$;

alter function {{schema}}.book_bill(uuid, boolean, numeric, boolean) rename to book_bill_only;
create function {{schema}}.book_bill(
  p_id uuid, p_sure boolean default false, p_rate numeric default null, p_rate_divides boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b {{schema}}.bills;
  v_shelf uuid := {{schema}}.account_for('items_in_stock');
  v_day date;
  v_items uuid[];
  v_from date;
  v_entry uuid;
  v_more uuid;
  v_came bigint;
begin
  perform {{schema}}.require_buying();
  select coalesce(x.bill_date, {{schema}}.business_today()) into v_day from {{schema}}.bills x where x.id = p_id;
  if v_day is null then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if not {{schema}}.month_is_open(date_trunc('month', v_day)::date) then
    v_day := {{schema}}.business_today();
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into b from {{schema}}.bills where id = p_id for update;
  if b.status <> 'draft' then
    perform {{schema}}.book_bill_only(p_id, p_sure, p_rate, p_rate_divides);
    return;
  end if;
  -- The goods of this bill that came before it, held so that no second bill takes them (FIN-105).
  perform 1 from {{schema}}.delivery_lines d where d.id in (
    select l.delivery_line_id from {{schema}}.bill_lines l where l.bill_id = p_id) order by d.id for update;
  if exists (select 1 from {{schema}}.bill_lines l join {{schema}}.delivery_lines d on d.id = l.delivery_line_id
      join {{schema}}.deliveries y on y.id = d.delivery_id
      where l.bill_id = p_id and (d.bill_id is not null or y.status = 'void' or y.contact_id <> b.contact_id))
    or (select count(l.delivery_line_id) <> count(distinct l.delivery_line_id) from {{schema}}.bill_lines l where l.bill_id = p_id) then
    raise exception 'Another bill has these goods already.' using errcode = '23514', detail = 'delivery';
  end if;
  if exists (select 1 from {{schema}}.bill_lines l join {{schema}}.delivery_lines d on d.id = l.delivery_line_id
    where l.bill_id = p_id and (d.quantity <> l.quantity or d.item_id is distinct from l.item_id)) then
    raise exception 'The quantity is not the one that came. Correct the delivery first, or take the line out.' using errcode = '23514', detail = 'delivery';
  end if;
  -- Freight and customs find the goods of their own bill.
  if exists (select 1 from {{schema}}.bill_lines l left join {{schema}}.items i on i.id = l.item_id and i.tracked
      where l.bill_id = p_id and l.account_id = v_shelf and i.id is null and ({{schema}}.goods_of_line(l)).id is null)
    and not exists (select 1 from {{schema}}.goods_of_bill(b.goods_bill_id)) then
    raise exception 'Choose the bill of the goods this belongs to, or another category.' using errcode = '23514', detail = 'goods_bill';
  end if;
  select array_agg(distinct x.item_id), min(x.day) into v_items, v_from from (
    select l.item_id, v_day as day from {{schema}}.bill_lines l join {{schema}}.items i on i.id = l.item_id and i.tracked where l.bill_id = p_id
    union all
    select m.item_id, m.moved_on from {{schema}}.bill_lines l join {{schema}}.stock_moves m on m.line_id = l.delivery_line_id where l.bill_id = p_id
    union all
    select g.item_id, g.moved_on from {{schema}}.goods_of_bill(b.goods_bill_id) g
      where exists (select 1 from {{schema}}.bill_lines l where l.bill_id = p_id and l.account_id = v_shelf)) x;
  if v_items is not null then
    perform {{schema}}.hold_stock(v_items, v_from);
  end if;
  perform {{schema}}.book_bill_only(p_id, p_sure, p_rate, p_rate_divides);
  update {{schema}}.delivery_lines d set bill_id = p_id from {{schema}}.bill_lines l where l.bill_id = p_id and l.delivery_line_id = d.id;
  if v_items is null then
    return;
  end if;
  v_entry := ({{schema}}.entry_of('bill', p_id, 'booking')).id;
  insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, priced, source_kind, source_id, line_id)
  select l.item_id, v_day, {{schema}}.work_time(), 'bill', l.quantity, true, 'bill', p_id, l.id
  from {{schema}}.bill_lines l join {{schema}}.items i on i.id = l.item_id and i.tracked
  where l.bill_id = p_id and ({{schema}}.goods_of_line(l)).id is null order by l.line_no;
  insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
  select m.id, m.item_id, v_entry, v_day, s.base, true
  from (select array_agg(l.id order by l.line_no) as ids, array_agg((l.amount_minor + l.cost_tax_minor)::numeric order by l.line_no) as weights
    from {{schema}}.bill_lines l where l.bill_id = p_id and l.account_id = v_shelf) a
  cross join lateral {{schema}}.stock_shares(v_entry, a.ids, a.weights) s
  join {{schema}}.bill_lines l on l.id = s.line_id
  join {{schema}}.stock_moves m on m.id = ({{schema}}.goods_of_line(l)).id
  where s.base <> 0;
  perform {{schema}}.share_freight(v_entry, v_day, b.goods_bill_id, a.ids, a.weights)
  from (select array_agg(l.id order by l.line_no) as ids, array_agg((l.amount_minor + l.cost_tax_minor)::numeric order by l.line_no) as weights
    from {{schema}}.bill_lines l where l.bill_id = p_id and l.account_id = v_shelf) a;
  -- What stood there without a bill is settled. The difference in price is in the goods now.
  select sum(d.base_minor)::bigint into v_came from {{schema}}.delivery_lines d where d.bill_id = p_id;
  if v_came > 0 then
    v_more := {{schema}}.book(v_day, 'bill', p_id, jsonb_build_array(
      jsonb_build_object('key', 'goods_received', 'debit', v_came, 'contact', b.contact_id),
      jsonb_build_object('key', 'items_in_stock', 'credit', v_came)), 'The bill of goods that came before', 'normal', 'delivery');
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
    select m.id, m.item_id, v_more, v_day, -d.base_minor, true
    from {{schema}}.delivery_lines d join {{schema}}.stock_moves m on m.line_id = d.id and m.kind = 'delivery'
    where d.bill_id = p_id and d.base_minor > 0;
  end if;
  perform {{schema}}.work_out_stock(v_items, v_from);
end;
$$;

-- Internal: the goods a bill brought, also when they came before it, with what the papers say they are worth.
create function {{schema}}.goods_of_bill(p_bill_id uuid)
returns table (move_id uuid, item_id uuid, moved_on date, worth numeric)
language sql stable security definer set search_path = '' as $$
  select m.id, m.item_id, m.moved_on, greatest(coalesce(sum(v.amount), 0), 0)::numeric
  from {{schema}}.bills b join {{schema}}.bill_lines l on l.bill_id = b.id
  join {{schema}}.stock_moves m on m.id = ({{schema}}.goods_of_line(l)).id
  left join {{schema}}.stock_values v on v.move_id = m.id and v.given
  where b.id = p_bill_id and b.status not in ('draft', 'void') group by m.id;
$$;

-- Internal: freight and customs are shared over the goods by what they are worth (FIN-106).
create function {{schema}}.share_freight(p_entry uuid, p_day date, p_goods_bill uuid, p_lines uuid[], p_weights numeric[])
returns void language sql security definer set search_path = '' as $$
  insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
  select u.move_id, u.item_id, p_entry, p_day, (sign(s.base) * u.part)::bigint, true
  from {{schema}}.stock_shares(p_entry, p_lines, p_weights) s
  join {{schema}}.bill_lines l on l.id = s.line_id and ({{schema}}.goods_of_line(l)).id is null
  cross join lateral (select array_agg(g.move_id order by g.move_id) as moves, array_agg(g.item_id order by g.move_id) as items,
    array_agg(g.worth order by g.move_id) as weights from {{schema}}.goods_of_bill(p_goods_bill) g) g
  cross join lateral unnest(g.moves, g.items, {{schema}}.split_minor(abs(s.base), g.weights)) as u (move_id, item_id, part)
  where u.part <> 0;
$$;

alter function {{schema}}.cancel_bill(uuid, text) rename to cancel_bill_only;
create function {{schema}}.cancel_bill(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b {{schema}}.bills;
  v_first {{schema}}.journal_entries;
  v_back {{schema}}.journal_entries;
  v_more uuid;
begin
  perform {{schema}}.require_office();
  select * into b from {{schema}}.bills where id = p_id;
  if b.booked_on is not null then
    perform {{schema}}.hold_month(case when {{schema}}.month_is_open(b.booked_on) then b.booked_on else {{schema}}.business_today() end);
    perform 1 from {{schema}}.bills where id = p_id for update;
    if exists (select 1 from {{schema}}.bills c join {{schema}}.bill_lines l on l.bill_id = c.id and ({{schema}}.goods_of_line(l)).id is null
      where c.goods_bill_id = p_id and c.status not in ('draft', 'void') and l.account_id = {{schema}}.account_for('items_in_stock')) then
      raise exception 'Freight or customs of these goods is on another bill. Cancel that bill first.' using errcode = '23514', detail = 'goods_bill';
    end if;
    perform 1 from {{schema}}.delivery_lines d where d.bill_id = p_id order by d.id for update;
    perform {{schema}}.hold_stock_of(p_id);
  end if;
  perform {{schema}}.cancel_bill_only(p_id, p_reason);
  v_first := {{schema}}.entry_of('bill', p_id, 'booking');
  v_back := {{schema}}.entry_of('bill', p_id, 'reversal');
  if ({{schema}}.entry_of('bill', p_id, 'delivery')).id is not null then
    v_more := {{schema}}.book_reversal(({{schema}}.entry_of('bill', p_id, 'delivery')).id, trim(p_reason), v_back.entry_date, 'delivery_back');
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
    select v.move_id, v.item_id, v_more, v_back.entry_date, -v.amount, true from {{schema}}.stock_values v
    where v.entry_id = ({{schema}}.entry_of('bill', p_id, 'delivery')).id;
  end if;
  update {{schema}}.delivery_lines set bill_id = null where bill_id = p_id;
  perform {{schema}}.take_stock_back('bill', p_id, v_back.entry_date, v_first.id, v_back.id);
  if v_more is not null then
    perform {{schema}}.work_out_stock(array_agg(v.item_id), min(m.moved_on))
    from {{schema}}.stock_values v join {{schema}}.stock_moves m on m.id = v.move_id where v.entry_id = v_more;
  end if;
end;
$$;

-- As before, and `quantity` in a line: that much goes back to the supplier. Without it only the price became lower, so the
-- goods of that bill cost less from the day they came.
alter function {{schema}}.credit_bill(uuid, uuid, date, text, text, jsonb) rename to credit_bill_only;
create function {{schema}}.credit_bill(p_id uuid, p_bill_id uuid, p_date date, p_number text, p_reason text, p_lines jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date := coalesce(p_date, {{schema}}.business_today());
  v_items uuid[];
  v_from date;
  v_entry uuid;
  v_goods uuid;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_day);
  select b.goods_bill_id into v_goods from {{schema}}.bills b where b.id = p_bill_id for update;
  if not exists (select 1 from {{schema}}.supplier_notes n where n.id = p_id) and jsonb_typeof(p_lines) = 'array' then
    select array_agg(distinct y.item_id), min(y.day) into v_items, v_from
    from jsonb_array_elements(p_lines) x join {{schema}}.bill_lines l on l.id = (x ->> 'line')::uuid and l.bill_id = p_bill_id
    cross join lateral (
      select m.item_id, case when x ->> 'quantity' is null then m.moved_on else v_day end as day
      from {{schema}}.stock_moves m where m.id = ({{schema}}.goods_of_line(l)).id
      union all
      select g.item_id, g.moved_on from {{schema}}.goods_of_bill(v_goods) g
      where l.account_id = {{schema}}.account_for('items_in_stock') and ({{schema}}.goods_of_line(l)).id is null) y;
  end if;
  if v_items is not null then
    perform {{schema}}.hold_stock(v_items, v_from);
  end if;
  perform {{schema}}.credit_bill_only(p_id, p_bill_id, p_date, p_number, p_reason, p_lines);
  if v_items is null then
    return;
  end if;
  v_entry := ({{schema}}.entry_of('supplier_note', p_id, 'booking')).id;
  insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, priced, origin_id, source_kind, source_id, line_id)
  select m.item_id, v_day, {{schema}}.work_time(), 'supplier_return', -(x ->> 'quantity')::numeric, true, m.id, 'supplier_note', p_id, l.id
  from jsonb_array_elements(p_lines) x join {{schema}}.bill_lines l on l.id = (x ->> 'line')::uuid
  join {{schema}}.stock_moves m on m.id = ({{schema}}.goods_of_line(l)).id
  where x ->> 'quantity' is not null order by l.line_no;
  if exists (select 1 from {{schema}}.stock_moves r join {{schema}}.stock_moves m on m.id = r.origin_id
    where r.source_id = p_id and r.kind = 'supplier_return' and (r.quantity >= 0 or m.quantity < (
      select -sum(y.quantity) from {{schema}}.stock_moves y where y.origin_id = m.id and y.kind = 'supplier_return'
        and not exists (select 1 from {{schema}}.stock_moves u where u.origin_id = y.id and u.kind = 'undo')))) then
    raise exception 'This is more than what came with the bill.' using errcode = '23514', detail = 'quantity';
  end if;
  insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
  select coalesce(r.id, m.id), m.item_id, v_entry, v_day, s.base, true
  from (select array_agg(n.bill_line_id order by n.line_no) as ids, array_agg((n.amount_minor + n.cost_tax_minor)::numeric order by n.line_no) as weights
    from {{schema}}.supplier_note_lines n where n.note_id = p_id and n.account_id = {{schema}}.account_for('items_in_stock')) a
  cross join lateral {{schema}}.stock_shares(v_entry, a.ids, a.weights) s
  join {{schema}}.bill_lines l on l.id = s.line_id
  join {{schema}}.stock_moves m on m.id = ({{schema}}.goods_of_line(l)).id
  left join {{schema}}.stock_moves r on r.source_id = p_id and r.kind = 'supplier_return' and r.line_id = l.id
  where s.base <> 0;
  perform {{schema}}.share_freight(v_entry, v_day, v_goods, a.ids, a.weights)
  from (select array_agg(n.bill_line_id order by n.line_no) as ids, array_agg((n.amount_minor + n.cost_tax_minor)::numeric order by n.line_no) as weights
    from {{schema}}.supplier_note_lines n where n.note_id = p_id and n.account_id = {{schema}}.account_for('items_in_stock')) a;
  perform {{schema}}.work_out_stock(v_items, v_from);
end;
$$;

alter function {{schema}}.cancel_supplier_note(uuid, text) rename to cancel_supplier_note_only;
create function {{schema}}.cancel_supplier_note(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.supplier_notes;
  v_back {{schema}}.journal_entries;
begin
  perform {{schema}}.require_office();
  select * into k from {{schema}}.supplier_notes where id = p_id;
  if k.id is not null then
    perform {{schema}}.hold_month(case when {{schema}}.month_is_open(k.note_date) then k.note_date else {{schema}}.business_today() end);
    perform 1 from {{schema}}.bills where id = k.bill_id for update;
    perform {{schema}}.hold_stock_of(p_id);
  end if;
  perform {{schema}}.cancel_supplier_note_only(p_id, p_reason);
  v_back := {{schema}}.entry_of('supplier_note', p_id, 'reversal');
  perform {{schema}}.take_stock_back('supplier_note', p_id, v_back.entry_date, ({{schema}}.entry_of('supplier_note', p_id, 'booking')).id, v_back.id);
end;
$$;

-- Counting, and goods that left without an invoice -----------------------------------------------------------

-- A count is true for its own time (FIN-107). What was sold later is taken off, and something earlier that arrives late
-- only changes the difference.
create table {{schema}}.stock_counts (
  id uuid primary key,
  counted_on date not null,
  counted_at timestamptz not null,
  note text check (length(note) <= 1000),
  request text not null,
  created_by uuid default auth.uid(),
  created_name text,
  created_at timestamptz not null default now()
);
create index stock_counts_day_idx on {{schema}}.stock_counts (counted_on desc, id);
create trigger stock_counts_fixed before update or delete on {{schema}}.stock_counts for each row execute function {{schema}}.never_change();

-- `p`: {date, note, lines: [{item, counted}]}. What is not in the list was not counted and stays as it is.
create function {{schema}}.count_stock(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.stock_counts;
  v_day date := coalesce((p ->> 'date')::date, {{schema}}.business_today());
  v_request text := md5(p::text);
  v_items uuid[];
begin
  perform {{schema}}.require_stock();
  perform {{schema}}.require_feature('stock');
  if v_day > {{schema}}.business_today() then
    raise exception 'This day has not come yet' using errcode = '23514', detail = 'date';
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into k from {{schema}}.stock_counts where id = p_id;
  if k.id is not null then
    if k.request <> v_request then
      raise exception 'This count was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  if coalesce(jsonb_array_length(p -> 'lines'), 0) not between 1 and 2000
    or (select count(*) <> count(distinct x ->> 'item') from jsonb_array_elements(p -> 'lines') x) then
    raise exception 'Write down what you counted' using errcode = '23514', detail = 'lines';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'lines') x where coalesce((x ->> 'counted')::numeric, -1) < 0
    or not exists (select 1 from {{schema}}.items i where i.id = (x ->> 'item')::uuid and i.tracked)) then
    raise exception 'Choose goods that are counted' using errcode = '23514', detail = 'lines';
  end if;
  select array_agg((x ->> 'item')::uuid) into v_items from jsonb_array_elements(p -> 'lines') x;
  perform {{schema}}.hold_stock(v_items, v_day);
  insert into {{schema}}.stock_counts (id, counted_on, counted_at, note, request, created_name)
  values (p_id, v_day, {{schema}}.work_time(), nullif(trim(coalesce(p ->> 'note', '')), ''), v_request, {{schema}}.my_name());
  insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, counted, source_kind, source_id)
  select (x ->> 'item')::uuid, v_day, {{schema}}.work_time(), 'count', 0, round((x ->> 'counted')::numeric, 4), 'stock_count', p_id
  from jsonb_array_elements(p -> 'lines') x order by x ->> 'item';
  perform {{schema}}.work_out_stock(v_items, v_day);
end;
$$;

-- What was there before the list began, and what broke, was used, or was taken home.
create table {{schema}}.stock_changes (
  id uuid primary key,
  kind text not null check (kind in ('start', 'lost', 'used', 'private')),
  changed_on date not null,
  -- The other side in the books.
  account_id uuid not null references {{schema}}.chart_accounts (id),
  project_id uuid references {{schema}}.projects (id),
  branch_id uuid references {{schema}}.branches (id),
  note text check (length(note) <= 1000),
  status text not null default 'booked' check (status in ('booked', 'void')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  request text not null,
  created_by uuid default auth.uid(),
  created_name text,
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index stock_changes_day_idx on {{schema}}.stock_changes (changed_on desc, id);
create function {{schema}}.stock_change_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'void_reason', 'voided_at', 'voided_by'];
begin
  if tg_op = 'DELETE' or old.status = 'void' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'This does not change. Cancel it and write it down again.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger stock_changes_fixed before update or delete on {{schema}}.stock_changes for each row execute function {{schema}}.stock_change_fixed();

-- `p`: {kind, date, note, account, project, branch, from, lines: [{item, quantity, value}]}. `from` says where goods of the
-- start stood until now: 'stock' on the account "Stock", 'cost' as a cost when they were bought, 'new' nowhere.
-- `value` is what they cost together, in the main currency.
create function {{schema}}.change_stock(p_id uuid, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.stock_changes;
  v_kind text := p ->> 'kind';
  v_day date := coalesce((p ->> 'date')::date, {{schema}}.business_today());
  v_request text := md5(p::text);
  v_items uuid[];
  v_account uuid;
  v_total bigint;
  v_entry uuid;
  v_start boolean := v_kind = 'start';
begin
  perform {{schema}}.require_stock();
  perform {{schema}}.require_feature('stock');
  if v_kind is distinct from 'lost' then
    perform {{schema}}.require_office();
  end if;
  if v_kind is null or v_kind not in ('start', 'lost', 'used', 'private') then
    raise exception 'Choose what happened' using errcode = '23514', detail = 'kind';
  end if;
  if v_day > {{schema}}.business_today() then
    raise exception 'This day has not come yet' using errcode = '23514', detail = 'date';
  end if;
  perform {{schema}}.hold_month(v_day);
  select * into k from {{schema}}.stock_changes where id = p_id;
  if k.id is not null then
    if k.request <> v_request then
      raise exception 'This was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  if coalesce(jsonb_array_length(p -> 'lines'), 0) not between 1 and 2000
    or (select count(*) <> count(distinct x ->> 'item') from jsonb_array_elements(p -> 'lines') x) then
    raise exception 'Choose the goods' using errcode = '23514', detail = 'lines';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'lines') x where coalesce((x ->> 'quantity')::numeric, 0) <= 0
    or not exists (select 1 from {{schema}}.items i where i.id = (x ->> 'item')::uuid and i.tracked)
    or (v_start and coalesce((x ->> 'value')::bigint, -1) not between 0 and 9007199254740991)) then
    raise exception '%', case when v_start then 'Enter how many there are and what they cost' else 'Enter how many' end using errcode = '23514', detail = 'lines';
  end if;
  v_account := case v_kind
    when 'lost' then {{schema}}.account_for('stock_differences')
    when 'private' then {{schema}}.account_for('owner_out')
    when 'used' then coalesce((p ->> 'account')::uuid, {{schema}}.account_for('goods_sold'))
    else {{schema}}.account_for(case p ->> 'from' when 'stock' then 'stock' when 'cost' then 'goods_sold' when 'new' then 'opening' end) end;
  if v_kind = 'used' and not exists (select 1 from {{schema}}.chart_accounts c where c.id = v_account and c.type = 'cost' and c.active) then
    raise exception 'Choose a category of costs' using errcode = '23514', detail = 'account';
  end if;
  if v_kind <> 'used' and (p ->> 'project' is not null or p ->> 'branch' is not null) then
    raise exception 'Only goods that were used belong to a project or branch.' using errcode = '23514', detail = 'project';
  end if;
  if p ->> 'project' is not null then
    perform {{schema}}.require_feature('projects');
    if not exists (select 1 from {{schema}}.projects x where x.id = (p ->> 'project')::uuid and x.state = 'open') then
      raise exception 'Choose a project that is open' using errcode = '23514', detail = 'project';
    end if;
  end if;
  if p ->> 'branch' is not null then
    perform {{schema}}.require_feature('branches');
  end if;
  select array_agg((x ->> 'item')::uuid), sum((x ->> 'value')::bigint) into v_items, v_total from jsonb_array_elements(p -> 'lines') x;
  perform {{schema}}.hold_stock(v_items, v_day);
  insert into {{schema}}.stock_changes (id, kind, changed_on, account_id, project_id, branch_id, note, request, created_name)
  values (p_id, v_kind, v_day, v_account, (p ->> 'project')::uuid, (p ->> 'branch')::uuid, nullif(trim(coalesce(p ->> 'note', '')), ''),
    v_request, {{schema}}.my_name());
  insert into {{schema}}.stock_moves (item_id, moved_on, at, kind, quantity, priced, source_kind, source_id)
  select (x ->> 'item')::uuid, v_day, {{schema}}.work_time(), case when v_start then 'start' else 'change' end,
    case when v_start then 1 else -1 end * round((x ->> 'quantity')::numeric, 4), v_start, 'stock_change', p_id
  from jsonb_array_elements(p -> 'lines') x order by x ->> 'item';
  if v_start and v_total > 0 then
    -- Not more than what stands there (FIN-13).
    if p ->> 'from' = 'stock' and v_total > (select coalesce(sum(l.base_debit_minor - l.base_credit_minor), 0) from {{schema}}.journal_lines l
      where l.account_id = v_account and l.entry_date <= v_day) then
      raise exception 'This is more than what stands on the account "Stock".' using errcode = '23514', detail = 'more_than_stock';
    end if;
    v_entry := {{schema}}.book(v_day, 'stock_change', p_id, jsonb_build_array(jsonb_build_object('key', 'items_in_stock', 'debit', v_total),
      jsonb_build_object('account', v_account, 'credit', v_total)), 'Goods that were there before');
    insert into {{schema}}.stock_values (move_id, item_id, entry_id, entry_date, amount, given)
    select m.id, m.item_id, v_entry, v_day, (x ->> 'value')::bigint, true
    from jsonb_array_elements(p -> 'lines') x join {{schema}}.stock_moves m on m.source_id = p_id and m.item_id = (x ->> 'item')::uuid
    where (x ->> 'value')::bigint > 0;
  end if;
  perform {{schema}}.work_out_stock(v_items, v_day);
end;
$$;

create function {{schema}}.cancel_stock_change(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.stock_changes;
  v_day date;
  v_entry uuid;
  v_back uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514', detail = 'reason';
  end if;
  select * into k from {{schema}}.stock_changes where id = p_id;
  if k.id is null then
    raise exception 'This was not found' using errcode = 'P0002';
  end if;
  v_day := case when {{schema}}.month_is_open(k.changed_on) then k.changed_on else {{schema}}.business_today() end;
  perform {{schema}}.hold_month(v_day);
  select * into k from {{schema}}.stock_changes where id = p_id for update;
  if k.status = 'void' then
    raise exception 'This is already cancelled.' using errcode = '23514';
  end if;
  perform {{schema}}.hold_stock_of(p_id);
  update {{schema}}.stock_changes set status = 'void', void_reason = left(trim(p_reason), 500), voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  v_entry := ({{schema}}.entry_of('stock_change', p_id, 'booking')).id;
  if v_entry is not null then
    v_back := {{schema}}.book_reversal(v_entry, trim(p_reason), v_day, 'reversal');
  end if;
  perform {{schema}}.take_stock_back('stock_change', p_id, v_day, v_entry, v_back);
end;
$$;

-- Reading ---------------------------------------------------------------------------------------------------

-- How many there are, without what they cost: for everybody who sells or looks after the goods.
create function {{schema}}.on_hand()
returns table (item_id uuid, quantity numeric)
language sql stable security definer set search_path = '' as $$
  select i.id, coalesce(n.quantity, 0) from {{schema}}.items i left join {{schema}}.stock_now n on n.item_id = i.id
  where i.tracked and ({{schema}}.can_read_books() or {{schema}}.may_sell() or {{schema}}.may_keep_stock()) order by i.id;
$$;

-- The stock on a day. The values make the balance of "Goods in stock" of that day (FIN-54).
create function {{schema}}.stock_on(p_date date)
returns table (item_id uuid, name text, code text, unit text, low_at numeric, quantity numeric, value bigint)
language sql stable security invoker set search_path = '' as $$
  select i.id, i.name, i.code, i.unit, i.low_at, coalesce(m.after_quantity, 0), coalesce(v.value, 0)::bigint
  from {{schema}}.items i
  left join lateral (select x.after_quantity from {{schema}}.stock_moves x where x.item_id = i.id and x.moved_on <= p_date
    order by x.moved_on desc, x.at desc, x.seq desc limit 1) m on true
  left join lateral (select sum(x.amount) as value from {{schema}}.stock_values x where x.item_id = i.id and x.entry_date <= p_date) v on true
  where (i.tracked or coalesce(m.after_quantity, 0) <> 0 or coalesce(v.value, 0) <> 0) and (select {{schema}}.can_read_books());
$$;

-- What is on its way, without prices, for who takes it in.
create function {{schema}}.goods_expected(p_order_id uuid default null)
returns table (order_id uuid, number text, supplier text, expected_on date, line_id uuid, line_no int, item_id uuid, description text, unit text,
  ordered numeric, came numeric)
language sql stable security definer set search_path = '' as $$
  select o.id, {{schema}}.order_name(o), c.name, o.expected_on, l.id, l.line_no, l.item_id, l.description, i.unit, l.quantity,
    coalesce((select sum(x.quantity) from {{schema}}.delivery_lines x join {{schema}}.deliveries y on y.id = x.delivery_id and y.status = 'booked'
      where x.order_line_id = l.id), 0)
  from {{schema}}.purchase_orders o join {{schema}}.counterparties c on c.id = o.contact_id
  join {{schema}}.order_lines l on l.order_id = o.id left join {{schema}}.items i on i.id = l.item_id
  where ({{schema}}.may_keep_stock() or {{schema}}.can_read_books()) and (o.id = p_order_id or (p_order_id is null and o.status = 'sent'))
  order by o.expected_on nulls last, o.number, l.line_no;
$$;

-- What a count, a delivery or a change did to each item. What it is worth is only for who may read the books.
create function {{schema}}.moves_of(p_source_id uuid)
returns table (move_id uuid, item_id uuid, name text, unit text, kind text, expected numeric, counted numeric, quantity numeric, value bigint)
language sql stable security definer set search_path = '' as $$
  select m.id, i.id, i.name, i.unit, m.kind, m.counted - m.quantity, m.counted, m.quantity, case when {{schema}}.can_read_books() then m.value_minor end
  from {{schema}}.stock_moves m join {{schema}}.items i on i.id = m.item_id
  where m.source_id = p_source_id and m.kind <> 'undo' and m.source_kind in ('stock_count', 'stock_change', 'delivery')
    and ({{schema}}.can_read_books() or {{schema}}.may_keep_stock());
$$;

-- Everything that happened to one item, the newest first.
create function {{schema}}.item_moves(p_item_id uuid)
returns table (move_id uuid, place bigint, moved_on date, kind text, source_kind text, source_id uuid, paper text, quantity numeric, counted numeric,
  after_quantity numeric, value bigint, after_value bigint)
language sql stable security definer set search_path = '' as $$
  select m.id, row_number() over (order by m.moved_on desc, m.at desc, m.seq desc), m.moved_on, m.kind, m.source_kind, m.source_id,
    case m.source_kind
      when 'sales_invoice' then (select {{schema}}.invoice_number(i) from {{schema}}.sales_invoices i where i.id = m.source_id)
      when 'credit_note' then (select {{schema}}.full_number(n.prefix, n.number) from {{schema}}.credit_notes n where n.id = m.source_id)
      when 'bill' then (select b.number from {{schema}}.bills b where b.id = m.source_id)
      when 'supplier_note' then (select n.number from {{schema}}.supplier_notes n where n.id = m.source_id)
      when 'delivery' then (select d.paper_no from {{schema}}.deliveries d where d.id = m.source_id) end,
    m.quantity, m.counted, m.after_quantity,
    case when {{schema}}.can_read_books() then m.value_minor end, case when {{schema}}.can_read_books() then m.after_value end
  from {{schema}}.stock_moves m
  where m.item_id = p_item_id and ({{schema}}.can_read_books() or {{schema}}.may_keep_stock());
$$;

-- What came in, without prices.
create function {{schema}}.goods_came(p_id uuid default null)
returns table (id uuid, came_on date, contact_id uuid, supplier text, order_id uuid, order_number text, paper_no text, note text, status text,
  void_reason text, made_by text, lines jsonb, unbilled bigint)
language sql stable security definer set search_path = '' as $$
  select d.id, d.came_on, d.contact_id, c.name, d.order_id, {{schema}}.order_name(o), d.paper_no, d.note, d.status, d.void_reason, d.created_name,
    x.lines, x.unbilled
  from {{schema}}.deliveries d join {{schema}}.counterparties c on c.id = d.contact_id
  left join {{schema}}.purchase_orders o on o.id = d.order_id
  cross join lateral (
    select jsonb_agg(jsonb_build_object('id', l.id, 'item', l.item_id, 'description', l.description, 'quantity', l.quantity, 'unit', i.unit,
      'bill', l.bill_id) order by l.line_no) as lines, count(*) filter (where l.bill_id is null) as unbilled
    from {{schema}}.delivery_lines l left join {{schema}}.items i on i.id = l.item_id where l.delivery_id = d.id) x
  where (p_id is null or d.id = p_id) and ({{schema}}.may_keep_stock() or {{schema}}.may_read_bills())
$$;

-- What was paid for each item the last time, to fill in an order.
create function {{schema}}.last_prices(p_currency text)
returns table (item_id uuid, price_minor bigint, tax_id uuid, contact_id uuid)
language sql stable security invoker set search_path = '' as $$
  select distinct on (l.item_id) l.item_id, l.unit_price_minor, l.tax_id, b.contact_id
  from {{schema}}.bill_lines l join {{schema}}.bills b on b.id = l.bill_id
  where l.item_id is not null and b.currency = p_currency and b.status not in ('draft', 'void')
  order by l.item_id, b.bill_date desc, b.booked_on desc, b.id;
$$;

-- What the list says and what the ledger says. Always the same; for the nightly check.
create function {{schema}}.stock_check()
returns table (list bigint, ledger bigint)
language sql stable security invoker set search_path = '' as $$
  select coalesce((select sum(n.value_minor) from {{schema}}.stock_now n), 0)::bigint,
    coalesce((select sum(l.base_debit_minor - l.base_credit_minor) from {{schema}}.journal_lines l
      join {{schema}}.chart_accounts c on c.id = l.account_id and c.key = 'items_in_stock'), 0)::bigint;
$$;

create function {{schema}}.stock_waiting()
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when {{schema}}.may_keep_stock() or {{schema}}.can_read_books() then jsonb_build_object(
    'low', (select count(*) from {{schema}}.items i left join {{schema}}.stock_now n on n.item_id = i.id
      where i.tracked and i.active and i.low_at is not null and coalesce(n.quantity, 0) <= i.low_at),
    -- Sold before it was written down as bought.
    'below', (select count(*) from {{schema}}.stock_now n where n.quantity < 0),
    'late', (select count(*) from {{schema}}.purchase_orders o where o.status = 'sent' and o.expected_on < {{schema}}.business_today()),
    'unbilled', (select count(distinct d.id) from {{schema}}.deliveries d join {{schema}}.delivery_lines l on l.delivery_id = d.id and l.bill_id is null
      where d.status = 'booked')) end;
$$;
alter function {{schema}}.waiting_work() rename to waiting_work_before;
create function {{schema}}.waiting_work()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select {{schema}}.waiting_work_before() || jsonb_build_object('stock', {{schema}}.stock_waiting());
$$;

-- Before closing (FIN-33): goods that were sold and never written down as bought make the profit too high. Goods without a bill
-- are good to know.
alter function {{schema}}.closing_check(date) rename to closing_check_before;
create function {{schema}}.closing_check(p_month date)
returns table (what text, id uuid, name text, state text, about jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_last date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
begin
  perform {{schema}}.require_role(array['owner', 'admin', 'accountant', 'auditor']);
  return query select * from {{schema}}.closing_check_before(p_month);
  if exists (select 1 from {{schema}}.stock_moves) then
    return query
      select 'stock', null::uuid, null::text, case when d.n > 0 then 'open' else 'done' end, jsonb_build_object('count', d.n)
      from (select count(*) as n from {{schema}}.stock_now i cross join lateral (
        select m.after_quantity from {{schema}}.stock_moves m where m.item_id = i.item_id and m.moved_on <= v_last
        order by m.moved_on desc, m.at desc, m.seq desc limit 1) m where m.after_quantity < 0) d;
    return query
      select 'unbilled', null::uuid, null::text, 'info', jsonb_build_object('count', d.n)
      from (select count(distinct y.id) as n from {{schema}}.deliveries y join {{schema}}.delivery_lines l on l.delivery_id = y.id and l.bill_id is null
        where y.status = 'booked' and y.came_on <= v_last) d where d.n > 0;
  end if;
end;
$$;

-- The numbers of orders can start anywhere too.
create or replace function {{schema}}.set_next_number(p_kind text, p_next bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := case p_kind when 'invoice' then 'sales_invoice' when 'quote' then 'quote'
    when 'credit_note' then 'credit_note' when 'receipt' then 'receipt' when 'order' then 'purchase_order' end;
begin
  perform {{schema}}.require_manager();
  if v_name is null or p_next is null or p_next < 1 or p_next > 999999999 then
    raise exception 'Enter the next number' using errcode = '23514';
  end if;
  if v_name = 'sales_invoice' then
    perform 1 from {{schema}}.device_rules where holder_id is not null for share;
    if found then
      raise exception 'A device holds the invoice numbers now. Take them back first, in the settings of the devices.'
        using errcode = '23514';
    end if;
  end if;
  insert into {{schema}}.number_sequences as n (name, last_number) values (v_name, p_next - 1)
  on conflict (name) do update set last_number = excluded.last_number where n.last_number <= excluded.last_number;
  if not found then
    raise exception 'This number was used already. Choose a higher one.' using errcode = '23514';
  end if;
end;
$$;
create or replace function {{schema}}.next_numbers()
returns table (kind text, next bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  return query
    select k.kind, coalesce(n.last_number, 0) + 1
    from (values ('invoice', 'sales_invoice'), ('quote', 'quote'), ('credit_note', 'credit_note'),
      ('receipt', 'receipt'), ('order', 'purchase_order')) k (kind, name)
    left join {{schema}}.number_sequences n on n.name = k.name
    where k.kind <> 'order' or {{schema}}.feature_on('stock');
end;
$$;

alter function {{schema}}.history_area(text, text) rename to history_area_before;
create function {{schema}}.history_area(p_table text, p_action text)
returns text language sql immutable set search_path = '' as $$
  select case when p_table in ('purchase_orders', 'deliveries', 'stock_counts', 'stock_changes') and p_action not in ('login', 'view') then 'stock'
    else {{schema}}.history_area_before(p_table, p_action) end;
$$;

-- Without internet: a count.
alter table {{schema}}.device_entries drop constraint device_entries_kind_check;
alter table {{schema}}.device_entries add constraint device_entries_kind_check
  check (kind in ('money', 'count', 'contact', 'quote', 'invoice', 'payment', 'bill', 'hours', 'stock_count'));
alter function {{schema}}.book_device_work({{schema}}.devices, uuid, text, jsonb) rename to book_device_work_before;
create function {{schema}}.book_device_work(d {{schema}}.devices, p_id uuid, p_kind text, p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_kind = 'stock_count' then
    perform {{schema}}.count_stock(p_id, p);
  else
    perform {{schema}}.book_device_work_before(d, p_id, p_kind, p);
  end if;
end;
$$;

-- Access ----------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['stock_now', 'stock_moves', 'stock_values', 'purchase_orders', 'order_lines', 'deliveries', 'delivery_lines',
    'stock_counts', 'stock_changes'] loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
  -- What they do to the stock is in the list of moves.
  foreach t in array array['purchase_orders', 'deliveries', 'stock_counts', 'stock_changes'] loop
    execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
  end loop;
  foreach t in array array['stock_now', 'stock_moves', 'stock_values'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.can_read_books()))', t || '_read', t);
  end loop;
  foreach t in array array['purchase_orders', 'order_lines', 'deliveries', 'delivery_lines'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.may_read_bills()))', t || '_read', t);
  end loop;
  -- The old functions stay inside the new ones.
  foreach f in array array['chart_template_before(text)', 'book_sales_invoice_only(uuid, text)', 'cancel_sales_invoice_only(uuid, text)',
    'credit_invoice_only(uuid, uuid, date, text, jsonb)', 'cancel_credit_note_only(uuid, text)', 'book_bill_only(uuid, boolean, numeric, boolean)',
    'cancel_bill_only(uuid, text)', 'closing_check_before(date)', 'credit_bill_only(uuid, uuid, date, text, text, jsonb)', 'cancel_supplier_note_only(uuid, text)'] loop
    execute 'revoke execute on function {{schema}}.' || f || ' from public, anon, authenticated, service_role';
  end loop;
  foreach f in array array['set_item_stock(uuid, boolean, text, numeric)', 'cancel_sales_invoice(uuid, text)', 'credit_invoice(uuid, uuid, date, text, jsonb)',
    'cancel_credit_note(uuid, text)', 'book_bill(uuid, boolean, numeric, boolean)', 'cancel_bill(uuid, text)',
    'credit_bill(uuid, uuid, date, text, text, jsonb)', 'cancel_supplier_note(uuid, text)', 'save_order(uuid, jsonb)', 'send_order(uuid)',
    'delete_order_draft(uuid)', 'end_order(uuid, text)', 'take_delivery(uuid, jsonb)', 'cancel_delivery(uuid, text)', 'count_stock(uuid, jsonb)',
    'change_stock(uuid, jsonb)', 'cancel_stock_change(uuid, text)', 'may_keep_stock()', 'on_hand()', 'stock_on(date)', 'goods_expected(uuid)',
    'moves_of(uuid)', 'item_moves(uuid)', 'goods_came(uuid)', 'last_prices(text)', 'closing_check(date)', 'stock_check()', 'stock_waiting()', 'waiting_work()', 'history_area(text, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
end;
$$;
create policy stock_counts_read on {{schema}}.stock_counts for select to authenticated
  using ((select {{schema}}.can_read_books()) or (select {{schema}}.may_keep_stock()));
-- Whoever looks after the goods sees what was written down as lost.
create policy stock_changes_read on {{schema}}.stock_changes for select to authenticated
  using ((select {{schema}}.can_read_books()) or (kind = 'lost' and (select {{schema}}.may_keep_stock())));
