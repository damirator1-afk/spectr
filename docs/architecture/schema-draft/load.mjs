// Скорость на объёме из ТЗ (раздел 9): 20 дистрибьюторов × 20 000 товаров, 1 000 точек.
// Все данные выдуманы. Запускать после check.mjs — берёт ту же локальную базу и добавляет в неё строки.
import pg from "pg";
const url = new URL(process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:55432/postgres");
if (!["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("Только на локальном сервере");
url.pathname = "/spectr_draft_check";
const db = new pg.Client(url.href);
await db.connect();
const t0 = Date.now();
await db.query(`
  insert into distributors(name) select 'Нагрузка ' || n from generate_series(1, 20) n;
  insert into products(distributor_id, sku, name, brand, size, unit, stock_qty)
  select d.id, 'L-' || n,
    (array['Кран шаровой','Труба ПП','Угол ПП','Тройник ПП','Муфта комбинированная','Смеситель для кухни','Сифон для мойки','Радиатор','Насос циркуляционный','Клапан обратный'])[1 + n % 10]
      || ' ' || (array['рычаг','бабочка','усиленный','белый','хром','угловой','прямой'])[1 + n % 7] || ' арт' || n,
    (array['Кранвель','Аквадом','Теплон','Гидрон','Сантиус'])[1 + n % 5], (array['1/2"','3/4"','1"','20 мм','25 мм','32 мм'])[1 + n % 6], 'шт', n % 300
  from distributors d, generate_series(1, 20000) n where d.name like 'Нагрузка %';
  insert into product_prices(product_id, price_type, amount)
  select p.id, t, 100 + length(p.name) * t from products p, generate_series(1, 3) t where p.sku like 'L-%';
  insert into outlets(name) select 'Точка ' || n from generate_series(1, 1000) n;`);
const user = (await db.query("insert into auth.users(phone, phone_confirmed_at) values ('77990000001', now()) on conflict (phone) do update set phone_confirmed_at = now() returning id")).rows[0].id;
await db.query("insert into profiles(user_id) values ($1) on conflict do nothing", [user]);
const client = (await db.query(`with o as (insert into outlets(name) values ('Нагрузочная точка') returning id), m as (insert into outlet_members(outlet_id, phone, user_id, role) select id, '77990000001', $1, 'owner' from o),
  c as (insert into clients(distributor_id, code, name, phone, price_type, discount_pct, status) select id, 'L' || random(), 'т', '77990000001', 2, 5, 'connected' from distributors where name = 'Нагрузка 7' limit 1 returning id, distributor_id),
  l as (insert into private.client_links(client_id, distributor_id, outlet_id) select c.id, c.distributor_id, o.id from c, o) select id from c`, [user])).rows[0].id;
await db.query("vacuum analyze");
console.log("товаров:", (await db.query("select count(*)::int n from products")).rows[0].n, "| подготовка, с:", Math.round((Date.now() - t0) / 1000));

await db.query("set role authenticated");
await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: user })]);
const cases = { "без запроса": [null], "одно слово": ["кран", "смеситель", "радиатор"], "несколько слов": ["кран 1/2 кранвель", "труба 25", "муфта хром 32"], "артикул": ["L-15777", "l-301"], "опечатка": ["смиситель", "радеатор", "шеровой кран", "циркулационный"], "короткий: одни цифры": ["25"], "ничего похожего": ["щщщццц"] };
for (const [name, queries] of Object.entries(cases)) {
  const ms = [];
  let found = 0;
  for (let i = 0; i < 40; i++) {
    const t = performance.now();
    const r = await db.query("select * from catalog($1, $2)", [client, queries[i % queries.length]]);
    ms.push(performance.now() - t);
    found += r.rowCount;
  }
  ms.sort((a, b) => a - b);
  console.log(name.padEnd(24), "95% быстрее", ms[37].toFixed(0).padStart(4), "мс | найдено в среднем", (found / 40).toFixed(0));
}
await db.end();
