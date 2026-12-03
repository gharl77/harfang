// La langue dans laquelle un texte semble écrit : de quoi proposer de traduire un message (voir traduction.js) sans rien
// envoyer nulle part. Une écriture propre à une langue se reconnaît à ses lettres ; pour l'alphabet latin, on compte les
// petits mots les plus courants de chaque langue. Dans le doute, rien : le menu du message permet toujours de traduire.
// Ici aussi, de quoi découper un texte simple pour le traduire, puis le remettre (voir traduction.js).

// Les écritures d'une seule langue (ou presque). Le japonais mêle les caractères chinois à ses syllabaires : ceux-ci tranchent.
const SCRIPTS = [
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ['zh', /\p{Script=Han}/gu], ['ko', /\p{Script=Hangul}/gu],
  ['ru', /\p{Script=Cyrillic}/gu], ['el', /\p{Script=Greek}/gu], ['he', /\p{Script=Hebrew}/gu], ['ar', /\p{Script=Arabic}/gu],
  ['hi', /\p{Script=Devanagari}/gu], ['bn', /\p{Script=Bengali}/gu], ['ta', /\p{Script=Tamil}/gu], ['th', /\p{Script=Thai}/gu],
  ['hy', /\p{Script=Armenian}/gu], ['ka', /\p{Script=Georgian}/gu],
];
// Les mots qui reviennent le plus dans chaque langue. Un mot commun à plusieurs langues compte pour chacune.
const WORDS = Object.fromEntries(Object.entries({
  en: 'the and of to is you that it for with this are was have be your will not we our from at by please can if or all has but they would there been which what my about any just here these those should could than then them their us as so does did had were i he she his her its who thank thanks',
  fr: 'le la les des est et une un du pour que qui dans pas vous nous sur avec ce cette ces sont au aux mais par plus être été votre vos je il elle ils ou où on ne se sa son ses leur leurs tout très bien aussi fait comme si y en d l qu c n s j merci bonjour',
  es: 'el los las del es y en una por con para que no se su sus al lo como más pero le está este esta estos usted ustedes son muy también hay ha sido gracias hola cuando donde porque nuestro nuestra puede todo todos sobre entre desde hasta ya',
  pt: 'o os as do da dos das em um uma para com não que se por mais na no nos nas ao aos é você vocês mas seu sua foi ser está são também obrigado obrigada olá quando onde porque nosso nossa pode tudo todos sobre entre desde até já isso isto muito pelo pela',
  it: 'il di che è e la per un una non sono con del della delle dei degli le gli si da al alla alle nel nella ma ci come anche più questo questa ha lo grazie ciao quando dove perché nostro nostra può tutto tutti sul sulla tra fra già molto essere stato',
  de: 'der die das und ist nicht ein eine einen zu den dem mit sich des auf für im von sie wir ich es auch werden bei oder sind ihr ihre haben wird kann dass wie aus nach noch nur aber über uns unser unsere vielen dank hallo bitte wenn',
  nl: 'de het een en van ik te dat die is niet op je met zijn voor we maar ook als aan er bij om uw wij worden wordt dit deze naar hebben heeft kunt kan u jullie onze ons bedankt hallo graag wat nog wel geen moet',
  sv: 'och att det som en på är av för med till den har de inte om ett men var jag vi ni kan så från eller här vara du dig din ditt er ert era hej tack också när alla mycket skulle finns efter',
  da: 'og at det er en til på de med for af ikke som den har jeg vi kan vil eller fra men så her du dig din dit jer hej tak også når alle meget skal være blev efter hvis hvad',
  nb: 'og i det er en til på som å med for av ikke har de den jeg vi kan vil eller fra men så her du deg din ditt dere hei takk også når alle mye skal være ble etter hvis hva',
  pl: 'i w z na się nie do to że jest o jak ale po co tak za od dla przez są czy może jego jej już oraz który która które pan pani państwo dziękuję dzień dobry proszę będzie tylko jeszcze',
  cs: 'a je se na v že to s z do o jsem ale jak pro by si k jsou tak od po které který která není bude máte vám vás děkuji dobrý den prosím také jako jen ještě',
  tr: 'bir ve bu da de için ile çok ne olarak daha gibi ama en var mi değil olan sonra kadar her ben sen biz siz size sizin lütfen teşekkürler merhaba ederiz veya',
  ro: 'și în de la cu pe că nu o un este care din pentru sunt mai să ce se ca dar sau vă lui fost mulțumesc bună ziua acest această aceasta foarte poate',
  hu: 'a az és hogy nem egy is van meg de csak már el ki mint vagy ezt ez volt lesz kell még köszönjük köszönöm kérjük kérem üdvözlettel önnek ön',
  fi: 'ja on ei se että oli hän mutta ovat kun niin kuin myös tai jos voi sinun meidän olla ole tämä nämä kiitos hei teidän te me',
  id: 'yang dan di ini itu dengan untuk tidak dari dalam akan pada juga ke karena ada kami anda saya atau bisa sudah terima kasih silakan kita',
  vi: 'và của là có không được các cho với này những một trong người đã để khi tôi bạn chúng cảm ơn xin chào',
  ca: 'el la i de que a en per amb no els les una del és al als com però més aquest aquesta gràcies hola també molt són està pel seu seva',
}).map(([k, v]) => [k, new Set(v.split(' '))]));

// Ce qu'on regarde d'un texte : ni adresses, ni liens, ni chiffres.
const NOISE = /\bhttps?:\/\/\S+|\bwww\.\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|\d+/giu;

// Le code de la langue (« en », « ru »…), ou « » quand rien n'est sûr.
export function guessLang(input) {
  const text = String(input || '').slice(0, 6000).replace(NOISE, ' ');
  const letters = (text.match(/\p{L}/gu) || []).length;
  if (letters < 20) return '';
  const counts = SCRIPTS.map(([code, re]) => [code, (text.match(re) || []).length]);
  const count = (code) => counts.find(([c]) => c === code)[1];
  // Assez de syllabaires pour que ce soit du japonais (les caractères chinois y sont nombreux aussi).
  if (count('ja') >= 5 && count('ja') + count('zh') > letters / 2) return 'ja';
  const [top, n] = counts.filter(([c]) => c !== 'ja').sort((x, y) => y[1] - x[1])[0];
  if (n > letters / 2) {
    if (top === 'ru') return (text.match(/[іїєґ]/giu) || []).length >= 2 ? 'uk' : 'ru';
    if (top === 'ar') return (text.match(/[ٹڈڑںےھ]/gu) || []).length >= 2 ? 'ur' : (text.match(/[پچژگ]/gu) || []).length >= 2 ? 'fa' : 'ar';
    return top;
  }
  const latin = (text.match(/\p{Script=Latin}/gu) || []).length;
  if (latin < letters / 2) return '';
  const words = (text.toLowerCase().match(/\p{L}+/gu) || []).slice(0, 600);
  if (words.length < 6) return '';
  const score = Object.entries(WORDS).map(([code, set]) => [code, words.reduce((n, w) => n + (set.has(w) ? 1 : 0), 0)]).sort((x, y) => y[1] - x[1]);
  const [[best, hits], [, next]] = score;
  return hits >= 3 && hits >= words.length * 0.15 && hits >= next * 1.3 ? best : '';
}
// La langue elle-même, sans sa région : « pt-BR » → « pt ». LibreTranslate dit « pb » pour le portugais du Brésil.
export const baseLang = (code) => { const c = String(code || '').toLowerCase().split(/[-_]/)[0]; return c === 'pb' ? 'pt' : c; };

// ---------- le texte simple, à traduire ----------
// Ce qui vaut d'être traduit : des lettres, et pas seulement une adresse.
const ONLY_LINK = /^(?:https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)$/i;
export const worth = (s) => /\p{L}/u.test(s) && !ONLY_LINK.test(s.trim());
// Les adresses d'un texte, trouvées comme Harfang en fait des liens (voir « linked » dans mailview.js).
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const linksOf = (s) => {
  const e = esc(s);
  return [...(e.match(/\bhttps?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]]/g) || []), ...[...e.matchAll(/(^|[\s(<;])([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g)].map((m) => m[2])].sort().join('\n');
};
// Le texte « simple » : ses paragraphes, ses lignes. Une ligne coupée à 72 colonnes rejoint la suivante ; une citation (« > »)
// garde sa marque. Rend { parts, say } : les morceaux du texte, et ceux qui sont à traduire.
export function plainPieces(text) {
  const parts = [], say = [];
  const keep = (s) => { if (s) parts.push(s); };
  const tell = (s) => {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    keep(m[1]);
    if (worth(m[2])) { say.push(parts.length); parts.push(m[2]); } else keep(m[2]);
    keep(m[3]);
  };
  for (const para of String(text).split(/(\n[ \t]*(?:\n[ \t]*)+)/)) {
    if (!/\S/.test(para)) { keep(para); continue; }
    const lines = para.split('\n').map((l) => { const q = /^[ \t]*(?:>[ \t]?)*/.exec(l)[0]; return { q, rest: l.slice(q.length) }; });
    const mark = (l) => l.q.replace(/\s/g, ''), same = lines.every((l) => mark(l) === mark(lines[0]));
    if (lines.length > 1 && same && lines.slice(0, -1).every((l) => l.rest.trim().length >= 40)) {
      keep(lines[0].q); tell(lines.map((l) => l.rest.trim()).join(' '));
      continue;
    }
    lines.forEach((l, i) => { if (i) keep('\n'); keep(l.q); tell(l.rest); });
  }
  return { parts, say };
}
// Le texte simple, une fois traduit (« texts » : dans l'ordre de « say »). Rend { text, missed }. Un morceau qui manque, ou
// dont le traducteur a changé, ôté ou ajouté une adresse, reste tel qu'il était : un lien de la traduction mène toujours là
// où menait l'original.
export function plainBack({ parts, say }, texts) {
  const out = [...parts];
  let missed = 0;
  say.forEach((i, k) => { const x = texts[k]; if (typeof x === 'string' && linksOf(x) === linksOf(parts[i])) out[i] = x; else missed++; });
  return { text: out.join(''), missed };
}
