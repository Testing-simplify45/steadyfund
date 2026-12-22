// Company updates from the National Stock Exchange's public RSS feeds.
import { clock, addDays } from "./engine.js";
import { put, short } from "./fund.js";
const BASE = "https://nsearchives.nseindia.com/content/RSS/";
export const FEEDS = { A: ["Online_announcements.xml", 10], C: ["Corporate_action.xml", 60], M: ["Board_Meetings.xml", 60] }; // file, minutes between checks
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 }, p2 = x => String(x).padStart(2, "0");
/** One spelling for a company name, so "GAIL (India) Limited" and "GAIL (INDIA) LTD" match. */
export const key = n => n.toUpperCase().replace(/&AMP;|&/g, "AND").replace(/[^A-Z0-9]+/g, " ").trim().replace(/^THE /, "").replace(/ (LIMITED|LTD)$/, "").replace(/ /g, "");
const plain = s => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const tag = (x, t) => { const a = x.indexOf(`<${t}>`); if (a < 0) return ""; const b = x.indexOf(`</${t}>`, a); return b < 0 ? "" : plain(x.slice(a + t.length + 2, b)); };
export function dateIn(s) {
  let m = s.match(/\b(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})\b/); if (m && MON[m[2].toUpperCase()]) return `${m[3]}-${p2(MON[m[2].toUpperCase()])}-${p2(m[1])}`;
  m = s.match(/\b([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})\b/); return m && MON[m[1].toUpperCase()] ? `${m[3]}-${p2(MON[m[1].toUpperCase()])}-${p2(m[2])}` : null;
}
const NOISE = /XBRL$|Trading Window|Declaration of NAV|Newspaper|Certificate under|Loss of|duplicate share|Investor Complaint/i;
const sentence = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export function parseFeed(kind, xml, since = "") {
  const out = [], parts = xml.split("<item>");
  for (let i = 1; i < parts.length; i++) {
    const x = parts[i], pub = tag(x, "pubDate"), d = dateIn(pub); if (!d) continue;
    const at = d + "T" + (pub.match(/\d{2}:\d{2}/)?.[0] || "00:00"); if (at < since) continue;
    const name = tag(x, "title"), desc = tag(x, "description"), raw = tag(x, "link"), link = /^https:\/\/([a-z]+\.)*nseindia\.(com|in)\//.test(raw) ? raw : "";
    if (kind === "A") {
      const [body, subject = ""] = desc.split(/\|\s*SUBJECT:\s*/); if (NOISE.test(subject) || !link) continue;
      const text = sentence(body.replace(/^.{0,90}? has (informed|submitted to) the Exchange,? ?(about|regarding|that|the)?\s*/i, "").trim());
      const meet = /board meeting/i.test(subject) && /intimation/i.test(subject + body) ? dateIn(body) : null;
      out.push({ id: link, kind: meet && meet >= d ? "M" : "A", co: key(name), code: (link.match(/\/corporate\/([A-Z0-9&-]+)_\d{8}/) || [])[1] || "", at, day: meet && meet >= d ? meet : d, title: subject || "Announcement", text: text.slice(0, 260), link });
    } else {
      const co = name.replace(/\s*-?\s*Ex-Date:.*$/i, "").trim(), day = (kind === "C" && dateIn(name.match(/Ex-Date:.*$/i)?.[0] || "")) || dateIn(name) || dateIn(desc) || d;
      const why = (desc.match(/PURPOSE:\s*([^|]+)/i)?.[1] || desc.split("|")[0]).trim(), t = sentence(why.toLowerCase().replace(/\brs\b\.?/g, "₹").replace(/₹ (?=\d)/g, "₹"));
      out.push({ id: kind + "|" + key(co) + "|" + day + "|" + t.slice(0, 80), kind, co: key(co), code: "", at, day, title: kind === "C" ? t.slice(0, 160) : "Board meeting", text: kind === "C" ? "" : t.slice(0, 260), link });
    }
  }
  return out;
}
/** Checks up to `max` feeds that are due. Problems are remembered and shown, never thrown. */
export async function poll(env, D, max) {
  const st = D.feeds || {}, now = Date.now(); let n = 0;
  const due = Object.keys(FEEDS).filter(k => now - (st[k]?.at || 0) > FEEDS[k][1] * 60000).sort((a, b) => (st[a]?.at || 0) - (st[b]?.at || 0));
  for (const k of due.slice(0, max)) {
    const s = st[k] = { ...st[k], at: now }; n++;
    try {
      const r = await fetch(BASE + FEEDS[k][0], { headers: { "User-Agent": "Mozilla/5.0 (compatible; Steadyfund personal feed reader)", Accept: "application/rss+xml,application/xml,text/xml" }, signal: AbortSignal.timeout(12000) });
      const xml = r.ok ? await r.text() : ""; if (!xml.includes("<rss")) throw Error("status " + r.status);
      const rows = parseFeed(k, xml, k === "A" ? s.seen || "" : ""), top = rows.reduce((m, x) => x.at > m ? x.at : m, s.seen || "");
      const run = rows.length ? [env.DB.prepare(`INSERT OR IGNORE INTO events(id,kind,co,code,at,day,title,text,link) SELECT ${["id", "kind", "co", "code", "at", "day", "title", "text", "link"].map(c => `json_extract(value,'$.${c}')`)} FROM json_each(?)`).bind(JSON.stringify(rows))] : [];
      if (k === "C") run.push(env.DB.prepare("DELETE FROM events WHERE at<? AND day<?").bind(addDays(clock().date, -60), clock().date));
      if (run.length) await env.DB.batch(run);
      s.seen = top; s.ok = now; delete s.err;
    } catch (e) { s.err = String(e?.message || e).slice(0, 80); console.warn("Feed", k, s.err); }
  }
  if (n) await put(env.DB, "feeds", st).run();
  return st;
}
export async function forStocks(env, names, feeds) {
  const co = {}, code = {}; for (const [s, n] of Object.entries(names)) { co[key(n)] = s; code[short(s)] = s; }
  const rows = !Object.keys(names).length ? [] : (await env.DB.prepare("SELECT * FROM events WHERE co IN (SELECT value FROM json_each(?)) OR (code<>'' AND code IN (SELECT value FROM json_each(?))) ORDER BY at DESC LIMIT 250").bind(JSON.stringify(Object.keys(co)), JSON.stringify(Object.keys(code))).all()).results;
  const today = clock().date, all = rows.map(r => { const s = co[r.co] || code[r.code]; return { symbol: s, name: names[s], kind: r.kind, at: r.at, day: r.day, title: r.title, text: r.text, link: r.link }; });
  const seen = new Set(), ahead = all.filter(x => x.kind !== "A" && x.day >= today && !seen.has(x.symbol + x.day + x.kind) && seen.add(x.symbol + x.day + x.kind)).sort((a, b) => a.day < b.day ? -1 : 1);
  return { ahead, latest: all.filter(x => !ahead.includes(x)), checked: feeds.A?.ok || null, trouble: Object.values(feeds).some(f => f.err) };
}
