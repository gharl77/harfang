// Envois programmés : ce qui attend sur le serveur, avec annulation.
import { S, fail, role, syncSoon } from './app.js';
import { bind, ref } from './jmap.js';
import { dialog, fullDate, h, t, toast, who } from './ui.js';

// ---------- envois programmés ----------
export async function scheduledDialog() {
  const box = h('div.acct-list', h('p.muted', t('Chargement…')));
  const run = bind(), acc = S.acc;
  const load = async () => {
    try {
      const r = await run([['EmailSubmission/query', { accountId: acc, filter: { undoStatus: 'pending' } }, 'q'],
        ['EmailSubmission/get', { accountId: acc, '#ids': ref('q', 'EmailSubmission/query', '/ids'), properties: ['emailId', 'sendAt', 'undoStatus'] }, 's'],
        ['Email/get', { accountId: acc, '#ids': ref('s', 'EmailSubmission/get', '/list/*/emailId'), properties: ['subject', 'to'] }, 'e']]);
      const mail = new Map(r.e.list.map((e) => [e.id, e]));
      const rows = r.s.list.filter((x) => x.undoStatus === 'pending').sort((a, b) => (a.sendAt < b.sendAt ? -1 : 1));
      box.replaceChildren(...(rows.length ? rows.map((x) => h('div.acct-row', h('span.acct-row-text', h('b', mail.get(x.emailId)?.subject || t('(sans objet)')),
        h('small', `${t('Partira {0}', fullDate(x.sendAt))} · ${(mail.get(x.emailId)?.to || []).map(who).join(', ')}`)),
        h('button.btn', { type: 'button', onclick: async () => {
          try {
            await run([['EmailSubmission/set', { accountId: acc, update: { [x.id]: { undoStatus: 'canceled' } } }, 'c']]);
            // Le message redevient un brouillon, pour être corrigé ou renvoyé.
            const drafts = role('drafts');
            if (drafts && mail.get(x.emailId)) await run([['Email/set', { accountId: acc, update: { [x.emailId]: { mailboxIds: { [drafts.id]: true }, 'keywords/$draft': true } } }, 'd']]).catch(() => {});
            toast(t('Envoi annulé : le message est dans les brouillons')); load(); syncSoon();
          } catch (e) { fail(e); }
        } }, t('Annuler l’envoi')))) : [h('p.muted', t('Aucun envoi programmé.'))]));
    } catch (e) { box.replaceChildren(h('p.form-error', t(e.message))); }
  };
  load();
  await dialog({ title: t('Envois programmés'), ok: t('Fermer'), cancel: null, body: box });
}

