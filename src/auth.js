// Sign-in, cookies and locking away the Fyers keys. Everything is tied to SETUP_CODE, which lives only in Cloudflare.
import { Problem } from "./engine.js";
const enc = new TextEncoder(), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
export function setupCode(env) {
  const c = (env.SETUP_CODE || "").trim();
  if (c.length < 12) throw new Problem("Add a secret called SETUP_CODE in Cloudflare first, with at least 12 characters.");
  return c;
}
async function mac(env, purpose, text) {
  const k = await crypto.subtle.importKey("raw", enc.encode(purpose + "|" + setupCode(env)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(text));
}
export function same(a, b) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
export const sameCode = async (env, given) => same(b64(await mac(env, "code", String(given || "").trim())), b64(await mac(env, "code", setupCode(env))));
export async function hashPw(env, pw, salt = b64(crypto.getRandomValues(new Uint8Array(16)))) {
  // short stretch, to stay inside the free plan's computing time, plus a secret kept outside the database
  const k = await crypto.subtle.importKey("raw", await mac(env, "password", pw), "PBKDF2", false, ["deriveBits"]);
  return { salt, hash: b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: un64(salt), iterations: 10000 }, k, 256)) };
}
export async function sign(env, purpose, text) { return text + "." + b64(await mac(env, purpose, text)); }
export async function verify(env, purpose, token) {
  const i = (token || "").lastIndexOf("."); if (i < 1) return null;
  const text = token.slice(0, i); return same(await sign(env, purpose, text), token) ? text : null;
}
const box = async env => crypto.subtle.importKey("raw", await mac(env, "keys", "v1"), "AES-GCM", false, ["encrypt", "decrypt"]);
export async function lock(env, text) { const iv = crypto.getRandomValues(new Uint8Array(12)); return b64(iv) + "." + b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await box(env), enc.encode(text))); }
export async function unlock(env, s) {
  try { const [iv, d] = s.split("."); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: un64(iv) }, await box(env), un64(d))); }
  catch { throw new Problem("Your Fyers keys need to be entered again."); }
}
