// How likely is it that a streamer plays where you play, judged from what Twitch shows before looking at the stream?
// It decides who is checked first and nudges the percentage. It never rules a stream in or out: Twitch has no region
// field, so region is judged from language, and streamers often leave the language setting on its default. Rank counts least of all, because many
// titles state a goal, an old rank or a joke.

export const REGIONS = { am: 'Americas', emea: 'EMEA', asia: 'Asia' };
// Languages derived from the region: checked first, checked next. Every other language goes last.
const SPOKEN = {
  am: ['en', 'es pt'],
  emea: ['en fr de tr es it pl ru ar', 'pt uk cs sk hu ro bg el sv no da fi nl sr hr lt lv et he ca'],
  asia: ['ja ko zh th id vi tl hi ms', 'en ta te bn ur']
};
/** Languages whose streams are listed first for a region. */
export const firstLangs = r => SPOKEN[r] ? SPOKEN[r][0].split(' ') : [];
/** One line for the settings, such as “English first, then Spanish and Portuguese”. */
export const spoken = r => { const n = k => { const l = SPOKEN[r][k].split(' ').slice(0, 4).map(name), more = SPOKEN[r][k].split(' ').length > 4; return more ? l.join(', ') + ' and more' : l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0]; }; return SPOKEN[r] ? `${n(0)} first` + (r === 'am' ? `, then ${n(1)}` : r === 'asia' ? ', then English' : '') : ''; };
/** Settings saved by 1.3 and 1.4 had finer regions and a language. */
export const upgrade = m => { if (!m) return null; const r = { na: 'am', latam: 'am', br: 'am', eu: 'emea', ap: 'asia', kr: 'asia' }[m.region] || (REGIONS[m.region] ? m.region : null); return { region: r, rank: m.rank || null }; };

/* ---------- language of a title ---------- */
const WORDS = { // short everyday words and stream phrases that point to one language
  en: 'the and with my to of is are you we i am for not road first back day chill grind grinding playing play playing game games stream streaming come hang ranked road good morning night trying until can today will be from before last this that what when have but no more just get gonna let lets every everyday', es: 'el los las con una para por hasta que hoy vamos dia noche rankeds jugando amigos buenas mi del como muy todos subiendo directo un es no nada y laburo tengo enero', pt: 'os com uma para até hoje bora vamos dia noite rankeds jogando amigos meu não nao boa subindo rumo ao live do da um é nada jogatina fé', fr: 'le les la des avec une pour ce soir jusqu on et je du au toute nuit nouvelle petite avec dernier derniers pote potes sur mes game bonjour', de: 'der die das mit und ein eine ich heute auf bis zum wir noch nicht abend freunden spielen ist guten für', tr: 've bir ile bugün bu gece yayın oynuyoruz rekabetçi var mı gel hadi kadar için birazdan', pl: 'z i na do dziś dzis gramy nie się sie dopoki z rankedy wbijamy dobry jest strimuje', it: 'il gli con una per stasera oggi giochiamo si gioca di che non fino voi sera', id: 'dan yang di main bareng santai malam mabar ke dulu gas sampai', vi: 'và cùng chơi tối nay leo rank với không', tl: 'ang mga tayo laro na lang ngayon pabuhat tara sa', sv: 'och med jag det kväll spelar vi ikväll är'
};
const VOC = Object.entries(WORDS).map(([l, w]) => [l, new Set(w.split(' '))]);
const SCRIPT = [['ja', /[\u3040-\u30ff]/g], ['ko', /[\uac00-\ud7af\u1100-\u11ff\u3130-\u318f]/g], ['th', /[\u0e00-\u0e7f]/g], ['ru', /[\u0400-\u04ff]/g], ['ar', /[\u0600-\u06ff]/g], ['he', /[\u0590-\u05ff]/g], ['el', /[\u0370-\u03ff]/g], ['hi', /[\u0900-\u097f]/g], ['zh', /[\u4e00-\u9fff]/g]];
/** Language a title is written in, or null when it does not say (one word, a name, only emoji). */
export function titleLang(t) {
  t = plain(t); if (/[\u3040-\u30ff]/.test(t) && /[\u4e00-\u9fff]/.test(t)) return 'ja'; for (const [l, re] of SCRIPT) if ((t.match(re) || []).length >= 2) return l; if (/[ơưđạảấầẩậắằặẹẻẽếềểệỉịọỏốồổộớờởợụủứừửựỳỵỷỹ]/i.test(t)) return 'vi';
  const w = t.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean), v = VOC.map(([l, s]) => [l, w.filter(x => s.has(x)).length]).sort((a, b) => b[1] - a[1]);
  return v[0][1] >= 2 && v[0][1] > v[1][1] ? v[0][0] : null; // two everyday words at least, and no tie
}
/** Title without chat commands, links and mentions. */
const plain = t => String(t || '').replace(/https?:\S+/g, ' ').replace(/[!#][\p{L}\p{N}_]+|@\p{L}[\p{L}\p{N}_]*/gu, ' ');

/* ---------- region named in title or tags ---------- */
const PLACE = [
  ['am', /\b(NA|NAE|NAW|USA|1?\d(:\d\d)?\s?[AP]M\s?(EST|PST|CST|MST|EDT|PDT))\b|\b(north ?america|american|canad(a|ian))\b/i, /\bna\b/], ['emea', /\b(EMEA|EU|EUW|EUNE|CET|CEST|MENA)\b|\b(europe|british|scottish|irish|deutschland)\b/i, /\b(eu)\b/],
  ['am', /\b(LATAM|LAS|LAN)\b|\b(latino?america|m[eé]xico|argentina|chile|per[uú]|colombia)\b/i, /\b(las|lan)\b/], ['am', /\b(BR)\b|\bbra[sz]il(eiro|eira)?\b/i, /$^/], ['asia', /\b(KR)\b|\bkorea\b/i, /$^/], ['asia', /\b(APAC|OCE|SEA|SG|JP)\b|\b(philippines|filipino|indonesia|singapore|india|australia|taiwan|malaysia|asia)\b/i, /\bsea\b/]
];
function places(title, tags) {
  const out = new Set(); for (const [r, re, low] of PLACE) for (const s of [plain(title), ...tags]) { const m = re.exec(s); if (m && !low.test(m[0])) out.add(r); } // “na”, “las”, “eu” in small letters are ordinary words in other languages
  return out;
}

/* ---------- rank named in title or tags ---------- */
export const RANKS = ['Iron', 'Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond', 'Ascendant', 'Immortal', 'Radiant'];
const NAMES = ['iron|hierro|アイアン|아이언', 'bronze|bronce|ブロンズ|브론즈', 'silver|silber|シルバー|실버', 'gold|ゴールド|골드', 'plat(?:inum|in|ino|ina)?|プラチナ|플래티넘', 'diamond|diamant|diamante|ダイヤ(?:モンド)?|다이아(?:몬드)?', 'asc(?:endant|endente|endiente)?|アセンダント|초월자', 'immo(?:rtal|rtel)?|inmortal|imortal|unsterblich|イモータル|불멸', 'rad(?:iant|iante|ianten)?|レディアント|레디언트'];
const ASIAN = /[\u3040-\u9fff\uac00-\ud7af]/; // these scripts put no spaces between words
const NAMED = NAMES.map(n => { const l = n.split('|'), a = l.filter(x => ASIAN.test(x)), b = l.filter(x => !ASIAN.test(x)); return new RegExp(`(^|[^\\p{L}\\p{N}])(?:${b.join('|')})\\s?[1-3]?(?![\\p{L}\\p{N}])|(?:${a.join('|')})\\s?[1-3]?`, 'giu'); });
// A goal, a former rank or somebody else's rank says nothing about the streamer's own lobby.
const NOT_NOW = /(?:\b(?:road|way|path|climb\w*|push\w*|grind\w*|get|getting|back|unranked|iron|bronze|silver|gold|plat\w*|dia\w*|asc\w*|immo\w*) ?(?:to|2|for|till?|until)|\b(?:to|till?|until|hit|reach\w*|before|for|vs|against|ex|former|peak|was|coach\w*|vers|jusqu\S*|hasta|rumbo a|camino a|rumo ao?|até|ate|bis|auf|zu|do|naar|verso)|->|→|>)[\s:({\[-]*$/i, AFTER = /^\s*(?:まで|を?目指|になる|or bust|soon|peak|찍|가자|까지|\?)/i;
/** Rank the streamer seems to have, as an index into RANKS (tags say it less reliably), or null. */
export function rankOf(title, tags = []) {
  const t = plain(title), hit = new Set(); NAMED.forEach((re, i) => { for (const m of t.matchAll(re)) if (!NOT_NOW.test(t.slice(Math.max(0, m.index - 30), m.index + (m[1] || '').length)) && !AFTER.test(t.slice(m.index + m[0].length))) hit.add(i); });
  const sure = hit.size > 0; if (!sure) NAMED.forEach((re, i) => { for (const g of tags) { re.lastIndex = 0; const m = re.exec(g); if (m && m[0].length === g.length) hit.add(i); } }); re0();
  const l = [...hit]; return l.length && Math.max(...l) - Math.min(...l) <= 1 ? { r: l.reduce((a, b) => a + b) / l.length, sure } : null; // several ranks far apart: a series title or a team, no information
}
const re0 = () => NAMED.forEach(r => { r.lastIndex = 0; });

/**
 * u: {lang, title, tags}, me: {region, rank}. Returns {w, why}: w is a log weight, positive when the streamer fits you.
 */
export function fit(u, me) {
  if (!me || !me.region && !me.rank) return { w: 0, why: [] };
  const why = [], tags = (u.tags || []).map(String), set = u.lang && u.lang !== 'other' ? u.lang.slice(0, 2) : null, said = titleLang(u.title), l = said || set; let w = 0; // the title counts more: the setting is often left on English
  if (SPOKEN[me.region]) {
    const [first, next] = SPOKEN[me.region].map(s => s.split(' '));
    if (l) { const v = first.includes(l) ? .8 : next.includes(l) ? -.2 : -1.4; w += v; if (v < -1) why.push([-1, `${said ? 'Title is in' : 'Streams in'} ${name(l)}, unusual for ${REGIONS[me.region]}`]); }
    const p = places(u.title, tags); if (p.size) { if (p.has(me.region)) { w += .6; why.push([1, `Says ${REGIONS[me.region]}`]); } else { w -= .8; why.push([-1, `Says ${[...p].map(r => REGIONS[r]).join(' or ')}`]); } }
  }
  if (me.rank) { const r = rankOf(u.title, tags), mine = RANKS.indexOf(me.rank); if (r && mine >= 0) { const gap = Math.abs(r.r - mine), v = gap <= .5 ? .4 : gap <= 1.5 ? .25 : gap <= 2.5 ? 0 : -.45; w += v * (r.sure ? 1 : .6); if (v) why.push([Math.sign(v), `${r.sure ? 'Title' : 'Tag'} says ${RANKS[Math.round(r.r)]}${v < 0 ? `, far from ${me.rank}` : ''} (often out of date)`]); } }
  return { w: Math.max(-2, Math.min(1.5, w)), why };
}
const DN = (() => { try { return new Intl.DisplayNames(['en'], { type: 'language' }); } catch { return null; } })();
export const name = l => { try { return DN ? DN.of(l) : l; } catch { return l; } };
