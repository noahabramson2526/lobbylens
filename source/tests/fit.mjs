// Region and language guesses. Titles marked * are real ones seen on Twitch on 2026-12-29.
import assert from 'assert'; import { fit, titleLang } from '../src/fit.js';
let n = 0; const ok = (c, m) => { assert(c, m); n++; };
const T = [['bf tries to coach me ( except i don\'t listen)', 'en'], ['Losing is learning, but winning is always the goal.', 'en'], ['Can I get to Ascendant?', 'en'], ['no tengo laburo hasta enero = valorant hasta ma muerte dia ☀️ 2 🔥', 'es'], ['strimuje valorant dopoki nie wyjde z blokow', 'pl'], ['🎀 Aim Var mı? Birazdan Öğreneceğiz! | !dc !insta', 'tr'],
  ['RANKED TOUTE LA NOCHE !!! | !hyperx !gamepass !don', 'fr'], ['LES DERNIERS 5 STACK DE 2026... !giveaway 30 000 VALORANT POINTS', 'fr'], ['【VCR Story】Day14 広島の龍', 'ja'], ['【宓Iseri】我已拿到huh貓貓 happyyyyyyy ft. 阿毛、朔、有禮、小魚', 'zh'], ['Valo chill', null], ['1', null], ['huss huss huss', null], ['valorant ranked', null], ['VALO 😬', null], ['Cant Stop Scrolling', null],
  ['last stream before mini break! will be gone from 12/30-1/4 monka', 'en'], ['washed asc player pov!', null], ['A DEMON REBORN', null]]; // *
for (const [t, l] of T) ok(titleLang(t) === l, `${t} -> ${titleLang(t)}, expected ${l}`);
const na = { region: 'na', lang: 'en' }, w = (title, lang = 'en', tags = [], me = na) => fit({ title, lang, tags }, me).w;
ok(w('valorant ranked') > 0, 'plain English stream fits North America');
for (const [t, l] of T) if (l && l !== 'en') ok(w(t, 'en') < -.5, 'non-English title goes last although the stream is set to English: ' + t);
ok(w('ranked', 'ja') < -.5, 'no words in the title: the language setting decides');
ok(w('best warden EU | !bb !tg') < w('valorant ranked'), 'names another region *'); ok(w('LIVE EVERYDAY @1PM EST') > w('valorant ranked'), 'American time zone *');
ok(w('bom dia na ranked com os amigos', 'pt', [], { region: 'br', lang: 'pt' }) > .5, '“na” is a Portuguese word, not North America');
ok(w('ranked', 'es', [], { region: 'na', lang: 'es' }) > w('ranked', 'es'), 'your own language is never unusual');
ok(w('heute ranked mit freunden', 'de', [], { region: 'eu', lang: 'en' }) > 0, 'German fits Europe'); ok(w('ランク配信', 'ja', [], { region: 'ap' }) > 0, 'Japanese fits Asia Pacific');
ok(w('ランク配信', 'ja', [], {}) === 0 && w('x', 'ja', [], null) === 0, 'nothing set: nothing changes'); ok(w('ranked', 'other') === 0 || w('ranked', 'other') >= 0, 'unknown language is not held against anyone');
for (const t of T) for (const l of ['en', 'ja', 'other']) for (const r of ['na', 'eu', 'ap', 'kr', 'br', 'latam']) ok(Math.abs(w(t[0], l, ['EU', 'NA'], { region: r, lang: 'en' })) <= 2, 'limited');
console.log(n, 'fit tests passed');
