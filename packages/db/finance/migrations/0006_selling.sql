-- Corex Finance, selling (docs/finance-plan.md, block F5): items, taxes on a line, quotes,
-- invoices, credit notes, deposits and credit of customers, refunds, the look of the documents,
-- how to pay, private links, "I have paid", and the mark of a tax office.
-- FIN-18 to FIN-21, FIN-87 to FIN-89, FIN-91, FIN-96.

-- Who may ------------------------------------------------------------------------------------------

-- What the Owner allows one person of the staff on top of their role.
create table {{schema}}.staff_rights (
  user_id uuid primary key,
  -- Quotes, invoices and payments received.
  sell boolean not null default false,
  -- Bills of suppliers. Paying them stays with the office.
  buy boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create function {{schema}}.may_sell()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.is_finance_manager() or ({{schema}}.has_role(array['staff']) and exists (
    select 1 from {{schema}}.staff_rights r where r.user_id = (select auth.uid()) and r.sell));
$$;

create function {{schema}}.may_read_sales()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.can_read_books() or {{schema}}.may_sell();
$$;

create function {{schema}}.require_sales()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.may_sell() then
    raise exception 'You cannot do this with invoices.' using errcode = '42501';
  end if;
end;
$$;

create function {{schema}}.set_staff_right(p_user_id uuid, p_right text, p_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner']);
  if not exists (select 1 from {{schema}}.memberships m where m.user_id = p_user_id and m.role = 'staff') then
    raise exception 'Choose somebody of the staff' using errcode = '23514';
  end if;
  if p_right not in ('sell', 'buy') or p_right is null or p_on is null then
    raise exception 'Choose what this person may do' using errcode = '23514';
  end if;
  insert into {{schema}}.staff_rights as r (user_id, sell, buy)
  values (p_user_id, p_right = 'sell' and p_on, p_right = 'buy' and p_on)
  on conflict (user_id) do update set
    sell = case when p_right = 'sell' then p_on else r.sell end,
    buy = case when p_right = 'buy' then p_on else r.buy end;
end;
$$;

-- Settings of selling ------------------------------------------------------------------------------

alter table {{schema}}.business
  -- Once for each rate on an invoice, or for every line.
  add column tax_rounding text not null default 'invoice' check (tax_rounding in ('invoice', 'line')),
  -- New invoices start with prices that already include the tax.
  add column prices_with_tax boolean not null default false,
  add column pay_days int not null default 30 check (pay_days between 0 and 365),
  add column link_days int not null default 90 check (link_days between 1 and 365),
  -- The Owner switched off the rules that need a second person.
  add column one_person boolean not null default false;

create function {{schema}}.save_selling_settings(
  p_tax_rounding text, p_prices_with_tax boolean, p_pay_days int, p_link_days int
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  update {{schema}}.business set tax_rounding = p_tax_rounding, prices_with_tax = p_prices_with_tax,
    pay_days = p_pay_days, link_days = p_link_days
  where id;
end;
$$;

create function {{schema}}.set_one_person(p_one_person boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_role(array['owner']);
  update {{schema}}.business set one_person = p_one_person where id;
end;
$$;

-- Taxes ---------------------------------------------------------------------------------------------

create table {{schema}}.taxes (
  id uuid primary key default gen_random_uuid(),
  -- The way it is written on an invoice: GST, VAT.
  name text not null check (length(trim(name)) between 1 and 40),
  -- How much of it may be claimed back when the business pays it itself (FIN-67).
  claim_percent numeric(5, 2) not null default 100 check (claim_percent between 0 and 100),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index taxes_name_idx on {{schema}}.taxes (lower(trim(name)));

-- A rate counts from its day until the next one begins.
create table {{schema}}.tax_rates (
  id uuid primary key default gen_random_uuid(),
  tax_id uuid not null references {{schema}}.taxes (id),
  percent numeric(7, 4) not null check (percent between 0 and 100),
  valid_from date not null,
  -- When the tax is also called something else from this day on, as GST that becomes VAT.
  name text check (length(trim(name)) between 1 and 40),
  -- Where the rate comes from, or who confirmed it.
  source text check (length(source) <= 300),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (tax_id, valid_from)
);

create function {{schema}}.save_tax(
  p_id uuid, p_name text, p_percent numeric, p_from date, p_active boolean default true, p_claim numeric default null,
  p_rate_name text default null, p_source text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_rate {{schema}}.tax_rates;
begin
  perform {{schema}}.require_office();
  if p_percent is not null and (p_percent < 0 or p_percent > 100) then
    raise exception 'The tax must be between 0 and 100 percent' using errcode = '23514';
  end if;
  if p_claim not between 0 and 100 then
    raise exception 'The part of a tax you may claim back is between 0 and 100 percent' using errcode = '23514';
  end if;
  insert into {{schema}}.taxes as t (id, name, active, claim_percent)
  values (p_id, trim(p_name), coalesce(p_active, true), coalesce(p_claim, 100))
  on conflict (id) do update set name = excluded.name, active = excluded.active,
    claim_percent = coalesce(p_claim, t.claim_percent);
  if p_percent is not null then
    select * into v_rate from {{schema}}.tax_rates
    where tax_id = p_id and valid_from = coalesce(p_from, date '1990-01-01') for update;
    if not found then
      insert into {{schema}}.tax_rates (tax_id, percent, valid_from, name, source)
      values (p_id, p_percent, coalesce(p_from, date '1990-01-01'), nullif(trim(p_rate_name), ''), nullif(trim(p_source), ''));
    elsif v_rate.percent <> p_percent then
      if exists (select 1 from {{schema}}.sales_lines l join {{schema}}.sales_invoices i on i.id = l.invoice_id
        where l.tax_rate_id = v_rate.id and i.status <> 'draft')
        or exists (select 1 from {{schema}}.bill_lines l join {{schema}}.bills b on b.id = l.bill_id
          where l.tax_rate_id = v_rate.id and b.status <> 'draft')
        or exists (select 1 from {{schema}}.money_entry_parts p where p.tax_rate_id = v_rate.id) then
        raise exception 'This rate is on invoices or bills already. Add the new rate with its first day.' using errcode = '23514';
      end if;
      update {{schema}}.tax_rates set percent = p_percent where id = v_rate.id;
    end if;
    -- Its name on new documents, and where the percentage comes from, can be put right at any time.
    update {{schema}}.tax_rates set name = coalesce(nullif(trim(p_rate_name), ''), name),
      source = coalesce(nullif(trim(p_source), ''), source)
    where id = v_rate.id;
  end if;
  return p_id;
end;
$$;

-- Internal: the rate of a tax on a day (FIN-25), with the name it has then.
create function {{schema}}.rate_of_tax(p_tax_id uuid, p_date date)
returns table (id uuid, percent numeric, name text, claim_percent numeric)
language sql stable security definer set search_path = '' as $$
  select r.id, r.percent, coalesce((
      select n.name from {{schema}}.tax_rates n
      where n.tax_id = p_tax_id and n.valid_from <= p_date and n.name is not null order by n.valid_from desc limit 1), t.name),
    t.claim_percent
  from {{schema}}.tax_rates r join {{schema}}.taxes t on t.id = r.tax_id
  where r.tax_id = p_tax_id and r.valid_from <= p_date order by r.valid_from desc limit 1;
$$;

-- What is sold -----------------------------------------------------------------------------------------

create table {{schema}}.items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 200),
  code text check (length(trim(code)) between 1 and 40),
  note text check (length(note) <= 1000),
  currency text not null references {{schema}}.currencies (code),
  price_minor bigint not null check (price_minor between 0 and 9007199254740991),
  tax_id uuid references {{schema}}.taxes (id),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index items_code_idx on {{schema}}.items (lower(trim(code))) where code is not null;
create index items_name_idx on {{schema}}.items (lower(name));

create function {{schema}}.save_item(
  p_id uuid, p_name text, p_code text, p_note text, p_currency text, p_price_minor bigint, p_tax_id uuid,
  p_account_id uuid, p_active boolean default true
)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if p_account_id is not null and not exists (
    select 1 from {{schema}}.chart_accounts where id = p_account_id and type = 'income' and active) then
    raise exception 'Choose an income category' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.items where lower(trim(code)) = lower(trim(p_code)) and id <> p_id) then
    raise exception 'Another item already has this code.' using errcode = '23505';
  end if;
  insert into {{schema}}.items as i (id, name, code, note, currency, price_minor, tax_id, account_id, active)
  values (p_id, trim(p_name), nullif(trim(coalesce(p_code, '')), ''), nullif(trim(coalesce(p_note, '')), ''),
    p_currency, p_price_minor, p_tax_id, coalesce(p_account_id, {{schema}}.account_for('sales')), coalesce(p_active, true))
  on conflict (id) do update set name = excluded.name, code = excluded.code, note = excluded.note,
    currency = excluded.currency, price_minor = excluded.price_minor, tax_id = excluded.tax_id,
    account_id = excluded.account_id, active = excluded.active;
  return p_id;
end;
$$;

alter table {{schema}}.sales_lines
  add foreign key (item_id) references {{schema}}.items (id),
  add foreign key (tax_id) references {{schema}}.taxes (id),
  add foreign key (tax_rate_id) references {{schema}}.tax_rates (id);

-- Internal: the category of a line. What is sold is income; what is bought is a cost, or something
-- the business has from then on. Staff choose from the everyday list only.
create function {{schema}}.fits_line(p_account_id uuid, p_buying boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case when p_account_id is null then not p_buying else exists (
    select 1 from {{schema}}.chart_accounts c where c.id = p_account_id and c.active and case
      when not p_buying then c.type = 'income'
      else (c.type = 'cost' or (c.type = 'asset' and c.section in ('stock', 'keep', 'other')
          and c.key is distinct from 'value_lost_so_far'))
        and (c.everyday or (select auth.uid()) is null or {{schema}}.is_finance_manager()) end) end;
$$;

-- Internal: works out the lines of a quote or invoice (FIN-16). `p_lines`: [{description, quantity,
-- price, discount, tax, account, item, note}]. The amount is quantity times price less the discount,
-- rounded once; the tax is rounded once for each rate, and its lines share it. With `p_included`
-- the price already holds the tax, which is taken out of it. packages/core/src/pricing.ts gives the same.
create function {{schema}}.price_lines(p_lines jsonb, p_date date, p_included boolean, p_buying boolean default false)
returns table (
  line_no int, item_id uuid, description text, note text, quantity numeric, unit_price_minor bigint,
  discount_percent numeric, tax_id uuid, tax_rate_id uuid, tax_name text, tax_percent numeric,
  amount_minor bigint, tax_minor bigint, account_id uuid
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_rounding text := (select b.tax_rounding from {{schema}}.business b);
  v_bad text;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 200 then
    raise exception 'A document has at most 200 lines' using errcode = '23514';
  end if;
  select case
      when length(trim(coalesce(l ->> 'description', ''))) = 0 then case when p_buying
        then 'Write down what was bought in every line' else 'Write down what is sold in every line' end
      when coalesce((l ->> 'quantity')::numeric, 0) <= 0 then 'The quantity must be greater than zero'
      when (l ->> 'quantity')::numeric <> round((l ->> 'quantity')::numeric, 4) then 'A quantity has at most four decimals'
      when coalesce((l ->> 'price')::bigint, -1) < 0 then 'Enter the price of every line'
      when coalesce((l ->> 'discount')::numeric, 0) not between 0 and 100 then 'A discount is between 0 and 100 percent'
      when not {{schema}}.fits_line((l ->> 'account')::uuid, p_buying) then case when p_buying
        then 'Choose a category for every line' else 'Choose an income category' end
      when (l ->> 'tax') is not null and not exists (select 1 from {{schema}}.tax_rates r
        where r.tax_id = (l ->> 'tax')::uuid and r.valid_from <= p_date) then 'This tax has no rate on the day of the document'
      else 'The tax of a line is not right'
    end into v_bad
  from jsonb_array_elements(p_lines) with ordinality as x (l, n)
  where length(trim(coalesce(l ->> 'description', ''))) = 0
    or coalesce((l ->> 'quantity')::numeric, 0) <= 0
    or (l ->> 'quantity')::numeric <> round((l ->> 'quantity')::numeric, 4)
    or coalesce((l ->> 'price')::bigint, -1) < 0
    or coalesce((l ->> 'discount')::numeric, 0) not between 0 and 100
    or not {{schema}}.fits_line((l ->> 'account')::uuid, p_buying)
    or ((l ->> 'tax') is not null and not exists (select 1 from {{schema}}.tax_rates r
      where r.tax_id = (l ->> 'tax')::uuid and r.valid_from <= p_date))
    -- The tax as the supplier wrote it, also a line that is only tax.
    or ((l ->> 'tax_amount') is not null and (not p_buying or (l ->> 'tax') is null
      or (l ->> 'tax_amount')::bigint not between 0 and 9007199254740991
      or (p_included and (l ->> 'tax_amount')::bigint > {{schema}}.divide_rounded((l ->> 'quantity')::numeric
        * (l ->> 'price')::bigint * (100 - round(coalesce((l ->> 'discount')::numeric, 0), 2)), 100))))
  order by n limit 1;
  if found then
    raise exception '%', v_bad using errcode = '23514';
  end if;
  return query
  with raw as materialized (
    select n::int as n, l, r.id as rate_id, r.name, r.percent,
      {{schema}}.check_minor({{schema}}.divide_rounded((l ->> 'quantity')::numeric * (l ->> 'price')::bigint
        * (100 - round(coalesce((l ->> 'discount')::numeric, 0), 2)), 100)) as shown,
      (l ->> 'tax_amount')::bigint as given
    from jsonb_array_elements(p_lines) with ordinality as x (l, n)
    left join lateral (
      select * from {{schema}}.rate_of_tax((l ->> 'tax')::uuid, p_date)) r on true
  ),
  taxed as (
    select u.n, u.tax from (
      select array_agg(w.n order by w.n) as ns, {{schema}}.split_minor(
        {{schema}}.check_minor({{schema}}.divide_rounded(sum(w.shown) * w.percent,
          case when p_included then 100 + w.percent else 100 end)),
        array_agg(w.shown::numeric order by w.n)) as parts
      from raw w where w.rate_id is not null and w.given is null and v_rounding = 'invoice' group by w.rate_id, w.percent
    ) g, unnest(g.ns, g.parts) as u (n, tax)
    union all
    select w.n, {{schema}}.check_minor({{schema}}.divide_rounded(w.shown * w.percent,
      case when p_included then 100 + w.percent else 100 end))
    from raw w where w.rate_id is not null and w.given is null and v_rounding = 'line'
    union all
    select w.n, w.given from raw w where w.given is not null
  )
  select w.n, (w.l ->> 'item')::uuid, trim(w.l ->> 'description'), nullif(trim(coalesce(w.l ->> 'note', '')), ''),
    (w.l ->> 'quantity')::numeric, (w.l ->> 'price')::bigint, round(coalesce((w.l ->> 'discount')::numeric, 0), 2),
    (w.l ->> 'tax')::uuid, w.rate_id, w.name, w.percent,
    case when p_included then w.shown - coalesce(t.tax, 0) else w.shown end, coalesce(t.tax, 0),
    coalesce((w.l ->> 'account')::uuid, {{schema}}.account_for('sales'))
  from raw w left join taxed t on t.n = w.n order by w.n;
end;
$$;

-- How to pay (FIN-88) --------------------------------------------------------------------------------

-- Bank accounts and mobile money numbers of the business that are printed on invoices. A new one or
-- a changed one counts only after a second person has confirmed it.
create table {{schema}}.pay_details (
  id uuid primary key,
  kind text not null check (kind in ('bank', 'mobile_money', 'other')),
  -- The bank or the company.
  company text not null check (length(trim(company)) between 1 and 80),
  holder text not null check (length(trim(holder)) between 1 and 120),
  number text not null check (length(trim(number)) between 1 and 60),
  note text check (length(note) <= 200),
  state text not null default 'waiting' check (state in ('waiting', 'confirmed', 'replaced', 'removed')),
  replaces_id uuid references {{schema}}.pay_details (id),
  confirmed_at timestamptz,
  confirmed_by uuid,
  -- There was no second person (business.one_person).
  confirmed_alone boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (state <> 'confirmed' or confirmed_at is not null)
);

create function {{schema}}.pay_detail_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['state', 'confirmed_at', 'confirmed_by', 'confirmed_alone'];
begin
  if (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'Payment details never change. Add the new ones.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger pay_details_fixed before update on {{schema}}.pay_details
  for each row execute function {{schema}}.pay_detail_fixed();
create trigger pay_details_kept before delete on {{schema}}.pay_details
  for each row execute function {{schema}}.never_delete();

create function {{schema}}.add_pay_detail(
  p_id uuid, p_kind text, p_company text, p_holder text, p_number text, p_note text default null,
  p_replaces_id uuid default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  if p_replaces_id is not null and not exists (
    select 1 from {{schema}}.pay_details where id = p_replaces_id and state = 'confirmed') then
    raise exception 'These payment details are not in use any more.' using errcode = '23514';
  end if;
  insert into {{schema}}.pay_details (id, kind, company, holder, number, note, replaces_id)
  values (p_id, p_kind, trim(p_company), trim(p_holder), trim(p_number), nullif(trim(coalesce(p_note, '')), ''), p_replaces_id)
  on conflict (id) do nothing;
  return p_id;
end;
$$;

create function {{schema}}.confirm_pay_detail(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d {{schema}}.pay_details;
  v_one boolean := (select one_person from {{schema}}.business);
begin
  perform {{schema}}.require_office();
  select * into d from {{schema}}.pay_details where id = p_id for update;
  if not found then
    raise exception 'Payment details not found' using errcode = 'P0002';
  end if;
  if d.state = 'confirmed' then
    return;
  end if;
  if d.state <> 'waiting' then
    raise exception 'These payment details are not in use any more.' using errcode = '23514';
  end if;
  if d.created_by is not distinct from (select auth.uid()) and not v_one then
    raise exception 'A second person has to confirm this.' using errcode = '42501', detail = 'second_person';
  end if;
  if d.replaces_id is not null then
    update {{schema}}.pay_details set state = 'replaced' where id = d.replaces_id and state = 'confirmed';
    if not found then
      raise exception 'These payment details are not in use any more.' using errcode = '23514';
    end if;
  end if;
  update {{schema}}.pay_details set state = 'confirmed', confirmed_at = {{schema}}.clock(), confirmed_by = auth.uid(),
    confirmed_alone = d.created_by is not distinct from (select auth.uid())
  where id = p_id;
end;
$$;

-- Taking details away needs nobody else: no money can go to a wrong place that way.
create function {{schema}}.remove_pay_detail(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  update {{schema}}.pay_details set state = 'removed' where id = p_id and state in ('waiting', 'confirmed');
end;
$$;

-- The look of the documents (FIN-96) --------------------------------------------------------------------

create table {{schema}}.document_look (
  id boolean primary key default true check (id),
  layout text not null default 'classic' check (layout in ('classic', 'band', 'plain')),
  color text not null default '#2c2f8f' check (color ~ '^#[0-9a-f]{6}$'),
  -- What an invoice is called: some countries ask for "Tax invoice".
  invoice_title text not null default 'Invoice' check (length(trim(invoice_title)) between 1 and 40),
  invoice_prefix text not null default 'INV-' check (invoice_prefix ~ '^[A-Z0-9/-]{0,10}$'),
  quote_prefix text not null default 'QUO-' check (quote_prefix ~ '^[A-Z0-9/-]{0,10}$'),
  credit_note_prefix text not null default 'CN-' check (credit_note_prefix ~ '^[A-Z0-9/-]{0,10}$'),
  receipt_prefix text not null default 'RCT-' check (receipt_prefix ~ '^[A-Z0-9/-]{0,10}$'),
  -- The words at the bottom.
  invoice_words text check (length(invoice_words) <= 1000),
  quote_words text check (length(quote_words) <= 1000),
  receipt_words text check (length(receipt_words) <= 1000),
  tax_number text check (length(tax_number) <= 60),
  show_quantity boolean not null default true,
  show_price boolean not null default true,
  show_tax boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create function {{schema}}.save_document_look(p jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  insert into {{schema}}.document_look as d (id) values (true) on conflict (id) do nothing;
  update {{schema}}.document_look d set
    layout = coalesce(p ->> 'layout', d.layout),
    color = lower(coalesce(p ->> 'color', d.color)),
    invoice_title = trim(coalesce(p ->> 'invoice_title', d.invoice_title)),
    invoice_prefix = upper(trim(coalesce(p ->> 'invoice_prefix', d.invoice_prefix))),
    quote_prefix = upper(trim(coalesce(p ->> 'quote_prefix', d.quote_prefix))),
    credit_note_prefix = upper(trim(coalesce(p ->> 'credit_note_prefix', d.credit_note_prefix))),
    receipt_prefix = upper(trim(coalesce(p ->> 'receipt_prefix', d.receipt_prefix))),
    invoice_words = case when p ? 'invoice_words' then nullif(trim(p ->> 'invoice_words'), '') else d.invoice_words end,
    quote_words = case when p ? 'quote_words' then nullif(trim(p ->> 'quote_words'), '') else d.quote_words end,
    receipt_words = case when p ? 'receipt_words' then nullif(trim(p ->> 'receipt_words'), '') else d.receipt_words end,
    tax_number = case when p ? 'tax_number' then nullif(trim(p ->> 'tax_number'), '') else d.tax_number end,
    show_quantity = coalesce((p ->> 'show_quantity')::boolean, d.show_quantity),
    show_price = coalesce((p ->> 'show_price')::boolean, d.show_price),
    show_tax = coalesce((p ->> 'show_tax')::boolean, d.show_tax)
  where d.id;
end;
$$;

-- The look, or the way it starts before anybody chose one.
create function {{schema}}.look()
returns {{schema}}.document_look language plpgsql stable security definer set search_path = '' as $$
declare
  d {{schema}}.document_look;
begin
  select * into d from {{schema}}.document_look;
  if not found then
    select * into d from jsonb_populate_record(null::{{schema}}.document_look, '{"id": true, "layout": "classic",
      "color": "#2c2f8f", "invoice_title": "Invoice", "invoice_prefix": "INV-", "quote_prefix": "QUO-",
      "credit_note_prefix": "CN-", "receipt_prefix": "RCT-", "show_quantity": true, "show_price": true,
      "show_tax": true}');
  end if;
  return d;
end;
$$;

-- The next number of a kind of document, for a business that goes on from its old paper. Only upwards.
create function {{schema}}.set_next_number(p_kind text, p_next bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := case p_kind when 'invoice' then 'sales_invoice' when 'quote' then 'quote'
    when 'credit_note' then 'credit_note' when 'receipt' then 'receipt' end;
begin
  perform {{schema}}.require_manager();
  if v_name is null or p_next is null or p_next < 1 or p_next > 999999999 then
    raise exception 'Enter the next number' using errcode = '23514';
  end if;
  insert into {{schema}}.number_sequences as n (name, last_number) values (v_name, p_next - 1)
  on conflict (name) do update set last_number = excluded.last_number where n.last_number <= excluded.last_number;
  if not found then
    raise exception 'This number was used already. Choose a higher one.' using errcode = '23514';
  end if;
end;
$$;

-- The numbers the next documents get, for the settings.
create function {{schema}}.next_numbers()
returns table (kind text, next bigint) language plpgsql stable security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  return query
    select k.kind, coalesce(n.last_number, 0) + 1
    from (values ('invoice', 'sales_invoice'), ('quote', 'quote'), ('credit_note', 'credit_note'),
      ('receipt', 'receipt')) k (kind, name)
    left join {{schema}}.number_sequences n on n.name = k.name;
end;
$$;

-- Internal: names, addresses, look and how to pay, as they are at this moment. A document that is
-- sent keeps its own copy.
create function {{schema}}.paper_of(p_contact_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'seller', (select jsonb_build_object('name', s.org_name, 'address', s.address, 'phone', s.phone,
      'email', s.email, 'tagline', s.letterhead_text, 'logo', s.logo_path, 'tax_number', k.tax_number)
      from {{schema}}.settings s),
    'buyer', (select jsonb_build_object('name', c.name, 'address', c.address, 'phone', c.phone,
      'email', c.email, 'tax_number', c.tax_number) from {{schema}}.counterparties c where c.id = p_contact_id),
    'look', to_jsonb(k) - array['id', 'created_by', 'created_at', 'is_seed'],
    'pay', coalesce((select jsonb_agg(jsonb_build_object('kind', d.kind, 'company', d.company,
      'holder', d.holder, 'number', d.number, 'note', d.note) order by d.kind, d.created_at, d.id)
      from {{schema}}.pay_details d where d.state = 'confirmed'), '[]'))
  from {{schema}}.look() k;
$$;

create function {{schema}}.full_number(p_prefix text, p_number bigint)
returns text language sql immutable set search_path = '' as $$
  select p_prefix || lpad(p_number::text, greatest(6, length(p_number::text)), '0');
$$;

-- Invoices ----------------------------------------------------------------------------------------------

-- Internal: the lines of a draft are worked out and saved as a whole.
create function {{schema}}.fill_sales_lines(p_id uuid, p_lines jsonb, p_date date, p_included boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from {{schema}}.sales_lines where invoice_id = p_id;
  insert into {{schema}}.sales_lines (
    invoice_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id,
    tax_rate_id, tax_name, tax_percent, amount_minor, tax_minor, account_id
  )
  select p_id, l.* from (
    select x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id,
      x.tax_rate_id, x.tax_name, x.tax_percent, x.amount_minor, x.tax_minor, x.account_id
    from {{schema}}.price_lines(p_lines, p_date, p_included) x
  ) l;
  update {{schema}}.sales_invoices set
    total_minor = {{schema}}.check_minor(coalesce((
      select sum(l.amount_minor + l.tax_minor) from {{schema}}.sales_lines l where l.invoice_id = p_id), 0)),
    tax_minor = coalesce((select sum(l.tax_minor) from {{schema}}.sales_lines l where l.invoice_id = p_id), 0)
  where id = p_id;
end;
$$;

-- Saves a draft as a whole. `p_lines` as in price_lines(). `p_more`: {date, reference, tax_included,
-- revision}: with `revision` it is refused when somebody else changed the draft in the meantime.
create function {{schema}}.save_sales_invoice(
  p_id uuid, p_contact_id uuid, p_currency text, p_due_date date, p_notes text, p_lines jsonb,
  p_more jsonb default '{}'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old {{schema}}.sales_invoices;
  v_date date := (p_more ->> 'date')::date;
  v_included boolean := coalesce((p_more ->> 'tax_included')::boolean, false);
  v_request text := md5(jsonb_build_array(p_contact_id, p_currency, p_due_date, p_notes, p_lines, p_more - 'revision')::text);
begin
  perform {{schema}}.require_sales();
  select * into v_old from {{schema}}.sales_invoices where id = p_id for update;
  if found then
    if v_old.request = v_request then
      return p_id;
    end if;
    if v_old.status <> 'draft' then
      raise exception 'An invoice that was sent does not change.' using errcode = '23514';
    end if;
    if (p_more ->> 'revision')::int <> v_old.revision then
      raise exception 'Somebody else changed this draft in the meantime.' using errcode = '40001', detail = 'changed';
    end if;
  end if;
  if not exists (select 1 from {{schema}}.counterparties where id = p_contact_id) then
    raise exception 'Choose a customer for the invoice' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p_currency) then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  insert into {{schema}}.sales_invoices as i (
    id, contact_id, currency, issue_date, due_date, notes, reference, tax_included, revision, request
  )
  values (p_id, p_contact_id, p_currency, v_date, p_due_date, nullif(trim(coalesce(p_notes, '')), ''),
    nullif(trim(coalesce(p_more ->> 'reference', '')), ''), v_included, 1, v_request)
  on conflict (id) do update set contact_id = excluded.contact_id, currency = excluded.currency,
    issue_date = excluded.issue_date, due_date = excluded.due_date, notes = excluded.notes,
    reference = excluded.reference, tax_included = excluded.tax_included, revision = i.revision + 1,
    request = excluded.request;
  perform {{schema}}.fill_sales_lines(p_id, p_lines, coalesce(v_date, {{schema}}.business_today()), v_included);
  return p_id;
end;
$$;

-- Internal: a draft gets its number and does not change any more: the next one of the office, or
-- the series and number a device gave it without internet.
create function {{schema}}.number_sales_invoice(
  p_id uuid, p_date date, p_rate numeric, p_rate_divides boolean, p_series text, p_number bigint
)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_date date;
  v_rate record;
  v_number bigint;
  v_lines jsonb;
begin
  perform {{schema}}.require_sales();
  v_date := coalesce(p_date, (select issue_date from {{schema}}.sales_invoices where id = p_id),
    {{schema}}.business_today());
  perform {{schema}}.hold_month(v_date);
  select * into i from {{schema}}.sales_invoices where id = p_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if i.status = 'void' then
    raise exception 'This invoice is cancelled.' using errcode = '23514';
  end if;
  if i.status <> 'draft' then
    return i.number;
  end if;
  select jsonb_agg(jsonb_build_object('item', l.item_id, 'description', l.description, 'note', l.note,
    'quantity', l.quantity, 'price', l.unit_price_minor, 'discount', l.discount_percent, 'tax', l.tax_id,
    'account', l.account_id) order by l.line_no) into v_lines
  from {{schema}}.sales_lines l where l.invoice_id = p_id;
  if v_lines is null then
    raise exception 'An invoice needs at least one line' using errcode = '23514';
  end if;
  if i.due_date < v_date then
    raise exception 'The last day to pay is before the day of the invoice.' using errcode = '23514';
  end if;
  -- The rate of a tax is the one of this day, whenever the draft was written.
  perform {{schema}}.fill_sales_lines(p_id, v_lines, v_date, i.tax_included);
  select * into i from {{schema}}.sales_invoices where id = p_id;
  v_rate := {{schema}}.rate_on(i.currency, v_date, p_rate, p_rate_divides);
  v_number := coalesce(p_number, {{schema}}.next_number('sales_invoice'));
  update {{schema}}.sales_invoices set
    number = v_number, series = p_series, issue_date = v_date, rate = v_rate.rate, rate_divides = v_rate.divides,
    -- A device without internet wrote the usual start.
    prefix = case when p_series = '' then ({{schema}}.look()).invoice_prefix else 'INV-' end,
    paper = {{schema}}.paper_of(i.contact_id),
    base_minor = {{schema}}.convert_minor(i.total_minor, i.currency, {{schema}}.main_currency(),
      v_rate.rate, v_rate.divides),
    status = case when i.total_minor = 0 then 'paid' else 'issued' end
  where id = p_id;
  perform {{schema}}.book_sales_invoice(p_id);
  return v_number;
end;
$$;

-- Finishes a draft. Pressed twice, it answers with the same number.
create function {{schema}}.issue_sales_invoice(
  p_id uuid, p_date date default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns bigint language sql security definer set search_path = '' as $$
  select {{schema}}.number_sales_invoice(p_id, p_date, p_rate, p_rate_divides, '', null);
$$;

-- A draft that is not needed any more. It never had a number.
create function {{schema}}.delete_sales_draft(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_sales();
  perform 1 from {{schema}}.sales_invoices where id = p_id and status = 'draft' for update;
  if not found then
    raise exception 'Only a draft can be deleted.' using errcode = '23514';
  end if;
  update {{schema}}.quotes set invoice_id = null, status = 'sent' where invoice_id = p_id;
  delete from {{schema}}.sales_lines where invoice_id = p_id;
  delete from {{schema}}.sales_invoices where id = p_id;
end;
$$;

-- What a tax office or its device gave an invoice (FIN-91). It arrives later and is added once. A
-- cancelled invoice takes it too, because the tax office knows that invoice.
create table {{schema}}.tax_office_marks (
  invoice_id uuid primary key references {{schema}}.sales_invoices (id),
  number text not null check (length(trim(number)) between 1 and 120),
  code text check (length(code) <= 2000),
  marked_at timestamptz not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create trigger tax_office_marks_fixed before update or delete on {{schema}}.tax_office_marks
  for each row execute function {{schema}}.never_change();

create function {{schema}}.add_tax_office_mark(p_invoice_id uuid, p_number text, p_code text, p_marked_at timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m {{schema}}.tax_office_marks;
begin
  perform {{schema}}.require_office();
  perform 1 from {{schema}}.sales_invoices where id = p_invoice_id and status <> 'draft' for share;
  if not found then
    raise exception 'Send the invoice first.' using errcode = '23514';
  end if;
  insert into {{schema}}.tax_office_marks (invoice_id, number, code, marked_at)
  values (p_invoice_id, trim(p_number), nullif(trim(coalesce(p_code, '')), ''), p_marked_at)
  on conflict (invoice_id) do nothing;
  if not found then
    select * into m from {{schema}}.tax_office_marks where invoice_id = p_invoice_id;
    if m.number <> trim(p_number) or m.code is distinct from nullif(trim(coalesce(p_code, '')), '')
      or m.marked_at <> p_marked_at then
      raise exception 'This invoice already has a number of the tax office.' using errcode = '23505';
    end if;
  end if;
end;
$$;

-- What was paid of each line --------------------------------------------------------------------------------

-- Credit of a customer: a deposit, money that was too much, or a credit note for something already
-- paid. It has the id of the payment or credit note it comes from (FIN-20).
create table {{schema}}.customer_credits (
  id uuid primary key,
  source text not null check (source in ('payment', 'credit_note')),
  contact_id uuid not null references {{schema}}.counterparties (id),
  since date not null,
  currency text not null references {{schema}}.currencies (code),
  amount_minor bigint not null check (amount_minor between 1 and 9007199254740991),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  used_minor bigint not null default 0,
  used_base bigint not null default 0,
  status text not null default 'posted' check (status in ('posted', 'void')),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (used_minor between 0 and amount_minor),
  check (status = 'posted' or used_minor = 0)
);
create index customer_credits_open_idx on {{schema}}.customer_credits (contact_id, currency)
  where status = 'posted' and used_minor < amount_minor;

create function {{schema}}.customer_credit_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['used_minor', 'used_base', 'status'];
begin
  if tg_op = 'DELETE' then
    raise exception 'Credit of a customer is never deleted.' using errcode = '23514';
  end if;
  if old.status = 'void' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'Credit of a customer does not change.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger customer_credits_fixed before update or delete on {{schema}}.customer_credits
  for each row execute function {{schema}}.customer_credit_fixed();
alter table {{schema}}.allocations add foreign key (credit_id) references {{schema}}.customer_credits (id);
create index allocations_credit_idx on {{schema}}.allocations (credit_id) where credit_id is not null;

create table {{schema}}.credit_notes (
  id uuid primary key,
  number bigint not null unique check (number > 0),
  prefix text not null default 'CN-' check (prefix ~ '^[A-Z0-9/-]{0,10}$'),
  invoice_id uuid not null references {{schema}}.sales_invoices (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  issue_date date not null,
  reason text not null check (length(trim(reason)) between 1 and 500),
  total_minor bigint not null check (total_minor between 1 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and total_minor),
  base_minor bigint not null check (base_minor between 0 and 9007199254740991),
  -- The part that was paid already and became credit of the customer.
  credit_minor bigint not null default 0 check (credit_minor between 0 and total_minor),
  paper jsonb not null,
  request text not null,
  status text not null default 'issued' check (status in ('issued', 'void')),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index credit_notes_invoice_idx on {{schema}}.credit_notes (invoice_id);
create index credit_notes_contact_idx on {{schema}}.credit_notes (contact_id, issue_date);
alter table {{schema}}.allocations add foreign key (credit_note_id) references {{schema}}.credit_notes (id);

create table {{schema}}.credit_note_lines (
  credit_note_id uuid not null references {{schema}}.credit_notes (id),
  line_no int not null check (line_no > 0),
  sales_line_id uuid not null references {{schema}}.sales_lines (id),
  description text not null,
  -- Empty when only the price became lower.
  quantity numeric(14, 4) check (quantity > 0),
  -- Without tax, and the tax.
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and 9007199254740991),
  tax_rate_id uuid references {{schema}}.tax_rates (id),
  tax_name text,
  tax_percent numeric(7, 4),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  primary key (credit_note_id, line_no),
  unique (credit_note_id, sales_line_id)
);
create index credit_note_lines_line_idx on {{schema}}.credit_note_lines (sales_line_id);

create function {{schema}}.credit_note_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'void_reason', 'voided_at', 'voided_by'];
begin
  if tg_op = 'DELETE' then
    raise exception 'A credit note is never deleted. Cancel it instead.' using errcode = '23514';
  end if;
  if old.status = 'void' or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free) then
    raise exception 'A credit note does not change.' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger credit_notes_fixed before update or delete on {{schema}}.credit_notes
  for each row execute function {{schema}}.credit_note_fixed();
create trigger credit_note_lines_fixed before update or delete on {{schema}}.credit_note_lines
  for each row execute function {{schema}}.never_change();

-- Internal: whose document it is, and whether it is a bill. Bills come with 0007.
create function {{schema}}.document_owner(p_id uuid, out bill boolean, out contact_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  select false, i.contact_id into bill, contact_id from {{schema}}.sales_invoices i where i.id = p_id;
  if not found then
    select true, b.contact_id into bill, contact_id from {{schema}}.bills b where b.id = p_id;
  end if;
end;
$$;

-- Internal: every line of an invoice or bill in two parts, what was earned or cost and its tax, less
-- what was credited, with what was paid of it. For the reports on paid basis (FIN-31).
create function {{schema}}.document_parts(p_id uuid)
returns table (n int, line_id uuid, account_id uuid, tax_rate_id uuid, was bigint, amount bigint, paid bigint, paid_base bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not ({{schema}}.document_owner(p_id)).bill then
    return query
    select (row_number() over (order by l.line_no, x.is_tax))::int, l.id, x.account_id, x.tax_rate_id, x.amount,
      x.amount - coalesce((select sum(case when x.is_tax then c.tax_minor else c.amount_minor end)
        from {{schema}}.credit_note_lines c join {{schema}}.credit_notes k on k.id = c.credit_note_id
        where c.sales_line_id = l.id and k.status = 'issued'), 0)::bigint,
      coalesce(p.amount, 0)::bigint, coalesce(p.base, 0)::bigint
    from {{schema}}.sales_lines l
    cross join lateral (values
      (false, l.account_id, null::uuid, l.amount_minor),
      (true, {{schema}}.account_for('tax_collected'), l.tax_rate_id, l.tax_minor)
    ) x (is_tax, account_id, tax_rate_id, amount)
    left join lateral (
      select sum(d.amount_minor) as amount, sum(d.base_credit_minor - d.base_debit_minor) as base
      from {{schema}}.paid_lines d where d.source_line_id = l.id and (d.tax_rate_id is not null) = x.is_tax
    ) p on true
    where l.invoice_id = p_id and x.amount > 0;
  else
    -- Tax that may not be claimed back is a part of the cost.
    return query
    select (row_number() over (order by l.line_no, x.is_tax))::int, l.id, x.account_id, x.tax_rate_id, x.amount,
      x.amount - coalesce((select sum(case when x.is_tax then c.tax_minor - c.cost_tax_minor else c.amount_minor + c.cost_tax_minor end)
        from {{schema}}.supplier_note_lines c join {{schema}}.supplier_notes k on k.id = c.note_id
        where c.bill_line_id = l.id and k.status = 'issued'), 0)::bigint,
      coalesce(p.amount, 0)::bigint, coalesce(p.base, 0)::bigint
    from {{schema}}.bill_lines l
    cross join lateral (values
      (false, l.account_id, null::uuid, l.amount_minor + l.cost_tax_minor),
      (true, {{schema}}.account_for('tax_paid'), l.tax_rate_id, l.tax_minor - l.cost_tax_minor)
    ) x (is_tax, account_id, tax_rate_id, amount)
    left join lateral (
      select sum(d.amount_minor) as amount, sum(d.base_debit_minor - d.base_credit_minor) as base
      from {{schema}}.paid_lines d where d.source_line_id = l.id and (d.tax_rate_id is not null) = x.is_tax
    ) p on true
    where l.bill_id = p_id and x.amount > 0;
  end if;
end;
$$;

-- Internal: money of `p_base` pays `p_amount_minor` of an invoice or bill. What is still open of every
-- part decides its share, so each one ends at exactly its amount.
create function {{schema}}.spread_paid(p_entry_id uuid, p_date date, p_document_id uuid, p_amount_minor bigint, p_base bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  with parts as materialized (select * from {{schema}}.document_parts(p_document_id)),
  shares as (
    select u.n, u.amount from unnest(
      (select array_agg(p.n order by p.n) from parts p),
      {{schema}}.split_minor(p_amount_minor, (select array_agg((p.amount - p.paid)::numeric order by p.n) from parts p))
    ) as u (n, amount)
  ),
  bases as (
    select u.n, u.base from unnest(
      (select array_agg(s.n order by s.n) from shares s),
      {{schema}}.split_minor(p_base, (select array_agg(s.amount::numeric order by s.n) from shares s))
    ) as u (n, base)
  )
  insert into {{schema}}.paid_lines (
    entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor, base_credit_minor,
    contact_id, tax_rate_id
  )
  select p_entry_id, coalesce((select max(d.line_no) from {{schema}}.paid_lines d where d.entry_id = p_entry_id), 0)
      + row_number() over (order by p.n), p_date, p.account_id, p.line_id, s.amount,
    case when o.bill then b.base else 0 end, case when o.bill then 0 else b.base end, o.contact_id, p.tax_rate_id
  from parts p join shares s on s.n = p.n join bases b on b.n = p.n
  cross join {{schema}}.document_owner(p_document_id) o
  where s.amount > 0 or b.base > 0;
  perform {{schema}}.count_paid_tax(p_entry_id, p_date, p_document_id);
end;
$$;

-- Internal: after a credit note, or when one is taken back, what was paid is divided over the parts
-- again. `p_less` and `p_less_base` were paid but are credit now.
create function {{schema}}.spread_again(p_entry_id uuid, p_date date, p_document_id uuid, p_less bigint, p_less_base bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_ns int[];
  v_weights numeric[];
  v_was numeric[];
  v_paid bigint;
  v_base bigint;
  v_fits boolean;
begin
  select array_agg(p.n order by p.n), array_agg(p.amount::numeric order by p.n), array_agg(p.was::numeric order by p.n),
      sum(p.paid)::bigint - p_less, sum(p.paid_base)::bigint - p_less_base, bool_and(p.paid between 0 and p.amount)
    into v_ns, v_weights, v_was, v_paid, v_base, v_fits
  from {{schema}}.document_parts(p_document_id) p;
  if v_ns is null or (p_less = 0 and p_less_base = 0 and v_fits) then
    perform {{schema}}.count_paid_tax(p_entry_id, p_date, p_document_id);
    return;
  end if;
  insert into {{schema}}.paid_lines (
    entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor, base_credit_minor,
    contact_id, tax_rate_id
  )
  select p_entry_id, coalesce((select max(d.line_no) from {{schema}}.paid_lines d where d.entry_id = p_entry_id), 0)
      + row_number() over (order by p.n), p_date, p.account_id, p.line_id, a.amount - p.paid,
    greatest(case when o.bill then b.base - p.paid_base else p.paid_base - b.base end, 0),
    greatest(case when o.bill then p.paid_base - b.base else b.base - p.paid_base end, 0), o.contact_id, p.tax_rate_id
  from {{schema}}.document_parts(p_document_id) p
  join unnest(v_ns, {{schema}}.split_minor(v_paid, v_weights)) as a (n, amount) on a.n = p.n
  -- When all of it was credited, only a difference of the exchange rate can be left.
  join unnest(v_ns, {{schema}}.split_minor(v_base,
    case when (select sum(w) from unnest(v_weights) w) = 0 then v_was else v_weights end)) as b (n, base) on b.n = p.n
  cross join {{schema}}.document_owner(p_document_id) o
  where a.amount <> p.paid or b.base <> p.paid_base;
  perform {{schema}}.count_paid_tax(p_entry_id, p_date, p_document_id);
end;
$$;

-- Internal: more or less of an invoice is settled.
create function {{schema}}.settle_state(p_invoice_id uuid, p_paid bigint, p_credited bigint)
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.sales_invoices set
    paid_minor = paid_minor + p_paid, credited_minor = credited_minor + p_credited,
    status = case when paid_minor + p_paid + credited_minor + p_credited = total_minor then 'paid'
      when paid_minor + p_paid > 0 then 'partially_paid' else 'issued' end
  where id = p_invoice_id;
$$;

-- Internal: what the open part of an invoice is worth in the books.
create function {{schema}}.open_value(p_invoice_id uuid)
returns bigint language sql stable security definer set search_path = '' as $$
  select i.base_minor - coalesce((select sum(a.base_minor) from {{schema}}.allocations a
    where a.invoice_id = i.id and a.status = 'posted'), 0)::bigint
  from {{schema}}.sales_invoices i where i.id = p_invoice_id;
$$;

-- Internal: the value of `p_part` of `p_rest`. The last part takes everything that is left.
create function {{schema}}.part_value(p_value bigint, p_part bigint, p_rest bigint)
returns bigint language sql immutable set search_path = '' as $$
  select case when p_part = p_rest then p_value
    else {{schema}}.divide_rounded(p_value::numeric * p_part, p_rest)::bigint end;
$$;

-- Money of customers ------------------------------------------------------------------------------------------

-- Money a customer brought or sent, with its receipt. `p_uses`: [{invoice, amount}] says what it
-- pays; the amount is in the currency of the invoice. The rest is credit of the customer, and
-- without uses all of it is a deposit. An invoice can be paid in another currency: then the money
-- pays that one invoice. The same id twice is saved once.
create function {{schema}}.receive_customer_money(
  p_id uuid, p_contact_id uuid, p_amount_minor bigint, p_method text, p_account_id uuid, p_date date,
  p_uses jsonb default '[]', p_reference text default null, p_rate numeric default null,
  p_rate_divides boolean default false
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_contact_id, p_amount_minor, p_account_id, p_date, p_uses)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  v_old {{schema}}.money_entries;
  v_account {{schema}}.accounts;
  e {{schema}}.money_entries;
  v_rate record;
  v_cross boolean := false;
  v_rest bigint;
  v_bases bigint[];
  v_values bigint[] := '{}';
  v_weights numeric[] := '{}';
  v_names text[] := '{}';
  v_lines jsonb;
  v_gain bigint;
  v_entry uuid;
  v_value bigint;
  n int := 0;
  u record;
begin
  perform {{schema}}.require_sales();
  perform {{schema}}.hold_month(v_date);
  -- Whoever pays the same invoices waits here, always in the same order.
  perform 1 from {{schema}}.sales_invoices i
  where i.id in (select (x ->> 'invoice')::uuid from jsonb_array_elements(p_uses) x) order by i.id for update;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return p_id;
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.counterparties where id = p_contact_id) then
    raise exception 'Choose a customer' using errcode = '23514';
  end if;
  v_account := {{schema}}.open_account(p_account_id);
  if (select count(*) <> count(distinct x ->> 'invoice') from jsonb_array_elements(p_uses) x) then
    raise exception 'The same invoice is in the list twice' using errcode = '23514';
  end if;
  v_rest := p_amount_minor;
  for u in
    select (x.u ->> 'invoice')::uuid as id, (x.u ->> 'amount')::bigint as amount, i.id as found, i.contact_id, i.status,
      i.issue_date, i.currency, i.total_minor - i.paid_minor - i.credited_minor as open, {{schema}}.invoice_number(i) as name
    from jsonb_array_elements(p_uses) with ordinality as x (u, n)
    left join {{schema}}.sales_invoices i on i.id = (x.u ->> 'invoice')::uuid order by x.n
  loop
    if u.found is null or u.contact_id <> p_contact_id then
      raise exception 'Invoice not found' using errcode = 'P0002';
    end if;
    if u.status not in ('issued', 'partially_paid') then
      raise exception '%', case u.status when 'draft' then 'Send the invoice first.'
        when 'paid' then 'This invoice is already paid.' else 'This invoice is cancelled.' end using errcode = '23514';
    end if;
    if coalesce(u.amount, 0) <= 0 then
      raise exception 'The amount must be greater than zero' using errcode = '23514';
    end if;
    if u.amount > u.open then
      raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
    end if;
    if v_date < u.issue_date then
      raise exception 'The payment is before the day of the invoice.' using errcode = '23514';
    end if;
    v_cross := v_cross or u.currency <> v_account.currency;
    v_rest := v_rest - u.amount;
    v_value := {{schema}}.part_value({{schema}}.open_value(u.id), u.amount, u.open);
    v_values := v_values || v_value;
    v_weights := v_weights || u.amount::numeric;
    v_names := v_names || u.name;
  end loop;
  if v_cross then
    if cardinality(v_weights) > 1 then
      raise exception 'Money in another currency pays one invoice at a time.' using errcode = '23514';
    end if;
    v_rest := 0;
  end if;
  if v_rest < 0 then
    raise exception 'The invoices together are more than the money that came in.' using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(v_account.currency, v_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
    base_minor, contact_id, memo, reference, request
  ) values (
    p_id, 'in', 'sales_payment', v_date, p_account_id, p_amount_minor, v_account.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, v_account.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    p_contact_id, case cardinality(v_names) when 0 then 'Deposit' when 1 then 'Invoice ' || v_names[1]
      else left('Invoices ' || array_to_string(v_names, ', '), 500) end,
    nullif(trim(coalesce(p_reference, '')), ''), v_request
  ) on conflict (id) do nothing;
  if not found then
    return {{schema}}.receive_customer_money(p_id, p_contact_id, p_amount_minor, p_method, p_account_id, p_date,
      p_uses, p_reference, p_rate, p_rate_divides);
  end if;
  select * into e from {{schema}}.money_entries where id = p_id;
  v_bases := {{schema}}.split_minor(e.base_minor, v_weights || case when v_rest > 0 then array[v_rest::numeric] else '{}' end);
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  select p_id, x.n, x.account_id, x.amount, x.base from (values
    (1, {{schema}}.account_for('customers'), p_amount_minor - v_rest,
      e.base_minor - case when v_rest > 0 then v_bases[cardinality(v_bases)] else 0 end),
    (2, {{schema}}.account_for('customer_credit'), v_rest, case when v_rest > 0 then v_bases[cardinality(v_bases)] else 0 end)
  ) x (n, account_id, amount, base) where x.amount > 0;
  insert into {{schema}}.sales_payments (id, contact_id, method, receipt_number, prefix, paper)
  values (p_id, p_contact_id, p_method, {{schema}}.next_number('receipt'), ({{schema}}.look()).receipt_prefix,
    {{schema}}.paper_of(p_contact_id));

  -- Customers owe less by the value the invoices had; the difference to today's rate is a gain or
  -- a loss (FIN-17).
  v_lines := jsonb_build_array(jsonb_build_object('account', e.account_id, 'currency', e.currency, 'debit', e.amount_minor,
    'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor));
  v_gain := e.base_minor;
  for u in
    select x.n::int as n, i.*, (x.u ->> 'amount')::bigint as amount
    from jsonb_array_elements(p_uses) with ordinality as x (u, n)
    join {{schema}}.sales_invoices i on i.id = (x.u ->> 'invoice')::uuid order by x.n
  loop
    v_lines := v_lines || jsonb_build_object('key', 'customers', 'currency', u.currency, 'credit', u.amount,
      'rate', u.rate, 'divides', u.rate_divides, 'base', v_values[u.n], 'contact', p_contact_id, 'document', u.id);
    v_gain := v_gain - v_values[u.n];
    insert into {{schema}}.allocations (payment_id, invoice_id, allocated_on, amount_minor, base_minor)
    values (p_id, u.id, v_date, u.amount, v_values[u.n]);
  end loop;
  if v_rest > 0 then
    insert into {{schema}}.customer_credits (id, source, contact_id, since, currency, amount_minor, base_minor)
    values (p_id, 'payment', p_contact_id, v_date, e.currency, v_rest, v_bases[cardinality(v_bases)]);
    v_lines := v_lines || jsonb_build_object('key', 'customer_credit', 'currency', e.currency, 'credit', v_rest,
      'rate', e.rate, 'divides', e.rate_divides, 'base', v_bases[cardinality(v_bases)], 'contact', p_contact_id,
      'document', p_id);
    v_gain := v_gain - v_bases[cardinality(v_bases)];
  end if;
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain), 'only_billed', true);
  end if;
  v_entry := {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, 'normal', 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);
  for u in
    select x.n::int as n, (x.u ->> 'invoice')::uuid as id, (x.u ->> 'amount')::bigint as amount
    from jsonb_array_elements(p_uses) with ordinality as x (u, n) order by x.n
  loop
    perform {{schema}}.spread_paid(v_entry, v_date, u.id, u.amount, v_bases[u.n]);
    perform {{schema}}.settle_state(u.id, u.amount, 0);
  end loop;
  return p_id;
end;
$$;

-- A payment of one invoice, with its receipt. More than what is open is refused, unless the rest is
-- kept as credit. `p_settles`: what it pays of an invoice in another currency.
create function {{schema}}.record_sales_payment(
  p_id uuid, p_invoice_id uuid, p_amount_minor bigint, p_method text, p_account_id uuid, p_date date,
  p_reference text default null, p_rate numeric default null, p_rate_divides boolean default false,
  p_keep_rest boolean default false, p_settles bigint default null
)
returns table (receipt_id uuid, receipt_number bigint, invoice_status text)
language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_currency text := (select currency from {{schema}}.accounts where id = p_account_id);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  v_uses jsonb;
begin
  perform {{schema}}.require_sales();
  perform {{schema}}.hold_month(v_date);
  select * into i from {{schema}}.sales_invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if v_currency <> i.currency and p_settles is null and not exists (select 1 from {{schema}}.money_entries where id = p_id) then
    raise exception 'Choose an account in %', i.currency using errcode = '23514';
  end if;
  -- Sent again, it means the same as the first time.
  select jsonb_build_array(jsonb_build_object('invoice', p_invoice_id, 'amount', a.amount_minor)) into v_uses
  from {{schema}}.allocations a where a.payment_id = p_id and a.invoice_id = p_invoice_id;
  if not found then
    v_uses := jsonb_build_array(jsonb_build_object('invoice', p_invoice_id, 'amount', case
      when v_currency <> i.currency then p_settles
      when p_keep_rest and i.status in ('issued', 'partially_paid')
        then least(p_amount_minor, i.total_minor - i.paid_minor - i.credited_minor)
      else p_amount_minor end));
  end if;
  perform {{schema}}.receive_customer_money(p_id, i.contact_id, p_amount_minor, p_method, p_account_id, v_date, v_uses,
    p_reference, p_rate, p_rate_divides);
  return query select p.receipt_id, p.receipt_number, n.status
    from {{schema}}.sales_payments p, {{schema}}.sales_invoices n
    where p.id = p_id and n.id = p_invoice_id;
end;
$$;

-- Internal: the invoices a payment, credit or credit note settled are open again.
create function {{schema}}.unsettle(p_payment_id uuid, p_allocation_id uuid, p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a record;
  v_date date := (select entry_date from {{schema}}.journal_entries where id = p_entry_id);
begin
  for a in
    select * from {{schema}}.allocations
    where (payment_id = p_payment_id or id = p_allocation_id) and status = 'posted' order by invoice_id
  loop
    update {{schema}}.allocations set status = 'void' where id = a.id;
    perform {{schema}}.settle_state(a.invoice_id, -a.amount_minor, 0);
    perform {{schema}}.spread_again(p_entry_id, v_date, a.invoice_id, 0, 0);
  end loop;
end;
$$;

-- Takes a payment back. Its receipt stays, marked as cancelled, and the invoices are open again.
create function {{schema}}.cancel_sales_payment(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select entry_date into v_date from {{schema}}.money_entries where id = p_id and for_kind = 'sales_payment';
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(v_date) then v_date else {{schema}}.business_today() end);
  -- The invoices first and in the same order for everybody, then the credit, then the payment.
  perform 1 from {{schema}}.sales_invoices i where i.id in
    (select x.invoice_id from {{schema}}.allocations x where x.payment_id = p_id) order by i.id for update;
  perform 1 from {{schema}}.customer_credits where id = p_id for update;
  perform 1 from {{schema}}.sales_payments where id = p_id and status = 'posted' for update;
  if not found then
    raise exception 'This payment is already cancelled.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.customer_credits where id = p_id and used_minor > 0) then
    raise exception 'The credit of this payment was used already. Take that back first.' using errcode = '23514';
  end if;
  update {{schema}}.customer_credits set status = 'void' where id = p_id;
  update {{schema}}.sales_payments set status = 'void', void_reason = trim(p_reason) where id = p_id;
  perform {{schema}}.undo_money(p_id, p_reason);
  perform {{schema}}.unsettle(p_id, null, (select j.id from {{schema}}.journal_entries j
    where j.source_kind = 'money' and j.source_id = p_id and j.purpose = 'reversal'));
end;
$$;

-- Internal: takes a part of a credit, which is held until the end. Answers with its value.
create function {{schema}}.take_credit(p_credit_id uuid, p_amount_minor bigint, p_date date)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  c {{schema}}.customer_credits;
  v_value bigint;
begin
  select * into c from {{schema}}.customer_credits where id = p_credit_id for update;
  if not found or c.status = 'void' then
    raise exception 'This credit does not exist any more.' using errcode = '23514';
  end if;
  if coalesce(p_amount_minor, 0) <= 0 then
    raise exception 'The amount must be greater than zero' using errcode = '23514';
  end if;
  if p_amount_minor > c.amount_minor - c.used_minor then
    raise exception 'This is more than what is left of the credit.' using errcode = '23514', detail = 'more_than_credit';
  end if;
  if p_date < c.since then
    raise exception 'The credit is from a later day.' using errcode = '23514';
  end if;
  v_value := {{schema}}.part_value(c.base_minor - c.used_base, p_amount_minor, c.amount_minor - c.used_minor);
  update {{schema}}.customer_credits set used_minor = used_minor + p_amount_minor, used_base = used_base + v_value
  where id = p_credit_id;
  return v_value;
end;
$$;

-- Uses a deposit or other credit for an invoice of the same customer. `p_id` is the id of this step.
create function {{schema}}.use_credit(p_id uuid, p_credit_id uuid, p_invoice_id uuid, p_amount_minor bigint, p_date date default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_date date := coalesce(p_date, {{schema}}.business_today());
  i {{schema}}.sales_invoices;
  c {{schema}}.customer_credits;
  a {{schema}}.allocations;
  v_credit_value bigint;
  v_value bigint;
  v_gain bigint;
  v_lines jsonb;
  v_entry uuid;
begin
  perform {{schema}}.require_sales();
  perform {{schema}}.hold_month(v_date);
  select * into i from {{schema}}.sales_invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  select * into a from {{schema}}.allocations where id = p_id;
  if found then
    if a.credit_id is distinct from p_credit_id or a.invoice_id <> p_invoice_id or a.amount_minor <> p_amount_minor then
      raise exception 'This was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  if i.status not in ('issued', 'partially_paid') then
    raise exception '%', case i.status when 'draft' then 'Send the invoice first.'
      when 'paid' then 'This invoice is already paid.' else 'This invoice is cancelled.' end using errcode = '23514';
  end if;
  select * into c from {{schema}}.customer_credits where id = p_credit_id;
  if c.contact_id is distinct from i.contact_id or c.currency is distinct from i.currency then
    raise exception 'This credit belongs to another customer or currency.' using errcode = '23514';
  end if;
  if p_amount_minor > i.total_minor - i.paid_minor - i.credited_minor then
    raise exception 'This is more than what is still open.' using errcode = '23514', detail = 'more_than_open';
  end if;
  if v_date < i.issue_date then
    raise exception 'The payment is before the day of the invoice.' using errcode = '23514';
  end if;
  v_credit_value := {{schema}}.take_credit(p_credit_id, p_amount_minor, v_date);
  v_value := {{schema}}.part_value({{schema}}.open_value(p_invoice_id), p_amount_minor,
    i.total_minor - i.paid_minor - i.credited_minor);
  insert into {{schema}}.allocations (id, credit_id, invoice_id, allocated_on, amount_minor, base_minor)
  values (p_id, p_credit_id, p_invoice_id, v_date, p_amount_minor, v_value);
  v_gain := v_credit_value - v_value;
  v_lines := jsonb_build_array(
    jsonb_build_object('key', 'customer_credit', 'currency', i.currency, 'debit', p_amount_minor,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_credit_value, 'contact', i.contact_id, 'document', p_credit_id),
    jsonb_build_object('key', 'customers', 'currency', i.currency, 'credit', p_amount_minor,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_value, 'contact', i.contact_id, 'document', i.id));
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain), 'only_billed', true);
  end if;
  v_entry := {{schema}}.book(v_date, 'credit_use', p_id, v_lines, 'Credit used for ' || {{schema}}.invoice_number(i));
  perform {{schema}}.spread_paid(v_entry, v_date, p_invoice_id, p_amount_minor, v_credit_value);
  perform {{schema}}.settle_state(p_invoice_id, p_amount_minor, 0);
end;
$$;

-- The credit is free again and the invoice open.
create function {{schema}}.cancel_credit_use(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  a {{schema}}.allocations;
  v_booked uuid;
  v_value bigint;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into a from {{schema}}.allocations where id = p_id and credit_id is not null;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(a.allocated_on) then a.allocated_on else {{schema}}.business_today() end);
  perform 1 from {{schema}}.sales_invoices where id = a.invoice_id for update;
  perform 1 from {{schema}}.customer_credits where id = a.credit_id for update;
  if (select status from {{schema}}.allocations where id = p_id) = 'void' then
    raise exception 'This is already cancelled.' using errcode = '23514';
  end if;
  select j.id, l.base_debit_minor into v_booked, v_value
  from {{schema}}.journal_entries j join {{schema}}.journal_lines l on l.entry_id = j.id and l.document_id = a.credit_id
  where j.source_kind = 'credit_use' and j.source_id = p_id and j.purpose = 'booking';
  update {{schema}}.customer_credits set used_minor = used_minor - a.amount_minor, used_base = used_base - v_value
  where id = a.credit_id;
  perform {{schema}}.unsettle(null, p_id, {{schema}}.book_reversal(v_booked, trim(p_reason), null, 'reversal'));
end;
$$;

-- Money given back to a customer, always from their credit: something that was sold needs a credit
-- note first, and a deposit that was used cannot be paid out again (FIN-20).
create table {{schema}}.refunds (
  -- The same id as the money that went out.
  id uuid primary key references {{schema}}.money_entries (id),
  credit_id uuid not null references {{schema}}.customer_credits (id),
  contact_id uuid not null references {{schema}}.counterparties (id),
  method text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  amount_minor bigint not null check (amount_minor > 0),
  -- What that part of the credit was worth in the books.
  credit_base bigint not null check (credit_base >= 0),
  status text not null default 'posted' check (status in ('posted', 'void')),
  void_reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'void') = (length(trim(coalesce(void_reason, ''))) > 0))
);
create index refunds_credit_idx on {{schema}}.refunds (credit_id);
create index refunds_contact_idx on {{schema}}.refunds (contact_id);
create trigger refunds_fixed before update or delete on {{schema}}.refunds
  for each row execute function {{schema}}.settlement_fixed();

create function {{schema}}.refund_customer(
  p_id uuid, p_credit_id uuid, p_amount_minor bigint, p_method text, p_account_id uuid, p_date date,
  p_reference text default null, p_rate numeric default null, p_rate_divides boolean default false
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_credit_id, p_amount_minor, p_account_id, p_date)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  v_old {{schema}}.money_entries;
  v_account {{schema}}.accounts;
  c {{schema}}.customer_credits;
  e {{schema}}.money_entries;
  v_rate record;
  v_value bigint;
  v_gain bigint;
  v_lines jsonb;
begin
  perform {{schema}}.require_office();
  perform {{schema}}.hold_month(v_date);
  select * into c from {{schema}}.customer_credits where id = p_credit_id for update;
  select * into v_old from {{schema}}.money_entries where id = p_id;
  if found then
    if v_old.request is distinct from v_request then
      raise exception 'This payment was already saved with other details.' using errcode = '23505';
    end if;
    return;
  end if;
  v_value := {{schema}}.take_credit(p_credit_id, p_amount_minor, v_date);
  v_account := {{schema}}.open_account(p_account_id);
  if v_account.currency <> c.currency then
    raise exception 'Choose an account in %', c.currency using errcode = '23514';
  end if;
  v_rate := {{schema}}.rate_on(c.currency, v_date, p_rate, p_rate_divides);
  insert into {{schema}}.money_entries (
    id, kind, for_kind, entry_date, account_id, amount_minor, currency, rate, rate_divides,
    base_minor, contact_id, memo, reference, request
  ) values (
    p_id, 'out', 'refund', v_date, p_account_id, p_amount_minor, c.currency, v_rate.rate, v_rate.divides,
    {{schema}}.convert_minor(p_amount_minor, c.currency, {{schema}}.main_currency(), v_rate.rate, v_rate.divides),
    c.contact_id, 'Money given back', nullif(trim(coalesce(p_reference, '')), ''), v_request
  );
  select * into e from {{schema}}.money_entries where id = p_id;
  insert into {{schema}}.money_entry_parts (entry_id, line_no, account_id, amount_minor, base_minor)
  values (p_id, 1, {{schema}}.account_for('customer_credit'), e.amount_minor, e.base_minor);
  insert into {{schema}}.refunds (id, credit_id, contact_id, method, amount_minor, credit_base)
  values (p_id, p_credit_id, c.contact_id, p_method, p_amount_minor, v_value);
  v_gain := v_value - e.base_minor;
  v_lines := jsonb_build_array(
    jsonb_build_object('key', 'customer_credit', 'currency', e.currency, 'debit', e.amount_minor,
      'rate', e.rate, 'divides', e.rate_divides, 'base', v_value, 'contact', c.contact_id, 'document', p_credit_id),
    jsonb_build_object('account', e.account_id, 'currency', e.currency, 'credit', e.amount_minor,
      'rate', e.rate, 'divides', e.rate_divides, 'base', e.base_minor));
  if v_gain <> 0 then
    v_lines := v_lines || jsonb_build_object('key', 'exchange',
      case when v_gain > 0 then 'credit' else 'debit' end, abs(v_gain));
  end if;
  perform {{schema}}.book(e.entry_date, 'money', e.id, v_lines, e.memo, 'normal', 'booking',
    e.happened_at, null, null, e.device_id, e.created_by);
end;
$$;

create function {{schema}}.cancel_refund(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r {{schema}}.refunds;
  v_date date;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into r from {{schema}}.refunds where id = p_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  select entry_date into v_date from {{schema}}.money_entries where id = p_id;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(v_date) then v_date else {{schema}}.business_today() end);
  perform 1 from {{schema}}.customer_credits where id = r.credit_id for update;
  perform 1 from {{schema}}.refunds where id = p_id and status = 'posted' for update;
  if not found then
    raise exception 'This payment is already cancelled.' using errcode = '23514';
  end if;
  update {{schema}}.refunds set status = 'void', void_reason = trim(p_reason) where id = p_id;
  update {{schema}}.customer_credits set used_minor = used_minor - r.amount_minor, used_base = used_base - r.credit_base
  where id = r.credit_id;
  perform {{schema}}.undo_money(p_id, p_reason);
end;
$$;

-- Correcting an invoice --------------------------------------------------------------------------------------

-- A credit note for a part or all of an invoice (FIN-19). `p_lines`: [{line, quantity} or {line, amount}],
-- the amount the way the invoice shows it. First it makes smaller what is still open; what was paid
-- already becomes credit of the customer.
create function {{schema}}.credit_invoice(p_id uuid, p_invoice_id uuid, p_date date, p_reason text, p_lines jsonb)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_request text := md5(jsonb_build_array(p_invoice_id, p_date, p_reason, p_lines)::text);
  v_date date := coalesce(p_date, {{schema}}.business_today());
  i {{schema}}.sales_invoices;
  k {{schema}}.credit_notes;
  l record;
  v_number bigint;
  v_n int := 0;
  v_shown bigint;
  v_part bigint;
  v_part_tax bigint;
  v_rows jsonb := '[]';
  v_sides jsonb := '[]';
  v_total bigint := 0;
  v_tax bigint := 0;
  v_open bigint;
  v_off bigint;
  v_rest bigint;
  v_off_value bigint := 0;
  v_rest_value bigint := 0;
  v_earlier bigint;
  v_earlier_base bigint;
  v_lines jsonb;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(v_date);
  select * into i from {{schema}}.sales_invoices where id = p_invoice_id for update;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  select * into k from {{schema}}.credit_notes where id = p_id;
  if found then
    if k.request <> v_request then
      raise exception 'This credit note was already saved with other details.' using errcode = '23505';
    end if;
    return k.number;
  end if;
  if i.status in ('draft', 'void') then
    raise exception '%', case i.status when 'draft' then 'A draft can still be changed.'
      else 'This invoice is cancelled.' end using errcode = '23514';
  end if;
  if v_date < i.issue_date then
    raise exception 'The credit note is before the day of the invoice.' using errcode = '23514';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0
    or (select count(*) <> count(distinct x ->> 'line') from jsonb_array_elements(p_lines) x)
    or exists (select 1 from jsonb_array_elements(p_lines) x where not exists (
      select 1 from {{schema}}.sales_lines s where s.id = (x ->> 'line')::uuid and s.invoice_id = p_invoice_id)) then
    raise exception 'Choose what is credited' using errcode = '23514';
  end if;

  for l in
    select s.*, (x ->> 'quantity')::numeric as back, (x ->> 'amount')::bigint as asked, w.net as gone, w.tax as gone_tax, w.back as gone_back
    from jsonb_array_elements(p_lines) x
    join {{schema}}.sales_lines s on s.id = (x ->> 'line')::uuid
    cross join lateral (
      select coalesce(sum(n.amount_minor), 0)::bigint as net, coalesce(sum(n.tax_minor), 0)::bigint as tax,
        case when bool_or(n.quantity is null) then null else coalesce(sum(n.quantity), 0) end as back
      from {{schema}}.credit_note_lines n join {{schema}}.credit_notes h on h.id = n.credit_note_id
      where n.sales_line_id = s.id and h.status = 'issued') w
    order by s.line_no
  loop
    -- What the invoice shows for this line, and what is left of it.
    v_shown := l.amount_minor + case when i.tax_included then l.tax_minor else 0 end;
    v_open := v_shown - l.gone - case when i.tax_included then l.gone_tax else 0 end;
    v_part := case
      when l.back is null then l.asked
      when l.back <= 0 then 0
      when l.back + l.gone_back = l.quantity then v_open
      else {{schema}}.check_minor({{schema}}.divide_rounded(v_shown * l.back, l.quantity)) end;
    if coalesce(v_part, 0) <= 0 then
      raise exception 'The amount must be greater than zero' using errcode = '23514';
    end if;
    if v_part > v_open then
      raise exception 'This is more than what is left of "%".', left(l.description, 80) using errcode = '23514', detail = 'more_than_left';
    end if;
    -- The last part of a line takes the rest of its tax.
    v_part_tax := case when v_part = v_open then l.tax_minor - l.gone_tax
      else least({{schema}}.divide_rounded(l.tax_minor::numeric * v_part, v_shown)::bigint, l.tax_minor - l.gone_tax) end;
    if i.tax_included then
      v_part := v_part - v_part_tax;
    end if;
    v_n := v_n + 1;
    v_rows := v_rows || jsonb_build_object('n', v_n, 'line', l.id, 'description', l.description, 'quantity', l.back,
      'amount', v_part, 'tax', v_part_tax, 'account', l.account_id, 'tax_rate', l.tax_rate_id,
      'tax_name', l.tax_name, 'tax_percent', l.tax_percent);
    v_sides := v_sides || jsonb_build_object('account', l.account_id, 'amount', v_part, 'n', v_n);
    if v_part_tax > 0 then
      v_sides := v_sides || jsonb_build_object('account', {{schema}}.tax_account(false, i.tax_when),
        'tax_rate', l.tax_rate_id, 'amount', v_part_tax, 'n', v_n);
    end if;
    v_total := v_total + v_part + v_part_tax;
    v_tax := v_tax + v_part_tax;
  end loop;

  v_open := i.total_minor - i.paid_minor - i.credited_minor;
  v_off := least(v_total, v_open);
  v_rest := v_total - v_off;
  if v_off > 0 then
    v_off_value := {{schema}}.part_value({{schema}}.open_value(p_invoice_id), v_off, v_open);
  end if;
  if v_rest > 0 then
    select coalesce(sum(n.total_minor), 0), coalesce(sum(n.base_minor), 0) into v_earlier, v_earlier_base
    from {{schema}}.credit_notes n where n.invoice_id = p_invoice_id and n.status = 'issued';
    v_rest_value := case when v_earlier + v_total = i.total_minor
      then greatest(i.base_minor - v_earlier_base - v_off_value, 0)
      else {{schema}}.divide_rounded(i.base_minor::numeric * v_rest, i.total_minor)::bigint end;
  end if;
  v_number := {{schema}}.next_number('credit_note');
  insert into {{schema}}.credit_notes (
    id, number, prefix, invoice_id, contact_id, currency, issue_date, reason, total_minor, tax_minor, base_minor,
    credit_minor, paper, request
  ) values (
    p_id, v_number, ({{schema}}.look()).credit_note_prefix, p_invoice_id, i.contact_id, i.currency, v_date, trim(p_reason),
    v_total, v_tax, v_off_value + v_rest_value, v_rest, {{schema}}.paper_of(i.contact_id), v_request
  );
  insert into {{schema}}.credit_note_lines (
    credit_note_id, line_no, sales_line_id, description, quantity, amount_minor, tax_minor, tax_rate_id, tax_name,
    tax_percent, account_id
  )
  select p_id, (r ->> 'n')::int, (r ->> 'line')::uuid, r ->> 'description', (r ->> 'quantity')::numeric,
    (r ->> 'amount')::bigint, (r ->> 'tax')::bigint, (r ->> 'tax_rate')::uuid, r ->> 'tax_name',
    (r ->> 'tax_percent')::numeric, (r ->> 'account')::uuid
  from jsonb_array_elements(v_rows) r;
  v_lines := {{schema}}.sides_of_sale(v_sides, 'debit', v_off_value + v_rest_value, i.currency, i.rate, i.rate_divides, i.contact_id);
  if v_off > 0 then
    insert into {{schema}}.allocations (credit_note_id, invoice_id, allocated_on, amount_minor, base_minor)
    values (p_id, p_invoice_id, v_date, v_off, v_off_value);
    v_lines := v_lines || jsonb_build_object('key', 'customers', 'currency', i.currency, 'credit', v_off,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_off_value, 'contact', i.contact_id, 'document', p_invoice_id);
  end if;
  if v_rest > 0 then
    insert into {{schema}}.customer_credits (id, source, contact_id, since, currency, amount_minor, base_minor)
    values (p_id, 'credit_note', i.contact_id, v_date, i.currency, v_rest, v_rest_value);
    v_lines := v_lines || jsonb_build_object('key', 'customer_credit', 'currency', i.currency, 'credit', v_rest,
      'rate', i.rate, 'divides', i.rate_divides, 'base', v_rest_value, 'contact', i.contact_id, 'document', p_id);
  end if;
  v_entry := {{schema}}.book(v_date, 'credit_note', p_id, v_lines,
    'Credit note ' || {{schema}}.full_number(({{schema}}.look()).credit_note_prefix, v_number) || ' for ' || {{schema}}.invoice_number(i));
  perform {{schema}}.settle_state(p_invoice_id, 0, v_off);
  perform {{schema}}.spread_again(v_entry, v_date, p_invoice_id, v_rest, v_rest_value);
  return v_number;
end;
$$;

-- A credit note that was a mistake. It keeps its number and stays in the list.
create function {{schema}}.cancel_credit_note(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.credit_notes;
  v_booked uuid;
  v_entry uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into k from {{schema}}.credit_notes where id = p_id;
  if not found then
    raise exception 'Credit note not found' using errcode = 'P0002';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(k.issue_date) then k.issue_date else {{schema}}.business_today() end);
  perform 1 from {{schema}}.sales_invoices where id = k.invoice_id for update;
  perform 1 from {{schema}}.customer_credits where id = p_id for update;
  select * into k from {{schema}}.credit_notes where id = p_id for update;
  if k.status = 'void' then
    raise exception 'This credit note is already cancelled.' using errcode = '23514';
  end if;
  if exists (select 1 from {{schema}}.customer_credits where id = p_id and used_minor > 0) then
    raise exception 'The credit of this credit note was used already. Take that back first.' using errcode = '23514';
  end if;
  update {{schema}}.credit_notes set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  update {{schema}}.allocations set status = 'void' where credit_note_id = p_id;
  update {{schema}}.customer_credits set status = 'void' where id = p_id;
  perform {{schema}}.settle_state(k.invoice_id, 0, k.credit_minor - k.total_minor);
  select j.id into v_booked from {{schema}}.journal_entries j
  where j.source_kind = 'credit_note' and j.source_id = p_id and j.purpose = 'booking';
  v_entry := {{schema}}.book_reversal(v_booked, trim(p_reason), null, 'reversal');
  perform {{schema}}.spread_again(v_entry, (select entry_date from {{schema}}.journal_entries where id = v_entry),
    k.invoice_id, 0, 0);
end;
$$;

-- Cancels an invoice nobody has paid. It keeps its number and stays in the list.
create function {{schema}}.cancel_sales_invoice(p_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  i {{schema}}.sales_invoices;
  v_booked uuid;
begin
  perform {{schema}}.require_office();
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into i from {{schema}}.sales_invoices where id = p_id;
  if not found then
    raise exception 'Invoice not found' using errcode = 'P0002';
  end if;
  if i.status = 'draft' then
    raise exception 'A draft is deleted, not cancelled.' using errcode = '23514';
  end if;
  if i.old_number is not null then
    raise exception 'This invoice belongs to the starting balances and is taken back with them.'
      using errcode = '23514';
  end if;
  perform {{schema}}.hold_month(
    case when {{schema}}.month_is_open(i.issue_date) then i.issue_date else {{schema}}.business_today() end);
  select * into i from {{schema}}.sales_invoices where id = p_id for update;
  if i.status = 'void' then
    raise exception 'This invoice is already cancelled.' using errcode = '23514';
  end if;
  if i.paid_minor > 0 then
    raise exception 'Cancel the payments of this invoice first.' using errcode = '23514';
  end if;
  if i.credited_minor > 0 then
    raise exception 'Cancel the credit notes of this invoice first.' using errcode = '23514';
  end if;
  perform set_config('corex.audit_reason', trim(p_reason), true);
  update {{schema}}.sales_invoices set status = 'void', void_reason = trim(p_reason),
    voided_at = {{schema}}.clock(), voided_by = auth.uid()
  where id = p_id;
  perform set_config('corex.audit_reason', '', true);
  select j.id into v_booked from {{schema}}.journal_entries j
  where j.source_kind = 'sales_invoice' and j.source_id = p_id and j.purpose = 'booking';
  if found then
    perform {{schema}}.book_reversal(v_booked, trim(p_reason), null, 'reversal');
  end if;
end;
$$;

-- Quotes --------------------------------------------------------------------------------------------------------

-- An offer. It is never booked. Once sent it does not change; a new version is a new quote.
create table {{schema}}.quotes (
  id uuid primary key,
  number bigint unique check (number > 0),
  prefix text not null default 'QUO-' check (prefix ~ '^[A-Z0-9/-]{0,10}$'),
  contact_id uuid not null references {{schema}}.counterparties (id),
  currency text not null references {{schema}}.currencies (code),
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  issue_date date,
  valid_until date,
  notes text check (length(notes) <= 2000),
  reference text check (length(reference) <= 80),
  tax_included boolean not null default false,
  total_minor bigint not null default 0 check (total_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and total_minor),
  paper jsonb,
  -- The invoice it became.
  invoice_id uuid unique references {{schema}}.sales_invoices (id),
  revision int not null default 0,
  request text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((status = 'draft') = (number is null)),
  check (valid_until is null or issue_date is null or valid_until >= issue_date)
);
create index quotes_contact_idx on {{schema}}.quotes (contact_id, issue_date);

create table {{schema}}.quote_lines (
  id uuid primary key default gen_random_uuid(),
  quote_id uuid not null references {{schema}}.quotes (id),
  line_no int not null check (line_no > 0),
  item_id uuid references {{schema}}.items (id),
  description text not null check (length(trim(description)) between 1 and 500),
  note text check (length(note) <= 1000),
  quantity numeric(14, 4) not null check (quantity > 0),
  unit_price_minor bigint not null check (unit_price_minor between 0 and 9007199254740991),
  discount_percent numeric(5, 2) not null default 0 check (discount_percent between 0 and 100),
  tax_id uuid references {{schema}}.taxes (id),
  tax_rate_id uuid references {{schema}}.tax_rates (id),
  tax_name text,
  tax_percent numeric(7, 4),
  amount_minor bigint not null check (amount_minor between 0 and 9007199254740991),
  tax_minor bigint not null default 0 check (tax_minor between 0 and 9007199254740991),
  account_id uuid not null references {{schema}}.chart_accounts (id),
  unique (quote_id, line_no)
);

create function {{schema}}.quote_fixed()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_free text[] := array['status', 'invoice_id'];
begin
  if old.status <> 'draft' and (tg_op = 'DELETE' or new.status = 'draft'
    or (to_jsonb(new) - v_free) <> (to_jsonb(old) - v_free)) then
    raise exception 'A quote that was sent does not change.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger quotes_fixed before update or delete on {{schema}}.quotes
  for each row execute function {{schema}}.quote_fixed();
create function {{schema}}.quote_line_fixed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from {{schema}}.quotes q
    where q.id = case when tg_op = 'DELETE' then old.quote_id else new.quote_id end and q.status <> 'draft') then
    raise exception 'A quote that was sent does not change.' using errcode = '23514';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger quote_lines_fixed before insert or update or delete on {{schema}}.quote_lines
  for each row execute function {{schema}}.quote_line_fixed();

create function {{schema}}.fill_quote_lines(p_id uuid, p_lines jsonb, p_date date, p_included boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from {{schema}}.quote_lines where quote_id = p_id;
  insert into {{schema}}.quote_lines (
    quote_id, line_no, item_id, description, note, quantity, unit_price_minor, discount_percent, tax_id,
    tax_rate_id, tax_name, tax_percent, amount_minor, tax_minor, account_id
  )
  select p_id, x.line_no, x.item_id, x.description, x.note, x.quantity, x.unit_price_minor, x.discount_percent, x.tax_id,
    x.tax_rate_id, x.tax_name, x.tax_percent, x.amount_minor, x.tax_minor, x.account_id
  from {{schema}}.price_lines(p_lines, p_date, p_included) x;
  update {{schema}}.quotes set
    total_minor = {{schema}}.check_minor(coalesce((
      select sum(l.amount_minor + l.tax_minor) from {{schema}}.quote_lines l where l.quote_id = p_id), 0)),
    tax_minor = coalesce((select sum(l.tax_minor) from {{schema}}.quote_lines l where l.quote_id = p_id), 0)
  where id = p_id;
end;
$$;

create function {{schema}}.save_quote(
  p_id uuid, p_contact_id uuid, p_currency text, p_valid_until date, p_notes text, p_lines jsonb,
  p_more jsonb default '{}'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old {{schema}}.quotes;
  v_date date := (p_more ->> 'date')::date;
  v_included boolean := coalesce((p_more ->> 'tax_included')::boolean, false);
  v_request text := md5(jsonb_build_array(p_contact_id, p_currency, p_valid_until, p_notes, p_lines, p_more - 'revision')::text);
begin
  perform {{schema}}.require_sales();
  select * into v_old from {{schema}}.quotes where id = p_id for update;
  if found then
    if v_old.request = v_request then
      return p_id;
    end if;
    if v_old.status <> 'draft' then
      raise exception 'A quote that was sent does not change.' using errcode = '23514';
    end if;
    if (p_more ->> 'revision')::int <> v_old.revision then
      raise exception 'Somebody else changed this draft in the meantime.' using errcode = '40001', detail = 'changed';
    end if;
  end if;
  if not exists (select 1 from {{schema}}.counterparties where id = p_contact_id) then
    raise exception 'Choose a customer' using errcode = '23514';
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p_currency) then
    raise exception 'Choose the currency' using errcode = '23514';
  end if;
  insert into {{schema}}.quotes as q (
    id, contact_id, currency, issue_date, valid_until, notes, reference, tax_included, revision, request
  )
  values (p_id, p_contact_id, p_currency, v_date, p_valid_until, nullif(trim(coalesce(p_notes, '')), ''),
    nullif(trim(coalesce(p_more ->> 'reference', '')), ''), v_included, 1, v_request)
  on conflict (id) do update set contact_id = excluded.contact_id, currency = excluded.currency,
    issue_date = excluded.issue_date, valid_until = excluded.valid_until, notes = excluded.notes,
    reference = excluded.reference, tax_included = excluded.tax_included, revision = q.revision + 1,
    request = excluded.request;
  perform {{schema}}.fill_quote_lines(p_id, p_lines, coalesce(v_date, {{schema}}.business_today()), v_included);
  return p_id;
end;
$$;

create function {{schema}}.send_quote(p_id uuid, p_date date default null)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  q {{schema}}.quotes;
  v_date date;
  v_number bigint;
  v_lines jsonb;
begin
  perform {{schema}}.require_sales();
  select * into q from {{schema}}.quotes where id = p_id for update;
  if not found then
    raise exception 'Quote not found' using errcode = 'P0002';
  end if;
  if q.status <> 'draft' then
    return q.number;
  end if;
  v_date := coalesce(p_date, q.issue_date, {{schema}}.business_today());
  if q.valid_until < v_date then
    raise exception 'The last day of the quote is before its first.' using errcode = '23514';
  end if;
  select jsonb_agg(jsonb_build_object('item', l.item_id, 'description', l.description, 'note', l.note,
    'quantity', l.quantity, 'price', l.unit_price_minor, 'discount', l.discount_percent, 'tax', l.tax_id,
    'account', l.account_id) order by l.line_no) into v_lines
  from {{schema}}.quote_lines l where l.quote_id = p_id;
  if v_lines is null then
    raise exception 'A quote needs at least one line' using errcode = '23514';
  end if;
  perform {{schema}}.fill_quote_lines(p_id, v_lines, v_date, q.tax_included);
  v_number := {{schema}}.next_number('quote');
  update {{schema}}.quotes set number = v_number, status = 'sent', issue_date = v_date,
    prefix = ({{schema}}.look()).quote_prefix, paper = {{schema}}.paper_of(q.contact_id)
  where id = p_id;
  return v_number;
end;
$$;

create function {{schema}}.answer_quote(p_id uuid, p_accepted boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_sales();
  update {{schema}}.quotes set status = case when p_accepted then 'accepted' else 'declined' end
  where id = p_id and status <> 'draft' and invoice_id is null;
  if not found then
    raise exception 'This quote became an invoice already, or it was not sent.' using errcode = '23514';
  end if;
end;
$$;

-- The quote becomes a draft of an invoice with the same lines. Pressed twice, it is the same invoice.
create function {{schema}}.quote_to_invoice(p_id uuid, p_invoice_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  q {{schema}}.quotes;
  v_lines jsonb;
begin
  perform {{schema}}.require_sales();
  select * into q from {{schema}}.quotes where id = p_id for update;
  if not found or q.status = 'draft' then
    raise exception 'Send the quote first.' using errcode = '23514';
  end if;
  if q.invoice_id is not null then
    return q.invoice_id;
  end if;
  select jsonb_agg(jsonb_build_object('item', l.item_id, 'description', l.description, 'note', l.note,
    'quantity', l.quantity, 'price', l.unit_price_minor, 'discount', l.discount_percent, 'tax', l.tax_id,
    'account', l.account_id) order by l.line_no) into v_lines
  from {{schema}}.quote_lines l where l.quote_id = p_id;
  perform {{schema}}.save_sales_invoice(p_invoice_id, q.contact_id, q.currency,
    {{schema}}.business_today() + (select pay_days from {{schema}}.business), q.notes, v_lines,
    jsonb_build_object('reference', q.reference, 'tax_included', q.tax_included));
  update {{schema}}.quotes set status = 'accepted', invoice_id = p_invoice_id where id = p_id;
  return p_invoice_id;
end;
$$;

create function {{schema}}.delete_quote_draft(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_sales();
  perform 1 from {{schema}}.quotes where id = p_id and status = 'draft' for update;
  if not found then
    raise exception 'Only a draft can be deleted.' using errcode = '23514';
  end if;
  delete from {{schema}}.quote_lines where quote_id = p_id;
  delete from {{schema}}.quotes where id = p_id;
end;
$$;

-- Documents for paper and for the private link -------------------------------------------------------------------------

-- Internal: everything one document says, for the PDF and for the page behind a private link.
create function {{schema}}.document_data(p_kind text, p_id uuid, p_params jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb;
begin
  if p_kind = 'invoice' then
    select jsonb_build_object('kind', 'invoice', 'id', i.id, 'number', case when i.status = 'draft' then null
        else {{schema}}.invoice_number(i) end, 'status', i.status, 'void_reason', i.void_reason,
      'date', i.issue_date, 'due', i.due_date, 'reference', i.reference, 'notes', i.notes, 'currency', i.currency,
      'tax_included', i.tax_included, 'total', i.total_minor, 'tax', i.tax_minor, 'paid', i.paid_minor,
      'credited', i.credited_minor, 'open', i.total_minor - i.paid_minor - i.credited_minor,
      'contact', i.contact_id, 'paper', coalesce(i.paper, {{schema}}.paper_of(i.contact_id)),
      'lines', coalesce((select jsonb_agg(jsonb_build_object('description', l.description, 'note', l.note,
        'quantity', l.quantity, 'price', l.unit_price_minor, 'discount', l.discount_percent, 'tax_name', l.tax_name,
        'tax_percent', l.tax_percent, 'amount', l.amount_minor + case when i.tax_included then l.tax_minor else 0 end)
        order by l.line_no) from {{schema}}.sales_lines l where l.invoice_id = i.id), '[]'),
      'taxes', coalesce((select jsonb_agg(jsonb_build_object('name', t.tax_name, 'percent', t.tax_percent,
        'on', t.net, 'tax', t.tax) order by t.tax_name, t.tax_percent) from (
          select l.tax_name, l.tax_percent, sum(l.amount_minor)::bigint as net, sum(l.tax_minor)::bigint as tax
          from {{schema}}.sales_lines l where l.invoice_id = i.id and l.tax_rate_id is not null
          group by l.tax_name, l.tax_percent) t), '[]'),
      'settled', coalesce((select jsonb_agg(jsonb_build_object('date', a.allocated_on, 'amount', a.amount_minor,
        'kind', case when a.payment_id is not null then 'payment' when a.credit_note_id is not null then 'credit_note' else 'credit' end,
        'number', case when p.id is not null then {{schema}}.full_number(p.prefix, p.receipt_number)
          when k.id is not null then {{schema}}.full_number(k.prefix, k.number) end)
        order by a.allocated_on, a.created_at, a.id)
        from {{schema}}.allocations a left join {{schema}}.sales_payments p on p.id = a.payment_id
        left join {{schema}}.credit_notes k on k.id = a.credit_note_id
        where a.invoice_id = i.id and a.status = 'posted'), '[]'),
      'mark', (select jsonb_build_object('number', m.number, 'code', m.code, 'at', m.marked_at)
        from {{schema}}.tax_office_marks m where m.invoice_id = i.id))
      into v
    from {{schema}}.sales_invoices i where i.id = p_id;
  elsif p_kind = 'quote' then
    select jsonb_build_object('kind', 'quote', 'id', q.id, 'number', case when q.number is not null
        then {{schema}}.full_number(q.prefix, q.number) end, 'status', q.status, 'date', q.issue_date,
      'due', q.valid_until, 'reference', q.reference, 'notes', q.notes, 'currency', q.currency,
      'tax_included', q.tax_included, 'total', q.total_minor, 'tax', q.tax_minor, 'contact', q.contact_id,
      'paper', coalesce(q.paper, {{schema}}.paper_of(q.contact_id)),
      'lines', coalesce((select jsonb_agg(jsonb_build_object('description', l.description, 'note', l.note,
        'quantity', l.quantity, 'price', l.unit_price_minor, 'discount', l.discount_percent, 'tax_name', l.tax_name,
        'tax_percent', l.tax_percent, 'amount', l.amount_minor + case when q.tax_included then l.tax_minor else 0 end)
        order by l.line_no) from {{schema}}.quote_lines l where l.quote_id = q.id), '[]'),
      'taxes', coalesce((select jsonb_agg(jsonb_build_object('name', t.tax_name, 'percent', t.tax_percent,
        'on', t.net, 'tax', t.tax) order by t.tax_name, t.tax_percent) from (
          select l.tax_name, l.tax_percent, sum(l.amount_minor)::bigint as net, sum(l.tax_minor)::bigint as tax
          from {{schema}}.quote_lines l where l.quote_id = q.id and l.tax_rate_id is not null
          group by l.tax_name, l.tax_percent) t), '[]'))
      into v
    from {{schema}}.quotes q where q.id = p_id;
  elsif p_kind = 'credit_note' then
    select jsonb_build_object('kind', 'credit_note', 'id', k.id, 'number', {{schema}}.full_number(k.prefix, k.number),
      'status', k.status, 'void_reason', k.void_reason, 'date', k.issue_date, 'reason', k.reason, 'currency', k.currency,
      'tax_included', i.tax_included, 'total', k.total_minor, 'tax', k.tax_minor, 'credit', k.credit_minor,
      'contact', k.contact_id, 'invoice', {{schema}}.invoice_number(i), 'paper', k.paper,
      'lines', (select jsonb_agg(jsonb_build_object('description', l.description, 'quantity', l.quantity,
        'tax_name', l.tax_name, 'tax_percent', l.tax_percent,
        'amount', l.amount_minor + case when i.tax_included then l.tax_minor else 0 end) order by l.line_no)
        from {{schema}}.credit_note_lines l where l.credit_note_id = k.id),
      'taxes', coalesce((select jsonb_agg(jsonb_build_object('name', t.tax_name, 'percent', t.tax_percent,
        'on', t.net, 'tax', t.tax) order by t.tax_name, t.tax_percent) from (
          select l.tax_name, l.tax_percent, sum(l.amount_minor)::bigint as net, sum(l.tax_minor)::bigint as tax
          from {{schema}}.credit_note_lines l where l.credit_note_id = k.id and l.tax_rate_id is not null
          group by l.tax_name, l.tax_percent) t), '[]'))
      into v
    from {{schema}}.credit_notes k join {{schema}}.sales_invoices i on i.id = k.invoice_id where k.id = p_id;
  elsif p_kind = 'receipt' then
    select jsonb_build_object('kind', 'receipt', 'id', p.id, 'number', {{schema}}.full_number(p.prefix, p.receipt_number),
      'status', p.status, 'void_reason', p.void_reason, 'date', e.entry_date, 'method', p.method, 'reference', e.reference,
      'currency', e.currency, 'total', e.amount_minor, 'contact', p.contact_id,
      'paper', coalesce(p.paper, {{schema}}.paper_of(p.contact_id)),
      -- Also after it was cancelled it says what it was for.
      'uses', coalesce((select jsonb_agg(jsonb_build_object('invoice', {{schema}}.invoice_number(i), 'currency', i.currency,
        'amount', a.amount_minor, 'total', i.total_minor,
        -- What was open after this payment, on its day.
        'open', i.total_minor - (select sum(o.amount_minor) from {{schema}}.allocations o
          where o.invoice_id = i.id and (o.id = a.id or (o.status = 'posted'
            and (o.allocated_on, o.created_at, o.id) < (a.allocated_on, a.created_at, a.id)))))
        order by i.issue_date, i.number)
        from {{schema}}.allocations a join {{schema}}.sales_invoices i on i.id = a.invoice_id where a.payment_id = p.id), '[]'),
      'credit', coalesce((select c.amount_minor from {{schema}}.customer_credits c where c.id = p.id), 0))
      into v
    from {{schema}}.sales_payments p join {{schema}}.money_entries e on e.id = p.id where p.id = p_id;
  elsif p_kind = 'statement' then
    select jsonb_build_object('kind', 'statement', 'id', c.id, 'from', p_params ->> 'from', 'to', p_params ->> 'to',
      'contact', c.id, 'paper', {{schema}}.paper_of(c.id),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('currency', s.currency, 'line', s.line, 'date', s.entry_date,
        'source', s.source_kind, 'what', s.what, 'charged', s.charged, 'paid', s.paid, 'open', s.open) order by s.currency, s.line)
        from {{schema}}.contact_statement(c.id, (p_params ->> 'from')::date, (p_params ->> 'to')::date) s), '[]'))
      into v
    from {{schema}}.counterparties c where c.id = p_id;
  end if;
  -- How amounts and days are written.
  return v || jsonb_build_object('country', (select country from {{schema}}.business));
end;
$$;

-- The same for the office, and for staff who sell.
create function {{schema}}.read_document(p_kind text, p_id uuid, p_params jsonb default '{}')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.may_read_sales() then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
  return {{schema}}.document_data(p_kind, p_id, p_params);
end;
$$;

-- Private links (FIN-21) -------------------------------------------------------------------------------------------------

create table {{schema}}.document_links (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('invoice', 'quote', 'credit_note', 'receipt', 'statement')),
  document_id uuid not null,
  -- The days of a statement.
  params jsonb not null default '{}',
  expires_at timestamptz not null,
  closed_at timestamptz,
  -- When the page was looked at. Nothing about the reader is kept.
  first_seen_at timestamptz,
  last_seen_at timestamptz,
  seen int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index document_links_document_idx on {{schema}}.document_links (document_id);

-- The link itself is shown once and kept nowhere, only its fingerprint. Nobody reads this table, and
-- it is not in the log of changes.
create table {{schema}}.link_keys (
  link_id uuid primary key references {{schema}}.document_links (id),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$')
);

-- Internal: the link that still opens.
create function {{schema}}.open_link(p_token_hash text)
returns uuid language sql stable security definer set search_path = '' as $$
  select k.id from {{schema}}.link_keys h join {{schema}}.document_links k on k.id = h.link_id
  where h.token_hash = p_token_hash and k.closed_at is null and k.expires_at > {{schema}}.clock();
$$;

create function {{schema}}.make_link(p_token_hash text, p_kind text, p_document_id uuid, p_params jsonb default '{}')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_doc jsonb;
  v_id uuid;
begin
  perform {{schema}}.require_sales();
  v_doc := {{schema}}.document_data(p_kind, p_document_id, p_params);
  if v_doc is null or v_doc ->> 'status' = 'draft' then
    raise exception 'Finish the document first.' using errcode = '23514';
  end if;
  insert into {{schema}}.document_links (kind, document_id, params, expires_at)
  values (p_kind, p_document_id, p_params,
    {{schema}}.clock() + make_interval(days => (select link_days from {{schema}}.business)))
  returning id into v_id;
  insert into {{schema}}.link_keys (link_id, token_hash) values (v_id, p_token_hash);
  return v_id;
end;
$$;

-- All links of a document stop working.
create function {{schema}}.close_links(p_document_id uuid)
returns int language plpgsql security definer set search_path = '' as $$
declare
  v_n int;
begin
  perform {{schema}}.require_sales();
  update {{schema}}.document_links set closed_at = {{schema}}.clock()
  where document_id = p_document_id and closed_at is null;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- For the server alone: the document behind a link, or nothing. A closed, ended or unknown link all
-- look the same.
create function {{schema}}.linked_document(p_token_hash text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select {{schema}}.document_data(k.kind, k.document_id, k.params)
  from {{schema}}.document_links k where k.id = {{schema}}.open_link(p_token_hash);
$$;

create function {{schema}}.link_seen(p_token_hash text)
returns void language sql security definer set search_path = '' as $$
  update {{schema}}.document_links set seen = seen + 1, last_seen_at = {{schema}}.clock(),
    first_seen_at = coalesce(first_seen_at, {{schema}}.clock())
  where id = {{schema}}.open_link(p_token_hash);
$$;

-- "I have paid" (FIN-89): a message of the customer. It books nothing.
create table {{schema}}.paid_messages (
  id uuid primary key default gen_random_uuid(),
  link_id uuid not null references {{schema}}.document_links (id),
  invoice_id uuid not null references {{schema}}.sales_invoices (id),
  method text not null check (method in ('cash', 'mobile_money', 'bank', 'other')),
  reference text check (length(reference) <= 120),
  note text check (length(note) <= 500),
  done_at timestamptz,
  done_by uuid,
  created_at timestamptz not null default now()
);
create index paid_messages_open_idx on {{schema}}.paid_messages (invoice_id) where done_at is null;
create index paid_messages_link_idx on {{schema}}.paid_messages (link_id);

create function {{schema}}.leave_paid_message(p_token_hash text, p_method text, p_reference text, p_note text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  k {{schema}}.document_links;
begin
  select * into k from {{schema}}.document_links
  where id = {{schema}}.open_link(p_token_hash) and kind = 'invoice' for update;
  if not found then
    return 'gone';
  end if;
  if not exists (select 1 from {{schema}}.sales_invoices
    where id = k.document_id and status in ('issued', 'partially_paid')) then
    return 'paid';
  end if;
  -- One link cannot fill the list.
  if (select count(*) from {{schema}}.paid_messages where invoice_id = k.document_id and done_at is null) >= 3
    or (select count(*) from {{schema}}.paid_messages where invoice_id = k.document_id) >= 20 then
    return 'enough';
  end if;
  insert into {{schema}}.paid_messages (link_id, invoice_id, method, reference, note)
  values (k.id, k.document_id, p_method, nullif(trim(left(coalesce(p_reference, ''), 120)), ''),
    nullif(trim(left(coalesce(p_note, ''), 500)), ''));
  return 'saved';
end;
$$;

create function {{schema}}.finish_paid_message(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_sales();
  update {{schema}}.paid_messages set done_at = {{schema}}.clock(), done_by = auth.uid() where id = p_id and done_at is null;
end;
$$;

-- Access ---------------------------------------------------------------------------------------------------------------------

do $$
declare
  t text;
  f text;
begin
  foreach t in array array['staff_rights', 'taxes', 'tax_rates', 'items', 'pay_details', 'document_look', 'tax_office_marks',
    'customer_credits', 'credit_notes', 'credit_note_lines', 'refunds', 'quotes', 'quote_lines', 'document_links', 'paid_messages']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
    if t not in ('credit_note_lines', 'quote_lines') then
      execute format('select {{schema}}.enable_audit(%L)', '{{schema}}.' || t);
    end if;
  end loop;
  execute 'alter table {{schema}}.link_keys enable row level security';
  execute 'revoke all on {{schema}}.link_keys from authenticated, service_role';
  -- What everybody needs who writes a document.
  foreach t in array array['taxes', 'tax_rates', 'items'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.is_member()))', t || '_read', t);
  end loop;
  foreach t in array array['document_look', 'pay_details', 'tax_office_marks', 'customer_credits', 'credit_notes',
    'credit_note_lines', 'refunds', 'quotes', 'quote_lines', 'document_links', 'paid_messages'] loop
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.may_read_sales()))', t || '_read', t);
  end loop;
  foreach t in array array['sales_invoices', 'sales_lines', 'sales_payments', 'allocations'] loop
    execute format('drop policy %I on {{schema}}.%I', t || '_read', t);
    execute format('create policy %I on {{schema}}.%I for select to authenticated using ((select {{schema}}.may_read_sales()))', t || '_read', t);
  end loop;
  foreach f in array array[
    'may_sell()',
    'may_read_sales()',
    'set_staff_right(uuid, text, boolean)',
    'save_selling_settings(text, boolean, int, int)',
    'set_one_person(boolean)',
    'save_tax(uuid, text, numeric, date, boolean, numeric, text, text)',
    'save_item(uuid, text, text, text, text, bigint, uuid, uuid, boolean)',
    'add_pay_detail(uuid, text, text, text, text, text, uuid)',
    'confirm_pay_detail(uuid)',
    'remove_pay_detail(uuid)',
    'save_document_look(jsonb)',
    'set_next_number(text, bigint)',
    'next_numbers()',
    'save_sales_invoice(uuid, uuid, text, date, text, jsonb, jsonb)',
    'issue_sales_invoice(uuid, date, numeric, boolean)',
    'delete_sales_draft(uuid)',
    'cancel_sales_invoice(uuid, text)',
    'add_tax_office_mark(uuid, text, text, timestamptz)',
    'receive_customer_money(uuid, uuid, bigint, text, uuid, date, jsonb, text, numeric, boolean)',
    'record_sales_payment(uuid, uuid, bigint, text, uuid, date, text, numeric, boolean, boolean, bigint)',
    'cancel_sales_payment(uuid, text)',
    'use_credit(uuid, uuid, uuid, bigint, date)',
    'cancel_credit_use(uuid, text)',
    'refund_customer(uuid, uuid, bigint, text, uuid, date, text, numeric, boolean)',
    'cancel_refund(uuid, text)',
    'credit_invoice(uuid, uuid, date, text, jsonb)',
    'cancel_credit_note(uuid, text)',
    'save_quote(uuid, uuid, text, date, text, jsonb, jsonb)',
    'send_quote(uuid, date)',
    'answer_quote(uuid, boolean)',
    'quote_to_invoice(uuid, uuid)',
    'delete_quote_draft(uuid)',
    'read_document(text, uuid, jsonb)',
    'make_link(text, text, uuid, jsonb)',
    'close_links(uuid)',
    'finish_paid_message(uuid)'
  ] loop
    execute 'grant execute on function {{schema}}.' || f || ' to authenticated, service_role';
  end loop;
  -- Behind a private link nobody is signed in: only the server asks.
  foreach f in array array['linked_document(text)', 'link_seen(text)', 'leave_paid_message(text, text, text, text)'] loop
    execute 'grant execute on function {{schema}}.' || f || ' to service_role';
  end loop;
end;
$$;
create policy staff_rights_read on {{schema}}.staff_rights for select to authenticated
  using ((select {{schema}}.can_read_books()) or user_id = (select auth.uid()));
