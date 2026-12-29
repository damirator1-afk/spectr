-- Черновик схемы базы Spectr (ТЗ v3.0). Это часть архитектуры, а не миграция: в приложение
-- попадёт после утверждения G1, через supabase/migrations. Проверяется файлом check.mjs.
--
-- Правила, на которых держится безопасность:
--   1. Таблицы пользователь только читает, и только свои строки (RLS). Пишут — функции.
--   2. Точка таблицы дистрибьютора не читает вообще: каталог и условия она получает из функций,
--      которые возвращают только её цену и только разрешённые поля.
--   3. «Нет доступа» и «не существует» — один и тот же ответ: not_found.
--   4. Схема private не видна через API: связи «клиент — магазин», очередь задач, служебные функции.

create extension if not exists pg_trgm with schema extensions;
create extension if not exists btree_gin with schema extensions;
create schema private;

-- ─── Люди ────────────────────────────────────────────────────────────────────────────────────

create table profiles (
  user_id uuid primary key references auth.users(id),
  full_name text not null default '',
  locale text not null default 'ru' check (locale in ('ru', 'kk')),
  blocked_at timestamptz,
  created_at timestamptz not null default now()
);

create table consents (
  user_id uuid not null references profiles,
  document text not null,
  version text not null,
  locale text not null check (locale in ('ru', 'kk')),
  accepted_at timestamptz not null default now(),
  primary key (user_id, document, version)
);

create table platform_admins (user_id uuid primary key references profiles);

-- ─── Дистрибьютор ────────────────────────────────────────────────────────────────────────────

create table distributors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  low_stock_threshold numeric(14,3) not null default 10 check (low_stock_threshold >= 0),
  show_exact_stock boolean not null default false,
  vat_included boolean not null default true,
  voice_enabled boolean not null default false,
  reminder_minutes int not null default 120 check (reminder_minutes > 0),
  prices_updated_at timestamptz,
  stock_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create table distributor_members (
  distributor_id uuid not null references distributors,
  user_id uuid not null references profiles,
  role text not null check (role in ('admin', 'manager')),
  removed_at timestamptz,
  primary key (distributor_id, user_id)
);
create index on distributor_members (user_id);

-- ─── Каталог ─────────────────────────────────────────────────────────────────────────────────

create table product_groups (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  path text not null,                       -- «Трубы/Полипропилен»
  unique (distributor_id, path),
  unique (distributor_id, id)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  sku text not null check (sku <> ''),
  name text not null check (name <> ''),
  group_id uuid,
  brand text,
  size text,
  unit text not null,
  barcode text,
  pack_qty numeric(14,3) check (pack_qty > 0),
  step_qty numeric(14,3) not null default 1 check (step_qty > 0),
  stock_qty numeric(14,3) check (stock_qty >= 0),   -- null = остаток неизвестен, это не 0
  is_visible boolean not null default true,
  search_text text not null default '',             -- заполняет триггер
  updated_at timestamptz not null default now(),
  unique (distributor_id, sku),
  unique (distributor_id, id),
  foreign key (distributor_id, group_id) references product_groups (distributor_id, id)
);
create index products_search on products using gin (distributor_id extensions.uuid_ops, search_text extensions.gin_trgm_ops);
create index on products (distributor_id, name);

create table product_prices (
  product_id uuid not null references products,
  price_type smallint not null check (price_type between 1 and 3),
  amount numeric(14,2) not null check (amount > 0),
  primary key (product_id, price_type)
);

create table product_aliases (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  product_id uuid not null,
  alias text not null check (alias <> ''),
  source text not null check (source in ('file', 'manual', 'correction')),  -- correction = правка менеджера (F-707)
  created_by uuid references profiles,
  created_at timestamptz not null default now(),
  unique (product_id, alias),
  foreign key (distributor_id, product_id) references products (distributor_id, id)
);

-- ─── Точки ───────────────────────────────────────────────────────────────────────────────────

create table outlets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table outlet_members (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references outlets,
  phone text not null check (phone ~ '^7\d{10}$'),
  user_id uuid references profiles,          -- пусто, пока человек с этим номером не вошёл
  role text not null check (role in ('owner', 'seller')),
  removed_at timestamptz,
  unique (outlet_id, phone)
);
create index on outlet_members (user_id);

-- Клиент — запись дистрибьютора о точке. Магазин (outlets) — запись самой точки.
create table clients (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  code text not null check (code <> ''),
  name text not null check (name <> ''),
  phone text not null check (phone ~ '^7\d{10}$'),
  city text,
  address text,
  contact_name text,
  bin text check (bin ~ '^\d{12}$'),
  price_type smallint not null check (price_type between 1 and 3),
  discount_pct numeric(5,2) not null default 0 check (discount_pct >= 0 and discount_pct < 100),
  deferral_days int check (deferral_days >= 0),
  debt_limit numeric(14,2) check (debt_limit >= 0),
  min_order_amount numeric(14,2) not null default 0 check (min_order_amount >= 0),
  can_order boolean not null default true,
  manager_id uuid,
  note text,
  locale text not null default 'ru' check (locale in ('ru', 'kk')),
  status text not null default 'not_invited' check (status in ('not_invited', 'invited', 'connected', 'disabled')),
  invited_at timestamptz,
  connected_at timestamptz,
  created_at timestamptz not null default now(),
  unique (distributor_id, code),
  unique (distributor_id, id),
  foreign key (distributor_id, manager_id) references distributor_members (distributor_id, user_id)
);
create index on clients (phone);

-- Связь видит только сервер: дистрибьютор не должен узнать, что магазин уже есть в Spectr (F-304).
create table private.client_links (
  client_id uuid primary key,
  distributor_id uuid not null,
  outlet_id uuid not null references outlets,
  created_at timestamptz not null default now(),
  unique (distributor_id, outlet_id),
  foreign key (distributor_id, client_id) references clients (distributor_id, id)
);
create index on private.client_links (outlet_id);

-- ─── Заказы ──────────────────────────────────────────────────────────────────────────────────

create table orders (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  client_id uuid not null,
  outlet_id uuid not null references outlets,   -- через API не отдаётся
  number int,                                   -- свой счёт у каждого дистрибьютора, с момента отправки
  status text not null default 'draft' check (status in
    ('draft', 'submitted', 'awaiting_outlet', 'confirmed', 'shipped', 'completed', 'rejected', 'cancelled')),
  version int not null default 1,               -- растёт при каждом изменении; защищает от двух одновременных правок
  source text not null check (source in ('catalog', 'voice')),
  voice_failed boolean not null default false,
  comment text,
  desired_date date,
  currency char(3) not null default 'KZT',
  vat_included boolean,
  price_type smallint,                          -- условия точки на момент отправки
  discount_pct numeric(5,2),
  total numeric(14,2) not null default 0 check (total >= 0),
  created_by uuid not null references profiles,
  sent_by_name text,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  shipped_at timestamptz,
  closed_at timestamptz,
  unique (distributor_id, number),
  unique (id, distributor_id),
  foreign key (distributor_id, client_id) references clients (distributor_id, id),
  check (status = 'draft' or number is not null)
);
create unique index one_cart on orders (client_id, created_by) where status = 'draft' and source = 'catalog';
create index on orders (outlet_id, created_at desc);
create index on orders (distributor_id, status, submitted_at);
create index on orders (client_id);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  distributor_id uuid not null,
  line_no int not null,
  product_id uuid,                              -- пусто, если голосовая позиция ещё не определена
  sku text, name text, unit text, size text,    -- снимок на момент заказа
  qty numeric(14,3) not null check (qty > 0),
  unit_price numeric(14,2) check (unit_price >= 0),
  is_removed boolean not null default false,
  -- С чем согласилась точка. С этим сравниваются правки менеджера.
  agreed_product_id uuid,
  agreed_qty numeric(14,3),
  agreed_price numeric(14,2),
  -- Только для голоса.
  heard text,
  match_status text check (match_status in ('found', 'clarify', 'not_found')),
  confidence numeric(4,3) check (confidence between 0 and 1),
  unique (order_id, line_no),
  foreign key (order_id, distributor_id) references orders (id, distributor_id) on delete cascade,
  -- Товар другого дистрибьютора в заказ не попадёт, даже если ошибётся код.
  foreign key (distributor_id, product_id) references products (distributor_id, id)
);

create table order_item_candidates (
  item_id uuid not null references order_items on delete cascade,
  product_id uuid not null references products,
  rank smallint not null,
  primary key (item_id, product_id)
);

create table order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references orders,
  at timestamptz not null default now(),
  side text not null check (side in ('outlet', 'distributor', 'system')),
  actor_id uuid references profiles,
  from_status text,
  to_status text not null,
  reason text,
  changes jsonb not null default '[]'           -- [{kind, line_no, before, after, needs_consent}]
);
create index on order_events (order_id);

create table private.order_counters (distributor_id uuid primary key references distributors, last_no int not null default 0);

create table private.order_transitions (from_status text, to_status text, primary key (from_status, to_status));
insert into private.order_transitions values
  ('draft', 'submitted'),
  ('submitted', 'confirmed'), ('submitted', 'awaiting_outlet'), ('submitted', 'rejected'), ('submitted', 'cancelled'),
  ('awaiting_outlet', 'confirmed'), ('awaiting_outlet', 'rejected'), ('awaiting_outlet', 'cancelled'),
  ('confirmed', 'awaiting_outlet'), ('confirmed', 'shipped'), ('confirmed', 'cancelled'),
  ('shipped', 'completed');

-- ─── Голос ───────────────────────────────────────────────────────────────────────────────────

create table voice_messages (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  client_id uuid not null references clients,
  order_id uuid references orders,
  storage_path text,                            -- обнуляется, когда запись удалена (F-709)
  seconds int not null check (seconds between 1 and 120),
  status text not null default 'uploaded' check (status in ('uploaded', 'recognized', 'failed')),
  transcript text,
  created_by uuid not null references profiles,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index on voice_messages (order_id);

-- ─── Загрузки ────────────────────────────────────────────────────────────────────────────────

create table import_mappings (                  -- «этот столбец — артикул, этот — цена» (F-202)
  distributor_id uuid not null references distributors,
  kind text not null check (kind in ('products', 'clients')),
  columns jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (distributor_id, kind)
);

create table imports (
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  kind text not null check (kind in ('products', 'clients')),
  file_name text not null,
  status text not null default 'uploaded' check (status in ('uploaded', 'checked', 'applied', 'undone', 'cancelled', 'failed')),
  missing_action text not null default 'keep' check (missing_action in ('keep', 'hide')),
  needs_extra_confirm boolean not null default false,  -- цены изменились больше чем вдвое и т. п.
  summary jsonb not null default '{}',
  created_by uuid not null references profiles,
  created_at timestamptz not null default now(),
  applied_at timestamptz
);
create index on imports (distributor_id, created_at desc);

create table import_rows (
  import_id uuid not null references imports on delete cascade,
  row_no int not null,
  action text not null check (action in ('new', 'change', 'hide', 'same', 'error')),
  data jsonb not null,
  before jsonb,                                  -- прежние значения, по ним отменяется загрузка (F-203)
  errors jsonb not null default '[]',
  primary key (import_id, row_no)
);

-- ─── Служебное ───────────────────────────────────────────────────────────────────────────────

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references profiles,
  order_id uuid references orders,
  kind text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on notifications (user_id, created_at desc);

create table push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references profiles,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

create table support_grants (                    -- разрешение дистрибьютора на помощь платформы
  id uuid primary key default gen_random_uuid(),
  distributor_id uuid not null references distributors,
  granted_by uuid not null references profiles,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table access_log (
  id bigint generated always as identity primary key,
  distributor_id uuid not null references distributors,
  user_id uuid not null references profiles,
  what text not null,
  reason text not null,
  at timestamptz not null default now()
);

create table private.jobs (                      -- очередь фоновых задач
  id bigint generated always as identity primary key,
  kind text not null,
  payload jsonb not null default '{}',
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  locked_until timestamptz,
  last_error text,
  done_at timestamptz
);
create index on private.jobs (run_at) where done_at is null;

-- ─── Кто я ───────────────────────────────────────────────────────────────────────────────────
-- Права берутся из таблиц при каждом запросе, а не из токена: убранный сотрудник теряет доступ сразу (F-107).

create function private.me() returns uuid language sql stable security definer set search_path = public, pg_temp as
$$ select user_id from profiles where user_id = auth.uid() and blocked_at is null $$;

create function private.my_outlets() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select outlet_id from outlet_members where user_id = private.me() and removed_at is null $$;

create function private.my_owned_outlets() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select outlet_id from outlet_members where user_id = private.me() and removed_at is null and role = 'owner' $$;

create function private.my_companies() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select distributor_id from distributor_members where user_id = private.me() and removed_at is null $$;

create function private.my_admin_companies() returns setof uuid language sql stable security definer set search_path = public, pg_temp as
$$ select distributor_id from distributor_members where user_id = private.me() and removed_at is null and role = 'admin' $$;

-- Администратор видит всех клиентов, менеджер — своих и ничьих.
create function private.my_clients() returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  select c.id from clients c
  join distributor_members m on m.distributor_id = c.distributor_id and m.user_id = private.me() and m.removed_at is null
  where m.role = 'admin' or c.manager_id is null or c.manager_id = m.user_id
$$;

create function private.fail(p_code text, p_detail jsonb default '{}') returns void language plpgsql set search_path = pg_temp as
$$ begin raise exception using message = p_code, detail = p_detail::text; end $$;

-- Клиент, от имени которого точка сейчас вправе работать.
create function private.client_as_outlet(p_client uuid) returns clients language plpgsql stable security definer set search_path = public, pg_temp as $$
declare c clients;
begin
  select cl.* into c from clients cl join private.client_links l on l.client_id = cl.id
  where cl.id = p_client and cl.status = 'connected' and l.outlet_id in (select private.my_outlets());
  if c.id is null then perform private.fail('not_found'); end if;
  return c;
end $$;

-- ─── Поиск ───────────────────────────────────────────────────────────────────────────────────
-- Одинаковый вид для товара и запроса: строчные буквы, казахские буквы → похожие русские,
-- «20*1/2», «20х1/2» и «20x1/2» — одно и то же, лишние знаки убраны.

create function private.norm(p text) returns text language sql immutable set search_path = pg_catalog, pg_temp as $$
  select btrim(regexp_replace(regexp_replace(
    regexp_replace(translate(lower(coalesce(p, '')), 'әғқңөұүһіё', 'агкноууxие'), '(\d)\s*[*×xх]\s*(\d)', '\1x\2', 'g'),
    '[^a-zа-я0-9/.,-]+', ' ', 'g'), '\s+', ' ', 'g'))
$$;

create function private.products_search_text() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  new.search_text := private.norm(concat_ws(' ', new.sku, new.name, new.brand, new.size, new.barcode,
    (select string_agg(alias, ' ') from product_aliases where product_id = new.id)));
  return new;
end $$;
create trigger search_text before insert or update on products for each row execute function private.products_search_text();

create function private.alias_changed() returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update products set search_text = '' where id = coalesce(new.product_id, old.product_id);  -- триггер выше соберёт заново
  return null;
end $$;
create trigger search_text after insert or update or delete on product_aliases for each row execute function private.alias_changed();

-- ─── Цена ────────────────────────────────────────────────────────────────────────────────────

-- D-033: скидка, затем округление до целого тенге, 0,5 — вверх. Не меньше 1 ₸, чтобы товар не стал бесплатным.
create function private.net_price(p_amount numeric, p_discount numeric) returns numeric language sql immutable set search_path = pg_catalog, pg_temp as
$$ select greatest(round(p_amount * (100 - p_discount) / 100), 1) $$;

create function private.price_for(p_product uuid, p_type smallint, p_discount numeric) returns numeric language sql stable set search_path = public, pg_temp as $$
  select private.net_price(amount, p_discount) from product_prices
  where product_id = p_product and price_type in (p_type, 1) order by price_type = p_type desc limit 1
$$;

create function private.order_total(p_order uuid) returns numeric language sql stable set search_path = public, pg_temp as
$$ select coalesce(sum(qty * unit_price), 0) from order_items where order_id = p_order and not is_removed $$;

create function private.order_reply(o orders, p_warnings jsonb default '[]') returns jsonb language sql immutable set search_path = public, pg_temp as
$$ select jsonb_build_object('id', o.id, 'number', o.number, 'status', o.status, 'version', o.version, 'total', o.total, 'warnings', p_warnings) $$;

-- ─── Подключение точки ───────────────────────────────────────────────────────────────────────

-- Первое действие после входа: заводит профиль и подключает к точкам, куда номер добавили раньше.
create function session_start() returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into profiles(user_id) select id from auth.users where id = auth.uid() and phone_confirmed_at is not null on conflict do nothing;
  update outlet_members m set user_id = private.me()
  from auth.users a where a.id = private.me() and m.phone = a.phone and m.user_id is null;
end $$;

create function client_invite(p_client uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c clients;
begin
  select * into c from clients where id = p_client and id in (select private.my_clients()) for update;
  if c.id is null then perform private.fail('not_found'); end if;
  if c.status not in ('not_invited', 'invited') then perform private.fail('wrong_status'); end if;
  update clients set status = 'invited', invited_at = now() where id = p_client;
  insert into private.jobs(kind, payload) values ('sms_invite', jsonb_build_object('client_id', p_client));
end $$;

create function my_invitations() returns table (client_id uuid, distributor_name text, shop_name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, d.name, c.name from clients c join distributors d on d.id = c.distributor_id
  join auth.users a on a.id = private.me() and a.phone = c.phone and a.phone_confirmed_at is not null
  where c.status = 'invited' order by d.name, c.name
$$;

-- p_outlet пусто — новый магазин; иначе приглашение привязывается к существующему (F-105).
create function invitation_accept(p_client uuid, p_outlet uuid default null) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare c clients; v_outlet uuid := p_outlet;
begin
  select * into c from clients where id = p_client for update;
  if c.id is null or not exists (select 1 from my_invitations() i where i.client_id = p_client) then perform private.fail('not_found'); end if;
  if v_outlet is null then
    insert into outlets(name) values (c.name) returning id into v_outlet;
    insert into outlet_members(outlet_id, phone, user_id, role) values (v_outlet, c.phone, private.me(), 'owner');
  elsif v_outlet not in (select private.my_owned_outlets()) then
    perform private.fail('not_found');
  elsif exists (select 1 from private.client_links l where l.distributor_id = c.distributor_id and l.outlet_id = v_outlet) then
    perform private.fail('already_linked');
  end if;
  insert into private.client_links(client_id, distributor_id, outlet_id) values (c.id, c.distributor_id, v_outlet);
  update clients set status = 'connected', connected_at = now() where id = c.id;
end $$;

-- Ответ одинаковый, есть такой номер в Spectr или нет.
create function outlet_member_add(p_outlet uuid, p_phone text) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_outlet not in (select private.my_owned_outlets()) then perform private.fail('not_found'); end if;
  insert into outlet_members(outlet_id, phone, user_id, role)
  values (p_outlet, p_phone, (select a.id from auth.users a join profiles f on f.user_id = a.id where a.phone = p_phone), 'seller')
  on conflict (outlet_id, phone) do update set removed_at = null;
end $$;

create function outlet_member_remove(p_member uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare m outlet_members;
begin
  select * into m from outlet_members where id = p_member and outlet_id in (select private.my_owned_outlets());
  if m.id is null then perform private.fail('not_found'); end if;
  perform 1 from outlets where id = m.outlet_id for update;  -- чтобы два владельца не убрали друг друга одновременно
  if m.role = 'owner' and (select count(*) from outlet_members where outlet_id = m.outlet_id and role = 'owner' and removed_at is null) < 2 then
    perform private.fail('last_owner');
  end if;
  update outlet_members set removed_at = now() where id = p_member;
end $$;

-- ─── Что видит точка ─────────────────────────────────────────────────────────────────────────

create function my_distributors() returns table (client_id uuid, distributor_name text, can_order boolean, min_order_amount numeric,
  deferral_days int, debt_limit numeric, vat_included boolean, voice_enabled boolean, prices_updated_at timestamptz, stock_updated_at timestamptz)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id, d.name, c.can_order, c.min_order_amount, c.deferral_days, c.debt_limit, d.vat_included, d.voice_enabled, d.prices_updated_at, d.stock_updated_at
  from clients c join private.client_links l on l.client_id = c.id join distributors d on d.id = c.distributor_id
  where c.status = 'connected' and l.outlet_id in (select private.my_outlets()) order by d.name
$$;

create function catalog(p_client uuid, p_query text default null, p_group uuid default null, p_limit int default 50, p_offset int default 0)
returns table (product_id uuid, sku text, name text, group_id uuid, brand text, size text, unit text, pack_qty numeric, step_qty numeric,
  price numeric, stock_level text, stock_qty numeric)
language plpgsql stable security definer set search_path = public, extensions, pg_temp set pg_trgm.word_similarity_threshold = 0.5 as $$
#variable_conflict use_column
declare
  c clients := private.client_as_outlet(p_client);
  d distributors;
  words text[] := string_to_array(nullif(private.norm(p_query), ''), ' ');
  longest text;
  found_ids uuid[];
begin
  select * into d from distributors where id = c.distributor_id;
  if btrim(coalesce(p_query, '')) <> '' then
    if words is null then return; end if;                       -- в запросе одни знаки
    select w into longest from unnest(words) w order by length(w) desc limit 1;
    -- Сначала все слова как есть; если ничего нет — с опечатками.
    found_ids := array(
      select p.id from products p
      where p.distributor_id = c.distributor_id and p.is_visible and (p_group is null or p.group_id = p_group)
        and p.search_text like '%' || longest || '%'
        and (select bool_and(p.search_text like '%' || w || '%') from unnest(words) w)
      order by (select count(*) from unnest(words) w where ' ' || p.search_text || ' ' like '% ' || w || ' %') desc, p.name
      limit least(p_limit, 100) offset p_offset);
    if cardinality(found_ids) = 0 and p_offset = 0 then
      found_ids := array(
        select p.id from products p
        where p.distributor_id = c.distributor_id and p.is_visible and (p_group is null or p.group_id = p_group)
          and longest <% p.search_text and (select bool_and(w <% p.search_text) from unnest(words) w)
        order by word_similarity(private.norm(p_query), p.search_text) desc, p.name
        limit least(p_limit, 100));
    end if;
  else
    found_ids := array(
      select p.id from products p
      where p.distributor_id = c.distributor_id and p.is_visible and (p_group is null or p.group_id = p_group)
      order by p.name, p.id limit least(p_limit, 100) offset p_offset);
  end if;
  return query
    select p.id, p.sku, p.name, p.group_id, p.brand, p.size, p.unit, p.pack_qty, p.step_qty,
      private.price_for(p.id, c.price_type, c.discount_pct),
      case when p.stock_qty is null then 'unknown' when p.stock_qty = 0 then 'out' when p.stock_qty <= d.low_stock_threshold then 'low' else 'in_stock' end,
      case when d.show_exact_stock then p.stock_qty end
    from unnest(found_ids) with ordinality f(id, n) join products p on p.id = f.id order by f.n;
end $$;

-- ─── Жизнь заказа ────────────────────────────────────────────────────────────────────────────

create function private.check_transition() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if old.status <> new.status and not exists (select 1 from private.order_transitions where from_status = old.status and to_status = new.status) then
    perform private.fail('wrong_status');
  end if;
  return new;
end $$;
create trigger check_transition before update of status on orders for each row execute function private.check_transition();

-- Единственное место, где меняется статус: новая версия, история и уведомление — одной операцией.
create function private.move_order(o orders, p_to text, p_side text, p_reason text default null, p_changes jsonb default '[]') returns orders
language plpgsql security definer set search_path = public, pg_temp as $$
declare r orders;
begin
  update orders set status = p_to, version = version + 1, total = private.order_total(id),
    submitted_at = case when p_to = 'submitted' then now() else submitted_at end,
    shipped_at = case when p_to = 'shipped' then now() else shipped_at end,
    closed_at = case when p_to in ('completed', 'rejected', 'cancelled') then now() end
  where id = o.id returning * into r;
  -- Подтверждённый состав — то, с чем согласны обе стороны.
  if p_to in ('submitted', 'confirmed') then
    update order_items set agreed_product_id = case when is_removed then null else product_id end,
      agreed_qty = case when is_removed then null else qty end, agreed_price = case when is_removed then null else unit_price end
    where order_id = o.id;
  end if;
  insert into order_events(order_id, side, actor_id, from_status, to_status, reason, changes) values (o.id, p_side, private.me(), o.status, p_to, p_reason, p_changes);
  insert into private.jobs(kind, payload) values ('notify_order', jsonb_build_object('order_id', o.id, 'version', r.version));
  return r;
end $$;

create function private.next_number(p_distributor uuid) returns int language sql security definer set search_path = public, pg_temp as $$
  insert into private.order_counters(distributor_id, last_no) values (p_distributor, 1)
  on conflict (distributor_id) do update set last_no = private.order_counters.last_no + 1 returning last_no
$$;

-- Взять заказ в работу: блокирует строку, проверяет доступ, затем версию.
create function private.lock_order(p_order uuid, p_version int, p_side text) returns orders language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders;
begin
  select * into o from orders where id = p_order and status <> 'draft' and case p_side
    when 'outlet' then outlet_id in (select private.my_outlets())
    when 'distributor' then client_id in (select private.my_clients()) end for update;
  if o.id is null then perform private.fail('not_found'); end if;
  if o.version is distinct from p_version then perform private.fail('order_changed', jsonb_build_object('status', o.status, 'version', o.version)); end if;
  return o;
end $$;

create function cart_set(p_client uuid, p_product uuid, p_qty numeric) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare c clients := private.client_as_outlet(p_client); p products; v_order uuid; v_line uuid;
begin
  if p_qty is null or p_qty < 0 then perform private.fail('qty_invalid'); end if;
  insert into orders(distributor_id, client_id, outlet_id, source, created_by)
  values (c.distributor_id, c.id, (select outlet_id from private.client_links where client_id = c.id), 'catalog', private.me())
  on conflict (client_id, created_by) where status = 'draft' and source = 'catalog' do nothing;
  select id into v_order from orders where client_id = c.id and created_by = private.me() and status = 'draft' and source = 'catalog' for update;
  if p_qty = 0 then
    delete from order_items where order_id = v_order and product_id = p_product;
    return v_order;
  end if;
  select * into p from products where id = p_product and distributor_id = c.distributor_id and is_visible;
  if p.id is null then perform private.fail('product_unavailable'); end if;
  if mod(p_qty, p.step_qty) <> 0 then perform private.fail('qty_step', jsonb_build_object('step', p.step_qty)); end if;
  select id into v_line from order_items where order_id = v_order and product_id = p_product;
  if v_line is null then
    insert into order_items(order_id, distributor_id, line_no, product_id, sku, name, unit, size, qty, unit_price)
    values (v_order, c.distributor_id, (select coalesce(max(line_no), 0) + 1 from order_items where order_id = v_order),
      p.id, p.sku, p.name, p.unit, p.size, p_qty, private.price_for(p.id, c.price_type, c.discount_pct));
  else
    update order_items set qty = p_qty, unit_price = private.price_for(p.id, c.price_type, c.discount_pct) where id = v_line;
  end if;
  return v_order;
end $$;

-- Браузер присылает сумму, которую видит человек. Сервер считает свою; не совпало — показываем новую (F-505, A-04).
create function order_submit(p_order uuid, p_expected_total numeric, p_comment text default null, p_date date default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders; c clients; v_changed jsonb; v_gone jsonb; v_total numeric; v_warnings jsonb;
begin
  select * into o from orders where id = p_order and created_by = private.me() and outlet_id in (select private.my_outlets()) for update;
  if o.id is null then perform private.fail('not_found'); end if;
  if o.status <> 'draft' then return private.order_reply(o); end if;   -- повторное нажатие: тот же заказ (F-508)
  c := private.client_as_outlet(o.client_id);
  if not c.can_order then perform private.fail('ordering_disabled'); end if;
  if not exists (select 1 from order_items where order_id = o.id) then perform private.fail('order_empty'); end if;

  select jsonb_agg(i.product_id) into v_gone from order_items i join products p on p.id = i.product_id where i.order_id = o.id and not p.is_visible;
  if v_gone is not null then perform private.fail('product_unavailable', jsonb_build_object('products', v_gone)); end if;

  select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'was', i.unit_price, 'now', n.price)) into v_changed
  from order_items i, lateral (select private.price_for(i.product_id, c.price_type, c.discount_pct) as price) n
  where i.order_id = o.id and i.product_id is not null and n.price is distinct from i.unit_price;
  update order_items set unit_price = private.price_for(product_id, c.price_type, c.discount_pct) where order_id = o.id and product_id is not null;
  v_total := private.order_total(o.id);
  if v_total is distinct from p_expected_total then
    perform private.fail('price_changed', jsonb_build_object('total', v_total, 'lines', coalesce(v_changed, '[]')));
  end if;
  -- У голосового заказа с неясными позициями сумма ещё неизвестна: минимум оценит менеджер.
  if v_total < c.min_order_amount and not exists (select 1 from order_items where order_id = o.id and product_id is null) then
    perform private.fail('below_minimum', jsonb_build_object('minimum', c.min_order_amount, 'missing', c.min_order_amount - v_total));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('code', 'over_stock', 'product_id', i.product_id)), '[]') into v_warnings
  from order_items i join products p on p.id = i.product_id where i.order_id = o.id and i.qty > p.stock_qty;
  update orders set number = private.next_number(o.distributor_id), comment = p_comment, desired_date = p_date,
    price_type = c.price_type, discount_pct = c.discount_pct, sent_by_name = (select full_name from profiles where user_id = private.me()),
    vat_included = (select vat_included from distributors where id = o.distributor_id)
  where id = o.id;
  return private.order_reply(private.move_order(o, 'submitted', 'outlet'), v_warnings);
end $$;

-- Менеджер присылает заказ целиком, каким он должен стать: [{item_id?, product_id, qty, unit_price?}].
-- Строка, которой нет в списке, считается убранной. Нужно ли согласие точки, решает сервер (ТЗ, раздел 5).
create function order_review(p_order uuid, p_version int, p_lines jsonb) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o orders := private.lock_order(p_order, p_version, 'distributor');
  c clients; l record; i order_items; p products; v_before jsonb; v_price numeric; v_catalog numeric;
  v_need boolean; v_any boolean := false; v_changes jsonb := '[]';
begin
  if o.status not in ('submitted', 'awaiting_outlet', 'confirmed') then perform private.fail('wrong_status'); end if;
  select * into c from clients where id = o.client_id;
  if exists (select 1 from jsonb_to_recordset(p_lines) as x(product_id uuid) where x.product_id is null) then perform private.fail('unresolved_lines'); end if;
  if jsonb_array_length(p_lines) = 0 then perform private.fail('order_empty'); end if;
  if (select count(x.item_id) <> count(distinct x.item_id) from jsonb_to_recordset(p_lines) as x(item_id uuid)) then perform private.fail('line_unknown'); end if;

  for i in select * from order_items where order_id = o.id and not is_removed
      and id not in (select x.item_id from jsonb_to_recordset(p_lines) as x(item_id uuid) where x.item_id is not null) order by line_no loop
    update order_items set is_removed = true where id = i.id;
    v_changes := v_changes || jsonb_build_object('kind', 'removed', 'line_no', i.line_no, 'needs_consent', false, 'after', null,
      'before', jsonb_build_object('name', coalesce(i.name, i.heard), 'qty', i.qty, 'unit_price', i.unit_price));
  end loop;

  for l in select * from jsonb_to_recordset(p_lines) as x(item_id uuid, product_id uuid, qty numeric, unit_price numeric) loop
    if l.qty is null or l.qty <= 0 then perform private.fail('qty_invalid'); end if;
    if l.unit_price < 0 or l.unit_price <> round(l.unit_price) then perform private.fail('price_invalid'); end if;
    select * into p from products where id = l.product_id and distributor_id = o.distributor_id;
    if p.id is null then perform private.fail('product_unavailable'); end if;
    i := null;
    if l.item_id is not null then
      select * into i from order_items where id = l.item_id and order_id = o.id;
      if i.id is null then perform private.fail('line_unknown'); end if;
    end if;
    v_catalog := private.price_for(p.id, c.price_type, c.discount_pct);
    v_price := coalesce(l.unit_price, case when i.product_id = p.id then i.unit_price end, v_catalog);

    v_need := case
      when i.id is null then true                                              -- добавил
      when i.agreed_product_id = p.id then l.qty > i.agreed_qty or v_price > i.agreed_price
      when i.match_status = 'clarify' and i.agreed_product_id is null and i.agreed_qty is not null
        and exists (select 1 from order_item_candidates k where k.item_id = i.id and k.product_id = p.id)
        then l.qty > i.agreed_qty or v_price > v_catalog                       -- выбрал из предложенных вариантов
      else true end;                                                           -- заменил
    v_any := v_any or v_need;

    v_before := case when i.id is not null and not i.is_removed then jsonb_build_object('name', coalesce(i.name, i.heard), 'qty', i.qty, 'unit_price', i.unit_price) end;
    if i.id is null then
      insert into order_items(order_id, distributor_id, line_no, product_id, sku, name, unit, size, qty, unit_price)
      values (o.id, o.distributor_id, (select max(line_no) + 1 from order_items where order_id = o.id), p.id, p.sku, p.name, p.unit, p.size, l.qty, v_price)
      returning * into i;
    elsif i.is_removed or i.product_id is distinct from p.id or i.qty <> l.qty or i.unit_price is distinct from v_price then
      update order_items set product_id = p.id, qty = l.qty, unit_price = v_price, is_removed = false,
        sku = p.sku, name = p.name, unit = p.unit, size = p.size where id = i.id returning * into i;
    else
      continue;
    end if;
    v_changes := v_changes || jsonb_build_object('kind', case when v_before is null then 'added' else 'changed' end, 'line_no', i.line_no,
      'needs_consent', v_need, 'before', v_before, 'after', jsonb_build_object('name', i.name, 'qty', i.qty, 'unit_price', i.unit_price));
  end loop;

  select jsonb_agg(e order by (e->>'line_no')::int) into v_changes from jsonb_array_elements(v_changes) e;
  return private.order_reply(private.move_order(o, case when v_any then 'awaiting_outlet' else 'confirmed' end, 'distributor', null, coalesce(v_changes, '[]')));
end $$;

create function order_reject(p_order uuid, p_version int, p_reason text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders := private.lock_order(p_order, p_version, 'distributor');
begin
  if btrim(coalesce(p_reason, '')) = '' then perform private.fail('reason_required'); end if;
  return private.order_reply(private.move_order(o, 'rejected', 'distributor', p_reason));
end $$;

create function order_answer(p_order uuid, p_version int, p_accept boolean) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders := private.lock_order(p_order, p_version, 'outlet');
begin
  if o.status <> 'awaiting_outlet' then perform private.fail('wrong_status'); end if;
  return private.order_reply(private.move_order(o, case when p_accept then 'confirmed' else 'cancelled' end, 'outlet'));
end $$;

-- Точка — без причины, дистрибьютор — с причиной. Обе стороны — только до отгрузки: дальше перехода нет.
create function order_cancel(p_order uuid, p_version int, p_reason text) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders; v_side text := case when exists (select 1 from orders where id = p_order and outlet_id in (select private.my_outlets())) then 'outlet' else 'distributor' end;
begin
  o := private.lock_order(p_order, p_version, v_side);
  if v_side = 'distributor' and btrim(coalesce(p_reason, '')) = '' then perform private.fail('reason_required'); end if;
  return private.order_reply(private.move_order(o, 'cancelled', v_side, p_reason));
end $$;

create function order_ship(p_order uuid, p_version int) returns jsonb language plpgsql security definer set search_path = public, pg_temp as
$$ begin return private.order_reply(private.move_order(private.lock_order(p_order, p_version, 'distributor'), 'shipped', 'distributor')); end $$;

create function order_receive(p_order uuid, p_version int) returns jsonb language plpgsql security definer set search_path = public, pg_temp as
$$ begin return private.order_reply(private.move_order(private.lock_order(p_order, p_version, 'outlet'), 'completed', 'outlet')); end $$;

-- ─── Голос ───────────────────────────────────────────────────────────────────────────────────

create function voice_start(p_client uuid, p_path text, p_seconds int) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare c clients := private.client_as_outlet(p_client); v_id uuid;
begin
  if not c.can_order then perform private.fail('ordering_disabled'); end if;
  if not (select voice_enabled from distributors where id = c.distributor_id) then perform private.fail('voice_disabled'); end if;
  insert into voice_messages(distributor_id, client_id, storage_path, seconds, created_by) values (c.distributor_id, c.id, p_path, p_seconds, private.me()) returning id into v_id;
  insert into private.jobs(kind, payload) values ('voice_recognize', jsonb_build_object('voice_id', v_id));
  return v_id;
end $$;

create function private.voice_order(p_voice uuid) returns orders language plpgsql security definer set search_path = public, pg_temp as $$
declare v voice_messages; o orders;
begin
  select * into v from voice_messages where id = p_voice for update;
  if v.id is null or v.order_id is not null then perform private.fail('wrong_status'); end if;   -- задача выполнилась дважды
  insert into orders(distributor_id, client_id, outlet_id, source, created_by)
  values (v.distributor_id, v.client_id, (select outlet_id from private.client_links where client_id = v.client_id), 'voice', v.created_by) returning * into o;
  update voice_messages set order_id = o.id where id = p_voice;
  return o;
end $$;

-- Результат распознавания: черновик, который точка проверяет и отправляет.
create function private.voice_result(p_voice uuid, p_transcript text, p_lines jsonb) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders := private.voice_order(p_voice); c clients; l record; p products; v_item uuid;
begin
  select * into c from clients where id = o.client_id;
  for l in select x.*, n from jsonb_array_elements(p_lines) with ordinality a(e, n),
      jsonb_to_record(e) as x(heard text, qty numeric, status text, product_id uuid, confidence numeric, candidates uuid[]) loop
    p := null;
    if l.status = 'found' then
      select * into strict p from products where id = l.product_id and distributor_id = o.distributor_id and is_visible;
    end if;
    insert into order_items(order_id, distributor_id, line_no, product_id, sku, name, unit, size, qty, unit_price, heard, match_status, confidence)
    values (o.id, o.distributor_id, l.n, p.id, p.sku, p.name, p.unit, p.size, l.qty, private.price_for(p.id, c.price_type, c.discount_pct), l.heard, l.status, l.confidence)
    returning id into v_item;
    insert into order_item_candidates(item_id, product_id, rank)
    select v_item, k.id, k.n from unnest(l.candidates) with ordinality k(id, n) join products q on q.id = k.id and q.distributor_id = o.distributor_id and q.is_visible;
  end loop;
  update voice_messages set status = 'recognized', transcript = p_transcript where id = p_voice;
  return o.id;
end $$;

-- Распознать не удалось: заказ уходит менеджеру одной записью (F-708).
create function private.voice_failed(p_voice uuid) returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare o orders := private.voice_order(p_voice);
begin
  update voice_messages set status = 'failed' where id = p_voice;
  update orders set voice_failed = true, number = private.next_number(o.distributor_id) where id = o.id;
  perform private.move_order(o, 'submitted', 'system');
  return o.id;
end $$;

-- ─── Помощь платформы ────────────────────────────────────────────────────────────────────────

create function support_allow(p_distributor uuid, p_hours int) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_distributor not in (select private.my_admin_companies()) then perform private.fail('not_found'); end if;
  insert into support_grants(distributor_id, granted_by, expires_at) values (p_distributor, private.me(), now() + make_interval(hours => least(greatest(p_hours, 1), 72)));
end $$;

create function support_orders(p_distributor uuid, p_reason text) returns table (order_id uuid, number int, status text, total numeric, submitted_at timestamptz)
language plpgsql security definer set search_path = public, pg_temp as $$
#variable_conflict use_column
begin
  if not exists (select 1 from platform_admins where user_id = private.me())
    or not exists (select 1 from support_grants where distributor_id = p_distributor and expires_at > now()) then perform private.fail('not_found'); end if;
  if btrim(coalesce(p_reason, '')) = '' then perform private.fail('reason_required'); end if;
  insert into access_log(distributor_id, user_id, what, reason) values (p_distributor, private.me(), 'orders', p_reason);
  return query select o.id, o.number, o.status, o.total, o.submitted_at from orders o where o.distributor_id = p_distributor and o.status <> 'draft' order by o.submitted_at desc limit 200;
end $$;

-- ─── Права ───────────────────────────────────────────────────────────────────────────────────

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;
revoke all on all tables in schema public, private from public, anon, authenticated;
revoke all on all sequences in schema public, private from public, anon, authenticated;
revoke execute on all functions in schema public, private from public, anon, authenticated;
-- То же — для всего, что появится позже: новая таблица закрыта, пока её явно не открыли.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant select on profiles, consents, distributors, distributor_members, product_groups, products, product_prices, product_aliases,
  outlets, clients, order_items, order_item_candidates, order_events, voice_messages, import_mappings, imports, import_rows,
  notifications, support_grants, access_log to authenticated;
-- Отдельно по столбцам: код магазина и признак «номер уже зарегистрирован» не отдаются никому.
grant select (id, distributor_id, client_id, number, status, version, source, voice_failed, comment, desired_date, currency, vat_included,
  price_type, discount_pct, total, sent_by_name, created_at, submitted_at, shipped_at, closed_at) on orders to authenticated;
grant select (id, outlet_id, phone, role, removed_at) on outlet_members to authenticated;

grant execute on function private.me(), private.my_outlets(), private.my_owned_outlets(), private.my_companies(), private.my_admin_companies(), private.my_clients() to authenticated;
grant execute on function session_start(), client_invite(uuid), my_invitations(), invitation_accept(uuid, uuid), outlet_member_add(uuid, text), outlet_member_remove(uuid),
  my_distributors(), catalog(uuid, text, uuid, int, int), cart_set(uuid, uuid, numeric), order_submit(uuid, numeric, text, date), order_review(uuid, int, jsonb),
  order_reject(uuid, int, text), order_answer(uuid, int, boolean), order_cancel(uuid, int, text), order_ship(uuid, int), order_receive(uuid, int),
  voice_start(uuid, text, int), support_allow(uuid, int), support_orders(uuid, text) to authenticated;

create policy own on profiles for select to authenticated using (user_id = (select private.me()));
create policy own on consents for select to authenticated using (user_id = (select private.me()));
create policy own on notifications for select to authenticated using (user_id = (select private.me()));

create policy staff on distributors for select to authenticated using (id in (select private.my_companies()));
create policy staff on distributor_members for select to authenticated using (user_id = (select private.me()) and removed_at is null or distributor_id in (select private.my_admin_companies()));
create policy staff on product_groups for select to authenticated using (distributor_id in (select private.my_companies()));
create policy staff on products for select to authenticated using (distributor_id in (select private.my_companies()));
create policy staff on product_prices for select to authenticated using (exists (select 1 from products p where p.id = product_id));
create policy staff on product_aliases for select to authenticated using (distributor_id in (select private.my_companies()));
create policy staff on clients for select to authenticated using (id in (select private.my_clients()));
create policy admin on import_mappings for select to authenticated using (distributor_id in (select private.my_admin_companies()));
create policy admin on imports for select to authenticated using (distributor_id in (select private.my_admin_companies()));
create policy admin on import_rows for select to authenticated using (exists (select 1 from imports i where i.id = import_id));
create policy admin on support_grants for select to authenticated using (distributor_id in (select private.my_admin_companies()));
create policy admin on access_log for select to authenticated using (distributor_id in (select private.my_admin_companies()));

create policy members on outlets for select to authenticated using (id in (select private.my_outlets()));
create policy owner on outlet_members for select to authenticated using (outlet_id in (select private.my_owned_outlets()));

create policy outlet on orders for select to authenticated using (outlet_id in (select private.my_outlets()) and (status <> 'draft' or created_by = (select private.me())));
create policy staff on orders for select to authenticated using (status <> 'draft' and client_id in (select private.my_clients()));
create policy via_order on order_items for select to authenticated using (exists (select 1 from orders o where o.id = order_id));
create policy via_order on order_events for select to authenticated using (exists (select 1 from orders o where o.id = order_id));
create policy via_item on order_item_candidates for select to authenticated using (exists (select 1 from order_items i where i.id = item_id));
create policy via_order on voice_messages for select to authenticated using (exists (select 1 from orders o where o.id = order_id) or (created_by = (select private.me()) and order_id is null));
