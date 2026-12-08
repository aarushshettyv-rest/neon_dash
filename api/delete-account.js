"use strict";

const { applyCors } = require("./_lib/cors.js");
const MAX_AUTH_AGE_SECONDS = 10 * 60;

function respond(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}

function getTokenClaims(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

module.exports = async function handler(req, res) {
  if (!applyCors(req, res)) {
    return respond(res, 403, { error: "origin not allowed" });
  }
  if (req.method === "OPTIONS") return;
  if (req.method !== "POST") {
    return respond(res, 405, { error: "method not allowed" });
  }
  if (
    !req.body ||
    typeof req.body !== "object" ||
    Array.isArray(req.body) ||
    Object.keys(req.body).length !== 1 ||
    req.body.confirmation !== "DELETE"
  ) {
    return respond(res, 400, { error: "explicit deletion confirmation required" });
  }

  const authorization = req.headers && req.headers.authorization;
  const tokenMatch = typeof authorization === "string"
    ? /^Bearer ([\w.-]+)$/.exec(authorization)
    : null;
  if (!tokenMatch) return respond(res, 401, { error: "sign in to delete your account" });

  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!projectUrl || !anonKey || !serviceRoleKey) {
    return respond(res, 503, { error: "account deletion is not configured" });
  }

  const baseUrl = projectUrl.replace(/\/+$/, "");
  let user;
  try {
    const authResponse = await fetch(`${baseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${tokenMatch[1]}`,
      },
    });
    if (!authResponse.ok) return respond(res, 401, { error: "session is invalid or expired" });
    user = await authResponse.json();
  } catch (error) {
    console.error("[delete-account] Supabase auth lookup failed:", error.message);
    return respond(res, 502, { error: "could not validate sign-in session" });
  }
  if (!user || typeof user.id !== "string") {
    return respond(res, 401, { error: "session is invalid or expired" });
  }
  const claims = getTokenClaims(tokenMatch[1]);
  const now = Math.floor(Date.now() / 1000);
  const recentAuthTime = claims && claims.sub === user.id && Array.isArray(claims.amr)
    ? claims.amr.reduce((latest, method) =>
        method && Number.isFinite(method.timestamp)
          ? Math.max(latest, method.timestamp)
          : latest, 0)
    : 0;
  if (
    !recentAuthTime ||
    recentAuthTime > now + 60 ||
    now - recentAuthTime > MAX_AUTH_AGE_SECONDS
  ) {
    return respond(res, 403, { error: "sign in again before deleting your account" });
  }

  try {
    const deleteResponse = await fetch(
      `${baseUrl}/auth/v1/admin/users/${encodeURIComponent(user.id)}`,
      {
        method: "DELETE",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      }
    );
    if (!deleteResponse.ok) {
      console.error("[delete-account] Supabase account deletion failed:", deleteResponse.status);
      return respond(res, 502, { error: "account deletion could not be completed" });
    }
    return respond(res, 200, { deleted: true });
  } catch (error) {
    console.error("[delete-account] Supabase account deletion request failed:", error.message);
    return respond(res, 502, { error: "account deletion could not be completed" });
  }
};
