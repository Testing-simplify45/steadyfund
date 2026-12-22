import test from "node:test"; import assert from "node:assert/strict";
import { parseFeed, key, dateIn, poll, forStocks } from "../src/news.js"; import { env, at } from "./helpers.js"; import { prepareDb, load } from "../src/fund.js";
const item = (t, l, d, p) => `<item><title>${t}</title><link>${l}</link><description>${d}</description><pubDate>${p}</pubDate></item>`, U = "https://nsearchives.nseindia.com/corporate/";
const ANN = "<rss><channel>" + item("Control Print Limited", U + "CONTROLPR_23102026112157_x.pdf", "Control Print Limited has informed the Exchange about Schedule of meet |SUBJECT: Analysts/Institutional Investor Meet/Con. Call Updates", "22-Dec-2026 11:22:21")
  + item("Control Print Limited", U + "xbrl/S_1.xml", "x |SUBJECT: Analyst/Investor Meet Para A-XBRL", "22-Dec-2026 11:20:44") + item("ITC Limited", U + "ITC_22122026_b.pdf", "ITC Limited has informed the Exchange about Board Meeting Intimation to be held on January 28, 2027 for results |SUBJECT: Board Meeting Intimation", "22-Dec-2026 10:00:00")
  + item("Evil &amp; Co Limited", "javascript:alert(1)", "bad |SUBJECT: General Updates", "22-Dec-2026 10:00:00") + "</channel></rss>";
const CA = "<rss>" + item("GAIL (India) Limited - Ex-Date: 24-Dec-2026", "https://www.nseindia.com/companies-listing/corporate-filings-actions", "SERIES:EQ |PURPOSE:INTERIM DIVIDEND - RS 5 PER SHARE |FACE VALUE:10|RECORD DATE:24-Dec-2026", "21-Dec-2026 06:12:14") + "</rss>";
test("NSE feeds are read, noise dropped, unsafe links refused", () => {
  const a = parseFeed("A", ANN); assert.deepEqual(a.map(x => [x.kind, x.co, x.code, x.day]), [["A", "CONTROLPRINT", "CONTROLPR", "2026-12-22"], ["M", "ITC", "ITC", "2027-01-28"]]); assert.equal(a[0].text, "Schedule of meet");
  const c = parseFeed("C", CA)[0]; assert.deepEqual([c.co, c.day, c.title], ["GAILINDIA", "2026-12-24", "Interim dividend - ₹5 per share"]); assert.equal(key("GAIL (INDIA) LTD"), "GAILINDIA"); assert.equal(dateIn("15-Jan-2027"), "2027-01-15");
});
test("updates reach the right stock, and a blocked feed is reported, not fatal", async () => {
  at("2026-12-22T12:00"); const e = env(); await prepareDb(e.DB); const old = globalThis.fetch; globalThis.fetch = async u => u.includes("Online") ? new Response(ANN) : u.includes("Corporate") ? new Response(CA) : new Response("no", { status: 403 });
  try { const f = await poll(e, await load(e.DB), 3), r = await forStocks(e, { "NSE:GAIL-EQ": "GAIL (India)", "NSE:ITC-EQ": "ITC", "NSE:CONTROLPR-EQ": "Something Else" }, f);
    assert.deepEqual(r.ahead.map(x => x.name), ["GAIL (India)", "ITC"]); assert.equal(r.latest.length, 1); assert.equal(r.trouble, true); assert(r.checked); await poll(e, await load(e.DB), 3); assert.equal(e.DB.raw.prepare("SELECT COUNT(*) n FROM events").get().n, 3); } finally { globalThis.fetch = old; }
});
