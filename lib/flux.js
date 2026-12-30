// Le flux en direct d'un serveur JMAP (RFC 8620, « EventSource ») : il y dit ce qui change, au moment où cela change. Pour la page
// (voir « /api/events » dans server.js) et pour l'écoute qui prévient les appareils (voir watch.js).
// Un proxy placé devant le serveur de courriel (nginx, avec ses réglages d'origine) garde souvent une réponse jusqu'à ce qu'elle soit
// assez longue ou finie. Les avis, tout petits, y restent : le flux est ouvert, et muet. On le reconnaît à ce que même les battements
// demandés au serveur n'arrivent pas. On demande alors au serveur de finir sa réponse après chaque avis (« closeafter=state », prévu par
// la norme pour ce cas), ce qui oblige le proxy à la remettre ; puis on redemande aussitôt.
const TIMES = {
  quiet: 70e3,  // rien du tout depuis l'ouverture, alors que le serveur bat toutes les trente secondes : le flux est retenu
  dead: 100e3,  // plus rien, après avoir entendu quelque chose : le flux est mort
  renew: 280e3, // une attente muette est refaite avant que « fetch » (cinq minutes) ou un intermédiaire n'y renonce
  live: 45e3,   // un battement arrivé aussi tôt, sans que la réponse finisse, n'a pas été retenu : le proxy laisse de nouveau passer
  sure: 1500,
  brief: 1000, pause: 1000, most: 60e3, // une réponse finie aussitôt, plusieurs fois de suite : on espace
};
const BEAT = 30, LARGE = 256 * 1024;
// Pour les essais : des attentes plus courtes.
export const FLUX_TEST = Number(process.env.FLUX_TEST_MS) > 0 ? { quiet: Number(process.env.FLUX_TEST_MS) } : {};
const held = new Set(); // serveurs dont un proxy retient le flux

export const isState = (block) => /^event: ?state\r?$/m.test(block);
// Un avis qui ne dit pas quoi : quelque chose a pu changer pendant qu'on n'écoutait pas.
export const UNSURE = 'event: state\ndata: {"changed":{}}';

// Écoute jusqu'à ce que le flux finisse (rend alors la main : à l'appelant de rouvrir, comme il l'entend) ou échoue (lève une
// erreur). « say(bloc) » reçoit chaque avis, entier. « get(adresse, { signal }) » fait la demande. « note() » : un proxy vient d'être reconnu.
// « tries » : échouer après autant d'attentes de suite finies en erreur (un proxy qui renonce, ou un serveur qui ne répond plus : à
// l'appelant de s'en assurer).
export async function listen(url, { get, say, signal, note = () => {}, times = {}, tries = Infinity }) {
  const T = { ...TIMES, ...times }, host = new URL(url.replace(/\{\w+\}/g, '')).origin;
  const target = (after) => url.replace('{types}', '*').replace('{closeafter}', after).replace('{ping}', String(BEAT));
  let gap = false, brief = 0, last = '', sick = 0; // « sick » : attentes finies en erreur, de suite
  while (!signal.aborted) {
    const each = held.has(host), ac = new AbortController(), stop = () => ac.abort(), t0 = Date.now();
    let timer, proof, why = '', heard = false, beats = false, told = false, same = false, r = null, reader = null, over = false;
    // Le flux passe. Un serveur qui bat puis se tait longtemps ne répond plus ; d'un serveur qui ne bat jamais, on n'en sait rien.
    const passes = () => { heard = true; if (each) held.delete(host); clearTimeout(timer); if (beats) wait(T.dead, 'dead'); };
    const wait = (ms, reason) => { clearTimeout(timer); timer = setTimeout(() => { why = reason; ac.abort(); reader?.cancel().catch(() => {}); }, ms); };
    signal.addEventListener('abort', stop);
    wait(each ? T.renew : T.quiet, each ? 'renew' : 'held');
    try {
      const asked = get(target(each ? 'state' : 'no'), { signal: ac.signal });
      if (gap) { gap = false; say(UNSURE); }
      r = await asked;
      // Le proxy a renoncé lui-même à une réponse dont il ne voyait pas la fin : c'est aussi un flux retenu.
      if (r.status >= 500 && Date.now() - t0 >= T.quiet / 4) { why ||= each ? 'renew' : 'held'; r.body?.cancel().catch(() => {}); if (++sick >= tries) throw new Error('flux refusé (' + r.status + ')'); } else {
        if (!r.ok || !r.body) { r.body?.cancel().catch(() => {}); throw new Error('flux refusé (' + r.status + ')'); }
        reader = r.body.getReader(); sick = 0;
        const text = new TextDecoder();
        let rest = '';
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          rest += text.decode(value, { stream: true });
          const blocks = rest.split(/\r?\n\r?\n/);
          rest = blocks.pop();
          if (rest.length > LARGE) throw new Error('flux illisible');
          const news = blocks.some(isState);
          told ||= news;
          if (news) { const b = blocks.findLast(isState); same = b === last; last = b; }
          beats ||= blocks.some((b) => /^event: ?ping\r?$/m.test(b));
          // En mode « après chaque avis », ce qui arrive avec la fin de la réponse ne prouve rien.
          if (!each || heard) passes(); else if (!news && !proof && Date.now() - t0 < T.live) proof = setTimeout(passes, T.sure);
          if (news && !heard) clearTimeout(proof);
          for (const b of blocks) if (b.trim()) say(b);
        }
        over = true;
      }
    } catch (e) {
      if (signal.aborted) return;
      if (sick >= tries) throw e;
      if (!why) {
        // Coupé par un intermédiaire au bout d'une longue attente muette : rien d'anormal, on redemande.
        if (!each || heard || e.status || /^flux /.test(e.message) || Date.now() - t0 < T.quiet / 4) throw e;
        why = 'renew';
      }
    } finally { clearTimeout(timer); clearTimeout(proof); signal.removeEventListener('abort', stop); if (!over) ac.abort(); }
    if (signal.aborted) return;
    if (why === 'held') { if (!held.has(host)) { held.add(host); note(new URL(host).host); } gap = true; continue; }
    if (why === 'renew') { gap = true; continue; }
    if (!each || why) return; // un flux ordinaire, fini ou mort
    gap = true; // entre deux demandes, personne n'écoute
    if (heard) continue; // le proxy ne retient plus rien : de nouveau un flux ordinaire
    // Finie aussitôt, plusieurs fois : une rafale, ou un serveur qui envoie un avis dès l'ouverture (le même, alors, à chaque fois).
    // On ne tourne pas à vide.
    brief = same || Date.now() - t0 < T.brief ? brief + 1 : 0;
    if (brief > 2 || !told) {
      const ms = Math.min(T.most, (told ? 1 : 5) * T.pause * 2 ** Math.min(10, Math.max(0, brief - 3)));
      await new Promise((go) => { const end = () => { clearTimeout(t); signal.removeEventListener('abort', end); go(); }, t = setTimeout(end, ms); signal.addEventListener('abort', end); });
    }
  }
}
