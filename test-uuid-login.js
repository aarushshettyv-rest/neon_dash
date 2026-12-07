"use strict";

const assert = require("node:assert/strict");
const handler = require("./api/uuid-login.js");

function responseStub() {
  return {
    statusCode: 0,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
    },
    end() {},
  };
}

async function run() {
  const allowedOrigin = "https://neon-dash-app.web.app";
  const uuid = "00000000-0000-0000-0000-000000000001";

  const invalid = responseStub();
  await handler({
    method: "POST",
    headers: { origin: allowedOrigin },
    body: { userId: "not-a-uuid", password: "pass", captchaToken: "captcha" },
  }, invalid);
  assert.equal(invalid.statusCode, 400);

  const blocked = responseStub();
  await handler({
    method: "POST",
    headers: { origin: "https://untrusted.example" },
    body: { userId: uuid, password: "pass", captchaToken: "captcha" },
  }, blocked);
  assert.equal(blocked.statusCode, 403);

  const originalFetch = global.fetch;
  const envKeys = ["SUPABASE_URL", "SUPABASE_ANON_KEY", "SUPABASE_SERVICE_ROLE_KEY"];
  const originalEnv = envKeys.map((key) => process.env[key]);
  const requests = [];
  process.env.SUPABASE_URL = "https://supabase.example/";
  process.env.SUPABASE_ANON_KEY = "public-test-key";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "server-test-key";
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    if (url.includes("/admin/users/")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({ user: { id: uuid, email: "private@example.test" } }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ access_token: "access", refresh_token: "refresh" }),
    };
  };

  try {
    const success = responseStub();
    await handler({
      method: "POST",
      headers: { origin: allowedOrigin },
      body: { userId: uuid.toUpperCase(), password: "private-password", captchaToken: "captcha" },
    }, success);
    assert.equal(success.statusCode, 200);
    assert.deepEqual(success.body, { access_token: "access", refresh_token: "refresh" });
    assert.equal(success.headers["Cache-Control"], "no-store");
    assert.equal(requests.length, 2);
    assert.equal(
      requests[0].url,
      `https://supabase.example/auth/v1/admin/users/${uuid}`
    );
    assert.equal(requests[0].options.headers.apikey, "server-test-key");
    assert.equal(requests[1].options.headers.apikey, "public-test-key");
    assert.deepEqual(JSON.parse(requests[1].options.body), {
      email: "private@example.test",
      password: "private-password",
      captcha_token: "captcha",
    });

    requests.length = 0;
    global.fetch = async (url, options) => {
      requests.push({ url, options });
      if (url.includes("/admin/users/")) {
        return { ok: false, status: 404, json: async () => ({}) };
      }
      return { ok: false, status: 400, json: async () => ({}) };
    };
    const unknownUser = responseStub();
    await handler({
      method: "POST",
      headers: { origin: allowedOrigin },
      body: {
        userId: "00000000-0000-0000-0000-000000000002",
        password: "private-password",
        captchaToken: "captcha",
      },
    }, unknownUser);
    assert.equal(unknownUser.statusCode, 401);
    assert.deepEqual(unknownUser.body, {
      error: "Account UUID or password is incorrect",
    });
    assert.equal(requests.length, 2);
    assert.equal(
      JSON.parse(requests[1].options.body).email,
      "uuid-login-invalid@invalid.example"
    );
  } finally {
    global.fetch = originalFetch;
    envKeys.forEach((key, index) => {
      if (originalEnv[index] === undefined) delete process.env[key];
      else process.env[key] = originalEnv[index];
    });
  }
  console.log("UUID login tests passed");
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
