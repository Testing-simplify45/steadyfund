// A pretend database, clock and stock market, so the money rules can be tested without Cloudflare or Fyers.
import { DatabaseSync } from "node:sqlite";
import * as Fund from "../src/fund.js";
import * as E from "../src/engine.js";
export function fakeD1() {
  const db = new DatabaseSync(":memory:"); let calls = { n: 0 };
  const run = s => { const st = db.prepare(s.sql); const read = /^\s*SELECT|RETURNING/i.test(s.sql); const args = /\?1/.test(s.sql) ? s.a : s.a; if (read) return { results: st.all(...args).map(x => ({ ...x })), meta: {} }; const r = st.run(...args); return { results: [], meta: { changes: Number(r.changes) } }; };
  const mk = (sql, a = []) => ({ sql, a, bind: (...b) => mk(sql, b), all: async () => { calls.n++; return run({ sql, a }); }, run: async () => { calls.n++; return run({ sql, a }); }, first: async () => { calls.n++; return run({ sql, a }).results[0] ?? null; } });
  return { calls, raw: db, prepare: s => mk(s), batch: async l => { calls.n++; db.exec("BEGIN"); try { const r = l.map(run); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } } };
}
const realNow = Date.now; let T = 0;
export const at = s => { T = Date.parse(s + ":00+05:30"); Date.now = () => T; };
export const pass = ms => { T += ms; };
export const HOL = new Set(["2026-12-25"]);
const trading = d => ![0, 6].includes(new Date(d + "T00:00Z").getUTCDay()) && !HOL.has(d);
export const M = { close: {}, live: {}, prev: {}, fetches: 0, expired: false };
const px = (s, d) => M.close[s] ? M.close[s](d) : s === E.NIFTY ? 25000 : 100;
function lastDay() { const c = E.clock(); let d = c.date; if (!trading(d) || c.mins < 555) do d = E.addDays(d, -1); while (!trading(d)); return d; }
const ep = d => Date.parse(d + "T00:00Z") / 1000;
globalThis.fetch = async u => {
  u = new URL(u); M.fetches++;
  if (!u.hostname.endsWith("fyers.in") || !["/data/quotes", "/data/history"].includes(u.pathname)) throw Error("Unexpected address " + u);
  if (M.expired) return Response.json({ s: "error", code: -16 }, { status: 401 });
  const d = lastDay(); let p = d; do p = E.addDays(p, -1); while (!trading(p));
  if (u.pathname.endsWith("quotes")) return Response.json({ s: "ok", d: u.searchParams.get("symbols").split(",").map(n => ({ n, s: "ok", v: { lp: M.live[n] ?? px(n, d), prev_close_price: M.prev[n] ?? px(n, p), tt: String(ep(d)) } })) });
  const out = []; let a = u.searchParams.get("range_from"); const b = u.searchParams.get("range_to"); if (E.daysBetween(a, b) > 366) throw Error("too long");
  for (; a <= b && a <= d; a = E.addDays(a, 1)) if (trading(a)) out.push([ep(a), 1, 1, 1, px(u.searchParams.get("symbol"), a), 1]);
  return Response.json({ s: out.length ? "ok" : "no_data", candles: out });
};
export const env = () => ({ DB: fakeD1(), SETUP_CODE: "a-long-setup-code" });
export async function start({ daily = 2000, pct = 10, first = "2027-04-01", picks = [A, B] } = {}) {
  Object.assign(M, { close: {}, live: {}, prev: {}, expired: false }); at("2026-12-22T10:00"); const e = env(); await Fund.prepareDb(e.DB);
  await Fund.create(e, await Fund.load(e.DB), { name: "T", start: 1e6, daily, pct, first });
  for (const p of picks) await e.DB.prepare("INSERT INTO picks(symbol) VALUES(?)").bind(p).run();
  await login(e); await tick(e); return e;
}
export async function login(e) { await e.DB.prepare("DELETE FROM kv WHERE k='fy'").run(); const D = await Fund.load(e.DB); D.fy = { app: "X-100" }; await Fund.saveToken(e, D, "TOKEN"); }
export async function tick(e, n = 1) { for (let i = 0; i < n; i++) { await Fund.tick(e, await Fund.load(e.DB)); pass(10000); } }
export async function go(e, when, n = 1) { at(when); await login(e); await tick(e, n); }
export const D = e => Fund.load(e.DB);
export const st = async e => Fund.state(await D(e), "").fund;
export const A = "NSE:ITC-EQ", B = "NSE:INFY-EQ";
export const buy = async (e, o, r = "why") => Fund.buy(e, await D(e), o, r);
export const sell = async (e, s, q, r = "why") => Fund.sell(e, await D(e), s, q, r);
export const near = (a, b, t = 0.02) => { if (!(Math.abs(a - b) <= t)) throw Error(`${a} is not close to ${b}`); };
