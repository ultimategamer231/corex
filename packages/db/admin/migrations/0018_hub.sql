-- Business Hub in Corex Admin (docs/business-hub-plan.md, SPEC-ADMIN 8.3): templates and
-- handbooks with their files, pictures, prices and orders.
--
-- Files are in a private bucket. Nothing here gives a visitor access: the website's server
-- calls the functions at the end, and each returns only what that visitor may have. A paid
-- file has one way out, a personal link, of which only the hash is stored.

alter table {{schema}}.audit_events
  drop constraint audit_events_area_check,
  add constraint audit_events_area_check check (
    area in ('sign_in', 'leads', 'clients', 'invoices', 'payments', 'subscriptions', 'settings',
      'team', 'hub', 'system'));

create or replace function {{schema}}.audit_area(p_table_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_table_name in ('admin_sessions') then 'sign_in'
    when p_table_name in ('admins', 'trusted_devices', 'admin_tokens', 'memberships', 'admin_devices',
      'notification_prefs') then 'team'
    when p_table_name in ('leads', 'lead_activities') then 'leads'
    when p_table_name in ('clients', 'client_contacts', 'contracts', 'deployments', 'client_documents', 'files',
      'support_tickets')
      then 'clients'
    when p_table_name in ('invoices', 'invoice_lines', 'receipts', 'invoice_links') then 'invoices'
    when p_table_name in ('payments', 'expenses') then 'payments'
    when p_table_name in ('subscriptions', 'renewal_reminders') then 'subscriptions'
    when p_table_name in ('settings', 'price_list_items') then 'settings'
    when p_table_name in ('hub_tools', 'hub_files', 'hub_pictures', 'hub_orders', 'hub_links') then 'hub'
    else 'system'
  end;
$$;

create or replace function {{schema}}.audit_noun(p_table_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_table_name
    when 'admins' then 'admin'
    when 'admin_sessions' then 'verified sign-in session'
    when 'trusted_devices' then 'trusted device'
    when 'admin_tokens' then 'one-time link'
    when 'settings' then 'settings'
    when 'leads' then 'lead'
    when 'lead_activities' then 'lead note'
    when 'clients' then 'client'
    when 'client_contacts' then 'client contact'
    when 'contracts' then 'contract'
    when 'deployments' then 'deployment'
    when 'subscriptions' then 'subscription'
    when 'client_documents' then 'client document'
    when 'price_list_items' then 'price list item'
    when 'invoices' then 'invoice'
    when 'invoice_lines' then 'invoice line'
    when 'payments' then 'payment'
    when 'receipts' then 'receipt'
    when 'invoice_links' then 'client view link'
    when 'expenses' then 'expense'
    when 'support_tickets' then 'support item'
    when 'admin_devices' then 'phone'
    when 'notification_prefs' then 'notification choices'
    when 'hub_tools' then 'Business Hub tool'
    when 'hub_files' then 'Business Hub file'
    when 'hub_pictures' then 'Business Hub picture'
    when 'hub_orders' then 'Business Hub order'
    when 'hub_links' then 'personal download link'
    else replace(p_table_name, '_', ' ') || ' record'
  end;
$$;

-- The log cannot be changed, so a buyer's name and number never get into it: they are
-- removed from the order itself after two years (purge_hub_buyers).
create or replace function {{schema}}.audit_redact(p_row jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case
    when p_row is null then null
    else p_row - array['token_hash', 'code_hash', 'password', 'secret', 'code', 'token',
      'push_token', 'install_hash', 'buyer_name', 'buyer_phone']
  end;
$$;

create table {{schema}}.hub_tools (
  id uuid primary key default gen_random_uuid(),
  -- corexlr.com/hub/<slug>. Fixed once it was published (hub_tools_guard).
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
  type text not null default 'template' check (type in ('template', 'handbook')),
  title text not null check (length(trim(title)) between 3 and 80),
  line text not null default '' check (length(line) <= 120),
  description text not null default '' check (length(description) <= 1000),
  inside text[] not null default '{}' check (cardinality(inside) <= 10),
  words text not null default '' check (length(words) <= 200),
  job text check (job in ('susu', 'currencies', 'fees')),
  price_cents integer not null default 0 check (price_cents between 0 and 100000),
  demo text check (demo in ('demo-college', 'demo-school', 'demo-clinic', 'demo-finance', 'demo-loyalty',
    'demo-church')),
  status text not null default 'draft' check (status in ('draft', 'published', 'hidden')),
  position integer not null default 100 check (position between 1 and 999),
  published_at timestamptz,
  -- When a visitor last got something new: texts, price or file. For the sitemap.
  content_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  constraint hub_tools_published_once check ((status = 'draft') = (published_at is null))
);

-- Addresses of deleted tools that were public once: old links must never open another tool.
create table {{schema}}.hub_retired_addresses (
  slug text primary key,
  retired_at timestamptz not null default now()
);

-- Every version of a tool's file. The version number and "current" come after the server
-- has checked the stored file (finish_hub_file).
create table {{schema}}.hub_files (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references {{schema}}.hub_tools (id) on delete cascade,
  version integer check (version >= 1),
  note text not null default '' check (length(note) <= 300),
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  mime_type text not null check (mime_type in (
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/pdf')),
  is_current boolean not null default false,
  uploaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  constraint hub_files_checked check ((uploaded_at is null) = (version is null)),
  constraint hub_files_current_checked check (not is_current or uploaded_at is not null),
  unique (tool_id, version)
);
create unique index hub_files_one_current on {{schema}}.hub_files (tool_id) where is_current;

create table {{schema}}.hub_pictures (
  id uuid primary key default gen_random_uuid(),
  tool_id uuid not null references {{schema}}.hub_tools (id) on delete cascade,
  -- The sheet it shows, for the tab above the picture.
  name text not null check (length(trim(name)) between 1 and 40),
  alt text not null check (length(trim(alt)) between 5 and 250),
  position integer not null default 1 check (position between 1 and 4),
  storage_path text not null unique,
  size_bytes bigint not null check (size_bytes between 1 and 20971520),
  mime_type text not null check (mime_type in ('image/png', 'image/jpeg')),
  width integer check (width between 1 and 10000),
  height integer check (height between 1 and 10000),
  uploaded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  constraint hub_pictures_checked
    check (uploaded_at is null or (width is not null and height is not null))
);
create index hub_pictures_tool_idx on {{schema}}.hub_pictures (tool_id, position);

create table {{schema}}.hub_orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  tool_id uuid not null references {{schema}}.hub_tools (id) on delete restrict,
  buyer_name text check (length(trim(buyer_name)) between 2 and 100),
  buyer_phone text check (buyer_phone ~ '^\+[0-9]{8,15}$'),
  price_cents integer not null check (price_cents between 1 and 100000),
  paid_with text not null check (paid_with in ('orange_money', 'mtn_momo', 'bank', 'cash', 'other')),
  reference text not null check (length(trim(reference)) between 3 and 80),
  -- "PP 2612.20" and "pp261220" are the same payment.
  reference_key text not null
    generated always as (upper(regexp_replace(reference, '[^A-Za-z0-9]', '', 'g'))) stored
    check (length(reference_key) >= 3),
  paid_on date not null,
  status text not null default 'sent' check (status in ('sent', 'refunded')),
  refund_reason text check (length(trim(refund_reason)) between 3 and 300),
  refunded_at timestamptz,
  buyer_removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  constraint hub_orders_refund_reason
    check ((status = 'refunded') = (refunded_at is not null and refund_reason is not null)),
  constraint hub_orders_buyer
    check ((buyer_removed_at is null) = (buyer_name is not null and buyer_phone is not null))
);
create unique index hub_orders_reference_once on {{schema}}.hub_orders (reference_key);
create index hub_orders_tool_idx on {{schema}}.hub_orders (tool_id, created_at desc);
create index hub_orders_created_idx on {{schema}}.hub_orders (created_at desc);

-- One personal link for each order. A new one takes the place of the old one.
create table {{schema}}.hub_links (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references {{schema}}.hub_orders (id) on delete restrict,
  -- The version the buyer was sent, or the newer one they downloaded with this link.
  file_id uuid not null references {{schema}}.hub_files (id) on delete restrict,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  downloads integer not null default 0 check (downloads between 0 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- "See the page" before publishing: a link for the admin that ends after an hour.
create table {{schema}}.hub_previews (
  tool_id uuid primary key references {{schema}}.hub_tools (id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null
);

-- Downloads for each tool and day. Nothing about who.
create table {{schema}}.hub_downloads (
  tool_id uuid not null references {{schema}}.hub_tools (id) on delete cascade,
  day date not null,
  downloads integer not null default 0 check (downloads >= 0),
  primary key (tool_id, day)
);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('{{schema}}_hub', '{{schema}}_hub', false, 20971520, array[
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/pdf', 'image/png', 'image/jpeg'])
on conflict (id) do nothing;

alter table {{schema}}.document_counters
  drop constraint document_counters_kind_check,
  add constraint document_counters_kind_check
    check (kind in ('invoice', 'receipt', 'quote', 'hub_order'));

-- What a tool still needs before visitors may see it (apps/admin/lib/hub.ts shows the same list).
create function {{schema}}.hub_missing(p_tool uuid, p_line text, p_description text)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array_remove(array[
    case when length(trim(p_line)) = 0 then 'one line' end,
    case when length(trim(p_description)) = 0 then 'a description' end,
    case when not exists (
      select 1 from {{schema}}.hub_files f where f.tool_id = p_tool and f.is_current) then 'a file' end,
    case when not exists (
      select 1 from {{schema}}.hub_pictures p where p.tool_id = p_tool and p.uploaded_at is not null)
      then 'a picture' end
  ], null);
$$;
revoke execute on function {{schema}}.hub_missing(uuid, text, text) from public, anon, authenticated;

create function {{schema}}.hub_tools_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_missing text[];
begin
  if tg_op = 'DELETE' then
    if old.status = 'published' then
      raise exception 'Hide this tool before you delete it' using errcode = '23514';
    end if;
    if exists (select 1 from {{schema}}.hub_orders o where o.tool_id = old.id) then
      raise exception 'This tool was sold, so it can only be hidden' using errcode = '23514';
    end if;
    if old.published_at is not null then
      insert into {{schema}}.hub_retired_addresses (slug) values (old.slug) on conflict do nothing;
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'draft' then
      raise exception 'A new tool starts as a draft' using errcode = '23514';
    end if;
    new.published_at := null;
  else
    if new.slug is distinct from old.slug and old.published_at is not null then
      raise exception 'The address cannot change after the first publishing' using errcode = '23514';
    end if;
    if new.status = 'draft' and old.status <> 'draft' then
      raise exception 'A tool that was published can be hidden, not made a draft again'
        using errcode = '23514';
    end if;
    if new.status = 'hidden' and old.status = 'draft' then
      raise exception 'This tool is not published yet' using errcode = '23514';
    end if;
    new.published_at := old.published_at;
  end if;

  if exists (select 1 from {{schema}}.hub_retired_addresses r where r.slug = new.slug) then
    raise exception 'This address belonged to a tool that was deleted. Choose another one'
      using errcode = '23514';
  end if;

  if new.status = 'published' then
    v_missing := {{schema}}.hub_missing(new.id, new.line, new.description);
    if cardinality(v_missing) > 0 then
      raise exception 'Visitors cannot see this tool without: %', array_to_string(v_missing, ', ')
        using errcode = '23514';
    end if;
    new.published_at := coalesce(old.published_at, now());
  end if;

  if tg_op = 'UPDATE' and (new.title, new.line, new.description, new.inside, new.price_cents)
    is distinct from (old.title, old.line, old.description, old.inside, old.price_cents) then
    new.content_updated_at := now();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function {{schema}}.hub_tools_guard() from public, anon, authenticated;
create trigger hub_tools_guard before insert or update or delete on {{schema}}.hub_tools
  for each row execute function {{schema}}.hub_tools_guard();

-- At most four pictures, and a published tool keeps at least one.
create function {{schema}}.hub_pictures_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    -- Nothing is found when the tool itself is being deleted.
    perform 1 from {{schema}}.hub_tools t where t.id = old.tool_id and t.status = 'published' for update;
    if found and old.uploaded_at is not null and not exists (
      select 1 from {{schema}}.hub_pictures p
      where p.tool_id = old.tool_id and p.id <> old.id and p.uploaded_at is not null
    ) then
      raise exception 'A published tool needs a picture. Add another one first' using errcode = '23514';
    end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    perform 1 from {{schema}}.hub_tools t where t.id = new.tool_id for update;
    if (select count(*) from {{schema}}.hub_pictures p where p.tool_id = new.tool_id) >= 4 then
      raise exception 'A tool has at most four pictures' using errcode = '23514';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function {{schema}}.hub_pictures_guard() from public, anon, authenticated;
create trigger hub_pictures_guard before insert or update or delete on {{schema}}.hub_pictures
  for each row execute function {{schema}}.hub_pictures_guard();

create trigger hub_files_updated_at before update on {{schema}}.hub_files
  for each row execute function {{schema}}.set_updated_at();
create trigger hub_orders_updated_at before update on {{schema}}.hub_orders
  for each row execute function {{schema}}.set_updated_at();
create trigger hub_links_updated_at before update on {{schema}}.hub_links
  for each row execute function {{schema}}.set_updated_at();

-- Access ---------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['hub_tools', 'hub_retired_addresses', 'hub_files', 'hub_pictures', 'hub_orders',
    'hub_links', 'hub_previews', 'hub_downloads']
  loop
    execute format('alter table {{schema}}.%1$s enable row level security', t);
    -- The website's server has the functions below, not the tables.
    execute format('revoke all on {{schema}}.%1$s from anon, authenticated, service_role', t);
  end loop;
  foreach t in array array['hub_tools', 'hub_files', 'hub_pictures', 'hub_orders', 'hub_links', 'hub_downloads']
  loop
    execute format('grant select on {{schema}}.%1$s to authenticated', t);
    execute format(
      'create policy %1$s_read on {{schema}}.%1$s for select to authenticated using ((select {{schema}}.current_admin_ok()))', t);
  end loop;
  foreach t in array array['hub_tools', 'hub_files', 'hub_pictures', 'hub_orders', 'hub_links']
  loop
    perform {{schema}}.enable_audit(format('{{schema}}.%s', t)::regclass);
  end loop;
end;
$$;

-- The hash of a personal link is of no use to an admin either.
revoke select on {{schema}}.hub_links from authenticated;
grant select (id, order_id, file_id, expires_at, downloads, created_at, updated_at)
  on {{schema}}.hub_links to authenticated;

grant insert (id, slug, type, title, line, description, inside, words, job, price_cents, demo, position),
  update (slug, type, title, line, description, inside, words, job, price_cents, demo, position, status),
  delete on {{schema}}.hub_tools to authenticated;
create policy hub_tools_add on {{schema}}.hub_tools
  for insert to authenticated with check ((select {{schema}}.current_admin_ok()));
create policy hub_tools_change on {{schema}}.hub_tools
  for update to authenticated using ((select {{schema}}.current_admin_ok()))
  with check ((select {{schema}}.current_admin_ok()));
create policy hub_tools_remove on {{schema}}.hub_tools
  for delete to authenticated using ((select {{schema}}.current_admin_ok()));

-- An upload that did not finish can be cleared away. A version that was checked stays.
grant insert (id, tool_id, note, storage_path, size_bytes, mime_type), delete
  on {{schema}}.hub_files to authenticated;
create policy hub_files_add on {{schema}}.hub_files
  for insert to authenticated with check ((select {{schema}}.current_admin_ok()));
create policy hub_files_clear on {{schema}}.hub_files
  for delete to authenticated using ((select {{schema}}.current_admin_ok()) and uploaded_at is null);

grant insert (id, tool_id, name, alt, position, storage_path, size_bytes, mime_type),
  update (name, alt, position), delete on {{schema}}.hub_pictures to authenticated;
create policy hub_pictures_add on {{schema}}.hub_pictures
  for insert to authenticated with check ((select {{schema}}.current_admin_ok()));
create policy hub_pictures_change on {{schema}}.hub_pictures
  for update to authenticated using ((select {{schema}}.current_admin_ok()))
  with check ((select {{schema}}.current_admin_ok()));
create policy hub_pictures_remove on {{schema}}.hub_pictures
  for delete to authenticated using ((select {{schema}}.current_admin_ok()));

-- A wrong name or number can be put right; the money and the payment cannot be changed.
grant update (buyer_name, buyer_phone) on {{schema}}.hub_orders to authenticated;
create policy hub_orders_change on {{schema}}.hub_orders
  for update to authenticated using ((select {{schema}}.current_admin_ok()) and buyer_removed_at is null)
  with check ((select {{schema}}.current_admin_ok()));

-- For signed-in admins -------------------------------------------------------------------

create function {{schema}}.require_hub_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce({{schema}}.current_admin_ok(), false) then
    raise exception 'You do not have permission to do this' using errcode = '42501';
  end if;
end;
$$;
revoke execute on function {{schema}}.require_hub_admin() from public, anon, authenticated;

create function {{schema}}.create_hub_preview(p_tool uuid, p_token_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_hub_admin();
  insert into {{schema}}.hub_previews (tool_id, token_hash, expires_at)
  values (p_tool, p_token_hash, now() + interval '1 hour')
  on conflict (tool_id) do update
    set token_hash = excluded.token_hash, expires_at = excluded.expires_at;
end;
$$;

-- A new personal link: 7 days, 5 downloads. Any older link of the order stops working.
create function {{schema}}.set_hub_link(p_order uuid, p_tool uuid, p_token_hash text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_file uuid;
  v_expires timestamptz := now() + interval '7 days';
begin
  select f.id into v_file from {{schema}}.hub_files f where f.tool_id = p_tool and f.is_current;
  if v_file is null then
    raise exception 'This tool has no file yet' using errcode = '23514';
  end if;
  insert into {{schema}}.hub_links (order_id, file_id, token_hash, expires_at)
  values (p_order, v_file, p_token_hash, v_expires)
  on conflict (order_id) do update
    set file_id = excluded.file_id, token_hash = excluded.token_hash,
      expires_at = excluded.expires_at, downloads = 0;
  return v_expires;
end;
$$;
revoke execute on function {{schema}}.set_hub_link(uuid, uuid, text) from public, anon, authenticated;

create function {{schema}}.create_hub_order(p jsonb, p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tool {{schema}}.hub_tools%rowtype;
  v_today date := {{schema}}.today_monrovia();
  v_key text := upper(regexp_replace(coalesce(p ->> 'reference', ''), '[^A-Za-z0-9]', '', 'g'));
  v_other text;
  v_next integer;
  v_number text;
  v_id uuid;
  v_expires timestamptz;
begin
  perform {{schema}}.require_hub_admin();
  select * into v_tool from {{schema}}.hub_tools where id = (p ->> 'tool_id')::uuid for share;
  if not found then
    raise exception 'Choose a tool' using errcode = '23514';
  end if;
  if v_tool.published_at is null then
    raise exception 'This tool was never published' using errcode = '23514';
  end if;
  if (p ->> 'paid_on')::date > v_today then
    raise exception 'The payment date is in the future' using errcode = '23514';
  end if;
  select o.number into v_other from {{schema}}.hub_orders o where o.reference_key = v_key;
  if found then
    raise exception 'This payment reference is already used in order %', v_other using errcode = '23514';
  end if;

  insert into {{schema}}.document_counters (kind, year, last_number)
  values ('hub_order', extract(year from v_today)::integer, 1)
  on conflict (kind, year) do update set last_number = {{schema}}.document_counters.last_number + 1
  returning last_number into v_next;
  v_number := 'BH-' || to_char(v_today, 'YY-MM') || '-'
    || case when v_next < 1000 then lpad(v_next::text, 3, '0') else v_next::text end;

  insert into {{schema}}.hub_orders
    (number, tool_id, buyer_name, buyer_phone, price_cents, paid_with, reference, paid_on)
  values (v_number, v_tool.id, trim(p ->> 'buyer_name'), p ->> 'buyer_phone',
    (p ->> 'price_cents')::integer, p ->> 'paid_with', trim(p ->> 'reference'), (p ->> 'paid_on')::date)
  returning id into v_id;
  v_expires := {{schema}}.set_hub_link(v_id, v_tool.id, p_token_hash);
  return jsonb_build_object('id', v_id, 'number', v_number, 'expires_at', v_expires);
exception when unique_violation then
  -- Two people saved the same payment at the same moment.
  raise exception 'This payment reference is already used' using errcode = '23514';
end;
$$;

create function {{schema}}.renew_hub_link(p_order uuid, p_token_hash text)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order {{schema}}.hub_orders%rowtype;
begin
  perform {{schema}}.require_hub_admin();
  select * into v_order from {{schema}}.hub_orders where id = p_order for update;
  if not found then
    raise exception 'This order was not found' using errcode = 'P0002';
  end if;
  if v_order.status <> 'sent' then
    raise exception 'This order was refunded' using errcode = '23514';
  end if;
  return {{schema}}.set_hub_link(v_order.id, v_order.tool_id, p_token_hash);
end;
$$;

-- Records a refund and stops the link. The owner sends the money back.
create function {{schema}}.refund_hub_order(p_order uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform {{schema}}.require_hub_admin();
  if length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'Write the reason for the refund' using errcode = '23514';
  end if;
  update {{schema}}.hub_orders
  set status = 'refunded', refund_reason = trim(p_reason), refunded_at = now()
  where id = p_order and status = 'sent';
  if not found then
    raise exception 'This order was already refunded, or does not exist' using errcode = '23514';
  end if;
  update {{schema}}.hub_links set expires_at = now() where order_id = p_order and expires_at > now();
end;
$$;

revoke execute on function {{schema}}.create_hub_preview(uuid, text),
  {{schema}}.create_hub_order(jsonb, text), {{schema}}.renew_hub_link(uuid, text),
  {{schema}}.refund_hub_order(uuid, text) from public, anon;
grant execute on function {{schema}}.create_hub_preview(uuid, text),
  {{schema}}.create_hub_order(jsonb, text), {{schema}}.renew_hub_link(uuid, text),
  {{schema}}.refund_hub_order(uuid, text) to authenticated;

-- Numbers for the two lists in Admin. It runs as the person asking, so row-level security
-- decides what is counted.
create function {{schema}}.hub_totals()
returns table (
  tool_id uuid, downloads integer, downloads_30 integer, orders integer, orders_30 integer,
  received_cents integer, received_30_cents integer, refunded_cents integer
)
language sql
stable
set search_path = ''
as $$
  select t.id, d.all_time, d.recent, o.all_time, o.recent, o.received, o.received_recent, o.refunded
  from {{schema}}.hub_tools t
  cross join lateral (
    select coalesce(sum(x.downloads), 0)::integer as all_time,
      coalesce(sum(x.downloads) filter (where x.day > {{schema}}.today_monrovia() - 30), 0)::integer as recent
    from {{schema}}.hub_downloads x where x.tool_id = t.id
  ) d
  cross join lateral (
    select count(*)::integer as all_time,
      count(*) filter (where x.paid_on > {{schema}}.today_monrovia() - 30)::integer as recent,
      coalesce(sum(x.price_cents) filter (where x.status = 'sent'), 0)::integer as received,
      coalesce(sum(x.price_cents) filter (
        where x.status = 'sent' and x.paid_on > {{schema}}.today_monrovia() - 30), 0)::integer as received_recent,
      coalesce(sum(x.price_cents) filter (where x.status = 'refunded'), 0)::integer as refunded
    from {{schema}}.hub_orders x where x.tool_id = t.id
  ) o;
$$;
revoke execute on function {{schema}}.hub_totals() from public, anon, service_role;
grant execute on function {{schema}}.hub_totals() to authenticated;

-- For the server only ---------------------------------------------------------------------

-- After the server has opened the stored file and found nothing wrong with it: it becomes
-- the next version and the one people download.
create function {{schema}}.finish_hub_file(p_file uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tool uuid;
  v_version integer;
begin
  select f.tool_id into v_tool from {{schema}}.hub_files f where f.id = p_file and f.uploaded_at is null;
  if not found then
    raise exception 'This file was not found' using errcode = 'P0002';
  end if;
  perform 1 from {{schema}}.hub_tools t where t.id = v_tool for update;
  select coalesce(max(f.version), 0) + 1 into v_version from {{schema}}.hub_files f where f.tool_id = v_tool;
  update {{schema}}.hub_files set is_current = false where tool_id = v_tool and is_current;
  update {{schema}}.hub_files
  set version = v_version, uploaded_at = now(), is_current = true
  where id = p_file and uploaded_at is null;
  if not found then
    raise exception 'This file was not found' using errcode = 'P0002';
  end if;
  update {{schema}}.hub_tools set content_updated_at = now() where id = v_tool;
  return v_version;
end;
$$;

create function {{schema}}.finish_hub_picture(p_picture uuid, p_width integer, p_height integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update {{schema}}.hub_pictures
  set uploaded_at = now(), width = p_width, height = p_height
  where id = p_picture and uploaded_at is null;
  if not found then
    raise exception 'This picture was not found' using errcode = 'P0002';
  end if;
end;
$$;

-- What a tool's page shows. Never where a file is stored.
create function {{schema}}.hub_tool_json(t {{schema}}.hub_tools)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'slug', t.slug, 'type', t.type, 'title', t.title, 'line', t.line,
    'description', t.description, 'inside', to_jsonb(t.inside), 'words', t.words, 'job', t.job,
    'price_cents', t.price_cents, 'demo', t.demo,
    'updated', to_char(t.content_updated_at at time zone 'Africa/Monrovia', 'YYYY-MM-DD'),
    'file', (
      select jsonb_build_object('mime_type', f.mime_type, 'size_bytes', f.size_bytes)
      from {{schema}}.hub_files f where f.tool_id = t.id and f.is_current),
    'pictures', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'alt', p.alt, 'width', p.width, 'height', p.height)
        order by p.position, p.created_at)
      from {{schema}}.hub_pictures p where p.tool_id = t.id and p.uploaded_at is not null), '[]'::jsonb)
  );
$$;

create function {{schema}}.hub_published()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg({{schema}}.hub_tool_json(t) order by t.position, t.published_at), '[]'::jsonb)
  from {{schema}}.hub_tools t where t.status = 'published';
$$;

create function {{schema}}.hub_preview(p_token_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select {{schema}}.hub_tool_json(t)
  from {{schema}}.hub_previews v join {{schema}}.hub_tools t on t.id = v.tool_id
  where v.token_hash = p_token_hash and v.expires_at > now();
$$;

-- A picture of a published tool, or of the one tool a preview link is for.
create function {{schema}}.hub_picture(p_picture uuid, p_token_hash text default null)
returns table (storage_path text, mime_type text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.storage_path, p.mime_type
  from {{schema}}.hub_pictures p join {{schema}}.hub_tools t on t.id = p.tool_id
  where p.id = p_picture and p.uploaded_at is not null
    and (t.status = 'published' or exists (
      select 1 from {{schema}}.hub_previews v
      where v.tool_id = t.id and v.token_hash = p_token_hash and v.expires_at > now()));
$$;

create function {{schema}}.count_hub_download(p_tool uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into {{schema}}.hub_downloads (tool_id, day, downloads)
  values (p_tool, {{schema}}.today_monrovia(), 1)
  on conflict (tool_id, day) do update set downloads = {{schema}}.hub_downloads.downloads + 1;
$$;

create function {{schema}}.hub_file_name(p_slug text, p_mime text)
returns text
language sql
immutable
set search_path = ''
as $$
  select p_slug || case when p_mime = 'application/pdf' then '.pdf' else '.xlsx' end;
$$;

-- The file of a free, published tool, counted. Nothing for a paid, hidden, draft or unknown one.
create function {{schema}}.hub_free_download(p_slug text)
returns table (storage_path text, file_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tool uuid;
begin
  select t.id, f.storage_path, {{schema}}.hub_file_name(t.slug, f.mime_type)
  into v_tool, storage_path, file_name
  from {{schema}}.hub_tools t join {{schema}}.hub_files f on f.tool_id = t.id and f.is_current
  where t.slug = p_slug and t.status = 'published' and t.price_cents = 0;
  if not found then
    return;
  end if;
  perform {{schema}}.count_hub_download(v_tool);
  return next;
end;
$$;

-- What the page of a personal link shows. Opening it counts nothing. Null for a guess and
-- for a link that a newer one replaced.
create function {{schema}}.hub_link(p_token_hash text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'state', case
      when o.status <> 'sent' then 'refunded'
      when l.expires_at <= now() then 'expired'
      when l.downloads >= 5 then 'used'
      else 'ready' end,
    'number', o.number, 'title', t.title, 'expires_at', l.expires_at, 'left', 5 - l.downloads)
  from {{schema}}.hub_links l
  join {{schema}}.hub_orders o on o.id = l.order_id
  join {{schema}}.hub_tools t on t.id = o.tool_id
  where l.token_hash = p_token_hash;
$$;

-- The Download button: counts once and gives the newest version, or nothing.
create function {{schema}}.hub_link_download(p_token_hash text)
returns table (storage_path text, file_name text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tool uuid;
begin
  update {{schema}}.hub_links l
  set downloads = l.downloads + 1, file_id = f.id
  from {{schema}}.hub_orders o
    join {{schema}}.hub_tools t on t.id = o.tool_id
    join {{schema}}.hub_files f on f.tool_id = t.id and f.is_current
  where l.token_hash = p_token_hash and o.id = l.order_id and o.status = 'sent'
    and l.expires_at > now() and l.downloads < 5
  returning t.id, f.storage_path, {{schema}}.hub_file_name(t.slug, f.mime_type)
  into v_tool, storage_path, file_name;
  if not found then
    return;
  end if;
  perform {{schema}}.count_hub_download(v_tool);
  return next;
end;
$$;

-- The Privacy Policy's promise: a buyer's name and number go two years after the order.
-- The order stays, for the accounts.
create function {{schema}}.purge_hub_buyers(p_before timestamptz default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from {{schema}}.hub_previews where expires_at < now();
  update {{schema}}.hub_orders
  set buyer_name = null, buyer_phone = null, buyer_removed_at = now()
  where buyer_removed_at is null and created_at < coalesce(p_before, now() - interval '2 years');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['finish_hub_file(uuid)', 'finish_hub_picture(uuid, integer, integer)',
    'hub_published()', 'hub_preview(text)', 'hub_picture(uuid, text)', 'hub_free_download(text)',
    'hub_link(text)', 'hub_link_download(text)', 'purge_hub_buyers(timestamptz)']
  loop
    execute format('revoke execute on function {{schema}}.%s from public, anon, authenticated', f);
    execute format('grant execute on function {{schema}}.%s to service_role', f);
  end loop;
  foreach f in array array['hub_tool_json({{schema}}.hub_tools)', 'count_hub_download(uuid)',
    'hub_file_name(text, text)']
  loop
    execute format('revoke execute on function {{schema}}.%s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
