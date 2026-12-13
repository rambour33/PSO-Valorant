'use strict';
// Déroulé de la journée (pages STACKS_deroule_bracket / STACK_equipes) : équipes, planning, scores de
// poule, phase finale, règles et lots. Classement et tableau final sont calculés. Persisté dans data/deroule.json.

const fs = require('fs');
const path = require('path');

const DATA = path.join(__dirname, '..', 'data');
const FILE = path.join(DATA, 'deroule.json');
const PRINTS = path.join(__dirname, '..', 'public', 'journee');

const PAGES = ['equipes', 'planning', 'poule', 'classement', 'finale', 'lots'];
const team = (name, color) => ({ name, color, players: ['', '', '', '', ''], draw: 0 });
const row = (time, title, text, bo, kind) => ({ time, title, text, bo, kind });
const round = (time, ...m) => ({ time, matches: m.map(([a, b]) => ({ a, b, sa: null, sb: null })) });
const sc = () => ({ a: null, b: null });

function defaults() {
  return {
    page: 'equipes',                       // page à l'antenne (source /deroule-overlay sans ?page=)
    footer: 'TEAM LS4B · TOURNOI VALORANT 5V5',
    teams: [team('PEAK', '#E8232F'), team('LURK', '#4FC3F7'), team('REED', '#F5C518'),
      team('DROP', '#2FBF63'), team('RUSH', '#FF7A1A'), team('FAKE', '#3B6CF0')],
    planning: [
      row('8h30 – 9h00', 'Accueil & installation', 'Check-in, installation des postes, échauffement · arrivée 8h30 dernier délai', '', 'grey'),
      row('9h00 – 14h00', 'Phase de poule', 'Poule unique, rondes 1 à 5 : chaque équipe affronte les 5 autres', 'BO1', 'pink'),
      row('14h00 – 15h00', 'Pause déjeuner', 'Annonce du classement de la poule', '', 'grey'),
      row('15h00 – 16h00', 'Phase finale · Tour 1', '1er vs 2e · 3e vs 4e · 5e vs 6e', 'BO1', 'pink'),
      row('16h00 – 17h00', 'Phase finale · Repêchages', 'Perdant A vs Gagnant B · Perdant B vs Gagnant C', 'BO1', 'pink'),
      row('17h00 – 18h00', 'Matchs de classement', 'Match pour la 3e place · match pour la 5e place', 'BO1', 'pink'),
      row('17h00 – 19h00', 'Grande finale', 'Le titre se joue ici', 'BO3', 'gold'),
      row('19h00 – 19h15', 'Remise des prix', 'Trophées, lots et photo de groupe', '', 'grey'),
    ],
    note: 'Toutes les parties se jouent avec la prolongation « Win by Two » activée : pas de match nul possible.',
    rounds: [
      round('9h00', [0, 5], [1, 4], [2, 3]), round('10h00', [3, 5], [2, 1], [4, 0]), round('11h00', [5, 1], [0, 3], [4, 2]),
      round('12h00', [2, 0], [1, 3], [5, 4]), round('13h00', [2, 5], [3, 4], [0, 1]),
    ],
    finalTimes: ['15h00', '16h00', '17h00'],
    finals: { A: sc(), B: sc(), C: sc(), D: sc(), E: sc(), F: sc(), P3: sc(), P5: sc() },
    rules: [
      { title: 'Départage', text: "Classement au *nombre de victoires*. En cas d'égalité :\n1. Confrontation directe\n2. Différence de rounds\n3. Nombre total de rounds gagnés\n4. Tirage au sort" },
      { title: 'Ponctualité', text: 'Arrivée *8h30 dernier délai*\nUne partie non lancée à *9h05* compte comme un *forfait*\nReprise après le déjeuner à *15h00*' },
      { title: 'Comportement', text: "Trash talk autorisé, sans abus et *jamais pendant un round*\nLancers de chaussure interdits\nLe score est noté par l'arbitre : sa décision est définitive" },
    ],
    lots: [
      { title: '1er', text: '5 cartes de 10 € de Valorant Points', sub: 'une par joueur' },
      { title: '2e', text: '5 T-shirts LS4B', sub: 'un par joueur' },
      { title: '3e', text: '5 porte-clés STACK', sub: 'un par joueur' },
      { title: 'MVP', text: 'Carte de 10 € de Valorant Points par rôle', sub: 'Duelliste · Smoker · Sentinelle · Initiateur' },
      { title: 'Meilleure action du Stack', text: 'Carte de 10 € de Valorant Points', sub: "l'action la plus folle de la journée" },
    ],
  };
}

// Recopie v sur la forme de d : clés inconnues ignorées, longueurs de tableaux fixes, valeurs bornées.
function norm(d, v, key) {
  if (Array.isArray(d)) return d.map((x, i) => norm(x, v && typeof v === 'object' ? v[i] : undefined, key));
  if (d && typeof d === 'object') {
    const o = {};
    Object.keys(d).forEach((k) => { o[k] = norm(d[k], v && typeof v === 'object' ? v[k] : undefined, k); });
    return o;
  }
  if (v === undefined) return d;
  if (d === null) { const n = parseInt(v, 10); return isFinite(n) ? Math.max(0, Math.min(99, n)) : null; }   // scores
  if (typeof d === 'number') { const n = parseInt(v, 10); return isFinite(n) ? Math.max(0, Math.min(key === 'draw' ? 9 : 5, n)) : d; }
  if (key === 'page') return PAGES.includes(v) ? v : d;
  if (key === 'color') return /^#[0-9a-f]{6}$/i.test(v) ? v : d;
  if (key === 'kind') return ['grey', 'pink', 'gold'].includes(v) ? v : d;
  return String(v == null ? '' : v).slice(0, 400);
}

function merge(a, b) {
  if (!b || typeof b !== 'object') return b;
  if (!a || typeof a !== 'object') return a;
  const o = Array.isArray(a) ? a.slice() : Object.assign({}, a);
  Object.keys(b).forEach((k) => { if (Object.prototype.hasOwnProperty.call(a, k) && k !== 'length') o[k] = merge(a[k], b[k]); });
  return o;
}

let state = (function load() {
  try { return norm(defaults(), JSON.parse(fs.readFileSync(FILE, 'utf8'))); } catch { return defaults(); }
})();
function save() { try { fs.mkdirSync(DATA, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(state, null, 2)); } catch {} }

const played = (x, y) => x !== null && y !== null && x !== y;

function standings(s) {
  const t = s.teams.map((x, i) => ({ i, j: 0, v: 0, d: 0, rf: 0, ra: 0 }));
  const ms = s.rounds.flatMap((r) => r.matches).filter((m) => played(m.sa, m.sb));
  ms.forEach((m) => {
    const A = t[m.a], B = t[m.b], w = m.sa > m.sb;
    A.j++; B.j++; A.rf += m.sa; A.ra += m.sb; B.rf += m.sb; B.ra += m.sa;
    (w ? A : B).v++; (w ? B : A).d++;
  });
  // Confrontation directe : victoires contre les équipes à égalité de victoires.
  const direct = ms.filter((m) => t[m.a].v === t[m.b].v).map((m) => (m.sa > m.sb ? m.a : m.b));
  t.forEach((x) => { x.diff = x.rf - x.ra; x.h2h = direct.filter((i) => i === x.i).length; });
  const cmp = (a, b) => b.v - a.v || b.h2h - a.h2h || b.diff - a.diff || b.rf - a.rf || s.teams[b.i].draw - s.teams[a.i].draw;
  t.sort((a, b) => cmp(a, b) || a.i - b.i);
  const done = ms.length === s.rounds.reduce((n, r) => n + r.matches.length, 0);
  return { rows: t, done, tie: done && t.some((x, k) => k > 0 && cmp(t[k - 1], x) === 0) };
}

// Tableau final : places remplies quand la poule est finie (sans égalité à départager), puis selon les résultats.
const SLOTS = { A: ['1', '2'], B: ['3', '4'], C: ['5', '6'], D: ['LA', 'WB'], E: ['LB', 'WC'], F: ['WA', 'WD'], P3: ['LD', 'WE'], P5: ['LC', 'LE'] };
function finals(s, st) {
  const out = {};
  const ref = (r) => {
    if (/^\d$/.test(r)) return st.done && !st.tie ? st.rows[r - 1].i : null;
    const m = out[r[1]];
    if (m.winner === null) return null;
    return r[0] === 'W' ? m.winner : (m.winner === m.a ? m.b : m.a);
  };
  const label = (r) => (/^\d$/.test(r) ? (r === '1' ? '1er' : r + 'e') : (r[0] === 'W' ? 'Gagnant ' : 'Perdant ') + r[1]);
  Object.keys(SLOTS).forEach((k) => {
    const [x, y] = SLOTS[k], a = ref(x), b = ref(y), p = s.finals[k];
    const ok = a !== null && b !== null && played(p.a, p.b) && (k !== 'F' || Math.max(p.a, p.b) >= 2);
    out[k] = { a, b, la: label(x), lb: label(y), sa: p.a, sb: p.b, bo: k === 'F' ? 'BO3' : 'BO1', winner: ok ? (p.a > p.b ? a : b) : null };
  });
  return out;
}

function get() {
  const st = standings(state);
  const prints = ['deroule', 'equipes'].filter((n) => fs.existsSync(path.join(PRINTS, n + '.html')));
  return { ...state, standings: st, bracket: finals(state, st), prints };
}
function set(j) { state = norm(defaults(), merge(state, j || {})); save(); return get(); }
function clearScores() {
  state.rounds.forEach((r) => r.matches.forEach((m) => { m.sa = m.sb = null; }));
  state.finals = defaults().finals;
  state.teams.forEach((t) => { t.draw = 0; });
  save(); return get();
}
// Textes, couleurs et horaires d'origine ; les joueurs et les scores sont gardés.
function reset() {
  const d = defaults();
  d.teams.forEach((t, i) => { t.players = state.teams[i].players; t.draw = state.teams[i].draw; });
  d.rounds.forEach((r, i) => { r.matches = state.rounds[i].matches; });
  d.finals = state.finals; d.page = state.page;
  state = d; save(); return get();
}

module.exports = { get, set, reset, clearScores };
