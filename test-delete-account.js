"use strict";

const assert = require("node:assert/strict");
const handler = require("./api/delete-account.js");
const userId = "00000000-0000-0000-0000-000000000001";

function tokenWithClaims(claims) {
  const payload = Buffer.from(JSON.stringify(claims)).toString("base64url");
  return `header.${payload}.signature`;
}

function responseStub() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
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

async function run() {
  const origin = "https://neon-dash-app.web.app";
  const preflight = responseStub();
  await handler({ method: "OPTIONS", headers: { origin } }, preflight);
  assert.equal(preflight.statusCode, 204);
  assert.equal(preflight.headers["Access-Control-Allow-Origin"], origin);

  const blockedOrigin = responseStub();
  await handler({ method: "POST", headers: { origin: "https://untrusted.example" } }, blockedOrigin);
  assert.equal(blockedOrigin.statusCode, 403);

  const wrongMethod = responseStub();
  await handler({ method: "GET" }, wrongMethod);
  assert.equal(wrongMethod.statusCode, 405);

  const badConfirmation = responseStub();
  await handler({
    method: "POST",
    body: { confirmation: "DELETE", user_id: "attacker-selected-id" },
    headers: {},
  }, badConfirmation);
  assert.equal(badConfirmation.statusCode, 400);

  const unauthenticated = responseStub();
  await handler({
    method: "POST",
    body: { confirmation: "DELETE" },
    headers: {},
  }, unauthenticated);
  assert.equal(unauthenticated.statusCode, 401);

  const envKeys = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
  const originalEnv = envKeys.map((key) => process.env[key]);
  const originalFetch = global.fetch;
  const requests = [];
  const token = tokenWithClaims({
    sub: userId,
    amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) }],
  });
  process.env.SUPABASE_URL = "https://supabase.example";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-test-key";
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.endsWith("/auth/v1/user")) {
      return { ok: true, json: async () => ({ id: userId }) };
    }
    return { ok: true };
  };
  try {
    const staleAuth = responseStub();
    await handler({
      method: "POST",
      body: { confirmation: "DELETE" },
      headers: {
        origin,
        authorization: `Bearer ${tokenWithClaims({
          sub: userId,
          amr: [{ method: "password", timestamp: Math.floor(Date.now() / 1000) - 601 }],
        })}`,
      },
    }, staleAuth);
    assert.equal(staleAuth.statusCode, 403);
    assert.equal(requests.length, 1);
    requests.length = 0;

    const success = responseStub();
    await handler({
      method: "POST",
      body: { confirmation: "DELETE" },
      headers: { origin, authorization: `Bearer ${token}` },
    }, success);
    assert.equal(success.statusCode, 200);
    assert.equal(success.body.deleted, true);
    assert.equal(success.headers["Cache-Control"], "no-store");
    assert.equal(requests.length, 2);
    assert.equal(requests[0].options.headers.apikey, "public-test-key");
    assert.equal(requests[0].options.headers.Authorization, `Bearer ${token}`);
    assert.equal(
      requests[1].url,
      `https://supabase.example/auth/v1/admin/users/${userId}`
    );
    assert.equal(requests[1].options.method, "DELETE");
    assert.equal(requests[1].options.headers.apikey, "server-test-key");
    assert.equal(requests[1].options.headers.Authorization, "Bearer server-test-key");
  } finally {
    global.fetch = originalFetch;
    envKeys.forEach((key, index) => {
      if (originalEnv[index] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[index];
    });
  }
  console.log("Account deletion endpoint tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
