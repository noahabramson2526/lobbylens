// Region and language guesses. Titles marked * are real ones seen on Twitch on 2026-12-29.
import assert from 'assert'; import { fit, titleLang, rankOf, RANKS, upgrade } from '../src/fit.js';
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const T = [['bf tries to coach me ( except i don\'t listen)', 'en'], ['Losing is learning, but winning is always the goal.', 'en'], ['Can I get to Ascendant?', 'en'], ['no tengo laburo hasta enero = valorant hasta ma muerte dia ☀️ 2 🔥', 'es'], ['strimuje valorant dopoki nie wyjde z blokow', 'pl'], ['🎀 Aim Var mı? Birazdan Öğreneceğiz! | !dc !insta', 'tr'],
  ['RANKED TOUTE LA NOCHE !!! | !hyperx !gamepass !don', 'fr'], ['LES DERNIERS 5 STACK DE 2026... !giveaway 30 000 VALORANT POINTS', 'fr'], ['【VCR Story】Day14 広島の龍', 'ja'], ['【宓Iseri】我已拿到huh貓貓 happyyyyyyy ft. 阿毛、朔、有禮、小魚', 'zh'], ['Valo chill', null], ['1', null], ['huss huss huss', null], ['valorant ranked', null], ['VALO 😬', null], ['Cant Stop Scrolling', null],
  ['last stream before mini break! will be gone from 12/30-1/4 monka', 'en'], ['washed asc player pov!', null], ['A DEMON REBORN', null]]; // *
for (const [t, l] of T) ok(titleLang(t) === l, `${t} -> ${titleLang(t)}, expected ${l}`);
const am = { region: 'am' }, w = (title, lang = 'en', tags = [], me = am) => fit({ title, lang, tags }, me).w, em = { region: 'emea' }, as = { region: 'asia' };
const en = w('valorant ranked'); ok(en > 0, 'English fits the Americas'); for (const [t, l] of T) if (l && l !== 'en') ok(w(t, 'en') < 0, 'Americas: a non-English title goes after English although the stream is set to English: ' + t);
for (const [t, l] of T) if (l && !['en', 'es', 'pt'].includes(l)) ok(w(t, 'en') < -.5, 'Americas: neither English, Spanish nor Portuguese goes last: ' + t);
ok(w('ranked', 'ja') < w('ranked', 'es') && w('ranked', 'es') < w('ranked', 'other') && w('ranked', 'other') < en, 'Americas: English, unknown, Spanish, the rest');
for (const l of ['en', 'fr', 'de', 'tr', 'es', 'it', 'pl', 'ru', 'ar']) ok(w('ranked', l, [], em) > 0, 'EMEA first: ' + l); for (const l of ['ja', 'ko', 'zh', 'th', 'id', 'vi']) ok(w('ranked', l, [], em) < -.5 && w('ranked', l, [], as) > 0, 'Asia first, EMEA last: ' + l);
ok(w('ranked', 'en', [], as) < 0 && w('ranked', 'en', [], as) > w('ranked', 'de', [], as), 'Asia: English after the local languages, before the rest');
ok(w('best warden EU | !bb !tg') < en, 'names another region *'); ok(w('LIVE EVERYDAY @1PM EST') > en, 'American time zone *'); ok(w('EMEA ranked', 'en', [], em) > w('ranked', 'en', [], em), 'names your region');
ok(w('bom dia na ranked com os amigos', 'pt') === w('ranked', 'pt'), '“na” is a Portuguese word, not North America');
ok(w('ランク配信', 'ja', [], {}) === 0 && w('x', 'ja', [], null) === 0, 'nothing set: nothing changes');
for (const t of T) for (const l of ['en', 'ja', 'other']) for (const r of ['am', 'emea', 'asia']) ok(Math.abs(w(t[0], l, ['EU', 'NA'], { region: r })) <= 2, 'limited');
for (const [o, n2] of [['na', 'am'], ['latam', 'am'], ['br', 'am'], ['eu', 'emea'], ['ap', 'asia'], ['kr', 'asia'], ['emea', 'emea']]) { const u = upgrade({ region: o, lang: 'en', rank: 'Gold' }); ok(u.region === n2 && u.rank === 'Gold' && !('lang' in u), 'older settings carry over: ' + o); } ok(upgrade(null) === null && upgrade({ lang: 'en' }).region === null, 'nothing to carry over');
const R = [['washed asc player pov!', 'Ascendant'], ['Valorant til Immo (Road to Rad) {Console Valorant} (lonely)', null], ['Can I get to Ascendant?', null], ['#1 Ex Radiant Pushes For Top 10', null], ['GAME DE RANKUP IMMO2 PITIE RIOT !maxesport !discord !rank 🌸', 'Immortal'], ['no tengo laburo hasta enero = valorant hasta ma muerte dia ☀️ 2 🔥', null], ['LES DERNIERS 5 STACK DE 2026...', null], // *
  ['Road to Radiant', null], ['radiant gameplay', 'Radiant'], ['silver to radiant', 'Silver'], ['iron, gold and immortal players', null], ['Plat 3 grind', 'Platinum'], ['diamond/ascendant lobbies', 'Ascendant'], ['peak immortal chill', null], ['イモータル目指す', null], ['レディアントのランク', 'Radiant'], ['!gold !rank ranked', null], ['Golden hour ranked', null], ['Ironman mode', null], ['hoy plata o plomo', null], ['subindo rumo ao radiante', null], ['Immortal? maybe', null], ['push to gold 2', null], ['다이아 랭크', 'Diamond']];
for (const [t, r] of R) { const g = rankOf(t); ok((g ? RANKS[Math.round(g.r)] : null) === r, `${t} -> ${g && RANKS[Math.round(g.r)]}, expected ${r}`); }
ok(RANKS[rankOf('Cant Stop Scrolling', ['english', 'radiant', 'clove']).r] === 'Radiant' && !rankOf('Cant Stop Scrolling', ['radiant']).sure, 'rank as a tag *'); ok(rankOf('ranked', ['roadtoradiant', 'Ranked']) === null, 'longer tags are not a rank');
const me = { ...am, rank: 'Gold' };
ok(w('radiant gameplay', 'en', [], me) < w('ranked', 'en', [], me) && w('gold 2 ranked', 'en', [], me) > w('ranked', 'en', [], me), 'rank shifts the weight');
ok(w('radiant gameplay', 'en', [], me) > 0, 'a wrong rank never outweighs region and language'); ok(w('ranked', 'en', [], me) === w('ranked'), 'no rank stated: nothing changes');
console.log(n, 'fit tests passed');
