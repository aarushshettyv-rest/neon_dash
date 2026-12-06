"use strict";

const { verifyReplay } = require("./_lib/replay-simulator.js");
const { applyCors } = require("./_lib/cors.js");

const MAX_REQUEST_BYTES = 256 * 1024;
const LEVEL_COUNT = 5;

function respond(res, status, body) {
  return res.status(status).json(body);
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
    Object.keys(body).sort().join(",") !== "displayName,levelIndex,replay" ||
    !Number.isInteger(body.levelIndex) ||
    body.levelIndex < 0 ||
    body.levelIndex >= LEVEL_COUNT ||
    typeof body.displayName !== "string" ||
    Buffer.byteLength(JSON.stringify(body), "utf8") > MAX_REQUEST_BYTES
  ) {
    return respond(res, 400, { error: "invalid score submission" });
  }

  const authorization = req.headers && req.headers.authorization;
  const tokenMatch = typeof authorization === "string"
    ? /^Bearer ([\w.-]+)$/.exec(authorization)
    : null;
  if (!tokenMatch) return respond(res, 401, { error: "sign in to submit a score" });

  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    return respond(res, 503, { error: "score verification is not configured" });
  }

  let user;
  try {
    const authResponse = await fetch(`${projectUrl.replace(/\/+$/, "")}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${tokenMatch[1]}`,
      },
    });
    if (!authResponse.ok) return respond(res, 401, { error: "session is invalid or expired" });
    user = await authResponse.json();
  } catch (error) {
    console.error("[score-verifier] Supabase auth lookup failed:", error.message);
    return respond(res, 502, { error: "could not validate sign-in session" });
  }
  if (!user || typeof user.id !== "string") {
    return respond(res, 401, { error: "session is invalid or expired" });
  }

  let allowed;
  try {
    const limitResponse = await fetch(
      `${projectUrl.replace(/\/+$/, "")}/rest/v1/rpc/claim_score_verification`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ p_user_id: user.id }),
      }
    );
    if (!limitResponse.ok) {
      console.error("[score-verifier] Rate-limit RPC failed:", limitResponse.status);
      return respond(res, 503, { error: "score verification is temporarily unavailable" });
    }
    allowed = await limitResponse.json();
  } catch (error) {
    console.error("[score-verifier] Rate-limit check failed:", error.message);
    return respond(res, 503, { error: "score verification is temporarily unavailable" });
  }
  if (allowed !== true) return respond(res, 429, { error: "please wait before submitting another replay" });

  const result = verifyReplay(body.levelIndex, body.replay);
  if (!result || !result.valid || (!result.completed && !result.died)) {
    return respond(res, 422, { error: "replay could not be verified" });
  }

  const displayName = body.displayName.trim().slice(0, 18) || "Player";
  try {
    const scoreResponse = await fetch(
      `${projectUrl.replace(/\/+$/, "")}/rest/v1/rpc/submit_verified_score`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_user_id: user.id,
          p_level_key: String(body.levelIndex),
          p_best_percent: result.percent,
          p_coins: result.coins,
          p_completed: result.completed,
          p_display_name: displayName,
        }),
      }
    );
    if (!scoreResponse.ok) {
      console.error("[score-verifier] Score RPC rejected verified run:", scoreResponse.status);
      return respond(res, 502, { error: "verified score could not be saved" });
    }
    return respond(res, 200, {
      score: await scoreResponse.json(),
      result: {
        completed: result.completed,
        percent: result.percent,
        coins: result.coins,
        frames: result.frames,
      },
    });
  } catch (error) {
    console.error("[score-verifier] Score submission failed:", error.message);
    return respond(res, 502, { error: "verified score could not be saved" });
  }
};
