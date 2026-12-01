// Un message annonce-t-il une pièce jointe ? On le lit proposition par proposition : celle qui remercie, qui répond à un envoi ou qui
// en réclame un parle de la pièce jointe de quelqu'un d'autre.
const FILE = '(?:fichiers?|documents?|docs?|photos?|images?|factures?|devis|soumissions?|rapports?|contrats?|copies?|versions?|formulaires?|releves?|listes?|plans?|cv|pdf)';
const MAIL = '(?:courriels?|courrier|messages?|mails?|e-?mails?|envoi|note)';
const any = (...list) => new RegExp(list.join('|'), 'u');
const MENTION = any('\\bci-?joint', '\\bci-?annex', '\\bpieces?[ -]+jointes?\\b', '(?:^|\\b(?:en|voir|cf\\.?|la|les|une|des|avec) )p\\.?j\\.?s?(?![\\p{L}\\p{N}])', `\\b${FILE} (?:en )?(?:piece )?(?:joint|annex|attach)e?s?\\b`,
  `\\ben annexe\\b(?! (?:du?|des|de la|d'|aux?|a)\\b(?! ?(?:ce|cette|mon|notre|present) ${MAIL}))`, '\\ben (?:attache|fichier joint|document joint)\\b', `\\battachee?s? a (?:ce|mon|notre|cet) ${MAIL}`,
  "\\b(?:je|nous) (?:vous |te |t'|lui |leur )?(?:joins|joignons)\\b", '\\b(?:vous trouverez|tu trouveras|veuillez trouver|trouvez) (?:ci-?)?(?:joint|annex|attach)',
  `\\battach(?:ed|ments?)\\b(?! to\\b(?! (?:this|the|my|our) ${MAIL}))`, "\\b(?:please find|find|see|is|are|have|i've|we've) enclosed\\b", '\\benclosed (?:is|are|please|you|find|the|a|an|my|our|file|document|photo|report|invoice|contract|copy)\\b', "\\b(?:i|we)(?:'m|'re| am| are) attaching\\b");
// Ce que la personne fait elle-même, là, dans ce message.
const OWN = any("\\b(?:je|j'|nous|on)\\b.{0,30}\\b(?:envoie|envoi|envoyons|renvoie|renvoyons|transmets|transmettons|joins|joignons|fais (?:suivre|parvenir)|faisons (?:suivre|parvenir)|mets|mettons|ajoute|ajoutons|retourne|retournons|attache|attachons)\\b",
  "\\b(?:i|we)(?:'m| am|'ve| have|'re| are|'ll| will)? (?:just |also |now )?(?:send|sending|attach|attached|attaching|forward|forwarding|include|including|included|enclose|enclosing|resend|resending)\\b");
const THANKS = any("\\b(?:merci|remerci\\p{L}*)\\b.{0,30}\\b(?:pour|de (?:la|le|l'|ta|ton|tes|votre|vos|cette|ce|ces|cet)\\b)", "\\b(?:thank(?:s| you)|thx)\\b.{0,20}\\bfor (?:the|your|this|that|those|these|sending)\\b",
  "\\b(?:ai|as|a|avons|avez|ont|avais|avait|avions|aviez)(?:-(?:tu|vous|t-il|t-elle|t-on))? (?:bien |pas |jamais |deja |enfin |tous |toutes )*(?:recue?s?|ouvert|vu|lu|regarde|consulte|parcouru|imprime|telecharge)\\b", "\\b(?:received|receive|got|get)\\b", "\\bi(?:'ve| have)? (?:just |already )?(?:read|saw|seen|looked at|opened|checked|downloaded|printed)\\b");
// Ce qui en réclame une, ou dit que celle d'un autre manque ou ne s'ouvre pas.
const ASKS = any("\\b(?:m'|me |nous |moi )(?:l'|le |la |les )?(?:re)?(?:envoy|envoi|transm|faire (?:suivre|parvenir)|partag)", '\\b(?:renvoy|renvoie|renvoi)', "\\b(?:pas|aucune?|sans|manqu\\p{L}*) (?:de |d'|la |le |l'|les )?(?:\\p{L}+ )?(?:pieces?|fichiers?|documents?|p\\.?j)", '\\b(?:pieces?|fichiers?|documents?)\\b.{0,20}\\b(?:manqu|vides?\\b|illisibles?|corromp|endommag|absente?s?)',
  "\\b(?:pas|plus|jamais|impossible|incapable|difficile)\\b.{0,25}\\b(?:ouvr|affich|acced|telecharg|lire\\b)", '\\b(?:ouvr|affich|telecharg)\\p{L}* (?:pas|plus|mal)\\b', '\\b(?:ta|tes|votre|vos) (?:\\p{L}+ )?pieces? jointes?', '\\b(?:ton|tes|votre|vos) (?:fichiers?|documents?) joints?', '(?:joint|annex|attach)e{0,2}s? a (?:ton|ta|votre|vos|son|leur)\\b', "\\b(?:tu as|t'as|vous avez|avez-vous|as-tu) oubli", "\\bque (?:tu|vous) (?:m'|nous )?(?:as|avez|a) (?:envoy|transm|fait)",
  '\\bsend (?:me|us|it|the|that|your)\\b', '\\bre-?send\\b', '\\bagain\\b', "\\b(?:can't|cannot|can not|couldn't|could not|unable to|won't|doesn't|does not|isn't|not able to|don't|do not)\\b.{0,25}\\b(?:open|see|read|find|view|download|load|display)\\b", '\\b(?:no|without|missing)\\b.{0,12}\\battach', '\\byour attach', "\\byou (?:forgot|sent|didn't|did not)\\b", '\\battachments?\\b.{0,20}\\b(?:missing|empty|corrupt|blank)');
const FIGURE = /\b(?:je|nous) (?:joins|joignons) (?:ma voix|mes (?:remerciements|voeux|voix|salutations|felicitations|excuses)|nos (?:voix|voeux|remerciements|felicitations|salutations|excuses)|les deux bouts)/;
export function offersFile(text) {
  const bare = String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘]/g, "'").replace(/[^\S\n]+/g, ' ').replace(/œ/g, 'oe');
  return bare.split(/[,;:()\n]|[.!?…]+(?=\s|$)/).map((x) => x.trim()).some((x) => MENTION.test(x) && !FIGURE.test(x) && (OWN.test(x) || (!THANKS.test(x) && (/\bci-?(?:joint|annex)|\bfind (?:attached|enclosed)|\bsee attached|^attached (?:is|are)\b/.test(x) || !ASKS.test(x)))));
}
