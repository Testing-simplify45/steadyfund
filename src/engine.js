// Steadyfund money rules. Pure arithmetic: nothing here talks to Fyers or the database.
export const CAP = 0.10; // most money that can go into one stock, as a share of total money put in
export const NIFTY = "NSE:NIFTY50-INDEX";
export class Problem extends Error {}
export const r2 = x => Math.round((x + Number.EPSILON * Math.sign(x)) * 100) / 100;
const inr = x => "₹" + Math.round(x).toLocaleString("en-IN");

// ---- dates, always Indian time
const IST = 19800000;
export function clock() {
  const d = new Date(Date.now() + IST), iso = d.toISOString();
  return { ms: Date.now(), date: iso.slice(0, 10), ts: iso.slice(0, 19) + "+05:30", mins: d.getUTCHours() * 60 + d.getUTCMinutes(), day: d.getUTCDay(), hhmm: iso.slice(11, 16) };
}
export const OPEN = 555, CLOSE = 930, SETTLED = 945; // 9:15, 15:30, 15:45
export const dayOf = epoch => new Date(epoch * 1000 + IST).toISOString().slice(0, 10);
export const addDays = (d, n) => new Date(Date.parse(d + "T00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export function addMonths(d, n) {
  const [y, m, dd] = d.split("-").map(Number), t = m - 1 + n, Y = y + Math.floor(t / 12), M = ((t % 12) + 12) % 12;
  const last = new Date(Date.UTC(Y, M + 1, 0)).getUTCDate();
  return `${Y}-${String(M + 1).padStart(2, "0")}-${String(Math.min(dd, last)).padStart(2, "0")}`;
}
export function quarterStarts(after) {
  const out = []; let d = after.slice(0, 8) + "01";
  while (out.length < 2) { d = addMonths(d, 1); if ([1, 4, 7, 10].includes(+d.slice(5, 7))) out.push(d); }
  return out;
}

// ---- charges: Fyers equity delivery on NSE, checked Dec 2026
export function charges(side, value, dp = true) {
  if (value <= 0) return 0;
  const brokerage = Math.min(20, value * 0.003), exch = value * 0.000030699, sebi = value * 0.000001;
  let t = brokerage + exch + sebi + 0.18 * (brokerage + exch + sebi) + value * 0.001; // last part is STT
  if (side === "BUY") t += value * 0.00015;   // stamp duty
  else if (dp) t += 12.5 * 1.18;              // demat charge, once per stock per day
  return r2(t);
}

// ---- the book: what the fund owns right now. pos = { symbol: [shares, money invested] }
export const newBook = () => ({ cash: 0, put_in: 0, units: 0, realised: 0, charges: 0, pos: {} });
export function addMoney(b, amount, nav) { b.cash = r2(b.cash + amount); b.put_in = r2(b.put_in + amount); b.units += amount / nav; }
export function applyBuy(b, s, q, amount, ch) {
  const p = b.pos[s] || (b.pos[s] = [0, 0]);
  p[0] += q; p[1] = r2(p[1] + amount); b.cash = r2(b.cash - amount - ch); b.charges = r2(b.charges + ch);
}
export function applySell(b, s, q, amount, ch) {
  const p = b.pos[s], cost = p[1] * q / p[0];
  p[0] -= q; p[1] = r2(p[1] - cost); b.cash = r2(b.cash + amount - ch); b.charges = r2(b.charges + ch); b.realised = r2(b.realised + amount - cost);
  if (p[0] < 1e-6) delete b.pos[s];
}
export const invested = (b, s) => (b.pos[s] || [0, 0])[1];
export function valueOf(b, price) { let v = b.cash; for (const s in b.pos) v += b.pos[s][0] * (price(s) || b.pos[s][1] / b.pos[s][0]); return v; }

/** If an old closing price was restated by more than 3%, the stock had a split or bonus. */
export function adjustSplit(b, closes, s, seen) {
  const old = closes[s];
  if (!old || !seen || Math.abs(old / seen - 1) < 0.03) return null;
  closes[s] = seen;
  const p = b.pos[s]; if (!p) return null;
  const was = p[0], exact = was * old / seen, whole = Math.floor(exact + 0.02), cash = r2(Math.max(0, exact - whole) * seen);
  p[0] = whole; b.cash = r2(b.cash + cash);
  return { type: "ADJUST", symbol: s, qty: whole, price: seen, amount: cash, reason: `Split or bonus: ${was} shares became ${whole}` };
}

/** Adds one market day's money, raising the daily amount first if a quarter has started. */
export function dailyMoney(f, b, d, navBefore) {
  const out = [];
  while (d >= f.next) {
    const old = f.daily; f.daily = Math.round(old * (1 + f.pct / 100));
    if (f.daily !== old) out.push({ date: d, type: "INCREASE", reason: `Daily amount went from ${inr(old)} to ${inr(f.daily)} (+${f.pct}%)` });
    f.next = addMonths(f.next, 3);
  }
  // new money buys units at the last closing NAV, so adding money never looks like profit
  if (f.daily > 0) { addMoney(b, f.daily, navBefore); out.push({ date: d, type: "DAILY", amount: f.daily, reason: "Daily amount from your plan" }); }
  return out;
}

export function checkPlan(daily, pct) {
  if (!(daily >= 0 && daily <= 1e8)) throw new Problem("Enter a daily amount of 0 or more.");
  if (!(pct >= 0 && pct <= 100)) throw new Problem("The quarterly increase must be between 0% and 100%.");
}

export function makePlan({ book: b, picks, price, name, amount, mode, weights = {}, topup }) {
  const cap = r2(b.put_in * CAP); amount = Math.max(0, r2(amount));
  const rows = picks.map(s => ({ symbol: s, name: name(s), price: price(s) || null, invested: r2(invested(b, s)), room: r2(cap - invested(b, s)), target: 0, shares: 0, status: "ok", over: 0 }));
  const can = rows.filter(r => r.price && r.room >= r.price);
  if (mode === "even") {
    let active = [...can], left = amount;
    while (active.length) {
      const each = left / active.length, full = active.filter(r => r.room <= each);
      if (!full.length) { active.forEach(r => r.target = each); break; }
      full.forEach(r => { r.target = r.room; left -= r.room; });
      active = active.filter(r => !full.includes(r));
    }
  } else rows.forEach(r => r.target = amount * Math.max(0, +weights[r.symbol] || 0) / 100);
  for (const r of rows) {
    r.pct = amount ? Math.round(r.target / amount * 1e4) / 100 : 0;
    if (!r.price) { r.status = "noprice"; continue; }
    r.shares = Math.floor(r.target / r.price + 1e-9);
    if (!can.includes(r)) r.status = "limit";
    if (r.shares * r.price > r.room + 0.01) { r.over = r2(r.shares * r.price - r.room); r.status = "over"; }
  }
  const cost = (r, q = r.shares) => q * r.price + charges("BUY", q * r.price);
  let spent = rows.reduce((a, r) => a + (r.shares ? cost(r) : 0), 0);
  while (spent > amount + 0.005) { // leave enough for charges
    const have = rows.filter(r => r.shares); if (!have.length) break;
    const enough = have.filter(r => r.price >= spent - amount);
    const x = enough.length ? enough.reduce((a, r) => r.price < a.price ? r : a) : have.reduce((a, r) => r.price > a.price ? r : a);
    spent -= cost(x); x.shares--; spent += x.shares ? cost(x) : 0;
  }
  if (topup) for (let i = 0; i < 1500; i++) {
    let best = null;
    for (const r of can) if ((r.shares + 1) * r.price <= r.room && spent - (r.shares ? cost(r) : 0) + cost(r, r.shares + 1) <= amount
      && (!best || r.invested + r.shares * r.price < best.invested + best.shares * best.price)) best = r;
    if (!best) break;
    spent -= best.shares ? cost(best) : 0; best.shares++; spent += cost(best);
  }
  let used = 0, ch = 0, pct = 0;
  for (const r of rows) {
    r.cost = r2(r.shares * (r.price || 0)); r.charges = charges("BUY", r.cost); used += r.cost; ch += r.charges; pct += r.pct;
    if (r.status === "ok" && !r.shares && r.target > 0) r.status = "small";
  }
  used = r2(used); ch = r2(ch); pct = Math.round(pct * 100) / 100;
  const over = rows.filter(r => r.status === "over").length;
  const block = !rows.length ? "Pick your stocks first." : amount > b.cash + 0.005 ? "That is more than the cash you have."
    : pct > 100.05 ? `Your split adds up to ${pct}%. Keep it at 100% or less.` : over ? `${over} stock${over > 1 ? "s" : ""} over the 10% limit. Fix to approve.`
    : !used ? "This plan does not buy any shares yet." : null;
  return { rows, cap, put_in: b.put_in, cash: b.cash, amount, used, charges: ch, left: r2(b.cash - used - ch), total_pct: pct, block };
}

/** Works out what can really be bought at the latest prices, inside the cash and the 10% limit. */
export function fillBuys(b, want, price, name, reason) {
  const entries = [], notes = [], cap = b.put_in * CAP;
  for (const [s, asked] of Object.entries(want)) {
    const px = price(s), room = cap - invested(b, s);
    let q = Math.min(asked, Math.max(0, Math.floor((room + 0.01) / px)));
    while (q && q * px + charges("BUY", q * px) > b.cash + 0.005) q--;
    if (q < asked) notes.push(`${name(s)}: bought ${q} instead of ${asked}, because the price moved`);
    if (!q) continue;
    const amount = r2(q * px), ch = charges("BUY", amount);
    applyBuy(b, s, q, amount, ch);
    entries.push({ type: "BUY", symbol: s, qty: q, price: px, amount, charges: ch, reason });
  }
  return { entries, notes };
}

const ret = (a, b, k) => a[k] && b[k] ? Math.round((b[k] / a[k] - 1) * 1e4) / 100 : null;
export const sincePoints = (pts, days) => { const cut = addDays(pts.at(-1).d, -days); let i = 0; pts.forEach((p, k) => { if (p.d <= cut) i = k; }); return pts.slice(i); };
export const asReturns = (base, pts) => pts.map(p => ({ x: p.x ?? p.d, fund: ret(base, p, "nav"), nifty: ret(base, p, "nifty") }));
export function performance(pts, start, today) {
  const first = pts[0], last = pts.at(-1); let peak = 0, pk, fall = 0, when = null;
  for (const p of pts) { if (p.nav > peak) { peak = p.nav; pk = p.d; } const f = (p.nav / peak - 1) * 100; if (f < fall - 1e-9) { fall = f; when = [pk, p.d]; } }
  const cagr = [1, 3, 5].map(y => {
    const unlock = addMonths(start, 12 * y), c = { years: y, unlock, progress: Math.min(1, Math.max(0, daysBetween(start, today) / daysBetween(start, unlock))) };
    if (last.d >= unlock) {
      const back = addMonths(last.d, -12 * y), a = pts.filter(p => p.d <= back).at(-1), g = k => a[k] && last[k] ? Math.round(((last[k] / a[k]) ** (1 / y) - 1) * 1e4) / 100 : null;
      c.fund = g("nav"); c.nifty = g("nifty");
    }
    return c;
  });
  const table = [{ period: "Since start", fund: ret(first, last, "nav"), nifty: ret(first, last, "nifty") }];
  for (const [period, n] of [["1 year", 365], ["1 month", 30], ["1 week", 7]]) { const a = pts.filter(p => p.d <= addDays(last.d, -n)).at(-1); if (a) table.push({ period, fund: ret(a, last, "nav"), nifty: ret(a, last, "nifty") }); }
  if (pts.length > 1) table.push({ period: last.d < today ? "Last market day" : "Today", fund: ret(pts.at(-2), last, "nav"), nifty: ret(pts.at(-2), last, "nifty") });
  return { since: ret(first, last, "nav"), fall: Math.round(fall * 100) / 100, when, cagr, table, start };
}
