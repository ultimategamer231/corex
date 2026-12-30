-- Corex Finance, the books (docs/finance-plan.md, block F1): currencies, the business, its
-- years and months, the chart of accounts and the ledger. FIN-09, FIN-10, FIN-14 to FIN-16,
-- FIN-64 and FIN-65. Nothing that exists is changed here; 0003 moves the old entries over.
-- Only the functions below write to the ledger, and what they wrote never changes.

-- Who may ---------------------------------------------------------------------------------

-- Owner, Admin and Accountant do the books. The outside accountant (auditor) only reads.
create function {{schema}}.can_read_books()
returns boolean language sql stable security definer set search_path = '' as $$
  select {{schema}}.has_role(array['owner', 'admin', 'accountant', 'auditor']);
$$;

-- Without a signed-in person it is a script or the server itself.
create function {{schema}}.require_role(p_roles text[])
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null and not {{schema}}.has_role(p_roles) then
    raise exception 'You cannot do this with your role.' using errcode = '42501';
  end if;
end;
$$;

create function {{schema}}.require_office()
returns void language sql stable security definer set search_path = '' as $$
  select {{schema}}.require_role(array['owner', 'admin', 'accountant']);
$$;

create function {{schema}}.require_manager()
returns void language sql stable security definer set search_path = '' as $$
  select {{schema}}.require_role(array['owner', 'admin']);
$$;

grant execute on function {{schema}}.can_read_books() to authenticated, service_role;

-- Currencies ------------------------------------------------------------------------------

create table {{schema}}.currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  decimals int not null check (decimals between 0 and 3),
  name text not null,
  symbol text not null,
  -- The ones this business offers in its lists.
  used boolean not null default false
);

-- ISO 4217, the same list as packages/core/src/money-any.ts.
create function {{schema}}.fill_currencies()
returns void language sql security definer set search_path = '' as $$
  insert into {{schema}}.currencies (code, decimals, name, symbol) values
    ('AED', 2, 'UAE dirham', 'AED'),
    ('AFN', 2, 'Afghan afghani', 'AFN'),
    ('ALL', 2, 'Albanian lek', 'ALL'),
    ('AMD', 2, 'Armenian dram', 'AMD'),
    ('AOA', 2, 'Angolan kwanza', 'AOA'),
    ('ARS', 2, 'Argentine peso', 'ARS'),
    ('AUD', 2, 'Australian dollar', 'AUD'),
    ('AWG', 2, 'Aruban florin', 'AWG'),
    ('AZN', 2, 'Azerbaijani manat', 'AZN'),
    ('BAM', 2, 'Bosnia and Herzegovina mark', 'BAM'),
    ('BBD', 2, 'Barbados dollar', 'BBD'),
    ('BDT', 2, 'Bangladeshi taka', 'BDT'),
    ('BHD', 3, 'Bahraini dinar', 'BHD'),
    ('BIF', 0, 'Burundian franc', 'BIF'),
    ('BMD', 2, 'Bermudian dollar', 'BMD'),
    ('BND', 2, 'Brunei dollar', 'BND'),
    ('BOB', 2, 'Bolivian boliviano', 'BOB'),
    ('BRL', 2, 'Brazilian real', 'BRL'),
    ('BSD', 2, 'Bahamian dollar', 'BSD'),
    ('BTN', 2, 'Bhutanese ngultrum', 'BTN'),
    ('BWP', 2, 'Botswana pula', 'BWP'),
    ('BYN', 2, 'Belarusian ruble', 'BYN'),
    ('BZD', 2, 'Belize dollar', 'BZD'),
    ('CAD', 2, 'Canadian dollar', 'CAD'),
    ('CDF', 2, 'Congolese franc', 'CDF'),
    ('CHF', 2, 'Swiss franc', 'CHF'),
    ('CLP', 0, 'Chilean peso', 'CLP'),
    ('CNY', 2, 'Chinese yuan', 'CNY'),
    ('COP', 2, 'Colombian peso', 'COP'),
    ('CRC', 2, 'Costa Rican colon', 'CRC'),
    ('CUP', 2, 'Cuban peso', 'CUP'),
    ('CVE', 2, 'Cape Verdean escudo', 'CVE'),
    ('CZK', 2, 'Czech koruna', 'CZK'),
    ('DJF', 0, 'Djiboutian franc', 'DJF'),
    ('DKK', 2, 'Danish krone', 'DKK'),
    ('DOP', 2, 'Dominican peso', 'DOP'),
    ('DZD', 2, 'Algerian dinar', 'DZD'),
    ('EGP', 2, 'Egyptian pound', 'EGP'),
    ('ERN', 2, 'Eritrean nakfa', 'ERN'),
    ('ETB', 2, 'Ethiopian birr', 'ETB'),
    ('EUR', 2, 'Euro', '€'),
    ('FJD', 2, 'Fijian dollar', 'FJD'),
    ('FKP', 2, 'Falkland Islands pound', 'FKP'),
    ('GBP', 2, 'British pound', '£'),
    ('GEL', 2, 'Georgian lari', 'GEL'),
    ('GHS', 2, 'Ghanaian cedi', 'GH₵'),
    ('GIP', 2, 'Gibraltar pound', 'GIP'),
    ('GMD', 2, 'Gambian dalasi', 'GMD'),
    ('GNF', 0, 'Guinean franc', 'GNF'),
    ('GTQ', 2, 'Guatemalan quetzal', 'GTQ'),
    ('GYD', 2, 'Guyanese dollar', 'GYD'),
    ('HKD', 2, 'Hong Kong dollar', 'HKD'),
    ('HNL', 2, 'Honduran lempira', 'HNL'),
    ('HTG', 2, 'Haitian gourde', 'HTG'),
    ('HUF', 2, 'Hungarian forint', 'HUF'),
    ('IDR', 2, 'Indonesian rupiah', 'IDR'),
    ('ILS', 2, 'Israeli shekel', 'ILS'),
    ('INR', 2, 'Indian rupee', '₹'),
    ('IQD', 3, 'Iraqi dinar', 'IQD'),
    ('IRR', 2, 'Iranian rial', 'IRR'),
    ('ISK', 0, 'Icelandic krona', 'ISK'),
    ('JMD', 2, 'Jamaican dollar', 'JMD'),
    ('JOD', 3, 'Jordanian dinar', 'JOD'),
    ('JPY', 0, 'Japanese yen', '¥'),
    ('KES', 2, 'Kenyan shilling', 'KSh'),
    ('KGS', 2, 'Kyrgyzstani som', 'KGS'),
    ('KHR', 2, 'Cambodian riel', 'KHR'),
    ('KMF', 0, 'Comorian franc', 'KMF'),
    ('KPW', 2, 'North Korean won', 'KPW'),
    ('KRW', 0, 'South Korean won', 'KRW'),
    ('KWD', 3, 'Kuwaiti dinar', 'KWD'),
    ('KYD', 2, 'Cayman Islands dollar', 'KYD'),
    ('KZT', 2, 'Kazakhstani tenge', 'KZT'),
    ('LAK', 2, 'Lao kip', 'LAK'),
    ('LBP', 2, 'Lebanese pound', 'LBP'),
    ('LKR', 2, 'Sri Lankan rupee', 'LKR'),
    ('LRD', 2, 'Liberian dollar', 'L$'),
    ('LSL', 2, 'Lesotho loti', 'LSL'),
    ('LYD', 3, 'Libyan dinar', 'LYD'),
    ('MAD', 2, 'Moroccan dirham', 'MAD'),
    ('MDL', 2, 'Moldovan leu', 'MDL'),
    ('MGA', 2, 'Malagasy ariary', 'MGA'),
    ('MKD', 2, 'Macedonian denar', 'MKD'),
    ('MMK', 2, 'Myanmar kyat', 'MMK'),
    ('MNT', 2, 'Mongolian tugrik', 'MNT'),
    ('MOP', 2, 'Macanese pataca', 'MOP'),
    ('MRU', 2, 'Mauritanian ouguiya', 'MRU'),
    ('MUR', 2, 'Mauritian rupee', 'MUR'),
    ('MVR', 2, 'Maldivian rufiyaa', 'MVR'),
    ('MWK', 2, 'Malawian kwacha', 'MWK'),
    ('MXN', 2, 'Mexican peso', 'MXN'),
    ('MYR', 2, 'Malaysian ringgit', 'MYR'),
    ('MZN', 2, 'Mozambican metical', 'MZN'),
    ('NAD', 2, 'Namibian dollar', 'NAD'),
    ('NGN', 2, 'Nigerian naira', '₦'),
    ('NIO', 2, 'Nicaraguan cordoba', 'NIO'),
    ('NOK', 2, 'Norwegian krone', 'NOK'),
    ('NPR', 2, 'Nepalese rupee', 'NPR'),
    ('NZD', 2, 'New Zealand dollar', 'NZD'),
    ('OMR', 3, 'Omani rial', 'OMR'),
    ('PAB', 2, 'Panamanian balboa', 'PAB'),
    ('PEN', 2, 'Peruvian sol', 'PEN'),
    ('PGK', 2, 'Papua New Guinean kina', 'PGK'),
    ('PHP', 2, 'Philippine peso', 'PHP'),
    ('PKR', 2, 'Pakistani rupee', 'PKR'),
    ('PLN', 2, 'Polish zloty', 'PLN'),
    ('PYG', 0, 'Paraguayan guarani', 'PYG'),
    ('QAR', 2, 'Qatari riyal', 'QAR'),
    ('RON', 2, 'Romanian leu', 'RON'),
    ('RSD', 2, 'Serbian dinar', 'RSD'),
    ('RUB', 2, 'Russian ruble', 'RUB'),
    ('RWF', 0, 'Rwandan franc', 'RWF'),
    ('SAR', 2, 'Saudi riyal', 'SAR'),
    ('SBD', 2, 'Solomon Islands dollar', 'SBD'),
    ('SCR', 2, 'Seychelles rupee', 'SCR'),
    ('SDG', 2, 'Sudanese pound', 'SDG'),
    ('SEK', 2, 'Swedish krona', 'SEK'),
    ('SGD', 2, 'Singapore dollar', 'SGD'),
    ('SHP', 2, 'Saint Helena pound', 'SHP'),
    ('SLE', 2, 'Sierra Leonean leone', 'Le'),
    ('SOS', 2, 'Somali shilling', 'SOS'),
    ('SRD', 2, 'Surinamese dollar', 'SRD'),
    ('SSP', 2, 'South Sudanese pound', 'SSP'),
    ('STN', 2, 'Sao Tome and Principe dobra', 'STN'),
    ('SYP', 2, 'Syrian pound', 'SYP'),
    ('SZL', 2, 'Swazi lilangeni', 'SZL'),
    ('THB', 2, 'Thai baht', 'THB'),
    ('TJS', 2, 'Tajikistani somoni', 'TJS'),
    ('TMT', 2, 'Turkmenistani manat', 'TMT'),
    ('TND', 3, 'Tunisian dinar', 'TND'),
    ('TOP', 2, 'Tongan paanga', 'TOP'),
    ('TRY', 2, 'Turkish lira', 'TRY'),
    ('TTD', 2, 'Trinidad and Tobago dollar', 'TTD'),
    ('TWD', 2, 'New Taiwan dollar', 'TWD'),
    ('TZS', 2, 'Tanzanian shilling', 'TZS'),
    ('UAH', 2, 'Ukrainian hryvnia', 'UAH'),
    ('UGX', 0, 'Ugandan shilling', 'UGX'),
    ('USD', 2, 'US dollar', 'US$'),
    ('UYU', 2, 'Uruguayan peso', 'UYU'),
    ('UZS', 2, 'Uzbekistani som', 'UZS'),
    ('VES', 2, 'Venezuelan bolivar', 'VES'),
    ('VND', 0, 'Vietnamese dong', 'VND'),
    ('VUV', 0, 'Vanuatu vatu', 'VUV'),
    ('WST', 2, 'Samoan tala', 'WST'),
    ('XAF', 0, 'Central African CFA franc', 'XAF'),
    ('XCD', 2, 'East Caribbean dollar', 'XCD'),
    ('XCG', 2, 'Caribbean guilder', 'XCG'),
    ('XOF', 0, 'West African CFA franc', 'XOF'),
    ('XPF', 0, 'CFP franc', 'XPF'),
    ('YER', 2, 'Yemeni rial', 'YER'),
    ('ZAR', 2, 'South African rand', 'R'),
    ('ZMW', 2, 'Zambian kwacha', 'ZMW'),
    ('ZWG', 2, 'Zimbabwe gold', 'ZWG')
  on conflict (code) do nothing;
$$;
select {{schema}}.fill_currencies();

create function {{schema}}.decimals_of(p_currency text)
returns int language plpgsql stable security definer set search_path = '' as $$
declare
  v int;
begin
  select decimals into v from {{schema}}.currencies where code = p_currency;
  if v is null then
    raise exception 'Unknown currency %', coalesce(p_currency, '') using errcode = '23514';
  end if;
  return v;
end;
$$;

-- Rounding --------------------------------------------------------------------------------

-- numerator / denominator (above zero), half away from zero, without any rounding on the way.
create function {{schema}}.divide_rounded(p_numerator numeric, p_denominator numeric)
returns numeric language sql immutable strict parallel safe set search_path = '' as $$
  select sign(p_numerator) * div(2 * abs(p_numerator) + p_denominator, 2 * p_denominator);
$$;

create function {{schema}}.check_minor(p_minor numeric)
returns bigint language plpgsql immutable set search_path = '' as $$
begin
  if abs(p_minor) > 9007199254740991 then
    raise exception 'The amount is too large' using errcode = '22003';
  end if;
  return p_minor::bigint;
end;
$$;

-- An amount in another currency. `p_divides`: the rate says how many units of the first
-- currency make one unit of the second (184.50 Liberian dollars for one US dollar).
create function {{schema}}.convert_minor(
  p_minor bigint, p_from text, p_to text, p_rate numeric, p_divides boolean
)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare
  v_up numeric;
  v_down numeric;
begin
  if p_from = p_to then
    return p_minor;
  end if;
  if coalesce(p_rate, 0) <= 0 then
    raise exception 'The exchange rate must be greater than zero' using errcode = '23514';
  end if;
  v_up := 10::numeric ^ {{schema}}.decimals_of(p_to);
  v_down := 10::numeric ^ {{schema}}.decimals_of(p_from);
  if p_divides then
    return {{schema}}.check_minor({{schema}}.divide_rounded(p_minor * v_up, p_rate * v_down));
  end if;
  return {{schema}}.check_minor({{schema}}.divide_rounded(p_minor * p_rate * v_up, v_down));
end;
$$;

-- FIN-16: every part is rounded down, then the leftover units go one by one to the parts that
-- lost most; when two lost the same, the first one gets it.
create function {{schema}}.split_minor(p_total bigint, p_weights numeric[])
returns bigint[] language plpgsql immutable set search_path = '' as $$
declare
  v_sum numeric := 0;
  v_abs numeric := abs(p_total);
  v_left bigint;
  v_parts bigint[] := '{}';
  v_rest numeric[] := '{}';
  v_best int;
  w numeric;
begin
  foreach w in array p_weights loop
    if w is null or w < 0 then
      raise exception 'A part cannot be negative' using errcode = '23514';
    end if;
    v_sum := v_sum + w;
  end loop;
  if v_sum = 0 then
    if p_total <> 0 then
      raise exception 'There is nothing to divide the amount over' using errcode = '23514';
    end if;
    return p_weights::bigint[];
  end if;
  v_left := v_abs;
  foreach w in array p_weights loop
    v_parts := v_parts || div(v_abs * w, v_sum)::bigint;
    v_rest := v_rest || mod(v_abs * w, v_sum);
    v_left := v_left - div(v_abs * w, v_sum)::bigint;
  end loop;
  while v_left > 0 loop
    v_best := 1;
    for i in 2 .. array_length(v_rest, 1) loop
      if v_rest[i] > v_rest[v_best] then
        v_best := i;
      end if;
    end loop;
    v_parts[v_best] := v_parts[v_best] + 1;
    v_rest[v_best] := -1;
    v_left := v_left - 1;
  end loop;
  if p_total < 0 then
    select array_agg(-x order by n) into v_parts from unnest(v_parts) with ordinality as u (x, n);
  end if;
  return v_parts;
end;
$$;

-- The business ----------------------------------------------------------------------------

create table {{schema}}.business (
  id boolean primary key default true check (id),
  kind text not null check (kind in ('shop', 'services', 'restaurant', 'transport', 'ngo')),
  country text not null check (country ~ '^[A-Z]{2}$'),
  main_currency text not null references {{schema}}.currencies (code),
  -- The month in which the business year begins, 1 to 12.
  year_first_month int not null default 1 check (year_first_month between 1 and 12),
  -- The first day in these books. Nothing is booked before it.
  books_start date not null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create function {{schema}}.main_currency()
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  select main_currency into v from {{schema}}.business;
  if v is null then
    raise exception 'Set up the business first.' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- FIN-65: the day of a moment, by the clock of the business. No function here may use the
-- date of the server.
create function {{schema}}.business_day(p_at timestamptz)
returns date language sql stable security definer set search_path = '' as $$
  select (p_at at time zone coalesce((select timezone from {{schema}}.settings), 'Africa/Monrovia'))::date;
$$;

-- Now, or the moment a piece of work really happened when it was done without internet. Only
-- functions of this schema can set it, because the API runs functions only.
create function {{schema}}.clock()
returns timestamptz language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(current_setting('corex.clock', true), '')::timestamptz, now());
$$;

create function {{schema}}.business_today()
returns date language sql stable security definer set search_path = '' as $$
  select {{schema}}.business_day({{schema}}.clock());
$$;

create function {{schema}}.settings_time_zone()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'Unknown time zone %', new.timezone using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger settings_time_zone before insert or update of timezone on {{schema}}.settings
  for each row execute function {{schema}}.settings_time_zone();

-- Years and months ------------------------------------------------------------------------

create table {{schema}}.business_years (
  id uuid primary key default gen_random_uuid(),
  starts_on date not null unique check (extract(day from starts_on) = 1),
  ends_on date not null,
  name text not null,
  state text not null default 'open' check (state in ('open', 'closed')),
  closed_at timestamptz,
  closed_by uuid,
  check (ends_on = (starts_on + interval '1 year' - interval '1 day')::date),
  check ((state = 'closed') = (closed_at is not null))
);

create table {{schema}}.months (
  month date primary key check (extract(day from month) = 1),
  year_id uuid not null references {{schema}}.business_years (id),
  state text not null default 'open' check (state in ('open', 'closed')),
  -- A month that was opened again closes by itself at this moment (FIN-34).
  open_until timestamptz,
  closed_at timestamptz,
  closed_by uuid,
  check (state = 'open' or open_until is null)
);
create index months_year_idx on {{schema}}.months (year_id);

-- The first day of the business year a day belongs to.
create function {{schema}}.year_start(p_date date)
returns date language sql stable security definer set search_path = '' as $$
  select make_date(
    extract(year from p_date)::int
      - case when extract(month from p_date) < b.year_first_month then 1 else 0 end,
    b.year_first_month, 1)
  from {{schema}}.business b;
$$;

-- Makes the row of a month, and of its year, when it is needed for the first time.
create function {{schema}}.ensure_month(p_date date)
returns date language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', p_date)::date;
  v_start date;
  v_year uuid;
begin
  if exists (select 1 from {{schema}}.months where month = v_month) then
    return v_month;
  end if;
  v_start := {{schema}}.year_start(p_date);
  if v_start is null then
    raise exception 'Set up the business first.' using errcode = 'P0001';
  end if;
  insert into {{schema}}.business_years (starts_on, ends_on, name)
  values (
    v_start, (v_start + interval '1 year' - interval '1 day')::date,
    case when extract(month from v_start) = 1 then to_char(v_start, 'YYYY')
      else to_char(v_start, 'YYYY') || '/' || to_char(v_start + interval '1 year', 'YY') end
  )
  on conflict (starts_on) do nothing;
  select id into v_year from {{schema}}.business_years where starts_on = v_start;
  insert into {{schema}}.months (month, year_id) values (v_month, v_year)
  on conflict (month) do nothing;
  return v_month;
end;
$$;

create function {{schema}}.month_is_open(p_month date)
returns boolean language sql volatile security definer set search_path = '' as $$
  select coalesce((
    select m.state = 'open' and (m.open_until is null or clock_timestamp() < m.open_until)
    from {{schema}}.months m where m.month = date_trunc('month', p_month)::date
  ), true);
$$;

-- Every booking takes hold of its month first. Closing takes hold of the same row alone, so
-- it waits for bookings that are being saved, and later ones find the month closed (FIN-32).
create function {{schema}}.hold_month(p_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_month date;
  v_row {{schema}}.months;
begin
  v_month := {{schema}}.ensure_month(p_date);
  select * into v_row from {{schema}}.months where month = v_month for share;
  if v_row.state = 'closed'
    or (v_row.open_until is not null and clock_timestamp() >= v_row.open_until) then
    raise exception '% is closed.', to_char(v_month, 'FMMonth YYYY') using errcode = 'P0001', detail = 'month_closed';
  end if;
end;
$$;

-- The chart of accounts -------------------------------------------------------------------

-- What a business owns and owes (asset, liability, equity), earns and spends (income, cost).
-- An account of a cash box, bank or mobile money has the same id as its row in `accounts`,
-- and a category that staff choose from is an account with `everyday`.
create table {{schema}}.chart_accounts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[0-9A-Za-z.-]{1,12}$'),
  name text not null check (length(trim(name)) between 1 and 80),
  type text not null check (type in ('asset', 'liability', 'equity', 'income', 'cost')),
  -- Where it stands in the reports.
  section text not null,
  -- The part of the cash flow it belongs to: money itself, daily work, things bought to keep,
  -- loans and the owner.
  cash_flow text not null default 'daily' check (cash_flow in ('money', 'daily', 'keep', 'finance')),
  -- Set when the system books here by itself. Such an account can get another name only.
  key text unique,
  -- Fixed for a cash box or bank; otherwise an account takes any currency.
  currency text references {{schema}}.currencies (code),
  everyday boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  check (
    (type = 'asset' and section in ('money', 'owed_to_us', 'stock', 'other', 'keep'))
    or (type = 'liability' and section in ('we_owe', 'tax', 'staff', 'other', 'loans'))
    or (type = 'equity' and section = 'owner')
    or (type = 'income' and section in ('sales', 'other'))
    or (type = 'cost' and section in ('goods', 'running', 'other', 'profit_tax'))
  ),
  check (not everyday or type in ('income', 'cost')),
  check ((section = 'money') = (cash_flow = 'money'))
);
create unique index chart_accounts_name_idx on {{schema}}.chart_accounts (type, lower(trim(name)));

-- The start for five kinds of business. The client changes names and adds accounts.
create function {{schema}}.chart_template(p_kind text)
returns table (code text, name text, type text, section text, cash_flow text, key text, everyday boolean)
language sql immutable set search_path = '' as $$
  select t.code, t.name, t.type, t.section, t.cash_flow, t.key, t.everyday
  from (values
    -- What the business has
    ('all', '1200', 'Customers who owe us', 'asset', 'owed_to_us', 'daily', 'customers', false),
    ('all', '1210', 'Money given to staff to buy things', 'asset', 'owed_to_us', 'daily', 'staff_money', false),
    ('all', '1220', 'Salary advances and loans to staff', 'asset', 'owed_to_us', 'daily', 'staff_loans', false),
    ('all', '1230', 'Deposits paid to suppliers', 'asset', 'owed_to_us', 'daily', 'supplier_deposits', false),
    ('all', '1240', 'Tax paid on purchases', 'asset', 'owed_to_us', 'daily', 'tax_paid', false),
    ('all', '1245', 'Tax on bills not paid yet', 'asset', 'owed_to_us', 'daily', 'tax_paid_waiting', false),
    ('all', '1250', 'Tax to get back', 'asset', 'owed_to_us', 'daily', 'tax_refund', false),
    ('all', '1300', 'Stock', 'asset', 'stock', 'daily', 'stock', false),
    ('all', '1400', 'Paid in advance', 'asset', 'other', 'daily', 'prepaid', false),
    ('all', '1500', 'Equipment and furniture', 'asset', 'keep', 'keep', 'equipment', false),
    ('all', '1510', 'Vehicles', 'asset', 'keep', 'keep', 'vehicles', false),
    ('all', '1520', 'Land and buildings', 'asset', 'keep', 'keep', 'buildings', false),
    ('all', '1590', 'Value lost so far', 'asset', 'keep', 'daily', 'value_lost_so_far', false),
    -- What it owes
    ('all', '2000', 'Suppliers we owe', 'liability', 'we_owe', 'daily', 'suppliers', false),
    ('all', '2100', 'Deposits and credit of customers', 'liability', 'we_owe', 'daily', 'customer_credit', false),
    ('all', '2150', 'Costs without a bill yet', 'liability', 'we_owe', 'daily', 'estimated_costs', false),
    ('all', '2200', 'Tax collected on sales', 'liability', 'tax', 'daily', 'tax_collected', false),
    ('all', '2205', 'Tax on invoices not paid yet', 'liability', 'tax', 'daily', 'tax_collected_waiting', false),
    ('all', '2210', 'Tax to hand over', 'liability', 'tax', 'daily', 'tax_due', false),
    ('all', '2220', 'Tax kept back from suppliers', 'liability', 'tax', 'daily', 'tax_kept_back', false),
    ('all', '2300', 'Salaries to pay', 'liability', 'staff', 'daily', 'salaries_due', false),
    ('all', '2310', 'Income tax of staff to hand over', 'liability', 'staff', 'daily', 'staff_tax_due', false),
    ('all', '2320', 'Social security to hand over', 'liability', 'staff', 'daily', 'social_security_due', false),
    ('all', '2330', 'Other deductions to hand over', 'liability', 'staff', 'daily', 'other_deductions_due', false),
    ('all', '2500', 'Loans', 'liability', 'loans', 'finance', 'loans', false),
    ('ngo', '2600', 'Grants received for later', 'liability', 'other', 'daily', 'grants_ahead', false),
    -- What belongs to the owner
    ('all', '3000', 'Starting balances', 'equity', 'owner', 'finance', 'opening', false),
    ('business', '3100', 'Money put in by the owner', 'equity', 'owner', 'finance', 'owner_in', false),
    ('business', '3200', 'Taken out for private use', 'equity', 'owner', 'finance', 'owner_out', false),
    ('business', '3900', 'Profit kept from earlier years', 'equity', 'owner', 'finance', 'kept_profit', false),
    ('ngo', '3100', 'Own funds put in', 'equity', 'owner', 'finance', 'owner_in', false),
    ('ngo', '3900', 'Funds kept from earlier years', 'equity', 'owner', 'finance', 'kept_profit', false),
    -- What it earns
    ('shop', '4000', 'Sales', 'income', 'sales', 'daily', 'sales', true),
    ('shop', '4010', 'Delivery fees', 'income', 'sales', 'daily', null, true),
    ('services', '4000', 'Fees for services', 'income', 'sales', 'daily', 'sales', true),
    ('services', '4010', 'Costs charged to clients', 'income', 'sales', 'daily', null, true),
    ('restaurant', '4000', 'Food sales', 'income', 'sales', 'daily', 'sales', true),
    ('restaurant', '4010', 'Drink sales', 'income', 'sales', 'daily', null, true),
    ('restaurant', '4020', 'Catering and events', 'income', 'sales', 'daily', null, true),
    ('transport', '4000', 'Fares', 'income', 'sales', 'daily', 'sales', true),
    ('transport', '4010', 'Freight and deliveries', 'income', 'sales', 'daily', null, true),
    ('transport', '4020', 'Vehicle hire', 'income', 'sales', 'daily', null, true),
    ('ngo', '4000', 'Grants', 'income', 'sales', 'daily', 'sales', true),
    ('ngo', '4010', 'Donations', 'income', 'sales', 'daily', null, true),
    ('ngo', '4020', 'Membership and course fees', 'income', 'sales', 'daily', null, true),
    ('all', '4800', 'Interest received', 'income', 'other', 'daily', 'interest_received', true),
    ('all', '4900', 'Other income', 'income', 'other', 'daily', 'other_income', true),
    ('all', '4950', 'Exchange rate gains and losses', 'income', 'other', 'daily', 'exchange', false),
    -- What it costs: goods and direct costs
    ('shop', '5000', 'Cost of goods sold', 'cost', 'goods', 'daily', 'goods_sold', true),
    ('shop', '5010', 'Freight and customs', 'cost', 'goods', 'daily', null, true),
    ('services', '5000', 'Materials for clients', 'cost', 'goods', 'daily', 'goods_sold', true),
    ('services', '5010', 'Work by others', 'cost', 'goods', 'daily', null, true),
    ('restaurant', '5000', 'Food bought', 'cost', 'goods', 'daily', 'goods_sold', true),
    ('restaurant', '5010', 'Drinks bought', 'cost', 'goods', 'daily', null, true),
    ('restaurant', '5020', 'Cooking gas and charcoal', 'cost', 'goods', 'daily', null, true),
    ('transport', '5000', 'Parts and tyres', 'cost', 'goods', 'daily', 'goods_sold', true),
    ('transport', '5010', 'Fuel', 'cost', 'goods', 'daily', null, true),
    ('transport', '5020', 'Vehicle repairs', 'cost', 'goods', 'daily', null, true),
    ('transport', '5030', 'Tolls and parking', 'cost', 'goods', 'daily', null, true),
    ('ngo', '5000', 'Project supplies', 'cost', 'goods', 'daily', 'goods_sold', true),
    ('ngo', '5010', 'Workshops and training', 'cost', 'goods', 'daily', null, true),
    ('ngo', '5020', 'Support paid to people', 'cost', 'goods', 'daily', null, true),
    -- Running costs
    ('all', '6000', 'Salaries', 'cost', 'running', 'daily', 'salaries', true),
    ('all', '6010', 'Social security, employer''s part', 'cost', 'running', 'daily', 'employer_social', false),
    ('all', '6100', 'Rent', 'cost', 'running', 'daily', null, true),
    ('all', '6110', 'Electricity and water', 'cost', 'running', 'daily', null, true),
    ('all', '6120', 'Generator and fuel', 'cost', 'running', 'daily', null, true),
    ('all', '6130', 'Phone and internet', 'cost', 'running', 'daily', null, true),
    ('all', '6140', 'Transport and travel', 'cost', 'running', 'daily', null, true),
    ('all', '6150', 'Office supplies', 'cost', 'running', 'daily', null, true),
    ('all', '6160', 'Repairs and cleaning', 'cost', 'running', 'daily', null, true),
    ('all', '6170', 'Marketing', 'cost', 'running', 'daily', null, true),
    ('all', '6180', 'Insurance', 'cost', 'running', 'daily', null, true),
    ('all', '6190', 'Security', 'cost', 'running', 'daily', null, true),
    ('all', '6200', 'Licences and fees', 'cost', 'running', 'daily', null, true),
    ('all', '6210', 'Accountant and lawyer', 'cost', 'running', 'daily', null, true),
    ('all', '6220', 'Bank and mobile money fees', 'cost', 'running', 'daily', 'bank_fees', true),
    ('all', '6300', 'Loss of value', 'cost', 'running', 'daily', 'value_lost', false),
    ('all', '6400', 'Customers who did not pay', 'cost', 'other', 'daily', 'not_paid', false),
    ('all', '6410', 'Cash missing or too much', 'cost', 'other', 'daily', 'cash_difference', false),
    ('all', '6420', 'Rounding', 'cost', 'other', 'daily', 'rounding', false),
    ('all', '6430', 'Interest paid', 'cost', 'other', 'daily', 'interest_paid', true),
    ('all', '6900', 'Other costs', 'cost', 'other', 'daily', 'other_costs', true),
    ('business', '7000', 'Tax on profit', 'cost', 'profit_tax', 'daily', 'profit_tax', false)
  ) as t (for_kind, code, name, type, section, cash_flow, key, everyday)
  where t.for_kind = 'all' or t.for_kind = p_kind or (t.for_kind = 'business' and p_kind <> 'ngo');
$$;

-- The account the system books to by itself.
create function {{schema}}.account_for(p_key text)
returns uuid language plpgsql stable security definer set search_path = '' as $$
declare
  v uuid;
begin
  select id into v from {{schema}}.chart_accounts where key = p_key;
  if v is null then
    raise exception 'The account "%" is missing in the chart of accounts.', p_key using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- Internal: where the tax of an invoice or a bill stands. Tax that counts only when the money moves waits
-- on an account of its own until then (FIN-68).
create function {{schema}}.tax_account(p_bought boolean, p_when text default 'sent')
returns uuid language sql stable security definer set search_path = '' as $$
  select {{schema}}.account_for(case when p_bought then 'tax_paid' else 'tax_collected' end
    || case when p_when = 'paid' then '_waiting' else '' end);
$$;

-- Numbers -----------------------------------------------------------------------------------

create table {{schema}}.number_sequences (
  name text primary key,
  last_number bigint not null default 0 check (last_number >= 0)
);

-- The next number without a gap: whoever asks holds it until their work is saved or undone.
create function {{schema}}.next_number(p_name text)
returns bigint language sql security definer set search_path = '' as $$
  insert into {{schema}}.number_sequences as n (name, last_number) values (p_name, 1)
  on conflict (name) do update set last_number = n.last_number + 1
  returning last_number;
$$;

-- The ledger ------------------------------------------------------------------------------

create table {{schema}}.journal_entries (
  id uuid primary key default gen_random_uuid(),
  entry_no bigint not null unique,
  entry_date date not null,
  -- When it really happened, for work that was done without internet.
  happened_at timestamptz not null default now(),
  kind text not null default 'normal' check (kind in
    ('normal', 'correction', 'opening', 'revaluation', 'settled_rate', 'year_end', 'converted')),
  -- The document behind it. Each one is booked once for each purpose (FIN-11).
  source_kind text not null check (source_kind ~ '^[a-z_]{2,40}$'),
  source_id uuid not null,
  purpose text not null default 'booking' check (purpose ~ '^[a-z0-9_:-]{2,80}$'),
  memo text check (length(memo) <= 500),
  corrects_id uuid references {{schema}}.journal_entries (id),
  reason text check (length(reason) <= 500),
  -- The device it was made on without internet.
  device_id uuid,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  -- The step in which it was saved: lines can only join in the same step.
  saved_in xid8 not null default pg_current_xact_id(),
  unique (source_kind, source_id, purpose),
  unique (id, entry_date),
  check (corrects_id is null or length(trim(coalesce(reason, ''))) > 0)
);
create index journal_entries_date_idx on {{schema}}.journal_entries (entry_date, entry_no);
create index journal_entries_corrects_idx on {{schema}}.journal_entries (corrects_id)
  where corrects_id is not null;

create table {{schema}}.journal_lines (
  entry_id uuid not null,
  line_no int not null check (line_no > 0),
  entry_date date not null,
  account_id uuid not null references {{schema}}.chart_accounts (id),
  currency text not null references {{schema}}.currencies (code),
  debit_minor bigint not null default 0,
  credit_minor bigint not null default 0,
  -- The rate the way people say it; see convert_minor().
  rate numeric(20, 10) not null default 1 check (rate > 0),
  rate_divides boolean not null default false,
  -- The same in the main currency. A line that has only this side is a change of value.
  base_debit_minor bigint not null default 0,
  base_credit_minor bigint not null default 0,
  contact_id uuid references {{schema}}.counterparties (id),
  -- What somebody owes: the invoice or bill this line makes larger or smaller. The lines of one
  -- document add up to what is still open of it, on any day.
  document_id uuid,
  tax_rate_id uuid,
  project_id uuid,
  branch_id uuid,
  grant_id uuid,
  -- Left out of reports on paid basis: an invoice counts there when its money arrives (FIN-31).
  only_billed boolean not null default false,
  memo text check (length(memo) <= 500),
  primary key (entry_id, line_no),
  foreign key (entry_id, entry_date) references {{schema}}.journal_entries (id, entry_date),
  check (debit_minor between 0 and 9007199254740991),
  check (credit_minor between 0 and 9007199254740991),
  check (base_debit_minor between 0 and 9007199254740991),
  check (base_credit_minor between 0 and 9007199254740991),
  -- One side only, the same one in both currencies, and never an empty line.
  check (debit_minor + base_debit_minor = 0 or credit_minor + base_credit_minor = 0),
  check (debit_minor + credit_minor + base_debit_minor + base_credit_minor > 0)
);
create index journal_lines_account_idx on {{schema}}.journal_lines (account_id, entry_date)
  include (base_debit_minor, base_credit_minor, debit_minor, credit_minor);
create index journal_lines_date_idx on {{schema}}.journal_lines (entry_date);
create index journal_lines_contact_idx on {{schema}}.journal_lines (contact_id, account_id, entry_date)
  where contact_id is not null;
create index journal_lines_document_idx on {{schema}}.journal_lines (document_id, entry_date)
  where document_id is not null;
create index journal_lines_grant_idx on {{schema}}.journal_lines (grant_id, entry_date)
  where grant_id is not null;

-- Reports on paid basis (FIN-31): what an invoice or bill earned or cost counts here, line by
-- line, on the day its money moved and at that day's rate. Everything else is taken from the
-- ledger itself, without the lines marked `only_billed`.
create table {{schema}}.paid_lines (
  entry_id uuid not null,
  line_no int not null check (line_no > 0),
  entry_date date not null,
  account_id uuid not null references {{schema}}.chart_accounts (id),
  -- The line of the invoice or bill, and how much of it was paid, in the currency of the document.
  source_line_id uuid not null,
  amount_minor bigint not null,
  base_debit_minor bigint not null default 0 check (base_debit_minor between 0 and 9007199254740991),
  base_credit_minor bigint not null default 0 check (base_credit_minor between 0 and 9007199254740991),
  contact_id uuid references {{schema}}.counterparties (id),
  tax_rate_id uuid,
  project_id uuid,
  branch_id uuid,
  grant_id uuid,
  primary key (entry_id, line_no),
  foreign key (entry_id, entry_date) references {{schema}}.journal_entries (id, entry_date),
  check (base_debit_minor = 0 or base_credit_minor = 0)
);
create index paid_lines_date_idx on {{schema}}.paid_lines (entry_date);
create index paid_lines_source_idx on {{schema}}.paid_lines (source_line_id);

-- FIN-09 and FIN-64: both sides are equal, for the whole entry and for each grant in it. The
-- database looks when the step ends, whoever wrote the rows.
create function {{schema}}.check_entry()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := case when tg_table_name = 'journal_entries'
    then (to_jsonb(new) ->> 'id')::uuid else (to_jsonb(new) ->> 'entry_id')::uuid end;
  v_lines int;
  v_off record;
begin
  select count(*) into v_lines from {{schema}}.journal_lines where entry_id = v_id;
  if v_lines < 2 then
    raise exception 'An entry needs at least two lines' using errcode = '23514';
  end if;
  select sum(l.base_debit_minor) as debit, sum(l.base_credit_minor) as credit into v_off
  from {{schema}}.journal_lines l where l.entry_id = v_id
  group by l.grant_id
  having sum(l.base_debit_minor) <> sum(l.base_credit_minor)
  limit 1;
  if found then
    raise exception 'The two sides of the entry are not equal: % and %', v_off.debit, v_off.credit
      using errcode = '23514';
  end if;
  return null;
end;
$$;
create constraint trigger journal_entries_equal after insert on {{schema}}.journal_entries
  deferrable initially deferred for each row execute function {{schema}}.check_entry();
create constraint trigger journal_lines_equal after insert on {{schema}}.journal_lines
  deferrable initially deferred for each row execute function {{schema}}.check_entry();

create function {{schema}}.journal_entry_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_start date;
begin
  new.saved_in := pg_current_xact_id();
  select books_start into v_start from {{schema}}.business;
  if v_start is null then
    raise exception 'Set up the business first.' using errcode = 'P0001';
  end if;
  if new.entry_date < v_start then
    raise exception 'The books start on %. Choose a later date.', to_char(v_start, 'FMDD FMMonth YYYY')
      using errcode = 'P0001';
  end if;
  if new.entry_date > {{schema}}.business_today() + 366 then
    raise exception 'The date is more than a year ahead.' using errcode = 'P0001';
  end if;
  -- Also for rows somebody writes without the booking function (FIN-32).
  perform {{schema}}.hold_month(new.entry_date);
  return new;
end;
$$;
create trigger journal_entry_before before insert on {{schema}}.journal_entries
  for each row execute function {{schema}}.journal_entry_before();

create function {{schema}}.journal_line_before()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_account {{schema}}.chart_accounts;
begin
  if not exists (
    select 1 from {{schema}}.journal_entries e
    where e.id = new.entry_id and e.saved_in = pg_current_xact_id()
  ) then
    raise exception 'Nothing can be added to an entry that is booked' using errcode = '23514';
  end if;
  select * into v_account from {{schema}}.chart_accounts where id = new.account_id;
  if v_account.currency is not null and v_account.currency <> new.currency then
    raise exception 'The account % is kept in %', v_account.name, v_account.currency
      using errcode = '23514';
  end if;
  if new.currency = {{schema}}.main_currency()
    and (new.debit_minor <> new.base_debit_minor or new.credit_minor <> new.base_credit_minor) then
    raise exception 'An amount in the main currency has one value' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger journal_line_before before insert on {{schema}}.journal_lines
  for each row execute function {{schema}}.journal_line_before();

-- FIN-10: what is booked never changes, whoever asks. Only the nightly rebuild of a public
-- demo may empty these tables; a client's schema does not have that function.
create function {{schema}}.never_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'TRUNCATE' and to_regprocedure('{{schema}}.demo_prepare()') is not null then
    return null;
  end if;
  raise exception 'What is booked never changes. Correct it with a new entry.' using errcode = '23514';
end;
$$;
create trigger journal_entries_fixed before update or delete on {{schema}}.journal_entries
  for each row execute function {{schema}}.never_change();
create trigger journal_entries_kept before truncate on {{schema}}.journal_entries
  for each statement execute function {{schema}}.never_change();
create trigger journal_lines_fixed before update or delete on {{schema}}.journal_lines
  for each row execute function {{schema}}.never_change();
create trigger journal_lines_kept before truncate on {{schema}}.journal_lines
  for each statement execute function {{schema}}.never_change();
create trigger paid_lines_fixed before update or delete on {{schema}}.paid_lines
  for each row execute function {{schema}}.never_change();
create trigger paid_lines_kept before truncate on {{schema}}.paid_lines
  for each statement execute function {{schema}}.never_change();

-- Booking -----------------------------------------------------------------------------------

-- Work from a device that had no internet carries its own time and the device. The function
-- that takes it in sets both, for its own step only.
create function {{schema}}.work_time()
returns timestamptz language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('corex.happened_at', true), '')::timestamptz, {{schema}}.clock());
$$;
create function {{schema}}.work_device()
returns uuid language sql stable set search_path = '' as $$
  select nullif(current_setting('corex.device_id', true), '')::uuid;
$$;

-- Internal: what follows from an entry by itself. Filled in with the exchange rates.
create function {{schema}}.after_booking(p_entry_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  return;
end;
$$;

-- Internal: the only way into the ledger. The callers check the person and hold the document.
-- Each line: {account or key, debit or credit (minor units), currency, rate, divides, base,
-- contact, document, tax_rate, project, branch, grant, only_billed, memo}. Without `base` the amounts of
-- one currency, rate and side are changed into the main currency together and then divided over
-- the grants and lines, so parts always make the total and both sides stay equal (FIN-16).
create function {{schema}}.book(
  p_date date,
  p_source_kind text,
  p_source_id uuid,
  p_lines jsonb,
  p_memo text default null,
  p_kind text default 'normal',
  p_purpose text default 'booking',
  p_happened_at timestamptz default null,
  p_corrects uuid default null,
  p_reason text default null,
  p_device uuid default null,
  p_created_by uuid default auth.uid()
)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
  v_main text := {{schema}}.main_currency();
  v_missing text;
  v_off record;
begin
  if p_date is null then
    raise exception 'Enter the date' using errcode = '23514';
  end if;
  -- Locks are always taken in the same order: month, document, account, number.
  perform {{schema}}.hold_month(p_date);
  select l ->> 'key' into v_missing
  from jsonb_array_elements(p_lines) l
  where l ->> 'account' is null
    and not exists (select 1 from {{schema}}.chart_accounts c where c.key = l ->> 'key')
  limit 1;
  if found then
    raise exception 'The account "%" is missing in the chart of accounts.', coalesce(v_missing, '')
      using errcode = 'P0001';
  end if;

  insert into {{schema}}.journal_entries (
    id, entry_no, entry_date, happened_at, kind, source_kind, source_id, purpose, memo,
    corrects_id, reason, device_id, created_by
  ) values (
    v_id, {{schema}}.next_number('journal'), p_date, coalesce(p_happened_at, {{schema}}.work_time()), p_kind,
    p_source_kind, p_source_id, p_purpose, nullif(trim(coalesce(p_memo, '')), ''),
    p_corrects, nullif(trim(coalesce(p_reason, '')), ''), coalesce(p_device, {{schema}}.work_device()), p_created_by
  );

  with raw as (
    select
      n::int as n,
      coalesce((l ->> 'account')::uuid, (select c.id from {{schema}}.chart_accounts c where c.key = l ->> 'key')) as account_id,
      coalesce(l ->> 'currency', v_main) as currency,
      coalesce((l ->> 'debit')::bigint, 0) as debit,
      coalesce((l ->> 'credit')::bigint, 0) as credit,
      case when coalesce(l ->> 'currency', v_main) = v_main then 1
        -- A change of value has no rate of its own.
        when l ->> 'debit' is null and l ->> 'credit' is null then 1
        else (l ->> 'rate')::numeric end as rate,
      coalesce(l ->> 'currency', v_main) <> v_main and coalesce((l ->> 'divides')::boolean, false) as divides,
      (l ->> 'base')::bigint as base,
      (l ->> 'contact')::uuid as contact_id,
      (l ->> 'document')::uuid as document_id,
      (l ->> 'tax_rate')::uuid as tax_rate_id,
      (l ->> 'project')::uuid as project_id,
      (l ->> 'branch')::uuid as branch_id,
      (l ->> 'grant')::uuid as grant_id,
      coalesce((l ->> 'only_billed')::boolean, false) as only_billed,
      nullif(trim(coalesce(l ->> 'memo', '')), '') as memo,
      -- A line without an amount says on which side its change of value stands.
      coalesce(l ->> 'side', case when coalesce((l ->> 'debit')::bigint, 0) > 0 then 'debit' else 'credit' end) as side
    from jsonb_array_elements(p_lines) with ordinality as x (l, n)
  ),
  groups as (
    select r.currency, r.rate, r.divides, r.side, r.grant_id, sum(r.debit + r.credit) as amount,
      array_agg(r.debit + r.credit order by r.n) as amounts, array_agg(r.n order by r.n) as ns
    from raw r where r.base is null
    group by r.currency, r.rate, r.divides, r.side, r.grant_id
  ),
  wholes as (
    select g.currency, g.rate, g.divides, g.side,
      array_agg(g.amount order by g.grant_id nulls first) as amounts,
      array_agg(g.grant_id order by g.grant_id nulls first) as grants,
      {{schema}}.convert_minor(sum(g.amount)::bigint, g.currency, v_main, g.rate, g.divides) as total
    from groups g group by g.currency, g.rate, g.divides, g.side
  ),
  shares as (
    select w.currency, w.rate, w.divides, w.side, s.grant_id, s.total
    from wholes w,
      unnest(w.grants, {{schema}}.split_minor(w.total, w.amounts::numeric[])) as s (grant_id, total)
  ),
  values_in_main as (
    select v.n, v.base
    from groups g
    join shares s on s.currency = g.currency and s.rate = g.rate and s.divides = g.divides
      and s.side = g.side and s.grant_id is not distinct from g.grant_id,
      unnest(g.ns, {{schema}}.split_minor(s.total, g.amounts::numeric[])) as v (n, base)
  ),
  ready as (
    select r.*, coalesce(r.base, v.base) as value
    from raw r left join values_in_main v on v.n = r.n
  )
  insert into {{schema}}.journal_lines (
    entry_id, line_no, entry_date, account_id, currency, debit_minor, credit_minor, rate,
    rate_divides, base_debit_minor, base_credit_minor, contact_id, document_id, tax_rate_id, project_id,
    branch_id, grant_id, only_billed, memo
  )
  select v_id, row_number() over (order by r.n), p_date, r.account_id, r.currency, r.debit,
    r.credit, r.rate, r.divides,
    case when r.side = 'debit' then r.value else 0 end,
    case when r.side = 'credit' then r.value else 0 end,
    r.contact_id, r.document_id, r.tax_rate_id, r.project_id, r.branch_id, r.grant_id, r.only_billed, r.memo
  from ready r
  -- Parts of nothing are left out.
  where r.debit + r.credit + r.value > 0;

  -- Said at once, so the person who saves reads it; the check at the end stays.
  select sum(l.base_debit_minor) as debit, sum(l.base_credit_minor) as credit into v_off
  from {{schema}}.journal_lines l where l.entry_id = v_id
  group by l.grant_id having sum(l.base_debit_minor) <> sum(l.base_credit_minor) limit 1;
  if found then
    raise exception 'The two sides of the entry are not equal: % and %', v_off.debit, v_off.credit
      using errcode = '23514';
  end if;
  if p_kind not in ('converted', 'revaluation', 'settled_rate') then
    perform {{schema}}.after_booking(v_id);
  end if;
  return v_id;
end;
$$;

-- Internal: the same entry with the sides changed, pointing to the first one (FIN-12). It keeps
-- the day of the first one while that month is open, and goes into today otherwise.
create function {{schema}}.book_reversal(
  p_entry_id uuid, p_reason text, p_date date default null, p_purpose text default null,
  p_happened_at timestamptz default null, p_created_by uuid default auth.uid()
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_entry {{schema}}.journal_entries;
  v_lines jsonb;
  v_date date;
  v_id uuid;
begin
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Write down why' using errcode = '23514';
  end if;
  select * into v_entry from {{schema}}.journal_entries where id = p_entry_id;
  if not found then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;
  v_date := coalesce(p_date, case when {{schema}}.month_is_open(v_entry.entry_date)
    then v_entry.entry_date else {{schema}}.business_today() end);
  select jsonb_agg(jsonb_build_object(
      'account', l.account_id, 'currency', l.currency, 'debit', l.credit_minor,
      'credit', l.debit_minor, 'rate', l.rate, 'divides', l.rate_divides,
      'base', l.base_debit_minor + l.base_credit_minor,
      'side', case when l.debit_minor + l.base_debit_minor > 0 then 'credit' else 'debit' end,
      'contact', l.contact_id, 'document', l.document_id, 'tax_rate', l.tax_rate_id, 'project', l.project_id,
      'branch', l.branch_id, 'grant', l.grant_id, 'only_billed', l.only_billed, 'memo', l.memo) order by l.line_no)
    into v_lines
  from {{schema}}.journal_lines l where l.entry_id = p_entry_id;
  v_id := {{schema}}.book(
    v_date, v_entry.source_kind, v_entry.source_id, v_lines, v_entry.memo, 'correction',
    coalesce(p_purpose, 'reversal:' || v_entry.entry_no), p_happened_at, v_entry.id, p_reason,
    null, p_created_by
  );
  insert into {{schema}}.paid_lines (
    entry_id, line_no, entry_date, account_id, source_line_id, amount_minor, base_debit_minor,
    base_credit_minor, contact_id, tax_rate_id, project_id, branch_id, grant_id
  )
  select v_id, l.line_no, v_date, l.account_id, l.source_line_id, -l.amount_minor,
    l.base_credit_minor, l.base_debit_minor, l.contact_id, l.tax_rate_id, l.project_id,
    l.branch_id, l.grant_id
  from {{schema}}.paid_lines l where l.entry_id = p_entry_id;
  return v_id;
end;
$$;

-- Starting ----------------------------------------------------------------------------------

-- The first steps of a new business. It can be repeated until something is booked.
create function {{schema}}.start_books(
  p_kind text, p_country text, p_currency text, p_time_zone text, p_year_first_month int,
  p_books_start date
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_manager();
  -- One at a time.
  perform pg_advisory_xact_lock(hashtext('{{schema}}.start_books'));
  if exists (select 1 from {{schema}}.journal_entries) then
    raise exception 'The books have started. These choices cannot change any more.'
      using errcode = 'P0001';
  end if;
  if not exists (select 1 from {{schema}}.currencies where code = p_currency) then
    raise exception 'Choose a currency' using errcode = '23514';
  end if;
  if p_books_start is null or p_books_start > {{schema}}.business_day(now()) + 366
    or p_books_start < date '1990-01-01' then
    raise exception 'Choose the first day of the books' using errcode = '23514';
  end if;
  update {{schema}}.settings set timezone = p_time_zone where id;
  delete from {{schema}}.months where month is not null;
  delete from {{schema}}.business_years where id is not null;
  insert into {{schema}}.business as b (kind, country, main_currency, year_first_month, books_start)
  values (p_kind, upper(p_country), p_currency, p_year_first_month, p_books_start)
  on conflict (id) do update set kind = excluded.kind, country = excluded.country,
    main_currency = excluded.main_currency, year_first_month = excluded.year_first_month,
    books_start = excluded.books_start;
  update {{schema}}.currencies set used = true where code = p_currency and not used;
  delete from {{schema}}.chart_accounts c
    where c.section <> 'money' and not exists (select 1 from {{schema}}.chart_template(p_kind) t
      where t.code = c.code and t.type = c.type and t.key is not distinct from c.key)
      and c.id not in (select id from {{schema}}.categories);
  insert into {{schema}}.chart_accounts (code, name, type, section, cash_flow, key, everyday)
  select t.code, t.name, t.type, t.section, t.cash_flow, t.key, t.everyday
  from {{schema}}.chart_template(p_kind) t
  on conflict (code) do update set name = excluded.name, section = excluded.section,
    cash_flow = excluded.cash_flow, everyday = excluded.everyday;
  perform {{schema}}.ensure_month(p_books_start);
end;
$$;

-- The first month of the year may still change while no month was ever closed.
create function {{schema}}.set_year_first_month(p_month int)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_months date[];
begin
  perform {{schema}}.require_role(array['owner']);
  lock table {{schema}}.months in access exclusive mode;
  if exists (select 1 from {{schema}}.months where state = 'closed' or closed_at is not null)
    or exists (select 1 from {{schema}}.business_years where state = 'closed') then
    raise exception 'A month was already closed. The business year cannot change any more.'
      using errcode = 'P0001';
  end if;
  select array_agg(month) into v_months from {{schema}}.months;
  delete from {{schema}}.months where month is not null;
  delete from {{schema}}.business_years where id is not null;
  update {{schema}}.business set year_first_month = p_month where id;
  perform {{schema}}.ensure_month(m) from unnest(v_months) m;
end;
$$;

-- An account of the chart, new or changed. The type cannot change once something is booked.
create function {{schema}}.save_chart_account(
  p_id uuid, p_code text, p_name text, p_type text, p_section text, p_everyday boolean default false,
  p_active boolean default true
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_old {{schema}}.chart_accounts;
  v_id uuid;
begin
  perform {{schema}}.require_office();
  if p_section = 'money' then
    raise exception 'Cash boxes and banks are added under Money' using errcode = '23514';
  end if;
  select * into v_old from {{schema}}.chart_accounts where id = p_id for update;
  if not found then
    insert into {{schema}}.chart_accounts (id, code, name, type, section, cash_flow, everyday, active)
    values (
      coalesce(p_id, gen_random_uuid()), trim(p_code), trim(p_name), p_type, p_section,
      case when p_section = 'keep' then 'keep' when p_section in ('loans', 'owner') then 'finance' else 'daily' end,
      coalesce(p_everyday, false), coalesce(p_active, true)
    ) returning id into v_id;
    return v_id;
  end if;
  if v_old.section = 'money' or exists (select 1 from {{schema}}.accounts where id = p_id) then
    raise exception 'Cash boxes and banks are changed under Money' using errcode = '23514';
  end if;
  if v_old.key is not null and (p_type <> v_old.type or p_section <> v_old.section or not p_active) then
    raise exception 'The system books to this account by itself. Only its name and number can change.'
      using errcode = '23514';
  end if;
  if p_type <> v_old.type and exists (select 1 from {{schema}}.journal_lines where account_id = p_id) then
    raise exception 'Something is booked here already, so the type cannot change.' using errcode = '23514';
  end if;
  update {{schema}}.chart_accounts set
    code = trim(p_code), name = trim(p_name), type = p_type, section = p_section,
    cash_flow = case when p_section = v_old.section then v_old.cash_flow
      when p_section = 'keep' then 'keep' when p_section in ('loans', 'owner') then 'finance' else 'daily' end,
    everyday = coalesce(p_everyday, false), active = coalesce(p_active, true)
  where id = p_id;
  return p_id;
end;
$$;

-- Which currencies the lists offer.
create function {{schema}}.use_currency(p_code text, p_used boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform {{schema}}.require_office();
  if not p_used and p_code = {{schema}}.main_currency() then
    raise exception 'The main currency is always in the list' using errcode = '23514';
  end if;
  update {{schema}}.currencies set used = p_used where code = p_code;
  if not found then
    raise exception 'Unknown currency %', p_code using errcode = '23514';
  end if;
end;
$$;

-- Totals --------------------------------------------------------------------------------------

-- What was booked on every account between two days, in the main currency. Runs with the
-- rights of the reader.
create function {{schema}}.account_totals(p_from date, p_to date)
returns table (account_id uuid, debit_minor bigint, credit_minor bigint)
language sql stable security invoker set search_path = '' as $$
  select l.account_id, sum(l.base_debit_minor)::bigint, sum(l.base_credit_minor)::bigint
  from {{schema}}.journal_lines l
  where (p_from is null or l.entry_date >= p_from) and l.entry_date <= p_to
  group by l.account_id;
$$;

-- Access -------------------------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array['currencies', 'business', 'business_years', 'months', 'chart_accounts',
    'number_sequences', 'journal_entries', 'journal_lines', 'paid_lines']
  loop
    execute format('alter table {{schema}}.%I enable row level security', t);
    -- Nobody writes directly, not even the server with its own key.
    execute format('revoke all on {{schema}}.%I from authenticated, service_role', t);
    execute format('grant select on {{schema}}.%I to authenticated, service_role', t);
  end loop;
end;
$$;

create policy currencies_read on {{schema}}.currencies
  for select to authenticated using ((select {{schema}}.is_member()));
create policy business_read on {{schema}}.business
  for select to authenticated using ((select {{schema}}.is_member()));
create policy business_years_read on {{schema}}.business_years
  for select to authenticated using ((select {{schema}}.can_read_books()));
create policy months_read on {{schema}}.months
  for select to authenticated using ((select {{schema}}.can_read_books()));
-- Staff need the names they choose from, and nothing else of the chart.
create policy chart_accounts_read on {{schema}}.chart_accounts
  for select to authenticated
  using ((select {{schema}}.can_read_books()) or (everyday and (select {{schema}}.is_member())));
create policy journal_entries_read on {{schema}}.journal_entries
  for select to authenticated using ((select {{schema}}.can_read_books()));
create policy journal_lines_read on {{schema}}.journal_lines
  for select to authenticated using ((select {{schema}}.can_read_books()));
create policy paid_lines_read on {{schema}}.paid_lines
  for select to authenticated using ((select {{schema}}.can_read_books()));

grant execute on function {{schema}}.business_today() to authenticated, service_role;
grant execute on function {{schema}}.start_books(text, text, text, text, int, date) to authenticated, service_role;
grant execute on function {{schema}}.set_year_first_month(int) to authenticated;
grant execute on function {{schema}}.save_chart_account(uuid, text, text, text, text, boolean, boolean) to authenticated;
grant execute on function {{schema}}.use_currency(text, boolean) to authenticated;
grant execute on function {{schema}}.account_totals(date, date) to authenticated, service_role;

-- The lines of an entry are not written down twice: they never change, and the entry names
-- who booked it and when.
select {{schema}}.enable_audit('{{schema}}.currencies');
select {{schema}}.enable_audit('{{schema}}.business');
select {{schema}}.enable_audit('{{schema}}.business_years');
select {{schema}}.enable_audit('{{schema}}.months');
select {{schema}}.enable_audit('{{schema}}.chart_accounts');
select {{schema}}.enable_audit('{{schema}}.journal_entries');
