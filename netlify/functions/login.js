// POST /.netlify/functions/login   { id, gid, password }  ->  { token, name, id, gid }
// Vérifie le mot de passe du client pour CE Google Sheets et la date de fin d'accès.
const { clients, sign, checkPassword, json } = require("./_lib");

const DUMMY = "00000000000000000000000000000000:" + "0".repeat(64);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

exports.handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { error: "method" });
  let b;
  try { b = JSON.parse(event.body || "{}"); } catch (e) { return json(400, { error: "bad_request" }); }
  const id = String(b.id || ""), gid = /^\d{1,12}$/.test(String(b.gid || "")) ? String(b.gid) : "";
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(id) || typeof b.password !== "string" || b.password.length > 200) {
    return json(400, { error: "bad_request" });
  }
  // Mot de passe de TEST : actif seulement si NUPTIA_DEV_PASSWORD est défini (jamais sur Netlify).
  const dev = process.env.NUPTIA_DEV_PASSWORD;
  if (dev && b.password === dev) {
    return json(200, { token: sign({ sid: id, gid, exp: Date.now() + 12 * 3600 * 1000 }), id, gid });
  }
  const client = clients().find((c) => c.sheetId === id);
  const ok = checkPassword(b.password, client ? client.hash : DUMMY) && !!client; // même durée, client connu ou non
  if (!ok) { await sleep(400); return json(401, { error: "auth" }); }

  const end = client.expires ? Date.parse(client.expires + "T23:59:59Z") : Infinity;
  if (end < Date.now()) return json(403, { error: "expired" });

  const exp = Math.min(Date.now() + 12 * 3600 * 1000, end);
  return json(200, { token: sign({ sid: id, gid, exp }), id, gid });
};
