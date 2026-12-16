// GET /.netlify/functions/data   (Authorization: Bearer <token>)  ->  tableau des réponses
// Lit le Google Sheets du client côté serveur : sans jeton valide, aucune donnée ne sort.
const { verify, json } = require("./_lib");

exports.handler = async (event) => {
  const auth = (event.headers && (event.headers.authorization || event.headers.Authorization)) || "";
  const t = verify(auth.replace(/^Bearer\s+/i, ""));
  if (!t) return json(401, { error: "expired" });

  const url = "https://docs.google.com/spreadsheets/d/" + t.sid + "/gviz/tq?tqx=out:json&headers=1" + (t.gid ? "&gid=" + t.gid : "");
  let text;
  try {
    const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
    if (!r.ok) return json(502, { error: "denied" });
    text = await r.text();
  } catch (e) {
    return json(504, { error: "timeout" });
  }
  const m = text.match(/setResponse\(([\s\S]*)\);?\s*$/);
  if (!m) return json(502, { error: "denied" }); // page de connexion Google : Sheets non partagé
  let res;
  try { res = JSON.parse(m[1]); } catch (e) { return json(502, { error: "denied" }); }
  if (res.status !== "ok") return json(502, { error: "denied" });
  return json(200, res.table);
};
