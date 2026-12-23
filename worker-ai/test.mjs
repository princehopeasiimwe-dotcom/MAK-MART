import worker, { cleanMessages, buildSystemPrompt, extractReply } from "./src/index.js";
import assert from "node:assert/strict";

const env = {
  SUPABASE_URL: "http://sb", SUPABASE_ANON_KEY: "anon", ALLOWED_ORIGINS: "https://site.test",
  AI_MODEL: "m", AI: { calls: [], async run(model, input) { this.calls.push({ model, input }); return { response: " Hello there ", usage: { prompt_tokens: 10, completion_tokens: 5 } }; } },
};
let spend = { allowed: true, id: 7, remaining: 3, limit: 5 };
const seen = [];
globalThis.fetch = async (url, init) => {
  seen.push(String(url) + " " + (init?.body || ""));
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

// ---- per-plan model, fallback, refund ----
spend = { allowed: true, id: 9, remaining: 2, limit: 5, model: "@cf/meta/llama-3.3-70b-instruct-fp8-fast" };
env.AI.calls.length = 0; seen.length = 0;
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.equal(r.status, 200);
assert.equal(env.AI.calls[0].model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
assert.ok(seen.some((x) => x.includes("ai_record_usage") && x.includes('"p_id":9')));
assert.ok(!seen.some((x) => x.includes("ai_refund_help")));
console.log("ok plan model used, usage marked done, no refund");

// plan model retired -> falls back to the Worker default, still answers
const realRun = env.AI.run.bind(env.AI);
env.AI.run = async (model, input) => { if (model.includes("70b")) throw new Error("5028: deprecated"); return realRun(model, input); };
env.AI.calls.length = 0;
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.equal(r.status, 200);
assert.equal(env.AI.calls[0].model, "m");
console.log("ok falls back when the plan model fails");

// everything fails -> request refunded, friendly error
env.AI.run = async () => { throw new Error("boom"); };
seen.length = 0;
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
j = await r.json();
assert.equal(r.status, 502);
assert.ok(seen.some((x) => x.includes("ai_refund_help") && x.includes('"p_id":9')));
assert.ok(!j.error.includes("boom"));
console.log("ok failure refunds the question and hides internals");

// a malformed model name from the database is ignored
env.AI.run = realRun; spend = { allowed: true, id: 3, remaining: 1, limit: 5, model: "../../evil" };
env.AI.calls.length = 0;
await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.equal(env.AI.calls[0].model, "m");
console.log("ok bad model name ignored");

// ---- both answer formats ----
assert.equal(extractReply({ response: " a " }), "a");
assert.equal(extractReply({ choices: [{ message: { content: " b " } }] }), "b");
assert.equal(extractReply({ choices: [{ message: { content: [{ type: "text", text: "c" }] } }] }), "c");
assert.equal(extractReply({ response: null, choices: [] }), "");
assert.equal(extractReply(null), "");
env.AI.run = async () => ({ choices: [{ message: { content: "Gemma says hi" } }], usage: { prompt_tokens: 3, completion_tokens: 2 } });
spend = { allowed: true, id: 4, remaining: 1, limit: 5 };
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.equal((await r.json()).reply, "Gemma says hi");
console.log("ok OpenAI-style answers are read");

// ---- thinking model: first try runs out of room, retry succeeds ----
let rounds = [];
env.AI.run = async (model, input) => { rounds.push(input.max_tokens); return rounds.length === 1
  ? { choices: [{ message: { content: null }, finish_reason: "length" }] }
  : { choices: [{ message: { content: "Finally an answer" }, finish_reason: "stop" }] }; };
spend = { allowed: true, id: 5, remaining: 1, limit: 5 };
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.equal((await r.json()).reply, "Finally an answer");
assert.deepEqual(rounds, [200, 600]);
console.log("ok retries with more room when a thinking model runs out");

// ---- debug switch shows the reason only when enabled ----
env.AI.run = async () => { throw new Error("5028: secret reason"); };
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.ok(!(await r.json()).error.includes("secret reason"));
env.DEBUG_ERRORS = "true";
r = await worker.fetch(req({ messages: [{ role: "user", content: "hi" }] }), env);
assert.ok((await r.json()).error.includes("secret reason"));
delete env.DEBUG_ERRORS;
console.log("ok debug reason only when switched on");
