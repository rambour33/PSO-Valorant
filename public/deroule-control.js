// Onglet « Déroulé » de la régie : construit le formulaire et envoie chaque champ modifié (classement et
// phase finale sont recalculés par le serveur). Réutilise esc, stGet, stPatch, tcMerge et socket de control.js.
(function () {
  const tab = document.getElementById('tab-deroule');
  if (!tab) return;
  const $ = (i) => document.getElementById(i);
  const PAGES = [['equipes', 'Équipes'], ['planning', 'Planning'], ['poule', 'Poule'], ['classement', 'Classement'], ['finale', 'Phase finale'], ['lots', 'Lots']];
  const KO = { A: 'Match A', B: 'Match B', C: 'Match C', D: 'Match D (repêchage)', E: 'Match E (repêchage)', F: 'Grande finale (maps gagnées)', P3: '3e place', P5: '5e place' };
  let S = null, deb = null, pending = {};

  const range = (n) => Array.from({ length: n }, (_, i) => i);
  const inp = (k, max, ph) => '<input data-dr="' + k + '" maxlength="' + max + '" placeholder="' + (ph || '') + '" />';
  const score = (k) => '<input type="number" min="0" max="99" data-dr="' + k + '" data-t="s" />';

  function build(s) {
    $('dr-pages').innerHTML = PAGES.map(([p, l]) => '<button class="sb-action" data-page="' + p + '">' + l + '</button>').join('');
    $('dr-teams').innerHTML = range(6).map((i) => '<div class="dr-team"><div class="dr-r">' + inp('teams.' + i + '.name', 20) + '<input type="color" data-dr="teams.' + i + '.color" /></div>' +
      range(5).map((p) => inp('teams.' + i + '.players.' + p, 24, 'Joueur ' + (p + 1))).join('') + '</div>').join('');
    $('dr-rounds').innerHTML = s.rounds.map((r, i) => '<div class="dr-round"><div class="dr-r"><b>Ronde ' + (i + 1) + '</b>' + inp('rounds.' + i + '.time', 10) + '</div>' +
      r.matches.map((m, k) => '<div class="dr-m"><span data-team="' + m.a + '"></span>' + score('rounds.' + i + '.matches.' + k + '.sa') + '<i>–</i>' + score('rounds.' + i + '.matches.' + k + '.sb') +
        '<span data-team="' + m.b + '"></span></div>').join('') + '</div>').join('');
    $('dr-finals').innerHTML = Object.keys(KO).map((k) => '<div class="dr-lbl">' + KO[k] + '</div><div class="dr-m"><span data-ko="' + k + '.a"></span>' + score('finals.' + k + '.a') + '<i>–</i>' +
      score('finals.' + k + '.b') + '<span data-ko="' + k + '.b"></span></div>').join('');
    $('dr-draw').innerHTML = range(6).map((i) => '<label><span data-team="' + i + '"></span><input type="number" min="0" max="9" data-dr="teams.' + i + '.draw" data-t="s" /></label>').join('');
    $('dr-planning').innerHTML = s.planning.map((r, i) => '<div class="dr-plan">' + inp('planning.' + i + '.time', 20) + inp('planning.' + i + '.title', 50) + inp('planning.' + i + '.text', 110) + inp('planning.' + i + '.bo', 5) + '</div>').join('') +
      '<label class="fld">Note sous le planning' + inp('note', 130) + '</label><div class="fld">Horaires de la phase finale<div class="dr-r">' + range(3).map((i) => inp('finalTimes.' + i, 10)).join('') + '</div></div>' +
      '<label class="fld">Bas de page' + inp('footer', 80) + '</label>';
    $('dr-rules').innerHTML = s.rules.map((r, i) => inp('rules.' + i + '.title', 40) + '<textarea data-dr="rules.' + i + '.text" maxlength="400" rows="5"></textarea>').join('');
    $('dr-lots').innerHTML = s.lots.map((r, i) => '<div class="dr-lot">' + inp('lots.' + i + '.title', 40) + inp('lots.' + i + '.text', 90) + inp('lots.' + i + '.sub', 70) + '</div>').join('');
    $('dr-prints').innerHTML = s.prints.map((p) => '<a href="/journee/' + p + '.html" target="_blank">' + (p === 'deroule' ? 'Déroulé à imprimer (A4)' : 'Affiche des équipes (1080×1350)') + ' ↗</a>').join('');
  }

  function render(s) {
    if (!s || !s.teams) return;
    if (!S) build(s);
    S = s;
    tab.querySelectorAll('[data-dr]').forEach((el) => {
      if (el === document.activeElement || stGet(pending, el.dataset.dr) !== undefined) return;   // saisie en cours
      const v = stGet(s, el.dataset.dr); el.value = v == null ? '' : v;
    });
    const paint = (el, i, label) => { el.textContent = i === null ? label : s.teams[i].name; el.style.color = i === null ? '' : s.teams[i].color; };
    tab.querySelectorAll('[data-team]').forEach((el) => paint(el, +el.dataset.team));
    tab.querySelectorAll('[data-ko]').forEach((el) => { const [k, x] = el.dataset.ko.split('.'), m = s.bracket[k]; paint(el, m[x], m['l' + x]); });
    tab.querySelectorAll('[data-page]').forEach((b) => b.classList.toggle('primary', b.dataset.page === s.page));
    const st = s.standings;
    $('dr-standings').innerHTML = st.rows.map((r, i) => '<div class="dr-st"><b>' + (i + 1) + '</b><span style="color:' + s.teams[r.i].color + '">' + esc(s.teams[r.i].name) + '</span><span>' + r.v + ' V · ' + r.d + ' D</span><span>' +
      (r.diff > 0 ? '+' : '') + r.diff + '</span></div>').join('');
    $('dr-tie').style.display = st.tie || s.teams.some((t) => t.draw) ? '' : 'none';
  }

  const post = (url, body) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then((r) => r.json()).then(render).catch(() => {});
  tab.addEventListener('input', (e) => {
    const el = e.target; if (!el.dataset.dr) return;
    const v = el.dataset.t === 's' ? (el.value === '' ? null : parseInt(el.value, 10)) : el.value;
    pending = tcMerge(pending, stPatch(el.dataset.dr, v));
    clearTimeout(deb);
    deb = setTimeout(() => { const send = pending; pending = {}; post('/api/deroule', send); }, 300);
  });
  tab.addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b) post('/api/deroule', { page: b.dataset.page }); });
  $('dr-clear').addEventListener('click', () => { if (confirm('Effacer tous les scores de la poule et de la phase finale ?')) post('/api/deroule/clear-scores'); });
  $('dr-reset').addEventListener('click', () => { if (confirm("Remettre les textes, couleurs et horaires d'origine ? Les joueurs et les scores sont gardés.")) post('/api/deroule/reset'); });

  const fit = () => { const f = $('dr-preview'), w = f.parentElement.clientWidth; if (w) f.style.transform = 'scale(' + w / 1920 + ')'; };
  document.querySelector('.tab-btn[data-tab="deroule"]').addEventListener('click', () => { const f = $('dr-preview'); if (!f.src) f.src = '/deroule-overlay'; setTimeout(fit, 30); });
  window.addEventListener('resize', fit);
  fetch('/api/deroule').then((r) => r.json()).then(render).catch(() => {});
  socket.on('derouleUpdate', render);
})();
