"use strict";

const ALLOWED_ORIGINS = new Set([
  "https://neon-dash-app.web.app",
  "https://neon-dash-app.firebaseapp.com",
  "https://neondash-beta.vercel.app",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);

function applyCors(req, res) {
  const origin = req.headers && req.headers.origin;
  if (origin && !ALLOWED_ORIGINS.has(origin)) return false;

  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Max-Age", "600");
    res.setHeader("Vary", "Origin");
  }

  if (req.method === "OPTIONS") {
    res.status(204).end();
    return true;
  }
  return true;
}

module.exports = { applyCors };
