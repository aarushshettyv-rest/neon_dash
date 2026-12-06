"use strict";

const assert = require("node:assert/strict");
require("./replay-format.js");
const format = globalThis.NDReplayFormat;
const { verifyReplay } = require("./api/_lib/replay-simulator.js");
const verifyScoreHandler = require("./api/verify-score.js");

function emptyInputReplay(frames) {
  const recorder = format.createRecorder(false);
  for (let i = 0; i < frames; i++) format.recordFrame(recorder, 0);
  return format.finish(recorder);
}

const padded = verifyReplay(0, emptyInputReplay(500));
assert.equal(padded.valid, false);
assert.equal(padded.died, true);
assert.ok(padded.frames > 0 && padded.frames < 500);

const exactReplay = emptyInputReplay(padded.frames);
const first = verifyReplay(0, exactReplay);
const second = verifyReplay(0, exactReplay);
assert.equal(first.valid, true);
assert.deepEqual(first, second);
assert.equal(first.completed, false);
assert.equal(first.died, true);
assert.equal(Number.isInteger(first.percent), true);

assert.equal(verifyReplay(99, exactReplay), null);
assert.equal(verifyReplay(0, { ...exactReplay, frames: exactReplay.frames + 1 }), null);

function responseStub() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    ended: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    json(body) {
      this.body = body;
      return this;
    },
    end() {
      this.ended = true;
      return this;
    },
  };
}

async function checkApiGuards() {
  const preflightResponse = responseStub();
  await verifyScoreHandler({
    method: "OPTIONS",
    headers: { origin: "https://neon-dash-app.web.app" },
  }, preflightResponse);
  assert.equal(preflightResponse.statusCode, 204);
  assert.equal(preflightResponse.ended, true);
  assert.equal(preflightResponse.headers["Access-Control-Allow-Origin"], "https://neon-dash-app.web.app");

  const blockedOriginResponse = responseStub();
  await verifyScoreHandler({
    method: "POST",
    headers: { origin: "https://untrusted.example" },
  }, blockedOriginResponse);
  assert.equal(blockedOriginResponse.statusCode, 403);

  const methodResponse = responseStub();
  await verifyScoreHandler({ method: "GET" }, methodResponse);
  assert.equal(methodResponse.statusCode, 405);

  const bodyResponse = responseStub();
  await verifyScoreHandler({ method: "POST", body: { levelIndex: 0 } }, bodyResponse);
  assert.equal(bodyResponse.statusCode, 400);

  const authResponse = responseStub();
  await verifyScoreHandler({
    method: "POST",
    body: { levelIndex: 0, replay: exactReplay, displayName: "Tester" },
    headers: {},
  }, authResponse);
  assert.equal(authResponse.statusCode, 401);

  const originalFetch = global.fetch;
  const envKeys = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
  const originalEnv = envKeys.map((key) => process.env[key]);
  const requests = [];
  process.env.SUPABASE_URL = "https://supabase.example";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-test-key";
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith("/auth/v1/user")) {
      return { ok: true, json: async () => ({ id: "00000000-0000-0000-0000-000000000001" }) };
    }
    if (url.endsWith("/rpc/claim_score_verification")) {
      return { ok: true, json: async () => true };
    }
    return {
      ok: true,
      json: async () => ({ user_id: "00000000-0000-0000-0000-000000000001" }),
    };
  };
  try {
    const verifiedResponse = responseStub();
    await verifyScoreHandler({
      method: "POST",
      body: { levelIndex: 0, replay: exactReplay, displayName: "Tester" },
      headers: { authorization: "Bearer valid.jwt.token" },
    }, verifiedResponse);
    assert.equal(verifiedResponse.statusCode, 200);
    assert.equal(verifiedResponse.body.result.percent, first.percent);
    assert.equal(verifiedResponse.body.result.coins, first.coins);
    assert.equal(requests.length, 3);
    assert.equal(requests[0].options.headers.apikey, "public-test-key");
    assert.equal(requests[1].options.headers.apikey, "server-test-key");
    assert.equal(requests[2].options.headers.apikey, "server-test-key");
    const savedScore = JSON.parse(requests[2].options.body);
    assert.equal(savedScore.p_best_percent, first.percent);
    assert.equal(savedScore.p_coins, first.coins);
    assert.equal(savedScore.p_completed, first.completed);
    assert.equal(savedScore.p_user_id, "00000000-0000-0000-0000-000000000001");
  } finally {
    global.fetch = originalFetch;
    envKeys.forEach((key, index) => {
      if (originalEnv[index] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[index];
    });
  }
  console.log("Replay verifier tests passed");
}

checkApiGuards().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
