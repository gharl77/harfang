// Envois retenus quelques secondes, le temps de pouvoir les annuler. C'est Harfang qui attend, pas la page : le message part à
// l'heure dite même si elle se ferme, ou si l'appareil perd le réseau. Rien n'est écrit sur le disque ; à l'arrêt de Harfang,
// tout part aussitôt.
const MOST = 60, FEW = 20;      // secondes d'attente au plus ; envois retenus au plus, par personne
const TOLD = 10 * 60e3;         // le résultat reste à disposition de la page ce temps-là
const KEPT = 24 * 3600e3;       // … et un échec que personne n'a vu, jusqu'au lendemain

export function createHolds({ HttpError, log, mask, track }) {
  const all = new Map(); // personne et envoi → { state, at, … }
  const keyOf = (who, id) => who + '\0' + id;
  const mine = (who) => [...all].filter(([k]) => k.startsWith(who + '\0')).map(([, h]) => h);
  setInterval(() => { const now = Date.now(); for (const [k, h] of all) if ((h.state === 'done' && now - h.over > (h.told || !h.why ? TOLD : KEPT)) || (h.state === 'cancelled' && now - h.at > TOLD)) all.delete(k); }, 60e3).unref();

  // Ce qui n'a pas marché, s'il y a lieu : un refus du serveur, ou de l'un des destinataires.
  function whyOf(answer) {
    for (const [name, args = {}] of Array.isArray(answer?.methodResponses) ? answer.methodResponses : []) {
      if (!args || typeof args !== 'object') continue;
      if (name === 'error') return args.description || args.type || 'erreur';
      const bad = args.notCreated && Object.values(args.notCreated)[0];
      if (bad) return bad.description || bad.type || 'refusé';
      for (const c of Object.values(args.created || {})) {
        const no = Object.entries(c?.deliveryStatus || {}).filter(([, d]) => d?.delivered === 'no').map(([email]) => email);
        if (no.length) return 'Le serveur d’envoi a refusé ces adresses. Les autres destinataires ont reçu le message. ' + no.join(', ');
      }
    }
    return answer?.methodResponses ? '' : 'réponse illisible';
  }
  function fire(h) {
    if (h.state !== 'wait') return h.job;
    clearTimeout(h.timer);
    h.state = 'going';
    h.job = h.run().then((answer) => { h.answer = answer; h.why = whyOf(answer); }, (e) => { h.error = e; h.why = e.message; })
      .finally(() => { h.state = 'done'; h.over = Date.now(); h.run = null; if (h.why) log('warn', 'envoi.retenu-echec', { utilisateur: mask(h.who), raison: h.why }); });
    track(h.job);
    return h.job;
  }
  const answer = async (h) => {
    await fire(h);
    if (h.error) throw h.error;
    return h.answer;
  };
  return {
    // « run » fait l'envoi et rend la réponse du serveur ; « emailId » : le brouillon en question.
    add(who, id, { seconds, emailId, run, name }) {
      const key = keyOf(who, id), had = all.get(key);
      if (had?.state === 'cancelled') throw new HttpError(409, 'Envoi annulé');
      if (had) return;
      if (mine(who).filter((h) => h.state === 'wait').length >= FEW) throw new HttpError(429, 'Trop de demandes : réessayez dans un instant');
      const h = { id, who: name, emailId, run, state: 'wait', at: Date.now(), told: false, why: '' };
      h.timer = setTimeout(() => fire(h), Math.min(MOST, Math.max(1, Number(seconds) || 5)) * 1000);
      all.set(key, h);
    },
    // Rend faux si l'envoi est déjà en route. Annulé avant même d'être arrivé, il ne partira pas non plus.
    cancel(who, id) {
      const h = all.get(keyOf(who, id));
      if (h && h.state !== 'wait') return h.state === 'cancelled';
      // L'envoi retenu lui-même passe à « annulé » : une page qui en attendait le résultat cesse d'attendre, et ce qu'il fallait
      // pour l'envoyer (les identifiants) n'est plus gardé.
      if (h) { clearTimeout(h.timer); h.state = 'cancelled'; h.at = Date.now(); h.run = null; return true; }
      // Annulé avant d'être arrivé : on s'en souvient, dans une limite par personne.
      if (mine(who).length >= FEW * 10) return true;
      all.set(keyOf(who, id), { id, state: 'cancelled', at: Date.now() });
      return true;
    },
    async now(who, id) {
      const h = all.get(keyOf(who, id));
      if (!h || h.state === 'cancelled') throw new HttpError(404, 'Envoi introuvable');
      return answer(h);
    },
    // Attend l'heure dite, puis le résultat.
    async result(who, id) {
      const h = all.get(keyOf(who, id));
      if (!h || h.state === 'cancelled') throw new HttpError(404, 'Envoi introuvable');
      while (h.state === 'wait') await new Promise((r) => setTimeout(r, 100));
      if (h.state === 'cancelled' || all.get(keyOf(who, id)) !== h) throw new HttpError(404, 'Envoi introuvable');
      return answer(h);
    },
    // La page dit elle-même qu'elle a lu le résultat : une réponse se perd en route, si l'on ferme Harfang à ce moment-là.
    seen(who, id) { const h = all.get(keyOf(who, id)); if (h) h.told = true; return {}; },
    // Les échecs que la personne n'a pas pu voir.
    unseen: (who) => mine(who).filter((h) => h.state === 'done' && h.why && !h.told && Date.now() - h.over > 3000).map(({ id, emailId, why }) => ({ id, emailId, why })),
    flush: () => Promise.allSettled([...all.values()].filter((h) => h.state === 'wait').map(fire)),
  };
}
