// Usage : node tools/hash.js "mot-de-passe-du-client"
// Affiche l'empreinte (sel:hash) à coller dans netlify/functions/clients.json (champ "hash").
const crypto = require("crypto");
const pwd = process.argv[2];
if (!pwd) { console.error('Donne le mot de passe : node tools/hash.js "mot-de-passe"'); process.exit(1); }
const salt = crypto.randomBytes(16);
console.log(salt.toString("hex") + ":" + crypto.scryptSync(pwd, salt, 32).toString("hex"));
