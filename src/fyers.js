// Fyers, read only. The addresses below (login, login check, prices, past prices, symbol list) are the only ones used.
import { Problem, clock, dayOf, addDays } from "./engine.js";
const AUTH = "https://api-t1.fyers.in/api/v3", DATA = "https://api-t1.fyers.in/data";
export const SYMBOLS = "https://public.fyers.in/sym_details/NSE_CM.csv";
export class Expired extends Problem {}

export const loginUrl = (app, redirect, state) => `${AUTH}/generate-authcode?` + new URLSearchParams({ client_id: app, redirect_uri: redirect, response_type: "code", state });

export async function finishLogin(app, secret, code) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${app}:${secret}`));
  const appIdHash = [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, "0")).join("");
  let j;
  try { j = await (await fetch(`${AUTH}/validate-authcode`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ grant_type: "authorization_code", appIdHash, code }) })).json(); }
  catch { throw new Problem("Could not reach Fyers. Try again."); }
  if (!j.access_token) throw new Problem("Fyers did not accept the login: " + (j.message || "check your App ID and Secret ID"));
  return j.access_token;
}

/** Fyers allows 50 calls a minute and 5,000 a day. This stays below both, across every open screen. */
async function reserve(db) {
  const c = clock(), [a, b] = await db.batch([["M" + c.ts.slice(0, 16), 40], ["D" + c.date, 4700]].map(x =>
    db.prepare("INSERT INTO calls(k,n) VALUES(?,1) ON CONFLICT(k) DO UPDATE SET n=n+1 WHERE n<? RETURNING n").bind(...x)));
  if (!a.results.length) throw new Problem("Waiting a few seconds, so we stay inside Fyers' request limit.");
  if (!b.results.length) throw new Problem("Reached today's safe limit of Fyers price requests.");
}

async function get(db, auth, path, params) {
  await reserve(db);
  let res, j;
  try { res = await fetch(`${DATA}${path}?` + new URLSearchParams(params), { headers: { Authorization: auth, version: "3" } }); j = await res.json(); }
  catch { throw new Problem("Could not get prices from Fyers. Will try again."); }
  if (res.status === 401 || [-8, -15, -16, -17].includes(j.code)) throw new Expired("Your Fyers login has expired. Connect again.");
  if (res.status === 429) throw new Problem("Fyers asked us to slow down. Will try again.");
  if (j.s === "error") throw new Problem("Fyers said: " + (j.message || j.code));
  return j;
}

/** { symbol: [last price, previous close, trading day] } for up to 50 symbols */
export async function quotes(db, auth, symbols) {
  const j = await get(db, auth, "/quotes", { symbols: symbols.slice(0, 50).join(",") }), out = {};
  for (const q of j.d || []) if (q.s === "ok" && q.v?.lp) { const t = +q.v.tt; out[q.n] = [+q.v.lp, +q.v.prev_close_price || 0, t > 1e9 ? dayOf(t) : ""]; }
  return out;
}

/** { date: closing price }, at most 360 days at a time */
export async function daily(db, auth, symbol, from, to) {
  const end = addDays(from, 360) < to ? addDays(from, 360) : to, out = {};
  const j = await get(db, auth, "/history", { symbol, resolution: "D", date_format: "1", range_from: from, range_to: end, cont_flag: "1" });
  for (const c of j.candles || []) out[dayOf(c[0])] = +c[4];
  return out;
}
