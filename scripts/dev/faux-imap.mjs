// Faux serveur IMAP, en mémoire, pour les essais : juste ce que Harfang utilise. Il sait ce qu'un vrai serveur ne
// laisse pas régler : la lenteur de chaque dossier (« slow ») ou du compte de ses messages (« lag »), le nombre de
// connexions permises, les dossiers refusés, les enregistrements qui tardent (« late ») ou coupent (« cutAppend »), une
// recherche sans accents (« ascii »), et la façon de faire de Gmail (étiquettes, « Tous les messages », identifiant commun aux copies d'un message).
// Tout compte, mot de passe « demo ».
import net from 'node:net';

const quote = (s) => (s == null ? 'NIL' : /[\r\n"\\]|[^\x20-\x7e]/.test(s) ? `{${Buffer.byteLength(s)}}\r\n${s}` : `"${s}"`);
// Les noms de dossiers voyagent en « UTF-7 modifié » (RFC 3501, § 5.1.3).
const toUtf7 = (s) => s.replace(/&/g, '&-').replace(/[^\x20-\x7e]+/g, (x) => '&' + Buffer.from(x, 'utf16le').swap16().toString('base64').replace(/=+$/, '').replace(/\//g, ',') + '-');
const fromUtf7 = (s) => s.replace(/&([^-]*)-/g, (_, x) => (x ? Buffer.from(x.replace(/,/g, '/'), 'base64').swap16().toString('utf16le') : '&'));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const internal = (d) => `"${String(d.getUTCDate()).padStart(2, '0')}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()} ${d.toISOString().slice(11, 19)} +0000"`;
const dayOf = (s) => { const m = /(\d+)-(\w{3})-(\d{4})/.exec(s); return Date.UTC(+m[3], MONTHS.indexOf(m[2]), +m[1]); };

// « ns » et « delim » : la façon du serveur de nommer ses dossiers (« INBOX. » et « . » chez cPanel).
// « other », « shared » : les espaces de noms des boîtes d'autres personnes et des dossiers publics (boîtes partagées).
export async function fauxImap({ port = 0, gmail = false, boxes = [], maxConn = 99, ns = '', delim = '/', other = '', shared = '' } = {}) {
  const state = { log: [], slow: {}, lag: 0, cut: '', noise: null, mangle: null, refuse: new Set(), late: {}, cutAppend: '', ascii: false, idlers: new Set(), maxConn, conns: 0, peak: 0, gmail };
  let nextMsg = 1;
  const store = new Map(); // nom → { name, special, uv, next, rows: [{ uid, msg }] }
  const make = (name, special = '') => { const b = { name, special, uv: 1000 + store.size, next: 1, rows: [] }; store.set(name, b); return b; };
  for (const [name, special] of boxes) make(name, special);
  const put = (b, msg) => { const row = { uid: b.next++, msg }; b.rows.push(row); return row; };
  // Un message ; chez Gmail, ses étiquettes disent dans quels dossiers on le voit, en plus de « Tous les messages ».
  const all = () => [...store.values()].find((b) => b.special === '\\All');
  const label = (b) => ({ '\\Sent': '\\Sent', '\\Drafts': '\\Draft' }[b.special] || (b.name === 'INBOX' ? '\\Inbox' : b.name));
  state.add = (names, { subject = '', from = 'x@exemple.test', name = '', to = 'demo@exemple.test', text = '', date = new Date(), id = `<f${nextMsg}@faux.test>`, reply = '', flags = [], category = '' } = {}) => {
    const msg = { n: nextMsg++, subject, from, name, to, text, date, id, reply, flags: new Set(flags), category };
    const list = [].concat(names).map((n) => store.get(n));
    for (const b of list) put(b, msg);
    for (const x of state.idlers) if (list.includes(x.box())) x.tell();
    if (gmail && !list.some((b) => ['\\All', '\\Trash', '\\Junk'].includes(b.special))) put(all(), msg);
    return msg;
  };
  state.box = (name) => store.get(name);
  state.count = (cmd, box) => state.log.filter((l) => (cmd instanceof RegExp ? cmd.test(l.cmd) : l.cmd === cmd) && (!box || l.box === box)).length;
  const head = (m) => [`From: ${m.name ? `"${m.name}" ` : ''}<${m.from}>`, `To: ${m.to}`, `Subject: ${m.subject}`, `Message-ID: ${m.id}`, ...(m.reply ? [`In-Reply-To: ${m.reply}`, `References: ${m.reply}`] : []), `Date: ${m.date.toUTCString().replace('GMT', '+0000')}`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', ...(m.extra || [])];
  const raw = (m) => [...head(m), '', m.text].join('\r\n');

  // Découpe une ligne de commande : atomes, chaînes, littéraux (déjà lus), listes entre parenthèses.
  function parse(line, literals) {
    let i = 0;
    const list = (end) => {
      const out = [];
      while (i < line.length) {
        const c = line[i];
        if (c === end) { i++; return out; }
        if (c === ' ') { i++; continue; }
        if (c === '(') { i++; out.push(list(')')); continue; }
        if (c === '"') { let s = ''; for (i++; line[i] !== '"'; i++) { if (line[i] === '\\') i++; s += line[i]; } i++; out.push(s); continue; }
        if (c === '\0') { i++; out.push(literals.shift()); continue; }
        let s = '', depth = 0;
        while (i < line.length && (depth || !' ()'.includes(line[i]))) { if (line[i] === '[') depth++; if (line[i] === ']') depth--; s += line[i++]; }
        if (!s) { i++; continue; }
        out.push(s);
      }
      return out;
    };
    return list('');
  }
  const inSet = (set, n, max) => set.split(',').some((p) => { const [a, b = a] = p.split(':').map((x) => (x === '*' ? max : Number(x))); return n >= Math.min(a, b) && n <= Math.max(a, b); });
  function matcher(args) {
    const tests = [], has = (s, q) => String(s).toLowerCase().includes(String(q).toLowerCase());
    let i = 0;
    const one = () => {
      const a = args[i++];
      if (Array.isArray(a)) return matcher(a);
      const k = a.toUpperCase();
      const flag = { SEEN: '\\Seen', FLAGGED: '\\Flagged', ANSWERED: '\\Answered', DRAFT: '\\Draft', DELETED: '\\Deleted' };
      if (k === 'ALL') return () => true;
      if (k === 'CHARSET') { i++; return () => true; }
      if (flag[k]) return (r) => r.msg.flags.has(flag[k]);
      if (flag[k.slice(2)] && k.startsWith('UN')) return (r) => !r.msg.flags.has(flag[k.slice(2)]);
      if (k === 'NOT') { const f = one(); return (r) => !f(r); }
      if (k === 'OR') { const f = one(), g = one(); return (r) => f(r) || g(r); }
      if (k === 'UID') { const s = args[i++]; return (r, max) => inSet(s, r.uid, max); }
      if (k === 'HEADER') { const h = args[i++].toLowerCase(), v = args[i++]; return ({ msg }) => head(msg).some((l) => l.toLowerCase().startsWith(h + ':') && has(l, v)); }
      const v = args[i++];
      if (k === 'TEXT') return ({ msg }) => has(raw(msg), v);
      if (k === 'BODY') return ({ msg }) => has(msg.text, v);
      if (k === 'SUBJECT') return ({ msg }) => has(msg.subject, v);
      if (k === 'FROM') return ({ msg }) => has(msg.name + ' ' + msg.from, v);
      if (k === 'TO') return ({ msg }) => has(msg.to, v);
      if (k === 'SINCE') return ({ msg }) => +msg.date >= dayOf(v);
      if (k === 'BEFORE') return ({ msg }) => +msg.date < dayOf(v);
      if (k === 'KEYWORD') return ({ msg }) => msg.flags.has(v);
      if (k === 'UNKEYWORD') return ({ msg }) => !msg.flags.has(v);
      // Gmail : ses catégories (« category:promotions »), d'après « category » du message ; « primary » par défaut.
      if (k === 'X-GM-RAW' && state.gmail) { const m = /^category:(\w+)$/i.exec(String(v).trim()); if (m) return ({ msg }) => (msg.category || 'primary') === m[1].toLowerCase(); }
      throw new Error('recherche : ' + k);
    };
    while (i < args.length) tests.push(one());
    return (r, max) => tests.every((t) => t(r, max));
  }
  function fetchItems(row, seq, items, box) {
    const { msg } = row, out = [];
    const addr = (n, list) => `(${list.split(/\s*[,;]\s*/).map((x) => (/<([^>]+)>/.exec(x) || [0, x])[1]).map((a) => `(${quote(n || null)} NIL ${quote(a.split('@')[0])} ${quote(a.split('@')[1])})`).join('')})`;
    for (let k = 0; k < items.length; k++) {
      const it = items[k], up = it.toUpperCase();
      if (up === 'UID') out.push(`UID ${row.uid}`);
      else if (up === 'FLAGS') out.push(`FLAGS (${[...msg.flags].join(' ')})`);
      else if (up === 'INTERNALDATE') out.push(`INTERNALDATE ${internal(msg.date)}`);
      else if (up === 'RFC822.SIZE') out.push(`RFC822.SIZE ${Buffer.byteLength(raw(msg))}`);
      else if (up === 'X-GM-MSGID') out.push(`X-GM-MSGID ${1700000000000000000n + BigInt(msg.n)}`);
      else if (up === 'X-GM-LABELS') out.push(`X-GM-LABELS (${[...store.values()].filter((b) => b !== box && b.special !== '\\All' && b.rows.some((r) => r.msg === msg)).map((b) => `"${toUtf7(label(b)).replace(/\\/g, '\\\\')}"`).join(' ')})`);
      else if (up === 'ENVELOPE') out.push(`ENVELOPE (${quote(msg.date.toUTCString())} ${quote(msg.subject)} ${addr(msg.name, msg.from)} ${addr(msg.name, msg.from)} ${addr(msg.name, msg.from)} ${addr('', msg.to)} NIL NIL ${quote(msg.reply || null)} ${quote(msg.id)})`);
      else if (up === 'BODYSTRUCTURE') out.push(`BODYSTRUCTURE ("TEXT" "PLAIN" ("CHARSET" "utf-8") NIL NIL "8BIT" ${Buffer.byteLength(msg.text)} 1 NIL NIL NIL NIL)`);
      else if (up.startsWith('BODY.PEEK[HEADER.FIELDS')) {
        const want = it.slice(it.indexOf('(') + 1, it.indexOf(')')).toLowerCase().split(/[\s"]+/).filter(Boolean);
        const text = head(msg).filter((l) => want.includes(l.split(':')[0].toLowerCase())).join('\r\n') + '\r\n\r\n';
        out.push(`BODY[HEADER.FIELDS (${want.join(' ').toUpperCase()})] {${Buffer.byteLength(text)}}\r\n${text}`);
      } else if (up.startsWith('BODY.PEEK[')) {
        const part = it.slice(10, it.indexOf(']')), cut = /<(\d+)\.(\d+)>/.exec(it);
        let data = Buffer.from(part ? msg.text : raw(msg));
        if (cut) data = data.subarray(+cut[1], +cut[1] + +cut[2]);
        out.push(`BODY[${part}]${cut ? `<${cut[1]}>` : ''} {${data.length}}\r\n${data}`);
      }
    }
    return `* ${seq} FETCH (${out.join(' ')})\r\n`;
  }

  const server = net.createServer((sock) => {
    state.conns++; state.peak = Math.max(state.peak, state.conns);
    sock.on('close', () => { state.conns--; }); sock.on('error', () => {});
    if (state.conns > state.maxConn) return sock.end('* BYE [LIMIT] Too many simultaneous connections\r\n');
    const CAPS = `IMAP4rev1 UNSELECT IDLE NAMESPACE UIDPLUS MOVE SPECIAL-USE${gmail ? ' X-GM-EXT-1' : ''}`;
    let box = null, readOnly = false, told = 0, buf = Buffer.alloc(0), idleTag = null, stopIdle = () => {};
    const send = (s) => { if (!sock.destroyed) sock.write(s); };
    send(`* OK [CAPABILITY ${CAPS}] faux\r\n`);
    const moveTo = (row, dest) => {
      // Gmail : déplacer, c'est changer d'étiquette ; la corbeille retire toutes les autres.
      box.rows = box.rows.filter((r) => r !== row);
      if (gmail && ['\\Trash', '\\Junk'].includes(dest.special)) for (const b of store.values()) b.rows = b.rows.filter((r) => r.msg !== row.msg);
      return (dest.rows.find((r) => r.msg === row.msg) || put(dest, row.msg)).uid;
    };
    async function run(tag, cmd, args, text) {
      const name = cmd.toUpperCase();
      const okd = (extra = '') => send(`${tag} OK ${extra}fait\r\n`);
      const named = { SELECT: 0, EXAMINE: 0, STATUS: 0, CREATE: 0, APPEND: 0, RENAME: 0, LIST: 1, LSUB: 1, UID: 2 }[name];
      if (named != null && typeof args[named] === 'string') args[named] = fromUtf7(args[named]);
      state.log.push({ cmd: name === 'UID' ? 'UID ' + args[0].toUpperCase() : name, box: box?.name || '', text });
      switch (name) {
        case 'CAPABILITY': send(`* CAPABILITY ${CAPS}\r\n`); return okd();
        case 'LOGIN': return args[1] === 'demo' ? okd(`[CAPABILITY ${CAPS}] `) : send(`${tag} NO [AUTHENTICATIONFAILED] refusé\r\n`);
        case 'NAMESPACE': { const one = (p) => (p ? `(("${p}" "${delim}"))` : 'NIL'); send(`* NAMESPACE (("${ns}" "${delim}")) ${one(other)} ${one(shared)}\r\n`); return okd(); }
        case 'NOOP': case 'CHECK': if (box && box.rows.length > told) send(`* ${told = box.rows.length} EXISTS\r\n`); return okd();
        case 'LIST': case 'LSUB': for (const b of store.values()) if (args.at(-1) === '*' || args.includes(b.name)) send(`* ${name} (\\HasNoChildren${b.special ? ' ' + b.special : ''}) "${delim}" ${quote(toUtf7(b.name))}\r\n`); return okd();
        case 'STATUS': { if (state.lag) await new Promise((r) => setTimeout(r, state.lag)); const b = store.get(args[0]); if (!b) return send(`${tag} NO absent\r\n`); send(`* STATUS ${quote(toUtf7(b.name))} (MESSAGES ${b.rows.length} UNSEEN ${b.rows.filter((r) => !r.msg.flags.has('\\Seen')).length})\r\n`); return okd(); }
        case 'SELECT': case 'EXAMINE': {
          const b = store.get(args[0]);
          if (!b || state.refuse.has(args[0])) { box = null; return send(`${tag} NO [NOPERM] dossier refusé\r\n`); }
          box = b; readOnly = name === 'EXAMINE'; told = b.rows.length;
          state.log.at(-1).box = b.name;
          send(`* ${b.rows.length} EXISTS\r\n* 0 RECENT\r\n* FLAGS (\\Seen \\Flagged \\Answered \\Draft \\Deleted)\r\n* OK [PERMANENTFLAGS (\\Seen \\Flagged \\Answered \\Draft \\Deleted${state.bare ? '' : ' \\*'})] ok\r\n* OK [UIDVALIDITY ${b.uv}] ok\r\n* OK [UIDNEXT ${b.next}] ok\r\n`);
          return okd(readOnly ? '[READ-ONLY] ' : '[READ-WRITE] ');
        }
        case 'CLOSE': case 'UNSELECT': box = null; return okd();
        case 'CREATE': make(args[0]); return okd();
        case 'RENAME': for (const b of [...store.values()]) if (b.name === args[0] || b.name.startsWith(args[0] + delim)) { store.delete(b.name); b.name = fromUtf7(args[1]) + b.name.slice(args[0].length); store.set(b.name, b); } return okd();
        case 'SUBSCRIBE': case 'UNSUBSCRIBE': return okd();
        case 'IDLE': { idleTag = tag; const me = { box: () => box, tell: () => send(`* ${told = box.rows.length} EXISTS\r\n`), sock }; state.idlers.add(me); sock.once('close', () => state.idlers.delete(me)); stopIdle = () => state.idlers.delete(me); return send('+ en attente\r\n'); }
        case 'APPEND': {
          if (state.cutAppend === args[0]) { state.cutAppend = ''; return sock.destroy(); }
          if (state.late[args[0]]) { await new Promise((r) => setTimeout(r, state.late[args[0]])); if (sock.destroyed) return undefined; }
          if (state.refuse.has('+' + args[0])) return send(`${tag} NO [OVERQUOTA] espace plein\r\n`);
          const b = store.get(args[0]), src = args.at(-1), h = (k) => (new RegExp(`^${k}: *(.*)$`, 'im').exec(src) || [])[1] || '';
          // Les autres en-têtes (importance, accusé de lecture…) sont gardés tels quels.
          const extra = src.split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ').split(/\r?\n/).filter((l) => /^[\w-]+:/.test(l) && !/^(?:from|to|cc|bcc|subject|message-id|in-reply-to|references|date|mime-version|content-[\w-]+)[ \t]*:/i.test(l));
          const row = put(b, { extra, n: nextMsg++, subject: h('subject'), from: (/<([^>]+)>/.exec(h('from')) || [])[1] || h('from'), name: '', to: h('to'), text: src.split(/\r?\n\r?\n/).slice(1).join('\n\n'), date: new Date(), id: h('message-id'), reply: '', flags: new Set(args.find(Array.isArray) || []) });
          return okd(`[APPENDUID ${b.uv} ${row.uid}] `);
        }
        case 'LOGOUT': send('* BYE\r\n'); okd(); return sock.end();
        case 'FETCH': box.rows.forEach((r, i) => { if (inSet(args[0], i + 1, box.rows.length)) send(fetchItems(r, i + 1, [].concat(args[1]), box)); }); return okd();
        case 'EXPUNGE': case 'GETQUOTAROOT': return okd();
        case 'UID': {
          const sub = args[0].toUpperCase();
          if (!box) return send(`${tag} BAD aucun dossier\r\n`);
          const max = box.rows.at(-1)?.uid || 0;
          if (sub === 'SEARCH') {
            const b = box, wait = state.slow[b.name] || 0;
            if (state.ascii && /CHARSET/i.test(text)) return send(`${tag} NO [BADCHARSET (US-ASCII)] The specified charset is not supported.\r\n`);
            if (state.cut === b.name) { state.cut = ''; return sock.destroy(); } // coupure de réseau, une fois
            if (wait && !/ALL$/.test(text)) await new Promise((r) => setTimeout(r, wait));
            const fits = matcher(args.slice(1));
            if (state.noise?.(b, send, 'SEARCH', sock) === false) return undefined;
            send(`* SEARCH${b.rows.filter((r) => fits(r, max)).map((r) => ' ' + r.uid).join('')}\r\n`);
            return okd();
          }
          if (sub === 'FETCH') {
            const items = [].concat(args[2]);
            const lines = box.rows.map((r, i) => (inSet(args[1], r.uid, max) ? fetchItems(r, i + 1, items, box) : '')).filter(Boolean);
            for (const l of lines) send(state.mangle ? state.mangle(l, box.name) : l);
            if (state.noise?.(box, send, 'FETCH', sock) === false) return undefined;
            return okd();
          }
          if (readOnly) return send(`${tag} NO [READ-ONLY] lecture seule\r\n`);
          if (sub === 'STORE') {
            for (const r of box.rows) if (inSet(args[1], r.uid, max)) for (const f of args[3]) { if (args[2].startsWith('+')) r.msg.flags.add(f); else r.msg.flags.delete(f); }
            return okd();
          }
          if (sub === 'MOVE' || sub === 'COPY') {
            if (state.refuse.has('>' + args[2])) return send(`${tag} NO [NOPERM] déplacement refusé\r\n`);
            const dest = store.get(args[2]), rows = box.rows.filter((r) => inSet(args[1], r.uid, max));
            const from = rows.map((r) => r.uid), seqs = rows.map((r) => box.rows.indexOf(r) + 1), to = rows.map((r) => moveTo(r, dest));
            send(`* OK [COPYUID ${dest.uv} ${from.join(',')} ${to.join(',')}] ok\r\n`);
            seqs.reverse().forEach((n) => { told--; send(`* ${n} EXPUNGE\r\n`); });
            return okd();
          }
          if (sub === 'EXPUNGE') { const gone = box.rows.filter((r) => r.msg.flags.has('\\Deleted') && inSet(args[1], r.uid, max)); for (const r of [...gone].reverse()) { told--; send(`* ${box.rows.indexOf(r) + 1} EXPUNGE\r\n`); box.rows = box.rows.filter((x) => x !== r); } return okd(); }
          return send(`${tag} BAD inconnu\r\n`);
        }
        default: return send(`${tag} BAD inconnu : ${name}\r\n`);
      }
    }
    // Les commandes passent l'une après l'autre, comme chez un vrai serveur.
    let queue = Promise.resolve(), line = '', literals = [], asked = -1;
    const pump = () => {
      for (;;) {
        const nl = buf.indexOf('\r\n');
        if (nl < 0) return;
        const part = buf.subarray(0, nl).toString('utf8'), lit = /\{(\d+)\+?\}$/.exec(part);
        if (lit) {
          const need = nl + 2 + Number(lit[1]);
          if (buf.length < need) return;
          line += part.slice(0, lit.index) + '\0'; literals.push(buf.subarray(nl + 2, need).toString('utf8'));
          buf = buf.subarray(need); asked = -1;
          continue;
        }
        buf = buf.subarray(nl + 2); asked = -1;
        const text = line + part, lits = literals;
        line = ''; literals = [];
        if (idleTag && /^done$/i.test(text)) { stopIdle(); send(`${idleTag} OK fini\r\n`); idleTag = null; continue; }
        const [tag, cmd, ...args] = parse(text, lits);
        if (tag) queue = queue.then(() => run(tag, cmd, args, text)).catch((e) => send(`${tag} BAD ${e.message}\r\n`));
      }
    };
    sock.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      // Un littéral « {n} » attend notre « + » avant d'envoyer la suite : on ne le demande qu'une fois.
      const open = /\{(\d+)\}\r\n$/.exec(buf.toString('latin1'));
      if (open && asked !== buf.length) { asked = buf.length; return send('+ ok\r\n'); }
      pump();
    });
  });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  state.port = server.address().port;
  state.close = () => server.close();
  return state;
}
