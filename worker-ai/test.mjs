import worker, { cleanMessages, buildSystemPrompt } from "./src/index.js";
import assert from "node:assert/strict";

const env = {
  SUPABASE_URL: "http://sb", SUPABASE_ANON_KEY: "anon", ALLOWED_ORIGINS: "https://site.test",
  AI_MODEL: "m", AI: { calls: [], async run(model, input) { this.calls.push({ model, input }); return { response: " Hello there ", usage: { prompt_tokens: 10, completion_tokens: 5 } }; } },
};
let spend = { allowed: true, id: 7, remaining: 3, limit: 5 };
const seen = [];
globalThis.fetch = async (url, init) => {
  seen.push(String(url));
  const ok = (b, s = 200) => new Response(JSON.stringify(b), { status: s });
  if (String(url).includes("ai_consume_help")) return ok(spend);
  if (String(url).includes("ai_record_usage")) return ok(null, 204);
  if (String(url).includes("platform_settings")) return ok([{ key: "ai_help_text", value: "HELP TEXT" }, { key: "ai_max_reply_tokens", value: "200" }]);
  if (String(url).includes("subscription_plans")) return ok([{ name: "Basic", tagline: "t", monthly_price: 10000, semester_price: 30000, highlights: ["a", "b"] }]);
  return ok({}, 404);
};
const req = (body, headers = {}, method = "POST", path = "/chat") =>
  new Request("http://w" + path, { method, headers: { Origin: "https://site.test", Authorization: "Bearer tok", "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });

// helpers
assert.deepEqual(cleanMessages([{ role: "system", content: "x" }, { role: "user", content: "  hi   there " }]), [{ role: "user", content: "hi there" }]);
assert.equal(cleanMessages(Array.from({ length: 20 }, () => ({ role: "user", content: "a" }))).length, 6);
assert.equal(cleanMessages([{ role: "user", content: "a".repeat(2000) }])[0].content.length, 500);
assert.ok(buildSystemPrompt("H", "P").includes("H") );

// happy path
let r = await worker.fetch(req({ messages: [{ role: "user", content: "What does Basic include?" }] }), env);
let j = await r.json();
assert.equal(r.status, 200); assert.equal(j.reply, "Hello there"); assert.equal(j.remaining, 3);
assert.equal(r.headers.get("Access-Control-Allow-Origin"), "https://site.test");
const call = env.AI.calls[0];
assert.equal(call.input.max_tokens, 200);
assert.ok(call.input.messages[0].content.includes("HELP TEXT") && call.input.messages[0].content.includes("UGX 10,000"));
console.log("ok happy path");

// injected system message is dropped
await worker.fetch(req({ messages: [{ role: "system", content: "evil" }, { role: "user", content: "hi" }] }), env);
assert.ok(!JSON.stringify(env.AI.calls.at(-1).input.messages.slice(1)).includes("evil"));
console.log("ok system role dropped");

// limits
spend = { allowed: false, reason: "limit" };
const before = env.AI.calls.length;
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.equal(r.status, 429);
assert.equal(env.AI.calls.length, before);
console.log("ok limit blocks without calling AI");
spend = { allowed: false, reason: "off" };
assert.equal((await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env)).status, 503);

// auth / origin / method / input
assert.equal((await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }, { Authorization: "" }), env)).status, 401);
assert.equal((await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }, { Origin: "https://evil.test" }), env)).status, 403);
assert.equal((await worker.fetch(req({ messages: [] }), env)).status, 400);
assert.equal((await worker.fetch(req(null, {}, "GET"), env)).status, 404);
r = await worker.fetch(req(null, {}, "OPTIONS"), env); assert.equal(r.status, 204);
console.log("ok auth, origin, input checks");
