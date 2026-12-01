// Exporter un dossier en un fichier « .mbox », et en importer un : c'est la page qui lit le fichier et dépose les messages, pour pouvoir
// suivre, arrêter, et reprendre plus tard sans doublons.
import { S, boxName, fail, refreshBoxes, syncSoon, working } from './app.js';
import { bind, mailPath, setEmails, upload } from './jmap.js';
import { splitter, tidyMessage } from './mbox.js';
import { dialog, h, t, toast, undoLabel } from './ui.js';

const LOT = 10, KNOWN = 60000; // messages rangés à la fois ; au-delà, on ne vérifie plus ce que le dossier a déjà
export function exportBox(b) {
  h('a', { href: `${mailPath('/export')}?box=${encodeURIComponent(b.id)}&name=${encodeURIComponent(boxName(b))}`, download: '' }).click();
  toast(b.totalEmails > 200 ? t('Le téléchargement commence. Un gros dossier prend du temps : gardez Harfang ouvert.') : t('Le téléchargement commence.'), { timeout: 8000 });
}
// Les numéros des messages que le dossier a déjà.
async function already(run, accountId, box, state) {
  const known = new Set();
  for (let position = 0; state.on && position < KNOWN;) {
    const r = await run([['Email/query', { accountId, filter: { inMailbox: box }, sort: [{ property: 'receivedAt', isAscending: false }], position, limit: 500 }, 'q'], ['Email/get', { accountId, '#ids': { resultOf: 'q', name: 'Email/query', path: '/ids' }, properties: ['messageId'] }, 'e']]);
    for (const e of r.e.list) if (e.messageId?.[0]) known.add(e.messageId[0]);
    if (!r.q.ids.length) break;
    position += r.q.ids.length;
  }
  return known;
}
export async function importDialog(b) {
  if (S.work) return toast(t('Une opération est déjà en cours.'), { error: true });
  const picker = h('input.field', { type: 'file', multiple: true, required: true, accept: '.mbox,.mbx,.eml,message/rfc822,application/mbox' });
  const ok = await dialog({ title: t('Importer dans « {0} »', boxName(b)), ok: t('Importer'), body: h('div.form-grid',
    h('p.muted', t('Un fichier .mbox (exporté de Harfang, Thunderbird, Apple Mail, Google…) ou des messages .eml. Chaque message garde sa date ; ceux que le dossier a déjà ne sont pas répétés.')), h('label.stack', h('span', t('Fichiers')), picker)) });
  const files = [...(picker.files || [])];
  return ok && files.length ? importFiles(files, b) : undefined;
}
async function importFiles(files, b) {
  const run = bind(), acc = S.acc, gen = S.gen, most = S.session.maxSizeUpload || 25e6, state = { on: true }, here = () => gen === S.gen, size = files.reduce((n, f) => n + f.size, 0) || 1;
  const made = [], tally = { already: 0, big: 0, refused: 0, odd: 0, why: '' };
  let read = 0, broken = null, lot = [], known = new Set();
  const say = () => { if (here()) working(t('Importation : {0} messages ({1} %)', made.length, Math.min(100, Math.floor(read / size * 100))), () => { state.on = false; }); };
  // Deux dépôts à la fois ; puis ils sont rangés ensemble.
  const put = async (m) => { for (let turn = 0; ; turn++) { try { return (await upload(new File([m.data], 'message.eml', { type: 'message/rfc822' }), run.base)).blobId; } catch (e) { if (!e.net || turn > 3 || !state.on) throw e; await new Promise((go) => setTimeout(go, 3000 * (turn + 1))); } } };
  const file = async () => {
    const todo = lot;
    lot = [];
    if (!todo.length) return;
    const ids = new Array(todo.length), next = { i: 0 };
    await Promise.all([0, 1].map(async () => { while (next.i < todo.length) { const i = next.i++; ids[i] = await put(todo[i]); } }));
    const emails = Object.fromEntries(todo.map((m, i) => ['m' + i, { blobId: ids[i], mailboxIds: { [b.id]: true }, keywords: m.keywords, ...(m.receivedAt ? { receivedAt: m.receivedAt } : {}) }]));
    const r = (await run([['Email/import', { accountId: acc, emails }, 'i']]).catch((e) => { if (e.jmap) return { i: { created: e.jmap.done.i?.created || {}, notCreated: e.jmap.done.i?.notCreated } }; throw e; })).i;
    made.push(...Object.values(r.created || {}).map((x) => x.id));
    for (const x of Object.values(r.notCreated || {})) { if (x.type === 'alreadyExists') tally.already++; else { tally.refused++; tally.why ||= x.description || x.type; } }
  };
  try {
    say();
    known = await already(run, acc, b.id, state);
    for (const f of files) {
      const s = splitter(), reader = f.stream().getReader();
      const take = async (list) => {
        for (const raw of list) {
          if (!state.on) return;
          const m = tidyMessage(raw.data, raw.line);
          if (m.gone) continue; // effacé, mais encore dans le fichier
          if (!m.looks) { tally.odd++; continue; }
          if (m.data.length > most) { tally.big++; continue; }
          if (m.messageId && known.has(m.messageId)) { tally.already++; continue; }
          if (m.messageId) known.add(m.messageId);
          lot.push(m);
          if (lot.length >= LOT || lot.reduce((n, x) => n + x.data.length, 0) > 8e6) { await file(); say(); }
        }
      };
      for (;;) {
        const { done, value } = await reader.read();
        if (!state.on) { reader.cancel().catch(() => {}); break; }
        if (done) { await take(s.end()); break; }
        read += value.length;
        await take(s.push(value));
      }
      await file();
      if (!state.on) break;
    }
  } catch (e) { broken = e; }
  if (here()) { working(''); syncSoon(); }
  refreshBoxes();
  const n = made.length, notes = [tally.already > 1 ? t('{0} étaient déjà là', tally.already) : tally.already ? t('1 était déjà là') : '', tally.big ? t('trop gros pour le serveur : {0}', tally.big) : '', tally.refused ? t('refusés : {0} ({1})', tally.refused, t(tally.why)) : '', tally.odd ? t('illisibles : {0}', tally.odd) : ''].filter(Boolean);
  if (broken) fail(broken);
  const text = [n > 1 ? t('{0} messages importés dans « {1} »', n, boxName(b)) : n ? t('1 message importé dans « {0} »', boxName(b)) : t('Aucun message importé'), ...notes].join(' · ') + (broken || !state.on ? ' · ' + t('Interrompu : recommencez quand vous voudrez, rien ne sera répété.') : '');
  toast(text, { error: !n && !tally.already, timeout: 20000, ...(n ? { action: { label: undoLabel(), fn: async () => { try { await setEmails(run, acc, { destroy: made }); toast(t('C’est annulé.')); } catch (e) { fail(e); } if (here()) syncSoon(); } } } : {}) });
}
