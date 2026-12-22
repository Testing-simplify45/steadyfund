import test from "node:test"; import assert from "node:assert/strict"; import fs from "node:fs";
import { parseMaster, search, kindOf } from "../public/symbols.js"; import { charges } from "../src/engine.js";
const row = (name, type, lot, isin, t) => `10100000001,${name},${type},${lot},0.05,${isin},0915-1530|1815-1915:,2026-12-22,,${t},10,10,1,X,1,0,XX,,,0,0`;
const file = [row("STATE BANK OF INDIA", 0, 1, "INE062A01020", "NSE:SBIN-EQ"), row("BAJAJ, SONS & CO LTD", 0, 1, "INE000A01011", "NSE:BSC-BE"), row("NIP IND ETF GOLD BEES", 9, 1, "INF204KB17I5", "NSE:GOLDBEES-EQ"), row("NIP IND ETF SILVER BEES", 9, 1, "INF204KC1402", "NSE:SILVERBEES-EQ"),
  row("NIP IND ETF NIFTY BEES", 9, 1, "INF204KB14I2", "NSE:NIFTYBEES-EQ"), row("SOME SME LTD", 0, 1600, "INE0SME01011", "NSE:SOMESME-SM"), row("BIG LOT", 0, 50, "INE0BIG01011", "NSE:BIGLOT-EQ"), row("OLD RIGHTS", 0, 1, "INE0RIG20011", "NSE:OLD-RE-EQ"), row("NIFTY 50", 10, 1, "", "NSE:NIFTY50-INDEX")].join("\n");
test("Fyers' list: shares and ETFs in, odd items out", () => {
  const l = parseMaster(file); assert.deepEqual(l.map(x => [x.c, x.k, x.m]), [["SBIN", "S", false], ["BSC", "S", false], ["GOLDBEES", "N", true], ["SILVERBEES", "N", true], ["NIFTYBEES", "E", false]]);
  assert.equal(l[1].n, "Bajaj, Sons & CO"); assert.equal(search(l, "gold", "all")[0].c, "GOLDBEES"); assert.equal(search(l, "", "metal").length, 2); assert.equal(search(l, "", "etf").length, 3);
  assert.equal(kindOf("GOLDIAM", "GOLDIAM INTERNATIONAL", "INE025B01025"), "S");
});
test("charges: share, share ETF, gold ETF", () => {
  assert.equal(charges("BUY", 75000), 112.66); const g = charges("BUY", 75000, true, "N"); assert(g > 37 && g < 38); assert.equal(charges("BUY", 75000, true, "E"), g);
  assert(Math.abs(charges("SELL", 1e6, false) - charges("SELL", 1e6, false, "N") - 1000) < 0.02 && Math.abs(charges("SELL", 1e6, false, "E") - charges("SELL", 1e6, false, "N") - 10) < 0.02);
});
test("built-in list covers the wider market and metals", () => { const l = JSON.parse(fs.readFileSync("public/stocks.json")); assert(l.length > 2300); for (const s of ["NSE:GOLDBEES-EQ", "NSE:SILVERBEES-EQ", "NSE:RELIANCE-EQ"]) assert(l.some(x => x[0] === s), s); });
