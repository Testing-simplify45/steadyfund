import test from "node:test"; import assert from "node:assert/strict";
import * as Fund from "../src/fund.js"; import * as E from "../src/engine.js";
import { A, B, M, D, st, at, go, tick, start, buy, sell, near } from "./helpers.js";
const eq = assert.deepEqual, fails = (p, re) => assert.rejects(p, re), rows = (e, q) => e.DB.raw.prepare(q).all().map(x => ({ ...x }));
const plan = async (e, p) => Fund.plan(await D(e), { mode: "even", ...p }), ch = E.charges("BUY", 100000);

test("10% limit uses money put in, and growth never blocks", async () => {
  const e = await start(); let s = await st(e); eq([s.market, s.nav, s.put_in], ["open", 100, 1e6]);
  const p = await plan(e, { amount: 1e6 }); eq([p.cap, p.block], [100000, null]); assert(p.rows.every(r => r.cost <= 100000));
  await buy(e, { [A]: 1000 }); eq((await D(e)).book.pos[A], [1000, 100000]); await fails(buy(e, { [A]: 1 }), /limits/);
  M.live[A] = 140; await tick(e); s = await st(e); eq((await plan(e, { amount: 1000 })).cap, 100000); near(s.profit, 40000 - ch); near(s.change, s.profit);
});
test("missed days are filled in once, holidays skipped, money is not profit", async () => {
  const e = await start(); await buy(e, { [A]: 1000 }); await go(e, "2026-12-30T11:00");
  eq(rows(e, "SELECT date FROM ledger WHERE type='DAILY' ORDER BY date").map(r => r.date), ["2026-12-23", "2026-12-24", "2026-12-28", "2026-12-29", "2026-12-30"]);
  const b = (await D(e)).book; eq(b.put_in, 1010000); near((await st(e)).nav, 100 * (1e6 - ch) / 1e6);
  await tick(e, 5); eq((await D(e)).book.put_in, 1010000); await go(e, "2026-12-30T16:00", 3); eq((await D(e)).book.put_in, 1010000);
});
test("holiday and weekend: closed, no money", async () => {
  const e = await start(); await go(e, "2026-12-25T11:00", 2); eq((await st(e)).market, "closed"); eq((await D(e)).book.put_in, 1004000);
  await fails(buy(e, { [A]: 1 }), /closed/); await go(e, "2026-12-27T11:00"); eq((await D(e)).book.put_in, 1004000); assert.match((await plan(e, { amount: 5000 })).block, /closed/);
});
test("money lands after 9:15, not before", async () => {
  const e = await start(); await go(e, "2026-12-23T08:00"); eq((await D(e)).book.put_in, 1e6); await go(e, "2026-12-23T09:16"); eq((await D(e)).book.put_in, 1002000); eq((await st(e)).today_in, 2000);
});
test("quarterly increase", async () => {
  const e = await start(); await go(e, "2027-04-05T10:00", 2); const f = (await D(e)).fund; eq([f.daily, f.next], [2200, "2027-07-01"]);
  const m = Object.fromEntries(rows(e, "SELECT date,amount FROM ledger WHERE type='DAILY'").map(r => [r.date, r.amount])); eq([m["2027-03-31"], m["2027-04-01"]], [2000, 2200]);
});
test("NAV with a price move and new money on the same day", async () => {
  const e = await start({ daily: 100000, pct: 0 }); M.close[A] = d => d <= "2026-12-22" ? 100 : 200; await buy(e, { [A]: 1000 }); await go(e, "2026-12-23T16:00", 2);
  const n0 = 100 * (1e6 - ch) / 1e6, want = (1e6 - ch + 200000) / (10000 + 100000 / n0); near(rows(e, "SELECT nav FROM days WHERE date='2026-12-23'")[0].nav, want, 1e-6); near((await st(e)).nav, want);
});
test("split found after days away, and on the live morning", async () => {
  let e = await start(); await buy(e, { [A]: 1000 }); await go(e, "2026-12-22T16:00"); let v = (await st(e)).nav; M.close[A] = () => 20; await go(e, "2026-12-28T10:00");
  eq((await D(e)).book.pos[A], [5000, 100000]); near((await st(e)).nav, v);
  e = await start(); await buy(e, { [A]: 1000 }); await go(e, "2026-12-22T16:00"); M.live[A] = 20; M.prev[A] = 20; await go(e, "2026-12-23T09:20", 3); eq((await D(e)).book.pos[A][0], 5000);
  M.close[A] = () => 20; await go(e, "2026-12-24T10:00", 2); eq((await D(e)).book.pos[A][0], 5000); near((await st(e)).nav, v);
});
test("selling returns cash, demat charge once a day", async () => {
  const e = await start(); await buy(e, { [A]: 1000 }); M.live[A] = 110; await sell(e, A, 400); let b = (await D(e)).book;
  eq([b.pos[A], b.realised], [[600, 60000], 4000]); near(b.cash, 1e6 - 100000 - ch + 44000 - E.charges("SELL", 44000));
  await sell(e, A, 600); eq((await D(e)).book.pos, {}); near(rows(e, "SELECT charges FROM ledger ORDER BY id DESC LIMIT 1")[0].charges, E.charges("SELL", 66000, false)); await fails(sell(e, A, 1), /own/);
});
test("pause blocks buying only", async () => {
  const e = await start(); await buy(e, { [A]: 10 }); await fails(Fund.pause(e, await D(e), true, ""), /reason/); await Fund.pause(e, await D(e), true, "r"); await fails(buy(e, { [A]: 1 }), /paused/); await sell(e, A, 5);
  await go(e, "2026-12-23T10:00"); eq((await D(e)).book.put_in, 1002000); await Fund.pause(e, await D(e), false); await buy(e, { [A]: 1 });
});
test("price moves trim the order; reasons and picks are required", async () => {
  const e = await start(); M.live[A] = 101; const r = await buy(e, { [A]: 1000, [B]: 1000 }); eq((await D(e)).book.pos[A], [990, 99990]); eq(r.notes.length, 1);
  await fails(buy(e, { [A]: 1 }, " "), /reason/); await fails(buy(e, { "NSE:TCS-EQ": 1 }), /Pick/); await fails(buy(e, { [A]: 1.5 }), /whole/);
});
test("two approvals at the same moment: only one is saved", async () => {
  const e = await start(), d1 = await D(e), d2 = await D(e); const r = await Promise.allSettled([Fund.buy(e, d1, { [A]: 500 }, "x"), Fund.buy(e, d2, { [A]: 500 }, "x")]);
  eq(r.map(x => x.status).sort(), ["fulfilled", "rejected"]); eq((await D(e)).book.pos[A][0], 500); eq(rows(e, "SELECT * FROM ledger WHERE type='BUY'").length, 1);
});
test("small cash, leftover cash, uneven splits", async () => {
  const pk = Object.keys(Fund.STOCKS).slice(0, 10), e = await start({ picks: pk }); [432.85, 2745.6, 1512.4, 1642.3, 6980.45, 900, 3000, 5000, 150, 1700].forEach((x, i) => M.live[pk[i]] = x); await tick(e);
  const a = await plan(e, { amount: 12400 }), b = await plan(e, { amount: 12400, topup: true }); assert(b.used > a.used && b.used + b.charges <= 12400);
  assert.match((await plan(e, { amount: 12400, mode: "uneven", weights: { [pk[0]]: 80, [pk[1]]: 50 } })).block, /130%/); assert.match((await plan(e, { amount: 5e5, mode: "uneven", weights: { [pk[0]]: 50 } })).block, /10% limit/);
  const c = await plan(e, { amount: 1e6, topup: true }); assert(c.used + c.charges <= 1e6 && c.rows.every(r => r.cost <= 1e5));
});
test("CAGR unlocks after a year; charts; long absence", async () => {
  const e = await start({ daily: 0 }); M.close[A] = d => 100 * (1 + E.daysBetween("2026-12-22", d) / 365); await buy(e, { [A]: 1000 }); await go(e, "2028-02-01T10:00", 6);
  const p = await Fund.perf(e, await D(e)); assert(p.cagr[0].fund > 8 && p.cagr[0].fund < 12 && p.cagr[1].fund === undefined); eq((await D(e)).sync.busy, undefined);
  for (const k of ["daily", "weekly", "yearly", "since"]) assert((await Fund.chart(e, await D(e), k)).points.length > 0, k);
  assert((await Fund.history(e, "all", 5)).rows.length === 2);
});
test("45 stocks after a break stays inside Cloudflare and Fyers limits", async () => {
  const pk = Object.keys(Fund.STOCKS).slice(0, 45), e = await start({ picks: pk }); await buy(e, Object.fromEntries(pk.map(s => [s, 100]))); at("2027-01-05T10:00"); const { login } = await import("./helpers.js"); await login(e);
  let n = 0, most = 0, q = 0; do { e.DB.calls.n = 0; M.fetches = 0; await tick(e); most = Math.max(most, M.fetches + e.DB.calls.n); q = Math.max(q, e.DB.calls.n); n++; } while ((await D(e)).sync.busy !== undefined && n < 40);
  assert(n < 40 && most < 50, `${n} rounds, ${most} calls`); eq((await D(e)).book.put_in, 1e6 + 2000 * 9);
  { const x = rows(e, "SELECT k,n FROM calls"); assert(x.every(r => r.k[0] !== "M" || r.n <= 40), JSON.stringify(x)); }
});
test("expired login: last prices stay, trading stops", async () => {
  const e = await start(); await buy(e, { [A]: 10 }); M.expired = true; await tick(e); const d = await D(e); eq(Fund.fyStatus(d), "expired"); assert(Fund.state(d, "").fund.value > 9e5); await fails(sell(e, A, 1), /Connect/);
});
test("background job records the day with nobody watching", async () => {
  const e = await start(); const w = (await import("../src/worker.js")).default; for (let i = 1; i < 6; i++) { at(`2026-12-22T11:0${i}`); await w.scheduled({}, e); } eq(rows(e, "SELECT * FROM intraday").length, 6);
  at("2026-12-22T15:46"); await w.scheduled({}, e); eq(rows(e, "SELECT * FROM days").length, 1);
});
