// The fund: loads it, saves it, and keeps it up to date.
import * as E from "./engine.js";
import * as F from "./fyers.js";
import { lock, unlock } from "./auth.js";
import { METAL } from "../public/symbols.js";
import STOCKS from "./nifty500.js";
const { Problem, NIFTY, r2, clock } = E;
export { STOCKS };
export class Conflict extends Problem {}
export const short = s => s.split(":").pop().replace(/-[^-]*$/, "");
export const SYMBOL = /^NSE:[A-Z0-9&_-]{1,30}-(EQ|BE|RR|IV)$/;
export const nameIn = D => s => D.names?.[s]?.[0] || STOCKS[s]?.[0] || short(s);
const kindIn = D => s => D.names?.[s]?.[1] || "S";
const metalIn = D => s => kindIn(D)(s) === "N" && METAL.test((short(s) + " " + nameIn(D)(s)).toUpperCase());

const TABLES = [
  "CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)",
  "CREATE TABLE IF NOT EXISTS revs(rev INTEGER PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, ts TEXT, date TEXT, type TEXT, symbol TEXT, qty REAL, price REAL, amount REAL, charges REAL, reason TEXT)",
  "CREATE INDEX IF NOT EXISTS ledger_date ON ledger(date DESC, id DESC)",
  "CREATE UNIQUE INDEX IF NOT EXISTS one_daily ON ledger(date) WHERE type='DAILY'",
  "CREATE TABLE IF NOT EXISTS days(date TEXT PRIMARY KEY, nav REAL, value REAL, nifty REAL)",
  "CREATE TABLE IF NOT EXISTS intraday(ts TEXT PRIMARY KEY, date TEXT, nav REAL, nifty REAL)",
  "CREATE TABLE IF NOT EXISTS picks(symbol TEXT PRIMARY KEY)",
  "CREATE TABLE IF NOT EXISTS names(symbol TEXT PRIMARY KEY, name TEXT, kind TEXT)",
  "CREATE TABLE IF NOT EXISTS events(id TEXT PRIMARY KEY, kind TEXT, co TEXT, code TEXT, at TEXT, day TEXT, title TEXT, text TEXT, link TEXT)",
  "CREATE INDEX IF NOT EXISTS events_co ON events(co, at DESC)",
  "CREATE INDEX IF NOT EXISTS events_code ON events(code, at DESC)",
  "CREATE TABLE IF NOT EXISTS hist(symbol TEXT PRIMARY KEY, k TEXT, v TEXT)",
  "CREATE TABLE IF NOT EXISTS calls(k TEXT PRIMARY KEY, n INTEGER)",
  "CREATE TABLE IF NOT EXISTS fails(ts INTEGER, who TEXT)",
];
const ready = new WeakSet();
export async function prepareDb(db) { if (!ready.has(db)) { await db.batch(TABLES.map(t => db.prepare(t))); ready.add(db); } }

export const put = (db, k, v) => db.prepare("INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").bind(k, JSON.stringify(v));

export async function load(db) {
  const [kv, rev, picks, names] = await db.batch([db.prepare("SELECT k,v FROM kv"), db.prepare("SELECT COALESCE(MAX(rev),0) n FROM revs"), db.prepare("SELECT symbol FROM picks ORDER BY rowid"), db.prepare("SELECT * FROM names")]);
  const D = { rev: rev.results[0].n, picks: picks.results.map(p => p.symbol), quotes: { ts: null, ms: 0, m: {} }, closes: { m: {} }, sync: {} };
  for (const r of kv.results) D[r.k] = JSON.parse(r.v);
  if (D.book) D.book = { ...E.newBook(), ...D.book };
  D.names = Object.fromEntries(names.results.map(r => [r.symbol, [r.name, r.kind]]));
  return D;
}

/** Saves money changes all together or not at all. If something else changed the fund first, nothing is saved. */
export async function commit(db, D, entries = [], more = []) {
  const c = clock(), rows = entries.map(e => ({ ts: c.ts, date: c.date, symbol: null, qty: 0, price: 0, amount: 0, charges: 0, reason: "", ...e }));
  const st = [db.prepare("INSERT INTO revs(rev) VALUES(?)").bind(D.rev + 1), db.prepare("DELETE FROM revs WHERE rev<?").bind(D.rev - 5), put(db, "fund", D.fund), put(db, "book", D.book), put(db, "closes", D.closes)];
  if (rows.length) st.push(db.prepare(`INSERT INTO ledger(ts,date,type,symbol,qty,price,amount,charges,reason) SELECT ${["ts", "date", "type", "symbol", "qty", "price", "amount", "charges", "reason"].map(k => `json_extract(value,'$.${k}')`).join(",")} FROM json_each(?) ORDER BY key`).bind(JSON.stringify(rows)));
  try { await db.batch([...st, ...more]); }
  catch (e) { if (/UNIQUE|constraint/i.test(String(e?.message))) throw new Conflict("Your fund was updated at the same moment. Please try again."); throw e; }
  D.rev++;
}

// ---- Fyers connection
export function fyStatus(D) { return !D.fy?.token ? "none" : Date.now() < D.fy.exp ? "connected" : "expired"; }
export async function saveToken(env, D, token) {
  const c = clock(), day = c.mins >= 390 ? E.addDays(c.date, 1) : c.date;
  D.fy = { ...D.fy, token: await lock(env, token), exp: Date.parse(day + "T06:30:00+05:30") };
  await env.DB.batch([put(env.DB, "fy", D.fy), put(env.DB, "msg", "")]);
}
async function authOf(env, D) {
  if (fyStatus(D) !== "connected") throw new F.Expired("Connect Fyers first.");
  return D.fy.app + ":" + await unlock(env, D.fy.token);
}
async function guarded(env, D, fn) {
  const a = await authOf(env, D);
  try { return await fn(a); }
  catch (e) { if (e instanceof F.Expired) { D.fy.exp = 0; await put(env.DB, "fy", D.fy).run(); } throw e; }
}

export const priceIn = D => s => D.quotes.m[s]?.[0] || D.closes.m[s] || (D.book?.pos[s] ? D.book.pos[s][1] / D.book.pos[s][0] : null);
const liveDay = D => D.fund.mday && D.fund.mday > (D.fund.last?.date || "") ? D.fund.mday : null;
const valDay = D => liveDay(D) || D.fund.last?.date || clock().date; // FD interest is counted up to the last market day
const worth = D => E.valueOf(D.book, priceIn(D), valDay(D));
const navNow = D => D.book.units ? worth(D) / D.book.units : 100;
export const marketDay = D => D.fund?.mday === clock().date;
export const marketOpen = D => { const c = clock(); return marketDay(D) && c.mins >= E.OPEN && c.mins < E.CLOSE; };

export async function browseQuotes(env, D, symbols) { return guarded(env, D, a => F.quotes(env.DB, a, symbols)); }

async function refresh(env, D, extra = []) {
  const held = Object.keys(D.book.pos), watch = [...new Set([NIFTY, ...extra, ...held, ...D.picks])], m = {};
  for (let i = 0; i < watch.length && i < 100; i += 50) Object.assign(m, await guarded(env, D, a => F.quotes(env.DB, a, watch.slice(i, i + 50))));
  const c = clock(), keep = {};
  for (const s of watch) if (m[s] || D.quotes.m[s]) keep[s] = m[s] || D.quotes.m[s];
  D.quotes = { ts: c.ts, ms: c.ms, m: keep };
  await put(env.DB, "quotes", D.quotes).run();
  return m;
}

/** Adds missed daily money and closing prices, oldest day first. Returns false while it is still catching up. */
async function sync(env, D) {
  const c = clock(), t = c.date, db = env.DB, phase = c.mins < E.OPEN ? "pre" : c.mins >= E.SETTLED ? "post" : "live";
  const seenToday = D.quotes.m[NIFTY]?.[2] === t, last = D.fund.last, begin = last?.date || D.fund.start;
  const key = [t, phase, seenToday].join("|");
  if (D.sync.key === key || (!seenToday && phase === "live" && Date.now() < (D.sync.retry || 0))) return true;
  const nifty = await guarded(env, D, a => F.daily(db, a, NIFTY, begin, t));
  if (seenToday && phase !== "pre" && !nifty[t]) nifty[t] = D.quotes.m[NIFTY][0];
  if (phase === "pre") delete nifty[t];
  const todo = Object.keys(nifty).sort().filter(d => d >= D.fund.start && (!last || d > last.date)), closing = d => d < t || phase === "post";
  const held = Object.keys(D.book.pos), hk = [begin, t, phase].join("|"), hist = {};
  if (todo.some(closing) && held.length) {
    for (const r of (await db.prepare("SELECT symbol,v FROM hist WHERE k=?").bind(hk).all()).results) hist[r.symbol] = JSON.parse(r.v);
    const need = held.filter(s => !hist[s]), got = [];
    try {
      for (const s of need.slice(0, 8)) {
        if (got.length) await new Promise(r => setTimeout(r, 230));
        hist[s] = await guarded(env, D, a => F.daily(db, a, s, begin, t)); got.push([s, hist[s]]);
      }
    } finally { // keep what already arrived, even if a later request failed
      if (got.length) await db.prepare("INSERT OR REPLACE INTO hist(symbol,k,v) SELECT json_extract(value,'$[0]'), ?, json_extract(value,'$[1]') FROM json_each(?)").bind(hk, JSON.stringify(got)).run();
    }
    if (need.length > 8) { D.sync = { busy: true }; await put(db, "sync", D.sync).run(); return false; }
  }
  const f = D.fund, b = D.book, entries = [], days = [];
  if (todo.length) {
    if (last && D.closes.date === last.date) for (const s in hist) { const e = E.adjustSplit(b, D.closes.m, s, hist[s][last.date]); if (e) entries.push({ ...e, date: todo[0] }); }
    for (const d of todo) {
      const back = E.settle(b, d); if (back) entries.push({ date: d, type: "SETTLE", reason: `${E.inr2(back)} from sales is ready to invest` });
      entries.push(...E.matureFds(b, d));
      if (d > f.start && (f.funded || "") < d) { entries.push(...E.dailyMoney(f, b, d, f.last?.nav || 100)); f.funded = d; }
      if (d === t) f.mday = t;
      if (!closing(d)) continue;
      const m = {};
      for (const s in b.pos) m[s] = hist[s]?.[d] || D.closes.m[s] || b.pos[s][1] / b.pos[s][0];
      const v = E.valueOf(b, s => m[s], d);
      D.closes = { date: d, m }; f.prev = f.last || null; f.last = { date: d, nav: v / b.units, nifty: nifty[d] };
      days.push([d, f.last.nav, r2(v), nifty[d]]);
    }
    const more = [db.prepare("DELETE FROM hist")];
    if (days.length) more.push(db.prepare("INSERT OR REPLACE INTO days(date,nav,value,nifty) SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?)").bind(JSON.stringify(days)),
      db.prepare("DELETE FROM intraday WHERE date<?").bind(E.addDays(t, -10)), db.prepare("DELETE FROM calls WHERE k<?").bind("D" + t), db.prepare("DELETE FROM calls WHERE k>='M' AND k<?").bind("M" + t));
    await commit(db, D, entries, more);
  }
  const behind = E.addDays(begin, 360) < t; // away for about a year: carry on from here next time
  D.sync = behind ? { busy: true } : phase === "live" && !marketDay(D) ? { retry: Date.now() + 60000 } : { key };
  await put(db, "sync", D.sync).run();
  return !behind;
}

/** On the morning of a split, Fyers restates the previous close. */
async function liveSplits(env, D) {
  const t = clock().date, entries = [];
  if (!marketDay(D) || !D.closes.date || D.closes.date >= t || D.closes.date !== D.fund.last?.date) return;
  for (const s of Object.keys(D.book.pos)) { const q = D.quotes.m[s]; if (q && q[2] === t) { const e = E.adjustSplit(D.book, D.closes.m, s, q[1]); if (e) entries.push(e); } }
  if (entries.length) await commit(env.DB, D, entries);
}

/** Brings prices and the fund up to date. Only one screen (or the background job) does this at a time. */
export async function tick(env, D) {
  if (!D.fund || fyStatus(D) !== "connected") return;
  const db = env.DB, now = Date.now();
  const got = await db.prepare("INSERT INTO kv(k,v) VALUES('lock',?1) ON CONFLICT(k) DO UPDATE SET v=?1 WHERE CAST(v AS INTEGER)<?2 RETURNING v").bind(String(now), now - 25000).all();
  if (!got.results.length) return;
  let msg = "";
  try {
    await refresh(env, D);
    if (!D.fund.nifty_base && D.quotes.m[NIFTY]) { D.fund.nifty_base = D.quotes.m[NIFTY][0]; await commit(db, D); }
    if (await sync(env, D)) {
      await liveSplits(env, D);
      if (marketOpen(D)) await db.prepare("INSERT OR IGNORE INTO intraday(ts,date,nav,nifty) VALUES(?,?,?,?)").bind(clock().ts.slice(0, 16), clock().date, navNow(D), D.quotes.m[NIFTY]?.[0] ?? null).run();
    } else msg = "Catching up on missed days. This takes a minute or two.";
  } catch (e) { if (!(e instanceof Problem)) { console.error(e); msg = "Price update failed. Will try again."; } else if (!(e instanceof Conflict)) msg = e.message; }
  finally { await db.batch([put(db, "lock", 0), ...(msg !== (D.msg || "") ? [put(db, "msg", msg)] : [])]); }
}
export function isStale(D) {
  const c = clock(), age = c.ms - (D.quotes.ms || 0), live = c.mins >= 540 && c.mins < 950 && ((c.day > 0 && c.day < 6) || marketDay(D));
  return D.sync.busy ? age > 4000 : age > (live ? 9000 : 600000);
}

/** A simulated trade needs an open market and prices that are seconds old. */
async function readyToTrade(env, D, symbols, needOpen = true) {
  if (fyStatus(D) !== "connected") throw new Problem("Connect Fyers first.");
  const got = await refresh(env, D, symbols);
  if (!await sync(env, D)) throw new Problem("Still catching up on missed days. Try again in a minute.");
  await liveSplits(env, D);
  if (needOpen && !marketOpen(D)) throw new Problem("The market is closed. You can do this from 9:15 AM to 3:30 PM on a market day.");
  const t = clock().date;
  for (const s of symbols) if (!got[s] || (got[s][2] && got[s][2] !== t)) throw new Problem(`No live price for ${nameIn(D)(s)} right now. Try again.`);
}
const reasonOf = r => { r = String(r || "").trim().slice(0, 300); if (!r) throw new Problem("Write a short reason for this decision."); return r; };

export async function create(env, D, b) {
  if (D.fund) throw new Problem("Your fund already exists.");
  const name = String(b.name || "").trim().slice(0, 60), t = clock().date;
  if (!name) throw new Problem("Give your fund a name.");
  E.checkPlan(b.daily, b.pct);
  if (!(b.start >= 10000 && b.start <= 1e10)) throw new Problem("Starting money must be at least ₹10,000.");
  if (!E.quarterStarts(t).includes(b.first)) throw new Problem("Choose the first increase date.");
  D.fund = { name, start: t, daily: b.daily, pct: b.pct, next: b.first, paused: false, last: null, prev: null };
  D.book = E.newBook(); E.addMoney(D.book, b.start, 100);
  await commit(env.DB, D, [{ type: "START", amount: b.start, reason: "Starting money" }]);
}
export async function buy(env, D, orders, reason) {
  reason = reasonOf(reason); const want = {};
  for (const [s, q] of Object.entries(orders)) { if (!Number.isInteger(q) || q < 0) throw new Problem("Shares must be whole numbers."); if (q) { if (!D.picks.includes(s)) throw new Problem("Pick this stock first."); want[s] = q; } }
  if (!Object.keys(want).length) throw new Problem("This plan has no shares to buy.");
  if (D.fund.paused) throw new Problem("The fund is paused. Resume it to buy.");
  await readyToTrade(env, D, Object.keys(want));
  const { entries, notes } = E.fillBuys(D.book, want, priceIn(D), nameIn(D), reason, kindIn(D), metalIn(D));
  if (!entries.length) throw new Problem("Prices moved and nothing could be bought within your limits. Check the plan again.");
  D.fund.traded = true;
  await commit(env.DB, D, entries, [env.DB.prepare("DELETE FROM kv WHERE k='plan'")]);
  return { done: entries.length, notes };
}
export function saleQuote(D, s, q) {
  const price = priceIn(D)(s), amount = r2(q * price), dp = !(D.fund.sold?.date === clock().date && D.fund.sold.m.includes(s));
  return { price, amount, charges: E.charges("SELL", amount, dp, kindIn(D)(s)) };
}
export async function sell(env, D, s, q, reason) {
  reason = reasonOf(reason);
  if (!D.book.pos[s]) throw new Problem("You do not own this stock.");
  await readyToTrade(env, D, [s]);
  const have = D.book.pos[s]?.[0] || 0;
  if (!Number.isInteger(q) || q < 1 || q > have) throw new Problem(`Enter a number from 1 to ${have}.`);
  const x = saleQuote(D, s, q), t = clock().date;
  if (x.amount - x.charges <= 0) throw new Problem("The charges are more than this sale would bring in.");
  E.applySell(D.book, s, q, x.amount, x.charges, t);
  D.fund.sold = { date: t, m: [...(D.fund.sold?.date === t ? D.fund.sold.m : []), s] };
  await commit(env.DB, D, [{ type: "SELL", symbol: s, qty: q, price: x.price, amount: x.amount, charges: x.charges, reason }]);
  return x;
}
export async function pause(env, D, on, reason) {
  if (!!D.fund.paused === on) return;
  if (on && !String(reason || "").trim()) throw new Problem("Write a short reason for pausing.");
  reason = String(reason || "").trim().slice(0, 300);
  D.fund.paused = on; if (on) D.fund.pause = { date: clock().date, reason };
  await commit(env.DB, D, [{ type: on ? "PAUSE" : "RESUME", reason }]);
}
export async function saveSettings(env, D, daily, pct) {
  E.checkPlan(daily, pct); const f = D.fund, p = [], rs = x => "₹" + Math.round(x).toLocaleString("en-IN");
  if (f.daily !== daily) p.push(`daily amount ${rs(f.daily)} to ${rs(daily)}`);
  if (f.pct !== pct) p.push(`quarterly increase ${f.pct}% to ${pct}%`);
  if (!p.length) return;
  f.daily = daily; f.pct = pct; await commit(env.DB, D, [{ type: "SETTINGS", reason: "Changed " + p.join(", ") }]);
}
export async function stay(env, D, reason) {
  const t = clock().date; if (D.fund.stay === t) return;
  D.fund.stay = t; await commit(env.DB, D, [{ type: "STAY", reason: String(reason || "").trim().slice(0, 300) }]);
}
export function plan(D, p) {
  const x = E.makePlan({ ...p, book: D.book, picks: D.picks, price: priceIn(D), name: nameIn(D), kind: kindIn(D), metal: metalIn(D) });
  x.block ||= D.fund.paused ? "The fund is paused. Resume it to buy." : fyStatus(D) !== "connected" ? "Connect Fyers to approve." : !marketOpen(D) ? "Market is closed. Approve opens at 9:15 AM on the next market day." : null;
  return x;
}

// ---- fixed deposits
export async function fdOpen(env, D, amount, days, rate) {
  amount = r2(amount);
  if (!(amount >= 1000)) throw new Problem("The smallest FD is ₹1,000.");
  if (!Number.isInteger(days) || days < 7 || days > 365) throw new Problem("Choose 7 to 365 days.");
  if (!(rate > 0 && rate <= 8)) throw new Problem("Enter a yearly rate above 0% and up to 8%.");
  if (D.book.fds.length >= 20) throw new Problem("You can hold up to 20 FDs.");
  await readyToTrade(env, D, [], false);
  if (amount > D.book.cash) throw new Problem("That is more than the cash ready to use.");
  const f = E.openFd(D.book, D.rev + 1, amount, days, rate, clock().date);
  await commit(env.DB, D, [{ type: "FD_OPEN", amount, reason: `${days} days at ${rate}% a year` }]); return f;
}
export async function fdClose(env, D, id) {
  if (!D.book.fds.some(f => f.id === id)) throw new Problem("That FD is already closed.");
  await readyToTrade(env, D, [], false);
  if (!D.book.fds.some(f => f.id === id)) throw new Problem("That FD has just matured. The money is in your cash.");
  const x = E.breakFd(D.book, id, clock().date);
  await commit(env.DB, D, [{ type: "FD_BREAK", amount: x.total, reason: `Closed after ${x.days} day${x.days === 1 ? "" : "s"} with ${E.inr2(x.interest)} interest` }]); return { total: x.total };
}

// ---- what the screens show
const livePoint = D => liveDay(D) ? { d: D.fund.mday, nav: navNow(D), nifty: D.quotes.m[NIFTY]?.[0] ?? null } : null;
async function points(env, D, from = "") {
  const rows = (await env.DB.prepare("SELECT date d,nav,nifty FROM days WHERE date>=? ORDER BY date").bind(from).all()).results, live = livePoint(D);
  if (!from || from <= D.fund.start) rows.unshift({ d: D.fund.start, nav: 100, nifty: D.fund.nifty_base || null });
  if (live) rows.push(live);
  return rows;
}
export async function chart(env, D, period) {
  const f = D.fund;
  if (period === "daily") {
    const live = livePoint(D), d = live?.d || f.last?.date; if (!d) return { points: [] };
    const base = (live ? f.last : f.prev) || { nav: 100, nifty: f.nifty_base };
    let p = (await env.DB.prepare("SELECT substr(ts,12,5) x,nav,nifty FROM intraday WHERE date=? ORDER BY ts").bind(d).all()).results;
    const step = Math.ceil(p.length / 190) || 1; p = p.filter((_, i) => i % step === 0 || i === p.length - 1);
    if (!live) p = [...p.filter(x => x.x < "15:30"), { x: "15:30", nav: f.last.nav, nifty: f.last.nifty }];
    return { points: E.asReturns(base, p) };
  }
  const n = { weekly: 7, yearly: 365 }[period]; let p = await points(env, D, n ? E.addDays(clock().date, -n - 20) : "");
  if (!p.length) p = await points(env, D);
  if (n) p = E.sincePoints(p, n);
  return { points: E.asReturns(p[0], p) };
}
export async function perf(env, D) {
  const b = D.book;
  return { ...E.performance(await points(env, D), D.fund.start, clock().date), profit: r2(worth(D) - b.put_in), realised: b.realised, charges: b.charges };
}
export async function history(env, D, kind, limit) {
  const t = { buys: ["BUY"], sells: ["SELL"], money: ["START", "DAILY"], pauses: ["PAUSE", "RESUME"], fds: ["FD_OPEN", "FD_END", "FD_BREAK"] }[kind];
  const rows = (await env.DB.prepare(`SELECT * FROM ledger ${t ? `WHERE type IN (${t.map(x => `'${x}'`)})` : ""} ORDER BY date DESC, id DESC LIMIT ?`).bind(limit + 1).all()).results;
  return { more: rows.length > limit, rows: rows.slice(0, limit).map(r => ({ ...r, name: r.symbol && nameIn(D)(r.symbol) })) };
}
export function state(D, redirect) {
  const c = clock(), s = { now: c.ts, fyers: fyStatus(D), has_keys: !!D.fy?.app, app_id: D.fy?.app || "", redirect, message: D.msg || "", name: D.auth?.name, fund: null };
  if (!D.fund) return { ...s, first_options: E.quarterStarts(c.date) };
  const f = D.fund, b = D.book, px = priceIn(D), v = r2(worth(D)), day = valDay(D), nav = v / b.units, live = livePoint(D), prev = (live || !f.last ? f.last : f.prev)?.nav || 100;
  const holdings = Object.entries(b.pos).map(([k, [q, cost]]) => { const p = px(k); return { symbol: k, name: nameIn(D)(k), qty: q, avg: cost / q, price: p, invested: r2(cost), value: r2(q * p), profit: r2(q * p - cost), pct: r2((q * p / cost - 1) * 100) }; }).sort((x, y) => y.value - x.value);
  s.fund = { name: f.name, start: f.start, value: v, put_in: b.put_in, cash: b.cash, nav: r2(nav), profit: r2(v - b.put_in), profit_pct: r2((v / b.put_in - 1) * 100), change: r2((nav - prev) * b.units), change_pct: r2((nav / prev - 1) * 100),
    change_label: (live?.d || f.last?.date || c.date) === c.date ? "Today's change" : "Change on last market day", holdings, prices_at: D.quotes.ts, market: marketOpen(D) ? "open" : "closed", paused: !!f.paused, pause: f.pause || null,
    today_in: f.funded === c.date ? f.daily : 0, daily: f.daily, pct: f.pct, next_increase: f.next, picks: D.picks, traded: !!f.traded, plan: D.plan || null, stay: f.stay === c.date,
    due: E.dueTotal(b), in_stocks: r2(holdings.reduce((t, h) => t + h.value, 0)), in_fds: r2(E.fdTotal(b, day)), unrealised: r2(holdings.reduce((t, h) => t + h.profit, 0)), realised: b.realised, charges: b.charges,
    fd_interest: r2(b.fd_int + b.fds.reduce((t, x) => t + E.fdInterest(x, day), 0)),
    fds: b.fds.map(x => ({ ...x, interest: r2(E.fdInterest(x, day)), at_end: r2(x.amount + E.fdInterest(x, x.end)), early: E.fdBreak(x, c.date) })).sort((x, y) => x.end < y.end ? -1 : 1) };
  return s;
}
