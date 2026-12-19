// POST /.netlify/functions/login   { username, password }  ->  { token, username }
// L'identifiant (court) désigne le client ; le serveur en déduit le Google Sheets à lire.
// Vérifie le mot de passe et la date de fin d'accès.
const { clients, sign, checkPassword, json } = require("./_lib");

const DUMMY = "00000000000000000000000000000000:" + "0".repeat(64);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (s) => String(s || "").trim().toLowerCase();

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let b;
  try { b = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "bad_request" }); }
  const username = clean(b.username);
  if (!/^[a-z0-9._-]{2,40}$/.test(username) || typeof b.password !== "string" || b.password.length > 200) {
    return json(400, { error: "bad_request" });
  }
  const client = clients().find((c) => clean(c.username) === username);
  const ok = checkPassword(b.password, client ? client.hash : DUMMY) && !!client; // même durée, client connu ou non
  if (!ok) { await sleep(400); return json(401, { error: "auth" }); }

  const end = client.expires ? Date.parse(client.expires + "T23:59:59Z") : Infinity;
  if (end < Date.now()) return json(403, { error: "expired" });

  const exp = Math.min(Date.now() + 12 * 3600 * 1000, end);
  const gid = /^\d{1,12}$/.test(String(client.gid || "")) ? String(client.gid) : "";
  return json(200, { token: sign({ sid: client.sheetId, gid, exp }), username });
};
