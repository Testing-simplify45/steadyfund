import test from "node:test"; import assert from "node:assert/strict";
import { env, at, start } from "./helpers.js"; import w from "../src/worker.js"; import fs from "node:fs";
const U = "https://s.example.workers.dev";
const call = (e, p, body, h = {}) => w.fetch(new Request(U + p, body === undefined ? { headers: h } : { method: "POST", headers: { "X-Steadyfund": "1", ...h }, body: JSON.stringify(body) }), e);
const ck = r => r.headers.get("Set-Cookie").split(";")[0], OK = { code: "a-long-setup-code", name: "H", email: "h@x.com", password: "password-1" };
test("only the setup code can claim the app; sign-in, reset, lockout", async () => {
  at("2026-12-22T10:00"); const e = env(); assert.equal((await call(e, "/api/setup", { ...OK, code: "wrong" })).status, 400); const r = await call(e, "/api/setup", OK); assert.equal(r.status, 200); const c = { Cookie: ck(r) };
  assert.equal((await call(e, "/api/setup", OK)).status, 400); assert.equal((await call(e, "/api/state")).status, 401); assert.equal((await call(e, "/api/state", undefined, c)).status, 200);
  assert.equal((await call(e, "/api/state", undefined, { Cookie: c.Cookie.slice(0, -3) + "abc" })).status, 401);
  assert.equal((await call(e, "/api/fund", {}, { ...c, Origin: "https://evil.com" })).status, 403);
  assert.equal((await call(e, "/api/login", OK)).status, 200); assert.equal((await call(e, "/api/reset", { ...OK, password: "password-2" })).status, 200); assert.equal((await call(e, "/api/state", undefined, c)).status, 401);
  for (let i = 0; i < 9; i++) await call(e, "/api/login", OK); assert.match((await (await call(e, "/api/login", { ...OK, password: "password-2" })).json()).error, /Too many/);
});
test("keys are locked in the database and never sent back", async () => {
  at("2026-12-22T10:00"); const e = env(), c = { Cookie: ck(await call(e, "/api/setup", OK)) }; await call(e, "/api/fyers/keys", { app_id: "ABCD", secret: "TOPSECRET" }, c);
  assert(!JSON.stringify(e.DB.raw.prepare("SELECT * FROM kv").all()).includes("TOPSECRET")); assert(!(await (await call(e, "/api/state", undefined, c)).text()).includes("TOPSECRET"));
  const j = await (await call(e, "/api/fyers/connect", {}, c)).json(), u = new URL(j.url); assert.equal(u.searchParams.get("redirect_uri"), U + "/fyers/callback");
  assert.match((await call(e, "/fyers/callback?auth_code=x&state=1.bad", undefined, c)).headers.get("Location"), /failed/);
});
test("no setup code set in Cloudflare: nobody can claim it", async () => { const e = { ...env(), SETUP_CODE: "" }; assert.match((await (await call(e, "/api/setup", OK)).json()).error, /SETUP_CODE/); });
test("the app has no address that could place an order", () => { for (const f of fs.readdirSync("src")) assert(!/orders\/|multi-order|\/positions|\/funds/.test(fs.readFileSync("src/" + f, "utf8")), f); });
