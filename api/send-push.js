"use strict";

const crypto = require("crypto");
const { sendPush } = require("./_lib/webpush");

const SUPABASE_URL = "https://kgomwihtlksvezvanyud.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_EClXt1ra-JjJpNROVwuCvQ_aQO1NkpJ";
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE_JWK = process.env.VAPID_PRIVATE_JWK;
const VAPID_SUBJECT = "mailto:support@neon-dash.app";

function getBearerToken(req) {
  const auth = req.headers.authorization || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

async function getSupabaseUser(token) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) return null;
  const data = await res.json();
  return data && data.id ? data : null;
}

async function claimPushRateLimit(userId) {
  if (!SUPABASE_SERVICE_ROLE_KEY) return false;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/claim_score_verification`, {
    method: "POST",
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_user: userId, p_now: new Date().toISOString() }),
  });
  if (!res.ok) return false;
  const rows = await res.json().catch(() => []);
  return Boolean(rows && rows[0] && rows[0].claim_score_verification);
}

async function deleteSubscription(endpoint) {
  if (!SUPABASE_SERVICE_ROLE_KEY) return;
  await fetch(
    `${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(endpoint)}`,
    {
      method: "DELETE",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
    }
  ).catch(() => {});
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Allow", "POST");
    res.end("Method not allowed");
    return;
  }

  try {
    const token = getBearerToken(req);
    if (!token) {
      res.statusCode = 401;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Authentication required" }));
      return;
    }

    const user = await getSupabaseUser(token);
    if (!user) {
      res.statusCode = 401;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Invalid session" }));
      return;
    }

    if (!SUPABASE_SERVICE_ROLE_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_JWK) {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Push notifications are not configured" }));
      return;
    }

    const allowed = await claimPushRateLimit(user.id);
    if (!allowed) {
      res.statusCode = 429;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Too many requests" }));
      return;
    }

    const body = req.body || {};
    const userIds = Array.isArray(body.userIds) ? body.userIds.slice(0, 20) : [];
    const title = String(body.title || "Neon Dash").slice(0, 80);
    const text = String(body.body || "").slice(0, 200);
    const url = String(body.url || "/").slice(0, 300);

    if (!userIds.length) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "userIds required" }));
      return;
    }

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = userIds.filter((id) => uuidRe.test(id));
    if (!ids.length) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "No valid userIds" }));
      return;
    }

    const subRes = await fetch(
      `${SUPABASE_URL}/rest/v1/push_subscriptions?user_id=in.(${ids.map(encodeURIComponent).join(",")})&select=endpoint,keys`,
      {
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        },
      }
    );
    if (!subRes.ok) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Subscription lookup failed" }));
      return;
    }
    const subscriptions = await subRes.json();
    if (!Array.isArray(subscriptions) || !subscriptions.length) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ sent: 0 }));
      return;
    }

    let privateJwk;
    try {
      privateJwk = JSON.parse(VAPID_PRIVATE_JWK);
    } catch (e) {
      res.statusCode = 503;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Invalid VAPID configuration" }));
      return;
    }

    const payload = JSON.stringify({ title, body: text, url, tag: `nd-${Date.now()}` });
    let sent = 0;
    let removed = 0;
    await Promise.all(
      subscriptions.map(async (sub) => {
        try {
          const { status } = await sendPush(sub, payload, {
            publicKey: VAPID_PUBLIC_KEY,
            privateJwk,
            subject: VAPID_SUBJECT,
          });
          if (status === 404 || status === 410) {
            await deleteSubscription(sub.endpoint);
            removed++;
          } else if (status >= 200 && status < 300) {
            sent++;
          }
        } catch (e) {
          // Individual push failures shouldn't fail the batch.
        }
      })
    );

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ sent, removed }));
  } catch (error) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: error.message || "Internal server error" }));
  }
};
