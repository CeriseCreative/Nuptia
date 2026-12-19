/* Nuptia : espace de gestion des invités.
   Un seul site pour tous les clients. Le client donne le lien de son Google Sheets
   et son mot de passe ; la page lit les réponses du formulaire en direct. */
(function () {
  'use strict';
  var CFG = window.NUPTIA_CONFIG || { clients: [] };
  var root = document.getElementById('root');
  var S = { client: null, token: '', id: '', gid: '', rows: [], events: [], dup: 0, view: 'apercu', ev: 'all', q: '', lim: 30, nl: 18, open: {}, busy: false, err: '', at: null, timer: null, settings: null };

  /* ---------- utilitaires ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim(); }
  function ini(n) { var w = String(n).replace(/[^A-Za-zÀ-ſ\s'-]/g, '').trim().split(/\s+/); return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase(); }
  function fmt(d) { return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }); }
  function hhmm(d) { return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
  function parseLink(v) {
    v = String(v || '').trim();
    var m = v.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
    var id = m ? m[1] : (/^[a-zA-Z0-9_-]{30,}$/.test(v) ? v : '');
    var g = v.match(/[#&?]gid=(\d+)/);
    return { id: id, gid: g ? g[1] : '' };
  }

  /* ---------- lecture des réponses (via le serveur Nuptia) ---------- */
  function api(path, opts) {
    return fetch('/.netlify/functions/' + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        throw { code: j.error || (r.status === 401 ? 'expired' : 'network'), status: r.status };
      });
    }, function () { throw { code: 'network' }; });
  }
  function fetchSheet() { return api('data', { headers: { Authorization: 'Bearer ' + S.token } }); }
  function toDate(v) {
    if (typeof v === 'string') {
      var m = v.match(/^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?/);
      if (m) return new Date(+m[1], +m[2], +m[3], +m[4] || 0, +m[5] || 0, +m[6] || 0);
      var p = v.split(/[\/ :]/).map(Number);
      if (p.length >= 3 && !p.some(isNaN)) return new Date(p[2], p[0] - 1, p[1], p[3] || 0, p[4] || 0, p[5] || 0);
      var d = new Date(v); if (!isNaN(d)) return d;
    }
    return new Date(0);
  }
  var LABELS = { reception: 'Réception', ceremonie: 'Cérémonie', 'ceremonie religieuse': 'Cérémonie religieuse', 'ceremonie civile': 'Cérémonie civile', mariage: 'Mariage', pps: 'PPS' };
  function label(k) { return LABELS[norm(k)] || k; }
  function build(table) {
    var cols = table.cols.map(function (c) { return norm(c.label); });
    function find(re, fb) { for (var i = 0; i < cols.length; i++) if (re.test(cols[i])) return i; return fb; }
    var iT = find(/timestamp|horodat|^date/, 0), iN = find(/(^|\s)nom(\s|$)|^name/, 1), iE = find(/confirm|present|evenement/, 2), iM = find(/(^|\s)mot(\s|$)|message|commentaire/, 3), iP = find(/whatsapp|telephone|(^|\s)tel(\s|$)|numero|phone/, 4);
    var iNb = find(/nombre.*personne|^personnes?$/, -1);
    function cell(r, i) { var c = r.c && r.c[i]; return c ? (c.f != null && typeof c.v === 'number' ? c.f : c.v) : null; }
    var all = table.rows.map(function (r) {
      var name = String(cell(r, iN) || '').trim(), msg = String(cell(r, iM) || ''), n = 1, mm = msg.match(/Nombre de personnes\s*:\s*(\d+)/i), nb = iNb > -1 ? parseInt(cell(r, iNb), 10) : NaN;
      if (mm) { n = +mm[1]; msg = msg.replace(/\s*Nombre de personnes\s*:\s*\d+\s*$/i, ''); }
      if (nb > 0) n = nb;
      var ev = String(cell(r, iE) || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var tel = cell(r, iP);
      return { name: name, ev: ev, n: n, msg: msg.trim(), tel: tel == null ? '' : String(tel).trim(), d: toDate(cell(r, iT)) };
    }).filter(function (r) { return r.name && norm(r.name) !== 'test'; });
    all.sort(function (a, b) { return a.d - b.d; });
    var map = {}, dup = 0;
    all.forEach(function (r) { var k = norm(r.name); if (map[k]) { dup++; if (!r.msg) r.msg = map[k].msg; if (!r.tel) r.tel = map[k].tel; } map[k] = r; });
    var rows = Object.keys(map).map(function (k) { return map[k]; });
    rows.sort(function (a, b) { return b.d - a.d; });
    rows.forEach(function (r, i) { r.id = i; });
    var base = []; all.forEach(function (r) { if (r.ev.length > base.length) base = r.ev; });
    var order = base.slice(); all.forEach(function (r) { r.ev.forEach(function (e) { if (order.indexOf(e) < 0) order.push(e); }); });
    S.events = order.map(function (k, i) { return { k: k, l: label(k), c: 'var(--e' + ((i % 5) + 1) + ')' }; });
    S.rows = rows; S.dup = dup;
  }

  /* ---------- réglages du message (mémorisés par client, dans ce navigateur) ---------- */
  var DEFAULT_TPL = 'Bonjour {nom}, merci d’avoir répondu à notre faire-part ! Nous avons été très touchés par votre message.';
  function loadSettings() { try { S.settings = JSON.parse(localStorage.getItem('nuptia:' + S.id) || 'null'); } catch (e) { S.settings = null; } S.settings = S.settings || { tpl: DEFAULT_TPL, img: '' }; }
  function saveSettings() { try { localStorage.setItem('nuptia:' + S.id, JSON.stringify(S.settings)); } catch (e) { } }
  function phone(t) {
    var d = String(t || '').replace(/[^\d]/g, ''); if (!d) return '';
    if (d.indexOf('00') === 0) d = d.slice(2);
    else if (d.length <= 9 && CFG.defaultCountryCode) d = CFG.defaultCountryCode + d.replace(/^0+/, '');
    return d;
  }
  function message(r) { var m = S.settings.tpl.replace(/\{nom\}/g, r.name); if (S.settings.img.trim()) m += '\n' + S.settings.img.trim(); return m; }
  function waLink(r) { var p = phone(r.tel); return p ? 'https://web.whatsapp.com/send?phone=' + p + '&text=' + encodeURIComponent(message(r)) : ''; }

  /* ---------- statistiques ---------- */
  function totalP() { return S.rows.reduce(function (a, r) { return a + r.n; }, 0); }
  function stat(k) { var f = S.rows.filter(function (r) { return r.ev.indexOf(k) > -1; }); return { foyers: f.length, pers: f.reduce(function (a, r) { return a + r.n; }, 0) }; }
  function maxPers() { return Math.max.apply(null, [1].concat(S.events.map(function (e) { return stat(e.k).pers; }))); }
  var COL = ['#fff1a8', '#ffd3da', '#cfeed9', '#cfe3f7', '#e3d6f3', '#ffdcc0'], ROT = [-2.5, 1.5, -1, 2.5, -3, 1, 2, -1.5, 3, -2, 1.2, -0.8];
  var VIEWS = [['apercu', 'Aperçu', '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>'], ['invites', 'Invités', '<circle cx="9" cy="8" r="3.2"/><path d="M3 20v-1a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v1"/><path d="M16 4.5a3.2 3.2 0 0 1 0 6"/><path d="M18 14.5a5 5 0 0 1 3 4.5v1"/>'], ['stats', 'Statistiques', '<path d="M5 20V11M12 20V4M19 20v-6"/>'], ['livre-dor', 'Livre d’or', '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M8 20a3 3 0 0 1-3-3"/><path d="M9 9h6M9 13h4"/>']];
  function icon(p) { return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; }

  /* ---------- pages ---------- */
  function head(t, s) {
    return '<header><div class="status" style="margin-bottom:14px"><button class="btn" type="button" id="refresh">' + icon('<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>').replace('width="24" height="24"', 'width="18" height="18"') + '<span>' + (S.busy ? 'Mise à jour…' : 'Actualiser') + '</span></button><span id="syncmsg" role="status">' + syncText() + '</span></div><div class="kick">Votre espace mariés</div><h1 class="title">' + t + '</h1><p class="sub">' + s + '</p></header>';
  }
  function syncText() { return S.err ? esc(S.err) : (S.at ? 'Réponses lues à ' + hhmm(S.at) : ''); }
  function evCard(e) {
    var s = stat(e.k), tp = totalP(), p = tp ? Math.round(s.pers / tp * 100) : 0;
    return '<article class="card" style="display:flex;flex-direction:column;gap:12px"><div class="dot"><i style="background:' + e.c + '"></i>' + esc(e.l) + '</div><div style="display:flex;align-items:baseline;gap:8px"><span class="big">' + s.pers + '</span><span>personnes</span></div><div class="bar" role="img" aria-label="' + s.pers + ' personnes"><div style="width:' + Math.min(100, s.pers / maxPers() * 100) + '%;background:' + e.c + '"></div></div><div class="muted">' + s.foyers + ' réponses · ' + p + ' % des personnes inscrites</div></article>';
  }
  function totCard() {
    var tp = totalP(), n = S.rows.length;
    return '<article class="card" style="display:flex;flex-direction:column;gap:12px;border-color:var(--accent)"><div class="dot"><i style="background:var(--accent)"></i>Total des invités</div><div style="display:flex;align-items:baseline;gap:8px"><span class="big">' + tp + '</span><span>personnes</span></div><div class="bar" role="img" aria-label="' + tp + ' personnes au total"><div style="width:100%;background:var(--accent)"></div></div><div class="muted">' + n + ' réponses · chaque personne comptée une seule fois, même si elle vient à plusieurs événements</div></article>';
  }
  function noteHtml(r, i, full) {
    var long = r.msg.length > 240, open = S.open[r.id];
    return '<figure class="note" style="background:' + COL[i % 6] + ';transform:rotate(' + ROT[i % 12] + 'deg)"><p class="' + (long && !open && !full ? 'clamp' : '') + '">' + esc(r.msg) + '</p>' + (long && !full ? '<button class="more" type="button" data-id="' + r.id + '">' + (open ? 'Réduire' : 'Lire la suite') + '</button>' : '') + '<cite>— ' + esc(r.name) + '</cite></figure>';
  }
  function withMsg() { return S.rows.filter(function (r) { return r.msg; }); }

  function vApercu() {
    var R = S.rows;
    var last = R.slice(0, 6).map(function (r) { return '<div class="li"><span class="ini">' + ini(r.name) + '</span><div style="min-width:0;flex:1"><div style="font-weight:600">' + esc(r.name) + '</div><div class="muted">' + r.n + ' personne' + (r.n > 1 ? 's' : '') + ' · ' + esc(r.ev.map(label).join(', ')) + '</div></div><span class="muted">' + fmt(r.d) + '</span></div>'; }).join('');
    var pre = withMsg().filter(function (r) { return r.msg.length < 110; }).slice(0, 3).map(function (r, i) { return noteHtml(r, i + 1, true); }).join('');
    return head('Bonjour', R.length + ' réponses reçues, ' + totalP() + ' personnes inscrites.')
      + '<section class="grid" aria-label="Chiffres clés"><div class="card"><div class="muted">Réponses reçues</div><div class="big">' + R.length + '</div></div><div class="card"><div class="muted">Personnes inscrites</div><div class="big">' + totalP() + '</div></div><div class="card"><div class="muted">Mots laissés</div><div class="big">' + withMsg().length + '</div></div><div class="card"><div class="muted">Dernière réponse</div><div class="big" style="font-size:40px">' + (R[0] ? fmt(R[0].d) : '—') + '</div></div></section>'
      + '<section style="display:flex;flex-direction:column;gap:14px"><h2>Qui vient, et à quoi ?</h2><div class="grid">' + totCard() + S.events.map(evCard).join('') + '</div></section>'
      + '<section class="grid2"><div class="card"><h2 style="margin-bottom:8px">Dernières réponses</h2><div class="list">' + last + '</div></div><div class="card"><div class="row" style="justify-content:space-between;margin-bottom:12px"><h2>Livre d’or</h2><a href="#livre-dor" style="color:var(--accent-ink);font-weight:600;text-decoration:none">Voir tous les mots →</a></div><div class="notes" style="gap:30px 18px;padding-top:12px">' + pre + '</div></div></section>';
  }
  function filtered() { var q = norm(S.q); return S.rows.filter(function (r) { return (S.ev === 'all' || r.ev.indexOf(S.ev) > -1) && (!q || norm(r.name).indexOf(q) > -1); }); }
  function pills() { return '<div class="row"><button class="pill" type="button" data-ev="all" aria-pressed="' + (S.ev === 'all') + '">Tous · ' + S.rows.length + '</button>' + S.events.map(function (e) { return '<button class="pill" type="button" data-ev="' + esc(e.k) + '" aria-pressed="' + (S.ev === e.k) + '">' + esc(e.l) + ' · ' + stat(e.k).foyers + '</button>'; }).join('') + '</div>'; }
  function searchBox(lbl) { return '<div class="search"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/></svg><label for="q" class="sr">' + lbl + '</label><input id="q" type="search" placeholder="' + lbl + '" value="' + esc(S.q) + '" autocomplete="off"></div>'; }
  function vInvites() {
    return head('Liste des invités', '<span id="count"></span>')
      + '<section class="card" style="display:flex;flex-direction:column;gap:14px"><h2>Message WhatsApp</h2><p class="hint">Écrivez votre message. <strong>{nom}</strong> est remplacé par le nom de chaque invité. Le bouton vert ouvre WhatsApp Web avec le message prêt à envoyer.</p><div class="field"><label for="tpl">Message</label><textarea id="tpl">' + esc(S.settings.tpl) + '</textarea></div><div class="field"><label for="img">Lien d’une image ou d’un QR code (facultatif)</label><input id="img" type="url" inputmode="url" placeholder="https://…" value="' + esc(S.settings.img) + '"><p class="hint">WhatsApp ne peut pas joindre une image tout seul : le lien est ajouté à la fin du message.</p></div><div><div class="muted" style="margin-bottom:6px">Aperçu</div><div class="preview" id="prev"></div></div></section>'
      + '<section class="card" style="display:flex;flex-direction:column;gap:16px">' + pills() + '<div class="row">' + searchBox('Rechercher un invité') + '</div></section>'
      + '<section class="card" style="padding:0;overflow:hidden"><div class="scroll"><table><thead><tr><th scope="col" style="width:30%">Invité</th><th scope="col">Pers.</th>' + S.events.map(function (e) { return '<th scope="col">' + esc(e.l) + '</th>'; }).join('') + '<th scope="col">Reçu le</th><th scope="col">WhatsApp</th></tr></thead><tbody id="res"></tbody></table></div><div id="more" class="row" style="padding:14px;justify-content:center"></div></section>';
  }
  function rPrev() { var el = document.getElementById('prev'); if (el) el.textContent = S.rows[0] ? message(S.rows[0]) : S.settings.tpl; }
  function rInvites() {
    var f = filtered(), p = f.reduce(function (a, r) { return a + r.n; }, 0);
    document.getElementById('count').textContent = f.length + ' réponses · ' + p + ' personnes';
    var cols = S.events.length + 4;
    document.getElementById('res').innerHTML = f.slice(0, S.lim).map(function (r) {
      var w = waLink(r);
      return '<tr><th scope="row"><div class="row" style="flex-wrap:nowrap"><span class="ini">' + ini(r.name) + '</span><span>' + esc(r.name) + '</span></div></th><td style="font-weight:600">' + r.n + '</td>'
        + S.events.map(function (e) { return '<td>' + (r.ev.indexOf(e.k) > -1 ? '<span class="dot"><i style="background:' + e.c + '"></i>Oui</span>' : '<span class="off" aria-label="Non">—</span>') + '</td>'; }).join('')
        + '<td class="off">' + fmt(r.d) + '</td><td>' + (w ? '<a class="btn wa" href="' + esc(w) + '" target="_blank" rel="noopener">Envoyer</a>' : '<span class="off">Pas de numéro</span>') + '</td></tr>';
    }).join('') || '<tr><td colspan="' + cols + '" style="text-align:center;padding:36px;color:var(--muted)">Aucun invité ne correspond.</td></tr>';
    document.getElementById('more').innerHTML = f.length > S.lim ? '<button class="btn" type="button" id="showmore">Afficher plus (' + (f.length - S.lim) + ')</button>' : '';
    rPrev();
  }
  function chartDays() {
    var R = S.rows; if (!R.length) return '';
    var m = {}; R.forEach(function (r) { var k = r.d.getFullYear() + '-' + r.d.getMonth() + '-' + r.d.getDate(); m[k] = (m[k] || 0) + 1; });
    var a = R[R.length - 1].d, b = R[0].d, first = new Date(a.getFullYear(), a.getMonth(), a.getDate()), last = new Date(b.getFullYear(), b.getMonth(), b.getDate()), days = [];
    for (var d = new Date(first); d <= last; d.setDate(d.getDate() + 1)) days.push({ d: new Date(d), n: m[d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate()] || 0 });
    var max = Math.max.apply(null, days.map(function (x) { return x.n; })), top = Math.ceil(max / 10) * 10 || 10, W = 720, H = 220, L = 34, B = 28, T = 10, iw = W - L - 6, ih = H - B - T, bw = iw / days.length, g = '';
    [0, .5, 1].forEach(function (t) { var y = T + ih - ih * t; g += '<line x1="' + L + '" x2="' + W + '" y1="' + y + '" y2="' + y + '" stroke="var(--line)"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end">' + Math.round(top * t) + '</text>'; });
    var step = Math.max(1, Math.ceil(days.length / 9));
    days.forEach(function (x, i) { var h = x.n / top * ih; g += '<rect x="' + (L + i * bw + bw * .15) + '" y="' + (T + ih - h) + '" width="' + bw * .7 + '" height="' + h + '" rx="2" fill="var(--accent)"><title>' + fmt(x.d) + ' : ' + x.n + '</title></rect>'; if (i % step === 0) g += '<text x="' + (L + i * bw + bw / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + fmt(x.d) + '</text>'; });
    return '<div class="scroll"><svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" style="min-width:520px" role="img" aria-label="Nombre de réponses par jour">' + g + '</svg></div>';
  }
  function vStats() {
    var combos = {}, order = [];
    S.rows.forEach(function (r) {
      var k = S.events.filter(function (e) { return r.ev.indexOf(e.k) > -1; }).map(function (e) { return e.l; }).join(' + ') || 'Aucun';
      if (!combos[k]) { combos[k] = { f: 0, p: 0 }; order.push(k); } combos[k].f++; combos[k].p += r.n;
    });
    order.sort(function (a, b) { return combos[b].f - combos[a].f; });
    var maxF = order.length ? combos[order[0]].f : 1;
    var cb = order.map(function (k) { return '<div style="display:flex;flex-direction:column;gap:6px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;gap:12px"><span style="font-weight:600">' + esc(k) + '</span><span class="muted">' + combos[k].f + ' réponses · ' + combos[k].p + ' pers.</span></div><div class="bar"><div style="width:' + combos[k].f / maxF * 100 + '%;background:var(--accent)"></div></div></div>'; }).join('');
    var sz = {}; S.rows.forEach(function (r) { var k = r.n >= 4 ? '4 et plus' : String(r.n); sz[k] = (sz[k] || 0) + 1; });
    var ks = ['1', '2', '3', '4 et plus'], mx = Math.max.apply(null, [1].concat(ks.map(function (k) { return sz[k] || 0; })));
    var sb = ks.map(function (k) { return '<div style="display:flex;align-items:center;gap:12px"><span style="width:72px" class="muted">' + k + ' pers.</span><div class="bar" style="flex:1"><div style="width:' + ((sz[k] || 0) / mx * 100) + '%;background:var(--accent)"></div></div><span style="width:34px;text-align:right;font-weight:600">' + (sz[k] || 0) + '</span></div>'; }).join('');
    return head('Statistiques', 'Combien de personnes viennent, événement par événement.')
      + '<section class="grid">' + totCard() + S.events.map(evCard).join('') + '</section>'
      + '<section class="card" style="display:flex;flex-direction:column;gap:12px"><h2>Réponses par jour</h2>' + chartDays() + '</section>'
      + '<section class="grid2"><div class="card" style="display:flex;flex-direction:column;gap:16px"><h2>Quels événements, ensemble</h2>' + cb + '</div><div class="card" style="display:flex;flex-direction:column;gap:16px"><h2>Taille des groupes</h2>' + sb + '</div></section>';
  }
  function vLivre() {
    return head('Livre d’or', withMsg().length + ' mots laissés par vos invités en confirmant leur présence.') + '<div class="row">' + searchBox('Rechercher un nom') + '</div><section class="board" aria-label="Mur des mots"><div class="notes" id="res"></div></section><div id="more" class="row" style="justify-content:center"></div>';
  }
  function rLivre() {
    var q = norm(S.q), f = withMsg().filter(function (r) { return !q || norm(r.name).indexOf(q) > -1; });
    document.getElementById('res').innerHTML = f.slice(0, S.nl).map(function (r, i) { return noteHtml(r, i, false); }).join('') || '<p style="margin:0;color:var(--ink)">Aucun mot pour cette recherche.</p>';
    document.getElementById('more').innerHTML = f.length > S.nl ? '<button class="btn" type="button" id="showmore">Voir plus de mots (' + (f.length - S.nl) + ')</button>' : '';
  }

  /* ---------- application ---------- */
  function cur() { var h = (location.hash || '').slice(1); return VIEWS.some(function (v) { return v[0] === h; }) ? h : 'apercu'; }
  function shell() {
    var c = cur(), nav = VIEWS.map(function (v) { return '<a class="tab" href="#' + v[0] + '"' + (v[0] === c ? ' aria-current="page"' : '') + '>' + icon(v[2]) + v[1] + '</a>'; }).join('');
    root.innerHTML = '<div class="app"><aside class="side"><div class="logo">Nuptia<small>Votre espace mariés</small></div><nav aria-label="Navigation" style="display:flex;flex-direction:column;gap:4px">' + nav + '</nav><div class="side-foot"><span>' + S.dup + ' invités ont répondu deux fois : seule leur dernière réponse est gardée.</span><button class="btn" type="button" id="logout">Se déconnecter</button></div></aside><main class="main" id="view" aria-live="polite"></main><nav class="tabs" aria-label="Navigation">' + nav + '</nav></div>';
  }
  function render(keep) {
    var c = cur(); if (!keep) { S.q = ''; S.ev = 'all'; S.lim = 30; S.nl = 18; }
    shell();
    var v = document.getElementById('view');
    v.innerHTML = c === 'apercu' ? vApercu() : c === 'invites' ? vInvites() : c === 'stats' ? vStats() : vLivre();
    if (c === 'invites') rInvites(); if (c === 'livre-dor') rLivre();
    if (!keep) window.scrollTo(0, 0);
  }
  function errText(e) {
    var c = e && e.code;
    if (c === 'denied') return 'Impossible de lire le Sheets. Il doit être partagé avec « Tous les utilisateurs disposant du lien » (lecteur).';
    if (c === 'timeout') return 'Google met trop de temps à répondre. Réessayez.';
    if (c === 'expired') return 'Votre session est terminée. Reconnectez-vous.';
    return 'Connexion impossible. Vérifiez internet puis réessayez.';
  }
  function load(first) {
    if (S.busy) return Promise.resolve(); S.busy = true; S.err = '';
    return fetchSheet().then(function (t) { build(t); S.at = new Date(); S.busy = false; if (S.client) render(true); }, function (e) {
      S.busy = false;
      if (e && e.code === 'expired') { if (first) throw e; logout(errText(e)); return; }
      S.err = errText(e); if (first) throw e; if (S.client) render(true);
    });
  }
  function startTimer() { clearInterval(S.timer); if (CFG.refreshSeconds > 0) S.timer = setInterval(function () { if (!document.hidden && S.client && !S.busy) load(false); }, CFG.refreshSeconds * 1000); }
  function enter(info) {
    S.client = { name: info.name }; S.id = info.username; S.token = info.token; loadSettings();
    try { sessionStorage.setItem('nuptia-session', JSON.stringify(info)); } catch (e) { }
    return load(true).then(function () { render(); startTimer(); }, function (e) {
      S.client = null; S.token = ''; try { sessionStorage.removeItem('nuptia-session'); } catch (x) { }
      throw e;
    });
  }
  function logout(msg) { clearInterval(S.timer); S.client = null; S.rows = []; S.token = ''; try { sessionStorage.removeItem('nuptia-session'); } catch (e) { } gate(typeof msg === 'string' ? msg : ''); }
  function gate(msg) {
    root.innerHTML = '<div class="gate"><form class="gate-card" id="gform" novalidate><div class="brand">Nuptia</div><h1>Votre espace mariés</h1><p class="hint">Entrez l’identifiant et le mot de passe que nous vous avons donnés.</p><div class="field"><label for="guser">Identifiant</label><input id="guser" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required></div><div class="field"><label for="gpwd">Mot de passe</label><input id="gpwd" type="password" autocomplete="current-password" required></div><p class="err" id="gerr" role="alert">' + esc(msg || '') + '</p><button class="btn pri" type="submit" id="gbtn" style="min-height:48px">Ouvrir mon espace</button></form></div>';
    document.getElementById('gform').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var user = document.getElementById('guser').value.trim(), pw = document.getElementById('gpwd').value, err = document.getElementById('gerr'), btn = document.getElementById('gbtn');
      if (!user) { err.textContent = 'Entrez votre identifiant.'; return; }
      if (!pw) { err.textContent = 'Entrez votre mot de passe.'; return; }
      btn.disabled = true; btn.textContent = 'Connexion…'; err.textContent = '';
      api('login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: user, password: pw }) }).then(enter).catch(function (e) {
        btn.disabled = false; btn.textContent = 'Ouvrir mon espace';
        err.textContent = e && e.code === 'auth' ? 'Identifiant ou mot de passe incorrect.' : e && e.code === 'expired' ? 'Votre accès est terminé. Contactez Nuptia.' : errText(e);
      });
    });
  }
  document.addEventListener('input', function (e) {
    if (!S.client) return;
    var id = e.target.id;
    if (id === 'q') { S.q = e.target.value; S.lim = 30; S.nl = 18; cur() === 'invites' ? rInvites() : rLivre(); }
    else if (id === 'tpl') { S.settings.tpl = e.target.value; saveSettings(); rInvites(); }
    else if (id === 'img') { S.settings.img = e.target.value; saveSettings(); rInvites(); }
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b || !S.client) return;
    if (b.id === 'refresh') load(false);
    else if (b.id === 'logout') logout();
    else if (b.dataset.ev) { S.ev = b.dataset.ev; S.lim = 30; [].forEach.call(document.querySelectorAll('[data-ev]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.ev === S.ev)); }); rInvites(); }
    else if (b.id === 'showmore') { if (cur() === 'invites') { S.lim += 40; rInvites(); } else { S.nl += 18; rLivre(); } }
    else if (b.classList.contains('more')) { S.open[b.dataset.id] = !S.open[b.dataset.id]; rLivre(); }
  });
  window.addEventListener('hashchange', function () { if (S.client) render(); });

  /* démarrage : session ouverte dans cet onglet, sinon écran de connexion */
  var sess = null; try { sess = JSON.parse(sessionStorage.getItem('nuptia-session') || 'null'); } catch (e) { }
  if (sess && sess.token) enter(sess).catch(function (e) { gate(errText(e)); }); else gate();
})();
