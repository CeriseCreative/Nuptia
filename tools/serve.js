// Essayer Nuptia en local : node tools/serve.js  puis http://localhost:5173
// Reproduit le site (dossier public) ET les fonctions serveur de Netlify.
// Compte de démonstration : tools/clients.demo.json (identifiant : demo, mot de passe : #NuptiaClient26)
const http = require("http"), fs = require("fs"), path = require("path"), crypto = require("crypto");
const root = path.join(__dirname, "..", "public");
if (!process.env.NUPTIA_CLIENTS) {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return []; } };
  process.env.NUPTIA_CLIENTS = JSON.stringify([...read(path.join(__dirname, "..", "netlify", "functions", "clients.json")), ...read(path.join(__dirname, "clients.demo.json"))]);
}
process.env.NUPTIA_SECRET = process.env.NUPTIA_SECRET || crypto.randomBytes(24).toString("hex");
const fnDir = path.join(__dirname, "..", "netlify", "functions");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  const m = url.match(/^\/\.netlify\/functions\/([a-z_-]+)$/i);
  if (m && !m[1].startsWith("_") && fs.existsSync(path.join(fnDir, m[1] + ".js"))) {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", async () => {
      try {
        const out = await require(path.join(fnDir, m[1] + ".js")).handler({ httpMethod: req.method, headers: req.headers, body });
        res.writeHead(out.statusCode, out.headers || {});
        res.end(out.body);
      } catch (e) {
        console.error(e);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "server" }));
      }
    });
    return;
  }
  let p = url === "/" ? "/index.html" : url;
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("Introuvable"); }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream", "Content-Security-Policy": CSP });
  fs.createReadStream(f).pipe(res);
}).listen(5173, () => console.log("Nuptia : http://localhost:5173"));
