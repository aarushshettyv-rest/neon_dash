"use strict";

const { applyCors } = require("./_lib/cors.js");

const MAX_REQUEST_BYTES = 16 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INVALID_CREDENTIALS = { error: "Account UUID or password is incorrect" };

function respond(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function attemptPasswordSignIn(baseUrl, anonKey, email, password, captchaToken) {
  return fetch(`${baseUrl}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: {
      apikey: anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email,
      password,
      captcha_token: captchaToken,
    }),
  });
}

async function respondToPasswordSignInFailure(res, response) {
  const payload = await response.json();
  const errorCode =
    payload && typeof payload.error_code === "string" ? payload.error_code : "";
  const errorMessage =
    payload && typeof payload.msg === "string"
      ? payload.msg
      : payload && typeof payload.message === "string"
        ? payload.message
        : "";
  console.warn(
    "[uuid-login] Supabase password sign-in rejected:",
    response.status,
    errorCode || "unknown"
  );
  if (errorCode === "captcha_failed" || /captcha/i.test(errorMessage)) {
    return respond(res, 400, { error: "hCaptcha verification failed; complete a new challenge" });
  }
  if (/invalid api key/i.test(errorMessage)) {
    return respond(res, 503, { error: "UUID sign-in server has an invalid Supabase API key" });
  }
  return respond(res, 401, INVALID_CREDENTIALS);
}

module.exports = async function handler(req, res) {
  if (!applyCors(req, res)) {
    return respond(res, 403, { error: "origin not allowed" });
  }
  if (req.method === "OPTIONS") return;
  if (req.method !== "POST") {
    return respond(res, 405, { error: "method not allowed" });
  }

  const body = req.body;
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).sort().join(",") !== "captchaToken,password,userId" ||
    typeof body.userId !== "string" ||
    !UUID_PATTERN.test(body.userId) ||
    typeof body.password !== "string" ||
    body.password.length < 1 ||
    body.password.length > 128 ||
    typeof body.captchaToken !== "string" ||
    body.captchaToken.length < 1 ||
    body.captchaToken.length > 8192 ||
    Buffer.byteLength(JSON.stringify(body), "utf8") > MAX_REQUEST_BYTES
  ) {
    return respond(res, 400, { error: "invalid UUID sign-in request" });
  }

  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    return respond(res, 503, { error: "UUID sign-in is not configured" });
  }
  const baseUrl = projectUrl.replace(/\/+$/, "");
  const userId = body.userId.toLowerCase();

  let user;
  try {
    const userResponse = await fetch(
      `${baseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (userResponse.status === 404) {
      user = null;
    } else if (!userResponse.ok) {
      console.error("[uuid-login] Supabase user lookup failed:", userResponse.status);
      return respond(res, 503, { error: "UUID sign-in is temporarily unavailable" });
    } else {
      const payload = await userResponse.json();
      user = payload && payload.user ? payload.user : payload;
    }
  } catch (error) {
    console.error("[uuid-login] Supabase user lookup failed:", error.message);
    return respond(res, 502, { error: "UUID sign-in is temporarily unavailable" });
  }
  if (!user || user.id !== userId || typeof user.email !== "string" || !user.email) {
    console.warn("[uuid-login] UUID lookup did not match a Supabase user");
    try {
      const authResponse = await attemptPasswordSignIn(
        baseUrl,
        anonKey,
        "uuid-login-invalid@invalid.example",
        body.password,
        body.captchaToken
      );
      if (authResponse.status === 429) {
        return respond(res, 429, { error: "Too many sign-in attempts; try again later" });
      }
      if (authResponse.status >= 500) {
        console.error("[uuid-login] Supabase password sign-in failed:", authResponse.status);
        return respond(res, 503, { error: "UUID sign-in is temporarily unavailable" });
      }
      if (!authResponse.ok) return await respondToPasswordSignInFailure(res, authResponse);
    } catch (error) {
      console.error("[uuid-login] Supabase password sign-in failed:", error.message);
      return respond(res, 502, { error: "UUID sign-in is temporarily unavailable" });
    }
    return respond(res, 401, INVALID_CREDENTIALS);
  }

  try {
    const authResponse = await attemptPasswordSignIn(
      baseUrl,
      anonKey,
      user.email,
      body.password,
      body.captchaToken
    );
    if (authResponse.status === 429) {
      return respond(res, 429, { error: "Too many sign-in attempts; try again later" });
    }
    if (authResponse.status >= 500) {
      console.error("[uuid-login] Supabase password sign-in failed:", authResponse.status);
      return respond(res, 503, { error: "UUID sign-in is temporarily unavailable" });
    }
    if (!authResponse.ok) return await respondToPasswordSignInFailure(res, authResponse);

    const session = await authResponse.json();
    if (
      !session ||
      typeof session.access_token !== "string" ||
      typeof session.refresh_token !== "string"
    ) {
      console.error("[uuid-login] Supabase returned an incomplete session");
      return respond(res, 502, { error: "UUID sign-in is temporarily unavailable" });
    }
    return respond(res, 200, {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
  } catch (error) {
    console.error("[uuid-login] Supabase password sign-in failed:", error.message);
    return respond(res, 502, { error: "UUID sign-in is temporarily unavailable" });
  }
};
