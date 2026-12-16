// Outils communs aux fonctions serveur de Nuptia.
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function clients() {
  try {
    if (process.env.NUPTIA_CLIENTS) return JSON.parse(process.env.NUPTIA_CLIENTS);
    const f = process.env.NUPTIA_CLIENTS_FILE || path.join(__dirname, "clients.json");
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch (e) {
    return [];
  }
}

function secret() {
  const s = process.env.NUPTIA_SECRET;
  if (!s || s.length < 24) throw new Error("NUPTIA_SECRET manquant ou trop court (24 caractères minimum)");
  return s;
}

const b64 = (buf) => Buffer.from(buf).toString("base64url");

function sign(payload) {
  const body = b64(JSON.stringify(payload));
  const mac = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  return body + "." + mac;
}

function verify(token) {
  if (typeof token !== "string") return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const good = crypto.createHmac("sha256", secret()).update(body).digest("base64url");
  const a = Buffer.from(mac), b = Buffer.from(good);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return p.exp > Date.now() ? p : null;
  } catch (e) {
    return null;
  }
}

// "sel:hash" produit par tools/hash.js (scrypt)
function checkPassword(pwd, stored) {
  try {
    const [salt, hash] = String(stored).split(":");
    const expected = Buffer.from(hash, "hex");
    const got = crypto.scryptSync(String(pwd), Buffer.from(salt, "hex"), expected.length);
    return crypto.timingSafeEqual(got, expected);
  } catch (e) {
    return false;
  }
}

const json = (statusCode, obj) => ({
  statusCode,
  headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  body: JSON.stringify(obj),
});

module.exports = { clients, sign, verify, checkPassword, json };
