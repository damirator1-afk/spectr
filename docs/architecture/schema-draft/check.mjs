// Проверка черновика схемы по сценариям приёмки ТЗ v3.0 (раздел 13).
// Все компании, точки, номера и товары выдуманы (D-028).
// Запуск — см. README.md рядом. Работает только с локальной базой: пересоздаёт её с нуля.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import pg from "pg";

const ADMIN_URL = process.env.DATABASE_URL ?? "postgres://postgres@127.0.0.1:55432/postgres";
const DB = "spectr_draft_check";
if (!["127.0.0.1", "localhost"].includes(new URL(ADMIN_URL).hostname)) {
  throw new Error("Проверка пересоздаёт базу и разрешена только на локальном сервере");
}
pg.types.setTypeParser(1700, Number); // numeric → число: в тестах суммы небольшие

const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
let root; // суперпользователь: только подготовка данных и сверка
let pool;

/** Выполнить от имени пользователя так же, как это делает Supabase: роль + данные из токена. */
async function as(user, fn) {
  const c = await pool.connect();
  try {
    await c.query("begin");
    await c.query(`set local role ${user === null ? "anon" : "authenticated"}`);
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      user === null ? "" : JSON.stringify({ sub: user, role: "authenticated" }),
    ]);
    const r = await fn(c);
    await c.query("commit");
    return r;
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    c.release();
  }
}
const rows = (user, sql, args = []) => as(user, async (c) => (await c.query(sql, args)).rows);
const call = async (user, sql, args = []) => Object.values((await rows(user, sql, args))[0])[0];
const val = async (sql, args = []) => Object.values((await root.query(sql, args)).rows[0])[0];
const fails = (promise, code) => assert.rejects(promise, (e) => e.message === code || assert.fail(`ожидали ${code}, получили: ${e.message}`));

const u = {}; // пользователи
const d = {}; // дистрибьюторы
const p = {}; // товары
const k = {}; // клиенты дистрибьюторов
const o = {}; // магазины

async function user(name, phone) {
  u[name] = await val("insert into auth.users(phone, phone_confirmed_at) values ($1, now()) returning id", [phone]);
  await root.query("insert into profiles(user_id, full_name) values ($1, $2)", [u[name], `Демо ${name}`]);
}
async function product(name, dist, f) {
  p[name] = await val(
    `insert into products(distributor_id, sku, name, brand, size, unit, pack_qty, step_qty, stock_qty)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [d[dist], f.sku, f.title, f.brand ?? null, f.size ?? null, f.unit ?? "шт", f.pack ?? null, f.step ?? 1, f.stock ?? null]);
  for (const [i, amount] of f.prices.entries())
    if (amount != null) await root.query("insert into product_prices(product_id, price_type, amount) values ($1,$2,$3)", [p[name], i + 1, amount]);
}
async function client(name, dist, f) {
  k[name] = await val(
    `insert into clients(distributor_id, code, name, phone, price_type, discount_pct, min_order_amount, manager_id, note)
     values ($1,$2,$3,$4,$5,$6,$7,$8,'секретная заметка') returning id`,
    [d[dist], f.code, f.title, f.phone, f.type ?? 1, f.discount ?? 0, f.min ?? 0, f.manager ? u[f.manager] : null]);
}

const cart = (who, c, product_, qty) => call(who, "select cart_set($1,$2,$3)", [k[c], p[product_], qty]);
const submit = (who, order, total) => call(who, "select order_submit($1,$2)", [order, total]);
const review = (who, order, version, lines) => call(who, "select order_review($1,$2,$3)", [order, version, JSON.stringify(lines)]);
const state = async (order) => (await root.query("select * from orders where id=$1", [order])).rows[0];
const items = async (order) => (await root.query("select * from order_items where order_id=$1 order by line_no", [order])).rows;
const asLines = (list) => list.map((i) => ({ item_id: i.id, product_id: i.product_id, qty: i.qty }));

/** Отправленный заказ точки: строки [[товар, количество], …]. */
async function sent(who, c, lines) {
  let id;
  for (const [name, qty] of lines) id = await cart(who, c, name, qty);
  const total = await val("select private.order_total($1)", [id]);
  await submit(who, id, total);
  return id;
}

before(async () => {
  const admin = new pg.Client(ADMIN_URL);
  await admin.connect();
  await admin.query(`drop database if exists ${DB} with (force)`);
  await admin.query(`create database ${DB}`);
  await admin.end();
  const url = new URL(ADMIN_URL);
  url.pathname = `/${DB}`;
  root = new pg.Client(url.href);
  await root.connect();
  await root.query(read("./supabase-emulation.sql"));
  await root.query(read("./schema.sql"));
  pool = new pg.Pool({ connectionString: url.href, max: 10 });

  for (const [n, phone] of [["aAdmin", "77000000001"], ["aM1", "77000000002"], ["aM2", "77000000003"], ["bAdmin", "77000000004"],
    ["owner1", "77000000011"], ["seller1", "77000000012"], ["owner2", "77000000021"], ["owner3", "77000000031"], ["stranger", "77000000099"], ["platform", "77000000090"]])
    await user(n, phone);
  await root.query("insert into platform_admins(user_id) values ($1)", [u.platform]);

  for (const n of ["A", "B"]) d[n] = await val("insert into distributors(name, low_stock_threshold) values ($1, 10) returning id", [`Дистрибьютор ${n}`]);
  for (const [who, dist, role] of [["aAdmin", "A", "admin"], ["aM1", "A", "manager"], ["aM2", "A", "manager"], ["bAdmin", "B", "admin"]])
    await root.query("insert into distributor_members(distributor_id, user_id, role) values ($1,$2,$3)", [d[dist], u[who], role]);

  await product("valve", "A", { sku: "D-1", title: 'Кран шаровой 1/2" ВР-ВР рычаг Кранвель', brand: "Кранвель", size: '1/2"', prices: [1460, 1301, 1202], stock: 100 });
  await product("pipe", "A", { sku: "D-2", title: "Труба ПП армированная 25 мм", size: "25 мм", unit: "м", prices: [310, null, 290], stock: 5, step: 4 });
  await product("elbow", "A", { sku: "D-3", title: "Угол ПП 90° 25 мм", size: "25 мм", prices: [45, 40, 38], stock: 0 });
  await product("clip", "A", { sku: "D-4", title: "Клипса для трубы 25 мм", size: "25 мм", prices: [14], stock: null });
  await product("hidden", "A", { sku: "D-5", title: "Скрытый кран", prices: [999] });
  await root.query("update products set is_visible=false where id=$1", [p.hidden]);
  await root.query("insert into product_aliases(distributor_id, product_id, alias, source) values ($1,$2,'колено','file')", [d.A, p.elbow]);
  await product("foreign", "B", { sku: "B-1", title: "Кран чужой", prices: [777, 778, 779], stock: 3 });

  await client("k1", "A", { code: "K-1", title: "Точка 01", phone: "77000000011", type: 1, discount: 5, manager: "aM1", min: 1000 });
  await client("k2", "A", { code: "K-2", title: "Точка 02", phone: "77000000021", type: 2, manager: "aM2" });
  await client("k3", "A", { code: "K-3", title: "Точка 03", phone: "77000000031" });
  await client("b1", "B", { code: "X-1", title: "Магазин из учёта Б", phone: "77000000011" });
  await client("b2", "B", { code: "X-2", title: "Новый магазин", phone: "77000000077" });

  for (const [c, m, own] of [["k1", "aM1", "owner1"], ["k2", "aM2", "owner2"], ["k3", "aAdmin", "owner3"]]) {
    await rows(u[m], "select client_invite($1)", [k[c]]);
    await rows(u[own], "select invitation_accept($1)", [k[c]]);
    o[own] = await val("select outlet_id from private.client_links where client_id=$1", [k[c]]);
  }
  await rows(u.owner1, "select outlet_member_add($1,$2)", [o.owner1, "77000000012"]);
  await root.query("update distributors set voice_enabled=true where id=$1", [d.A]);
});
after(async () => { await pool?.end(); await root?.end(); });

describe("Устройство базы", () => {
  test("у каждой таблицы public включена защита строк (RLS)", async () => {
    const { rows: r } = await root.query("select relname from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p') and not relrowsecurity");
    assert.deepEqual(r, []);
    assert.ok(await val("select count(*)::int from pg_class where relnamespace='public'::regnamespace and relkind='r'") > 10);
  });
  test("роли API не могут писать ни в одну таблицу напрямую", async () => {
    const { rows: r } = await root.query(`select table_name, grantee, privilege_type from information_schema.role_table_grants
      where table_schema in ('public','private') and grantee in ('anon','authenticated') and privilege_type <> 'SELECT'`);
    assert.deepEqual(r, []);
  });
  test("без входа не доступно ничего: ни таблицы, ни функции", async () => {
    const { rows: t } = await root.query("select table_name from information_schema.role_table_grants where table_schema in ('public','private') and grantee='anon'");
    assert.deepEqual(t, []);
    const { rows: f } = await root.query("select proname from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace) and has_function_privilege('anon', oid, 'execute')");
    assert.deepEqual(f, []);
  });
  test("у функций с повышенными правами закреплён search_path", async () => {
    const { rows: r } = await root.query(`select proname from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace)
      and prosecdef and not coalesce(array_to_string(proconfig, ',') like '%search_path=%', false)`);
    assert.deepEqual(r, []);
  });
  test("база настроена на кириллицу: иначе поиск с опечатками молча не находит ничего", async () => {
    assert.ok(await val("select cardinality(extensions.show_trgm('кран'))") > 0, "пересоздайте базу с LC_CTYPE C.UTF-8 или ru_RU.UTF-8");
  });
  test("служебная схема private недоступна пользователю", async () => {
    await assert.rejects(rows(u.aAdmin, "select * from private.client_links"), /permission denied/);
  });
});

describe("Изоляция и видимость", () => {
  test("A-01: чужой дистрибьютор не находит заказ, и ответ такой же, как для несуществующего", async () => {
    const id = await sent(u.owner1, "k1", [["valve", 1]]);
    for (const [table, col] of [["orders", "id"], ["order_items", "order_id"], ["order_events", "order_id"]])
      assert.equal((await rows(u.bAdmin, `select 1 from ${table} where ${col}=$1`, [id])).length, 0, table);
    await fails(review(u.bAdmin, id, 1, []), "not_found");
    await fails(review(u.bAdmin, randomUUID(), 1, []), "not_found");
    assert.equal((await rows(u.aAdmin, "select id from orders where id=$1", [id])).length, 1);
  });
  test("чужая точка не видит заказ", async () => {
    const id = await sent(u.owner1, "k1", [["valve", 1]]);
    assert.equal((await rows(u.owner2, "select id from orders where id=$1", [id])).length, 0);
    await fails(call(u.owner2, "select order_cancel($1,$2,$3)", [id, 1, "x"]), "not_found");
  });
  test("менеджер видит заказы своих точек и точек без менеджера, но не чужих", async () => {
    const mine = await sent(u.owner1, "k1", [["valve", 1]]);
    const nobody = await sent(u.owner3, "k3", [["valve", 1]]);
    const seen = (await rows(u.aM2, "select id from orders where id = any($1)", [[mine, nobody]])).map((r) => r.id);
    assert.deepEqual(seen, [nobody]);
    await fails(review(u.aM2, mine, 1, []), "not_found");
  });
  test("A-02: точка получает только свою цену, а таблицы дистрибьютора для неё пусты", async () => {
    const list = await rows(u.owner2, "select * from catalog($1, null)", [k.k2]);
    const valve = list.find((r) => r.product_id === p.valve);
    assert.equal(valve.price, 1301);
    const text = JSON.stringify(list);
    for (const other of ["1460", "1202"]) assert.ok(!text.includes(other), `в ответе есть чужая цена ${other}`);
    for (const t of ["products", "product_prices", "clients", "product_aliases", "distributors", "distributor_members"])
      assert.equal((await rows(u.owner2, `select 1 from ${t}`)).length, 0, t);
  });
  test("скрытый товар и товар чужого дистрибьютора в каталог точки не попадают", async () => {
    const ids = (await rows(u.owner1, "select product_id from catalog($1, null)", [k.k1])).map((r) => r.product_id);
    assert.ok(ids.includes(p.valve));
    assert.ok(!ids.includes(p.hidden) && !ids.includes(p.foreign));
    await fails(cart(u.owner1, "k1", "foreign", 1), "product_unavailable");
    await fails(cart(u.owner1, "k1", "hidden", 1), "product_unavailable");
  });
  test("A-03: приглашение номера, который уже работает с другим дистрибьютором, выглядит как обычное", async () => {
    const seen = async (c) => {
      const reply = await rows(u.bAdmin, "select client_invite($1)", [k[c]]);
      const [row] = await rows(u.bAdmin, "select status, price_type, connected_at from clients where id=$1", [k[c]]);
      return JSON.stringify([reply, row]);
    };
    assert.equal(await seen("b1"), await seen("b2"));
  });
  test("F-105: второй дистрибьютор привязывается к тому же магазину; чужое приглашение принять нельзя", async () => {
    await rows(u.bAdmin, "select client_invite($1)", [k.b1]);
    await fails(call(u.stranger, "select invitation_accept($1)", [k.b1]), "not_found");
    const inv = await rows(u.owner1, "select * from my_invitations()");
    assert.deepEqual(inv.map((r) => r.distributor_name), ["Дистрибьютор B"]);
    await rows(u.owner1, "select invitation_accept($1,$2)", [k.b1, o.owner1]);
    const mine = await rows(u.owner1, "select * from my_distributors()");
    assert.deepEqual(mine.map((r) => r.distributor_name).sort(), ["Дистрибьютор A", "Дистрибьютор B"]);
    assert.ok(!JSON.stringify(mine).includes("секретная заметка"));
  });
  test("нельзя привязать приглашение к чужому магазину", async () => {
    await client("b3", "B", { code: "X-3", title: "Ещё точка", phone: "77000000011" });
    await rows(u.bAdmin, "select client_invite($1)", [k.b3]);
    await fails(call(u.owner1, "select invitation_accept($1,$2)", [k.b3, o.owner2]), "not_found");
  });
  test("дистрибьютор не видит корзину, пока заказ не отправлен", async () => {
    const id = await cart(u.owner3, "k3", "valve", 2);
    assert.equal((await rows(u.aAdmin, "select 1 from orders where id=$1", [id])).length, 0);
    assert.equal((await rows(u.aAdmin, "select 1 from order_items where order_id=$1", [id])).length, 0);
    assert.equal((await rows(u.owner3, "select 1 from order_items where order_id=$1", [id])).length, 1);
    await cart(u.owner3, "k3", "valve", 0);
  });
  test("код магазина в заказе не отдаётся: по нему можно было бы сопоставить чужих клиентов", async () => {
    await assert.rejects(rows(u.aAdmin, "select outlet_id from orders"), /permission denied/);
  });
  test("администратор платформы видит заказы только по разрешению дистрибьютора, и просмотр записан", async () => {
    const id = await sent(u.owner1, "k1", [["valve", 1]]);
    assert.equal((await rows(u.platform, "select 1 from orders")).length, 0);
    await fails(rows(u.platform, "select * from support_orders($1,$2)", [d.A, "проверка"]), "not_found");
    await rows(u.aAdmin, "select support_allow($1, $2)", [d.A, 24]);
    const got = await rows(u.platform, "select * from support_orders($1,$2)", [d.A, "не приходит заказ"]);
    assert.ok(got.some((r) => r.order_id === id));
    const log = await rows(u.aAdmin, "select reason from access_log where distributor_id=$1", [d.A]);
    assert.deepEqual(log.map((r) => r.reason), ["не приходит заказ"]);
    await fails(rows(u.platform, "select * from support_orders($1,$2)", [d.B, "x"]), "not_found");
  });
});

describe("Цена и отправка", () => {
  test("A-14: 1 460 ₸ со скидкой 5% — 1 387 ₸, 20 штук — 27 740 ₸", async () => {
    const id = await cart(u.owner1, "k1", "valve", 20);
    const [line] = await items(id);
    assert.equal(line.unit_price, 1387);
    const r = await submit(u.owner1, id, 27740);
    assert.equal(r.total, 27740);
    assert.equal((await state(id)).status, "submitted");
  });
  test("если цена своего вида пустая, берётся Цена 1", async () => {
    const list = await rows(u.owner2, "select product_id, price from catalog($1, null)", [k.k2]);
    assert.equal(list.find((r) => r.product_id === p.pipe).price, 310);
  });
  test("округление: 0,5 тенге — вверх", async () => {
    assert.equal(await val("select private.net_price(10.5, 0)"), 11);
    assert.equal(await val("select private.net_price(14, 3)"), 14);
    assert.equal(await val("select private.net_price(13.49, 0)"), 13);
    assert.equal(await val("select private.net_price(0.4, 0)"), 1, "товар не должен стать бесплатным");
  });
  test("A-04: подменить цену нечем: прямая запись запрещена, итог сверяет сервер", async () => {
    const id = await cart(u.owner1, "k1", "valve", 2);
    await assert.rejects(rows(u.owner1, "update order_items set unit_price=1 where order_id=$1", [id]), /permission denied/);
    await assert.rejects(rows(u.owner1, "insert into orders default values"), /permission denied/);
    await fails(submit(u.owner1, id, 2), "price_changed");
    assert.equal((await state(id)).status, "draft");
    await submit(u.owner1, id, 2774);
  });
  test("A-05: два одновременных нажатия «Отправить» — один заказ и одна запись в истории", async () => {
    for (let i = 0; i < 20; i++) { // гонка: одного повтора мало
      const id = await cart(u.owner1, "k1", "valve", 3);
      const [a, b] = await Promise.all([submit(u.owner1, id, 4161), submit(u.owner1, id, 4161)]);
      assert.equal(a.number, b.number);
      assert.equal(await val("select count(*)::int from order_events where order_id=$1 and to_status='submitted'", [id]), 1);
    }
  });
  test("A-06: новый прайс не меняет отправленный заказ", async () => {
    const id = await sent(u.owner3, "k3", [["elbow", 10]]);
    await root.query("update product_prices set amount=99 where product_id=$1 and price_type=1", [p.elbow]);
    assert.equal((await items(id))[0].unit_price, 45);
    assert.equal((await state(id)).total, 450);
    await root.query("update product_prices set amount=45 where product_id=$1 and price_type=1", [p.elbow]);
  });
  test("F-505: цена выросла, пока товар лежал в корзине — отправка останавливается и показывает новую сумму", async () => {
    const id = await cart(u.owner3, "k3", "clip", 100);
    await root.query("update product_prices set amount=15 where product_id=$1", [p.clip]);
    await assert.rejects(submit(u.owner3, id, 1400), (e) => e.message === "price_changed" && JSON.parse(e.detail).total === 1500);
    const r = await submit(u.owner3, id, 1500);
    assert.equal(r.total, 1500);
    await root.query("update product_prices set amount=14 where product_id=$1", [p.clip]);
  });
  test("F-502: количество не кратно шагу — ошибка", async () => {
    await fails(cart(u.owner3, "k3", "pipe", 6), "qty_step");
    await fails(cart(u.owner3, "k3", "pipe", -4), "qty_invalid");
  });
  test("F-503: заказ больше остатка принимается с предупреждением", async () => {
    const id = await cart(u.owner3, "k3", "pipe", 8);
    const r = await submit(u.owner3, id, 2480);
    assert.deepEqual(r.warnings.map((w) => [w.code, w.product_id]), [["over_stock", p.pipe]]);
    assert.ok(!JSON.stringify(r.warnings).includes('"stock'), "точный остаток не раскрывается");
  });
  test("F-504: меньше минимального заказа — отказ с недостающей суммой", async () => {
    const id = await cart(u.owner1, "k1", "elbow", 1);
    await assert.rejects(submit(u.owner1, id, 43), (e) => e.message === "below_minimum" && JSON.parse(e.detail).missing === 957);
    await cart(u.owner1, "k1", "elbow", 0);
  });
  test("пустую корзину отправить нельзя", async () => {
    const id = await cart(u.owner3, "k3", "valve", 1);
    await cart(u.owner3, "k3", "valve", 0);
    await fails(submit(u.owner3, id, 0), "order_empty");
  });
  test("F-405: наличие — «есть / мало / нет / уточняйте», точное число — только с разрешения", async () => {
    const levels = async () => Object.fromEntries((await rows(u.owner3, "select product_id, stock_level, stock_qty from catalog($1, null)", [k.k3])).map((r) => [r.product_id, [r.stock_level, r.stock_qty]]));
    let l = await levels();
    assert.deepEqual([l[p.valve], l[p.pipe], l[p.elbow], l[p.clip]], [["in_stock", null], ["low", null], ["out", null], ["unknown", null]]);
    await root.query("update distributors set show_exact_stock=true where id=$1", [d.A]);
    l = await levels();
    assert.deepEqual(l[p.valve], ["in_stock", 100]);
    await root.query("update distributors set show_exact_stock=false where id=$1", [d.A]);
  });
  test("«нельзя заказывать»: каталог виден, отправить нельзя", async () => {
    const id = await cart(u.owner3, "k3", "valve", 1);
    await root.query("update clients set can_order=false where id=$1", [k.k3]);
    assert.ok((await rows(u.owner3, "select 1 from catalog($1, null)", [k.k3])).length > 0);
    await fails(submit(u.owner3, id, 1460), "ordering_disabled");
    await root.query("update clients set can_order=true where id=$1", [k.k3]);
    await cart(u.owner3, "k3", "valve", 0);
  });
});

describe("Работа менеджера", () => {
  const cases = [
    ["уменьшил количество", (l) => [{ ...l[0], qty: 5 }, l[1]], "confirmed"],
    ["убрал товар", (l) => [l[0]], "confirmed"],
    ["снизил цену", (l) => [{ ...l[0], unit_price: 1300 }, l[1]], "confirmed"],
    ["ничего не менял", (l) => l, "confirmed"],
    ["A-08: заменил товар", (l) => [{ ...l[0], product_id: p.clip }, l[1]], "awaiting_outlet"],
    ["добавил товар", (l) => [...l, { product_id: p.clip, qty: 5 }], "awaiting_outlet"],
    ["увеличил количество", (l) => [{ ...l[0], qty: 11 }, l[1]], "awaiting_outlet"],
    ["поднял цену", (l) => [{ ...l[0], unit_price: 1500 }, l[1]], "awaiting_outlet"],
    ["убавил одно, прибавил другое", (l) => [{ ...l[0], qty: 1 }, { ...l[1], qty: 21 }], "awaiting_outlet"],
  ];
  for (const [name, change, expected] of cases)
    test(`${name} → ${expected === "confirmed" ? "подтверждён" : "ждёт ответа точки"}`, async () => {
      const id = await sent(u.owner3, "k3", [["valve", 10], ["elbow", 20]]);
      assert.equal((await review(u.aM1, id, (await state(id)).version, change(asLines(await items(id))))).status, expected);
      assert.equal((await state(id)).status, expected);
    });
  test("согласие не обойти в два шага: вторая правка сравнивается с тем, что заказала точка", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 10]]);
    const l = asLines(await items(id));
    const first = await review(u.aM1, id, (await state(id)).version, [{ ...l[0], qty: 50 }]);
    assert.equal(first.status, "awaiting_outlet");
    assert.equal((await review(u.aM1, id, first.version, [{ ...l[0], qty: 50 }])).status, "awaiting_outlet");
    assert.equal((await review(u.aM1, id, first.version + 1, [{ ...l[0], qty: 10 }])).status, "confirmed");
  });
  test("точка согласилась → подтверждён; отказалась → отменён", async () => {
    for (const [answer, expected] of [[true, "confirmed"], [false, "cancelled"]]) {
      const id = await sent(u.owner3, "k3", [["valve", 1]]);
      const [l] = asLines(await items(id));
      const r = await review(u.aM1, id, (await state(id)).version, [{ ...l, qty: 2 }]);
      await fails(call(u.aM1, "select order_answer($1,$2,true)", [id, r.version]), "not_found");
      await call(u.owner3, "select order_answer($1,$2,$3)", [id, r.version, answer]);
      assert.equal((await state(id)).status, expected);
    }
  });
  test("F-603: точка видит правки построчно — что было и что стало", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 10], ["elbow", 20]]);
    const l = asLines(await items(id));
    await review(u.aM1, id, (await state(id)).version, [{ ...l[0], qty: 7 }]);
    const [ev] = await rows(u.owner3, "select changes from order_events where order_id=$1 and to_status='confirmed'", [id]);
    assert.deepEqual(ev.changes.map((c) => [c.kind, c.line_no, c.before.qty, c.after?.qty ?? null]), [["changed", 1, 10, 7], ["removed", 2, 20, null]]);
    assert.equal((await state(id)).total, 10220);
  });
  test("A-07: два менеджера одновременно подтверждают и отклоняют — срабатывает одно", async () => {
    for (let i = 0; i < 20; i++) {
      const id = await sent(u.owner3, "k3", [["valve", 1]]);
      const v = (await state(id)).version;
      const l = asLines(await items(id));
      const r = await Promise.allSettled([review(u.aM1, id, v, l), call(u.aM2, "select order_reject($1,$2,$3)", [id, v, "нет товара"])]);
      assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
      assert.equal(r.find((x) => x.status === "rejected").reason.message, "order_changed");
      assert.equal(await val("select count(*)::int from order_events where order_id=$1", [id]), 2);
    }
  });
  test("после подтверждения вернуть цену вверх без согласия точки нельзя", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 10]]);
    const l = asLines(await items(id));
    const first = await review(u.aM1, id, (await state(id)).version, [{ ...l[0], unit_price: 1300 }]);
    assert.equal(first.status, "confirmed");
    assert.equal((await review(u.aM1, id, first.version, [{ ...l[0], unit_price: 1460 }])).status, "awaiting_outlet");
  });
  test("убранную и подтверждённую без неё строку нельзя вернуть без согласия точки", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 10], ["elbow", 20]]);
    const l = asLines(await items(id));
    const first = await review(u.aM1, id, (await state(id)).version, [l[0]]);
    assert.equal((await review(u.aM1, id, first.version, l)).status, "awaiting_outlet");
  });
  test("отклонить без причины нельзя", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 1]]);
    await fails(call(u.aM1, "select order_reject($1,$2,$3)", [id, (await state(id)).version, "  "]), "reason_required");
  });
  test("F-509: точка отменяет до отгрузки, но не после", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 1]]);
    let v = (await state(id)).version;
    v = (await review(u.aM1, id, v, asLines(await items(id)))).version;
    v = (await call(u.aM1, "select order_ship($1,$2)", [id, v])).version;
    await fails(call(u.owner3, "select order_cancel($1,$2,null)", [id, v]), "wrong_status");
    await call(u.owner3, "select order_receive($1,$2)", [id, v]);
    assert.equal((await state(id)).status, "completed");
    const id2 = await sent(u.owner3, "k3", [["valve", 1]]);
    await call(u.owner3, "select order_cancel($1,$2,null)", [id2, (await state(id2)).version]);
    assert.equal((await state(id2)).status, "cancelled");
  });
  test("недопустимый переход статуса блокирует сама база, даже для служебной роли", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 1]]);
    await fails(root.query("update orders set status='completed' where id=$1", [id]), "wrong_status");
  });
  test("в заказ нельзя подставить товар другого дистрибьютора", async () => {
    const id = await sent(u.owner3, "k3", [["valve", 1]]);
    const [l] = asLines(await items(id));
    await fails(review(u.aM1, id, (await state(id)).version, [{ ...l, product_id: p.foreign }]), "product_unavailable");
    await assert.rejects(root.query("update order_items set product_id=$1 where order_id=$2", [p.foreign, id]), /foreign key/);
  });
});

describe("Голосовой заказ", () => {
  /** Черновик, как его создаст обработчик речи: одна строка найдена, одна «уточнить», одна «нет в каталоге». */
  async function voice() {
    const id = await call(u.owner3, "select voice_start($1,$2,$3)", [k.k3, "demo/voice.ogg", 20]);
    const orderId = await val("select private.voice_result($1,$2,$3)", [id, "двадцать кранов, десять углов и унитаз", JSON.stringify([
      { heard: "двадцать кранов", qty: 20, status: "found", product_id: p.valve, confidence: 0.97 },
      { heard: "десять углов", qty: 10, status: "clarify", confidence: 0.6, candidates: [p.elbow, p.clip] },
      { heard: "унитаз", qty: 1, status: "not_found", confidence: 0.2 },
    ])]);
    return { id, orderId };
  }
  test("пока есть «уточнить», подтвердить нельзя; выбор из предложенного не требует согласия точки", async () => {
    const { orderId } = await voice();
    await submit(u.owner3, orderId, 29200);
    const l = await items(orderId);
    const v = (await state(orderId)).version;
    await fails(review(u.aM1, orderId, v, asLines(l)), "unresolved_lines");
    const r = await review(u.aM1, orderId, v, [{ item_id: l[0].id, product_id: p.valve, qty: 20 }, { item_id: l[1].id, product_id: p.elbow, qty: 10 }]);
    assert.equal(r.status, "confirmed");
    assert.equal((await state(orderId)).total, 29650);
  });
  test("выбрал предложенный вариант, но с ценой выше каталога → нужно согласие точки", async () => {
    const { orderId } = await voice();
    await submit(u.owner3, orderId, 29200);
    const l = await items(orderId);
    const r = await review(u.aM1, orderId, (await state(orderId)).version, [{ item_id: l[0].id, product_id: p.valve, qty: 20 }, { item_id: l[1].id, product_id: p.elbow, qty: 10, unit_price: 500 }]);
    assert.equal(r.status, "awaiting_outlet");
  });
  test("F-710: голос выключен у дистрибьютора — записать нельзя", async () => {
    await root.query("update distributors set voice_enabled=false where id=$1", [d.A]);
    await fails(call(u.owner3, "select voice_start($1,$2,$3)", [k.k3, "demo/x.ogg", 5]), "voice_disabled");
    await root.query("update distributors set voice_enabled=true where id=$1", [d.A]);
  });
  test("обработчик, запущенный дважды, не создаёт второй заказ", async () => {
    const { id } = await voice();
    await fails(root.query("select private.voice_failed($1)", [id]), "wrong_status");
  });
  test("товар не из предложенных вариантов → нужно согласие точки", async () => {
    const { orderId } = await voice();
    await submit(u.owner3, orderId, 29200);
    const l = await items(orderId);
    const r = await review(u.aM1, orderId, (await state(orderId)).version, [{ item_id: l[0].id, product_id: p.valve, qty: 20 }, { item_id: l[1].id, product_id: p.pipe, qty: 8 }]);
    assert.equal(r.status, "awaiting_outlet");
  });
  test("A-13: распознавание не сработало — запись всё равно уходит менеджеру", async () => {
    const id = await call(u.owner3, "select voice_start($1,$2,$3)", [k.k3, "demo/voice2.ogg", 20]);
    const orderId = await val("select private.voice_failed($1)", [id]);
    const s = await state(orderId);
    assert.equal(s.status, "submitted");
    assert.equal(s.voice_failed, true);
    const seen = await rows(u.aM1, "select v.storage_path from voice_messages v where v.order_id=$1", [orderId]);
    assert.equal(seen.length, 1);
    assert.equal((await rows(u.bAdmin, "select 1 from voice_messages")).length, 0);
  });
});

describe("Отзыв доступа", () => {
  const member = (phone) => call(u.owner1, "select id from outlet_members where outlet_id=$1 and phone=$2", [o.owner1, phone]);
  test("продавец, добавленный до первого входа, получает доступ после входа; ответ владельцу одинаковый", async () => {
    const known = await rows(u.owner1, "select outlet_member_add($1,$2)", [o.owner1, "77000000099"]);
    const unknown = await rows(u.owner1, "select outlet_member_add($1,$2)", [o.owner1, "77000000055"]);
    assert.deepEqual(known, unknown);
    await assert.rejects(rows(u.owner1, "select user_id from outlet_members"), /permission denied/);
    const id = await val("insert into auth.users(phone, phone_confirmed_at) values ('77000000055', now()) returning id");
    await rows(id, "select session_start()");
    assert.equal((await rows(id, "select 1 from my_distributors()")).length > 0, true);
    await rows(u.owner1, "select outlet_member_remove($1)", [await member("77000000099")]);
  });
  test("A-11: продавца убрали — следующее действие с тем же токеном отклонено", async () => {
    const id = await cart(u.seller1, "k1", "valve", 1);
    assert.equal((await rows(u.seller1, "select 1 from orders where id=$1", [id])).length, 1);
    await fails(rows(u.seller1, "select outlet_member_remove($1)", [await member("77000000011")]), "not_found");
    await rows(u.owner1, "select outlet_member_remove($1)", [await member("77000000012")]);
    await fails(submit(u.seller1, id, 1387), "not_found");
    assert.equal((await rows(u.seller1, "select 1 from orders")).length, 0);
    await fails(rows(u.seller1, "select * from catalog($1, null)", [k.k1]), "not_found");
  });
  test("единственного владельца точки убрать нельзя", async () => {
    await fails(rows(u.owner1, "select outlet_member_remove($1)", [await member("77000000011")]), "last_owner");
  });
  test("уволенный менеджер сразу теряет заказы", async () => {
    const id = await sent(u.owner2, "k2", [["valve", 1]]);
    assert.equal((await rows(u.aM2, "select 1 from orders where id=$1", [id])).length, 1);
    await root.query("update distributor_members set removed_at=now() where user_id=$1", [u.aM2]);
    assert.equal((await rows(u.aM2, "select 1 from orders")).length, 0);
    await fails(review(u.aM2, id, 1, []), "not_found");
    await root.query("update distributor_members set removed_at=null where user_id=$1", [u.aM2]);
  });
  test("отключённая точка теряет каталог, но видит свои прошлые заказы", async () => {
    const id = await sent(u.owner2, "k2", [["valve", 1]]);
    await root.query("update clients set status='disabled' where id=$1", [k.k2]);
    await fails(rows(u.owner2, "select * from catalog($1, null)", [k.k2]), "not_found");
    assert.equal((await rows(u.owner2, "select 1 from orders where id=$1", [id])).length, 1);
    await root.query("update clients set status='connected' where id=$1", [k.k2]);
  });
  test("заблокированный пользователь не видит ничего", async () => {
    await root.query("update profiles set blocked_at=now() where user_id=$1", [u.aM1]);
    assert.equal((await rows(u.aM1, "select 1 from orders")).length, 0);
    await root.query("update profiles set blocked_at=null where user_id=$1", [u.aM1]);
  });
});

describe("Поиск (F-403)", () => {
  const find = async (q) => (await rows(u.owner3, "select product_id from catalog($1,$2)", [k.k3, q])).map((r) => r.product_id);
  test("по словам в любом порядке", async () => assert.equal((await find("рычаг кран"))[0], p.valve));
  test("по артикулу", async () => assert.deepEqual(await find("d-3"), [p.elbow]));
  test("по разговорному названию", async () => assert.equal((await find("колено"))[0], p.elbow));
  test("с опечаткой", async () => assert.equal((await find("шеровой"))[0], p.valve));
  test("казахские буквы и их замены равнозначны", async () => {
    await root.query("insert into product_aliases(distributor_id, product_id, alias, source) values ($1,$2,'құбыр','file')", [d.A, p.pipe]);
    assert.equal((await find("кубыр"))[0], p.pipe);
    assert.equal((await find("ҚҰБЫР"))[0], p.pipe);
  });
  test("знак процента и подчёркивание — обычные символы, а не «любой текст»", async () => {
    assert.deepEqual(await find("%"), []);
    assert.deepEqual(await find("___"), []);
  });
});
