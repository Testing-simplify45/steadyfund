// Steadyfund on Cloudflare: answers the screens, and updates prices in the background.
import { Problem } from "./engine.js";
import * as Fund from "./fund.js";
import * as Fy from "./fyers.js";
import * as A from "./auth.js";
import * as News from "./news.js";

const json = (x, status = 200, headers = {}) => new Response(JSON.stringify(x), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const go = (to, headers = {}) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", ...headers } });
const num = x => { const v = typeof x === "number" ? x : parseFloat(String(x ?? "").replace(/[,\s]/g, "")); if (!Number.isFinite(v)) throw new Problem("Something in that form is missing or not a number."); return v; };
const EVENING = "*/10 11-17 * * *"; // company filings often arrive after the market closes
const COOKIE = "__Host-steady";
const cookie = (v, age) => ({ "Set-Cookie": `${COOKIE}=${v}; Path=/; Max-Age=${age}; Secure; HttpOnly; SameSite=Lax` });
const newSession = async (env, D) => cookie(await A.sign(env, "session", `${Date.now() + 7 * 864e5}~${D.auth.ver}`), 7 * 86400);
async function signedIn(env, D, req) {
  if (!D.auth) return false;
  const c = (req.headers.get("Cookie") || "").split(/;\s*/).find(x => x.startsWith(COOKIE + "="));
  const t = c && await A.verify(env, "session", c.slice(COOKIE.length + 1)); if (!t) return false;
  const [exp, ver] = t.split("~"); return +exp > Date.now() && ver === String(D.auth.ver);
}
/** Slows down anyone guessing a password or the setup code. */
async function guess(env, req, ok) {
  const who = req.headers.get("CF-Connecting-IP") || "local", since = Date.now() - 600000;
  const r = await env.DB.prepare("SELECT COUNT(*) n, COALESCE(SUM(who=?),0) mine FROM fails WHERE ts>?").bind(who, since).first();
  if (r.mine >= 8 || r.n >= 60) throw new Problem("Too many tries. Wait 10 minutes.");
  if (await ok()) return true;
  await env.DB.batch([env.DB.prepare("INSERT INTO fails(ts,who) VALUES(?,?)").bind(Date.now(), who), env.DB.prepare("DELETE FROM fails WHERE ts<?").bind(since)]);
  return false;
}
const planArgs = b => ({ amount: num(b.amount || 0), mode: b.mode === "uneven" ? "uneven" : "even", topup: !!b.topup, weights: Object.fromEntries(Object.entries(b.weights || {}).slice(0, 60).map(([k, v]) => [k, num(v || 0)])) });
const cache = new Map(); // prices of stocks being browsed, kept for a few seconds

async function api(req, env, url) {
  const path = url.pathname.slice(5), post = req.method === "POST", q = k => url.searchParams.get(k) || "", db = env.DB;
  if (post && (req.headers.get("X-Steadyfund") !== "1" || (req.headers.get("Origin") && req.headers.get("Origin") !== url.origin))) return json({ error: "Not allowed" }, 403);
  if (!post && req.method !== "GET") return json({ error: "Not allowed" }, 405);
  let b = {};
  if (post) { const t = await req.text(); if (t.length > 100000) throw new Problem("That is too large."); try { b = JSON.parse(t || "{}") || {}; } catch { throw new Problem("That could not be read."); } }
  await Fund.prepareDb(db);
  let D = await Fund.load(db); const inside = await signedIn(env, D, req), route = req.method + " " + path;

  if (route === "GET me") return json({ setup: !!D.auth, signed_in: inside, name: inside ? D.auth.name : null });
  if (route === "POST setup" || route === "POST reset") {
    const first = route === "POST setup";
    if (first === !!D.auth) throw new Problem(first ? "Steadyfund is already set up. Sign in instead." : "Set up Steadyfund first.");
    if (String(b.password || "").length < 8) throw new Problem("Use a password with at least 8 characters.");
    const name = String(b.name || "").trim().slice(0, 40), email = String(b.email || "").trim().toLowerCase();
    if (first && (!name || !email.includes("@"))) throw new Problem("Enter your name and email.");
    if (!await guess(env, req, () => A.sameCode(env, b.code))) throw new Problem("The setup code is not correct.");
    D.auth = { ...(first ? { name, email } : D.auth), ...await A.hashPw(env, String(b.password)), ver: crypto.randomUUID() };
    const v = JSON.stringify(D.auth);
    const r = first ? await db.prepare("INSERT OR IGNORE INTO kv(k,v) VALUES('auth',?)").bind(v).run() : await Fund.put(db, "auth", D.auth).run();
    if (first && !r.meta.changes) throw new Problem("Steadyfund is already set up. Sign in instead.");
    return json({ ok: 1 }, 200, await newSession(env, D));
  }
  if (route === "POST login") {
    const ok = D.auth && await guess(env, req, async () => String(b.email || "").trim().toLowerCase() === D.auth.email && A.same((await A.hashPw(env, String(b.password || ""), D.auth.salt)).hash, D.auth.hash));
    if (!ok) throw new Problem("Email or password is not correct.");
    return json({ ok: 1 }, 200, await newSession(env, D));
  }
  if (route === "POST logout") return json({ ok: 1 }, 200, cookie("", 0));
  if (!inside) return json({ error: "Please sign in." }, 401);

  const redirect = url.origin + "/fyers/callback";
  if (["fund", "fyers/keys", "fyers/connect", "fyers/disconnect", "state", "symbols", "prices", "picks"].includes(path) === false && !D.fund) throw new Problem("Create your fund first.");
  switch (route) {
    case "GET state":
      if (D.fund && Fund.isStale(D) && Fund.fyStatus(D) === "connected") { await Fund.tick(env, D); D = await Fund.load(db); }
      return json(Fund.state(D, redirect));
    case "POST fund": await Fund.create(env, D, { ...b, start: num(b.start), daily: num(b.daily), pct: num(b.pct) }); return json({ ok: 1 });
    case "POST fyers/keys": {
      let app = String(b.app_id || "").trim(); const secret = String(b.secret || "").trim();
      if (!app || !secret) throw new Problem("Enter both the App ID and the Secret ID.");
      if (!app.includes("-")) app += "-100";
      await Fund.put(db, "fy", { app, secret: await A.lock(env, secret) }).run(); return json({ ok: 1 });
    }
    case "POST fyers/connect":
      if (!D.fy?.app) throw new Problem("Add your Fyers App ID and Secret ID first.");
      return json({ url: Fy.loginUrl(D.fy.app, redirect, await A.sign(env, "fyers" + D.auth.ver, String(Date.now()))) });
    case "POST fyers/disconnect": if (D.fy) { delete D.fy.token; await Fund.put(db, "fy", D.fy).run(); } return json({ ok: 1 });
    case "GET symbols": { // Fyers' own daily list of everything on NSE, passed straight to the browser, which does the searching
      const r = await fetch(Fy.SYMBOLS); if (!r.ok) throw new Problem("Could not get the full stock list from Fyers.");
      return new Response(r.body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "private, max-age=21600" } });
    }
    case "GET picks": return json({ picks: D.picks.map(k => ({ symbol: k, name: Fund.nameIn(D)(k) })) });
    case "GET prices": {
      const show = [...new Set(q("s").split(","))].filter(x => Fund.SYMBOL.test(x)).slice(0, 20); let note = "", m = {};
      if (show.length && Fund.fyStatus(D) === "connected") {
        const key = show.join(), c = cache.get(key);
        if (c && Date.now() - c.at < 18000) m = c.m;
        else try { m = await Fund.browseQuotes(env, D, show); if (cache.size > 40) cache.clear(); cache.set(key, { at: Date.now(), m }); } catch (e) { if (!(e instanceof Problem)) throw e; note = e.message; m = c?.m || {}; }
      }
      return json({ note, prices: Object.fromEntries(show.map(k => { const [lp, prev] = m[k] || D.quotes.m[k] || []; return [k, { price: lp || null, pct: lp && prev ? Math.round((lp / prev - 1) * 1e4) / 100 : null }]; })) });
    }
    case "POST picks":
      if (b.on) {
        const s = String(b.symbol || ""), name = String(b.name || "").trim().slice(0, 80) || Fund.short(s), kind = ["S", "E", "N"].includes(b.kind) ? b.kind : "S";
        if (!Fund.SYMBOL.test(s)) throw new Problem("That is not an NSE stock or ETF.");
        if (D.picks.length >= 45 && !D.picks.includes(s)) throw new Problem("You can pick up to 45 stocks.");
        if (Fund.fyStatus(D) === "connected" && !(await Fund.browseQuotes(env, D, [s]))[s]) throw new Problem(`Fyers has no price for ${name}, so it can't be added.`);
        await db.batch([db.prepare("INSERT OR IGNORE INTO picks(symbol) VALUES(?)").bind(s), db.prepare("INSERT OR REPLACE INTO names(symbol,name,kind) VALUES(?,?,?)").bind(s, name, kind), db.prepare("UPDATE kv SET v=json_set(v,'$.ms',0) WHERE k='quotes'")]);
      } else await db.prepare("DELETE FROM picks WHERE symbol=?").bind(String(b.symbol)).run();
      return json({ ok: 1 });
    case "POST plan": return json(Fund.plan(D, planArgs(b)));
    case "POST plan/save": await Fund.put(db, "plan", planArgs(b)).run(); return json({ ok: 1 });
    case "POST buy": return json(await Fund.buy(env, D, Object.fromEntries(Object.entries(b.orders || {}).map(([k, v]) => [k, num(v)])), b.reason));
    case "GET sell": if (!D.book.pos[q("symbol")]) throw new Problem("You do not own this stock."); return json(Fund.saleQuote(D, q("symbol"), num(q("qty"))));
    case "POST sell": return json(await Fund.sell(env, D, String(b.symbol), num(b.qty), b.reason));
    case "POST fd": return json(await Fund.fdOpen(env, D, num(b.amount), num(b.days), num(b.rate)));
    case "POST fd/close": return json(await Fund.fdClose(env, D, num(b.id)));
    case "GET events": {
      const asked = q("s").split(",").filter(x => Fund.SYMBOL.test(x)).slice(0, 5), mine = asked.length ? asked : [...new Set([...Object.keys(D.book.pos), ...D.picks])];
      const names = { ...Object.fromEntries(mine.map(s => [s, Fund.nameIn(D)(s)])) }; if (asked.length === 1 && q("n")) names[asked[0]] = q("n").slice(0, 80);
      const feeds = await News.poll(env, D, 3); return json(await News.forStocks(env, names, feeds));
    }
    case "POST stay": await Fund.stay(env, D, b.reason); return json({ ok: 1 });
    case "POST pause": await Fund.pause(env, D, !!b.on, b.reason); return json({ ok: 1 });
    case "POST settings": await Fund.saveSettings(env, D, num(b.daily), num(b.pct)); return json({ ok: 1 });
    case "GET chart": return json(await Fund.chart(env, D, q("period") || "daily"));
    case "GET performance": return json(await Fund.perf(env, D));
    case "GET history": return json(await Fund.history(env, D, q("kind"), Math.min(2000, Math.max(1, parseInt(q("limit")) || 100))));
  }
  return json({ error: "Not found" }, 404);
}

async function callback(req, env, url) {
  await Fund.prepareDb(env.DB); const D = await Fund.load(env.DB);
  if (!await signedIn(env, D, req)) return go("/");
  const t = await A.verify(env, "fyers" + D.auth.ver, url.searchParams.get("state"));
  if (!t || Date.now() - +t > 900000) return go("/#/connect?failed=1");
  try { await Fund.saveToken(env, D, await Fy.finishLogin(D.fy.app, await A.unlock(env, D.fy.secret), url.searchParams.get("auth_code") || "")); }
  catch (e) { if (!(e instanceof Problem)) throw e; await Fund.put(env.DB, "msg", e.message).run(); return go("/#/connect?failed=1"); }
  return go(D.picks.length ? "/#/dashboard" : "/#/connect?ok=1");
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname.startsWith("/api/")) return await api(req, env, url);
      if (url.pathname === "/fyers/callback") return await callback(req, env, url);
      return env.ASSETS ? env.ASSETS.fetch(req) : new Response("Not found", { status: 404 });
    } catch (e) {
      if (e instanceof Problem) return json({ error: e.message }, 400);
      console.error(e); return json({ error: "Something went wrong. Please try again." }, 500);
    }
  },
  async scheduled(event, env) {
    await Fund.prepareDb(env.DB); const D = await Fund.load(env.DB);
    if (event.cron !== EVENING && Fund.isStale(D)) await Fund.tick(env, D);
    if (D.fund) await News.poll(env, D, 1);
  },
};
