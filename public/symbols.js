// Turns Fyers' daily NSE symbol file into a list the app can search.
// Each item: { s: "NSE:GOLDBEES-EQ", c: "GOLDBEES", n: name, k: kind, m: true for gold or silver }
// kind: S = share (or REIT/InvIT), E = share-based ETF, N = ETF with no STT (gold, silver, debt, overseas)
const NO_STT = /GOLD|SILVER|SILV|BULLION|LIQUID|LIQ|GILT|G-?SEC|GSEC|SDL|BOND|OVERNIGHT|1D ?RATE|MONEY ?MARKET|T-?BILL|CASH|NASDAQ|NASDQ|MON100|MONQ50|S&P ?500|SP500|HANG ?SENG|HNGSNG|HSTECH|MAHKTECH|HANGSENG|FANG|MASPTOP50|NYSE/;
export const METAL = /GOLD|SILVER|SILV|BULLION/;
export function kindOf(code, name, isin) { return !isin.startsWith("INF") ? "S" : NO_STT.test((code + " " + name).toUpperCase()) ? "N" : "E"; }
export const isBond = (k, text) => k === "N" && /LIQ|GILT|G-?SEC|SDL|BOND|OVERNIGHT|1D ?RATE|MONEY ?MARKET|T-?BILL|CASH/.test(text.toUpperCase()) && !METAL.test(text.toUpperCase());
const SMALL = new Set(["AND", "OF", "THE", "FOR"]);
export function tidy(name) {
  return name.replace(/\s+/g, " ").trim().replace(/[ .]*\b(LTD|LIMITED)\b\.?$/i, "").split(" ")
    .map(w => /[a-z]/.test(w) || w.length < 4 || /[\d&.]/.test(w) ? (SMALL.has(w) ? w.toLowerCase() : w) : w[0] + w.slice(1).toLowerCase()).join(" ");
}
export function parseMaster(text) {
  const out = [];
  for (const line of text.split("\n")) {
    const t = line.match(/,(NSE:([A-Z0-9&_-]+)-(EQ|BE|RR|IV)),/); if (!t) continue;
    const f = line.split(","), i = f.findIndex(x => /^IN[EF][A-Z0-9]{9}$/.test(x)); // names can hold commas, so find the ISIN first
    if (i < 5 || +f[i - 2] !== 1 || /-RE\d*$/.test(t[2])) continue;               // whole single shares only; no rights entitlements
    const raw = f.slice(1, i - 3).join(","), k = kindOf(t[2], raw, f[i]);
    out.push({ s: t[1], c: t[2], n: k === "S" ? tidy(raw) : raw.trim(), k, m: k === "N" && METAL.test((t[2] + " " + raw).toUpperCase()), b: isBond(k, t[2] + " " + raw) });
  }
  return out;
}
export function search(list, q, tab) {
  q = q.trim().toLowerCase();
  let hit = list.filter(x => tab === "all" || (tab === "bond" && x.b) || (tab !== "bond") && (tab === "n500" ? x.i : tab === "metal" ? x.m : x.k !== "S"));
  if (!q) return hit;
  const score = x => { const c = x.c.toLowerCase(), n = x.n.toLowerCase(); return c === q ? 0 : c.startsWith(q) ? 1 : n.startsWith(q) ? 2 : n.includes(" " + q) ? 3 : c.includes(q) || n.includes(q) ? 4 : x.i?.toLowerCase().includes(q) ? 5 : 9; };
  return hit.map(x => [score(x), x]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0] || !b[1].i - !a[1].i || a[1].c.length - b[1].c.length).map(x => x[1]);
}
