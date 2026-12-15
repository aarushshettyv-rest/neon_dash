"use strict";

// Minimal Web Push sender (RFC 8291 payload encryption + RFC 8292 VAPID).
// No external dependencies — uses node:crypto only.

const crypto = require("crypto");

function b64urlDecode(str) {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function b64urlEncode(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function hkdfExtract(salt, ikm) {
  return crypto.createHmac("sha256", salt).update(ikm).digest();
}

function hkdfExpand(prk, info, length) {
  const out = [];
  let t = Buffer.alloc(0);
  for (let i = 1; Buffer.concat(out).length < length; i++) {
    t = crypto.createHmac("sha256", prk).update(Buffer.concat([t, info, Buffer.from([i])])).digest();
    out.push(t);
  }
  return Buffer.concat(out).subarray(0, length);
}

function uncompressedPointToJwk(point) {
  // point: 65-byte uncompressed EC point (0x04 || X || Y)
  return {
    kty: "EC",
    crv: "P-256",
    x: b64urlEncode(point.subarray(1, 33)),
    y: b64urlEncode(point.subarray(33, 65)),
  };
}

function publicKeyFromUncompressed(point) {
  return crypto.createPublicKey({
    key: uncompressedPointToJwk(point),
    format: "jwk",
  });
}

function encryptPayload(subscription, payload) {
  const uaPub = b64urlDecode(subscription.keys.p256dh);
  const authSecret = b64urlDecode(subscription.keys.auth);

  const ephemeral = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
  const asPubJwk = ephemeral.publicKey.export({ format: "jwk" });
  const asPubPoint = Buffer.concat([
    Buffer.from([4]),
    b64urlDecode(asPubJwk.x),
    b64urlDecode(asPubJwk.y),
  ]);

  const ecdhSecret = crypto.diffieHellman({
    privateKey: ephemeral.privateKey,
    publicKey: publicKeyFromUncompressed(uaPub),
  });

  const keyInfo = Buffer.concat([
    Buffer.from("WebPush: info\0", "utf8"),
    uaPub,
    asPubPoint,
  ]);
  const prkKey = hkdfExtract(authSecret, ecdhSecret);
  const ikm = hkdfExpand(prkKey, keyInfo, 32);

  const salt = crypto.randomBytes(16);
  const prk = hkdfExtract(salt, ikm);
  const cek = hkdfExpand(prk, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16);
  const nonce = hkdfExpand(prk, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12);

  const data = Buffer.from(payload, "utf8");
  const padLen = (16 - ((data.length + 1) % 16)) % 16;
  const plaintext = Buffer.concat([
    data,
    Buffer.alloc(padLen),
    Buffer.from([0x02]),
  ]);

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096, 0);
  return Buffer.concat([
    salt,
    rs,
    Buffer.from([65]),
    asPubPoint,
    ciphertext,
  ]);
}

function vapidJwt(endpoint, subject, privateJwk) {
  const header = b64urlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const payload = b64urlEncode(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: subject,
      })
    )
  );
  const signingInput = `${header}.${payload}`;
  const key = crypto.createPrivateKey({ key: privateJwk, format: "jwk" });
  const sig = crypto.sign("sha256", Buffer.from(signingInput), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${b64urlEncode(sig)}`;
}

/**
 * Send a push notification to one subscription.
 * subscription: { endpoint, keys: { p256dh, auth } }
 * vapid: { publicKey (uncompressed point b64url), privateJwk (object), subject (mailto:) }
 * Returns { status } — status is the push service HTTP status.
 */
async function sendPush(subscription, payload, vapid) {
  const body = encryptPayload(subscription, payload);
  const jwt = vapidJwt(subscription.endpoint, vapid.subject, vapid.privateJwk);
  const res = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      TTL: "86400",
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`,
      Urgency: "normal",
    },
    body,
  });
  return { status: res.status };
}

module.exports = { sendPush, encryptPayload, vapidJwt };
