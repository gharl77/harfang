// Relecture des fichiers : la syntaxe, les noms employés sans être déclarés, ce qu'un module demande à un autre qui ne le donne pas.
// Usage : node --expose-internals scripts/dev/noms.cjs   (l'analyseur est celui que Node emporte)
const fs = require('node:fs'), path = require('node:path');
let acorn, walk;
try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); walk = require('internal/deps/acorn/acorn-walk/dist/walk'); } catch { console.log('analyseur absent de cette version de Node'); process.exit(3); }
const ROOT = path.dirname(path.dirname(__dirname)), at = (d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.(?:js|mjs)$/.test(f)).map((f) => `${d}/${f}`);
const files = [...at('public'), ...at('lib'), 'server.js', ...at('scripts'), ...at('scripts/dev')];
// Ce que donnent le navigateur, le travailleur de service et Node.
const KNOWN = new Set(`window document globalThis self console fetch navigator location history localStorage sessionStorage indexedDB IDBKeyRange caches crypto performance
setTimeout clearTimeout setInterval clearInterval setImmediate clearImmediate queueMicrotask requestAnimationFrame cancelAnimationFrame requestIdleCallback matchMedia
getComputedStyle getSelection innerWidth innerHeight devicePixelRatio visualViewport scrollTo open close alert print origin isSecureContext addEventListener removeEventListener
dispatchEvent Event CustomEvent KeyboardEvent MouseEvent PointerEvent DragEvent ClipboardEvent InputEvent TouchEvent WheelEvent PopStateEvent StorageEvent Node Element
HTMLElement HTMLInputElement HTMLImageElement Document Text Range Selection DOMParser XMLSerializer NodeFilter MutationObserver ResizeObserver IntersectionObserver CSS
CSSStyleSheet Highlight Blob File FileReader FormData DataTransfer URL URLSearchParams Headers Request Response AbortController AbortSignal TextEncoder TextDecoder Intl JSON Math Number
String Boolean Array Object Map Set WeakMap WeakSet WeakRef Symbol Promise Proxy Reflect RegExp Date Error TypeError RangeError SyntaxError DOMException BigInt Uint8Array
Uint16Array Uint32Array Int8Array Int32Array Float32Array Float64Array ArrayBuffer DataView parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI
decodeURI escape unescape structuredClone atob btoa undefined NaN Infinity arguments process Buffer global XMLHttpRequest EventSource WebSocket Worker SharedWorker SharedWorkerGlobalScope
Notification Image Audio createImageBitmap OffscreenCanvas ImageData BroadcastChannel MessageChannel CompressionStream DecompressionStream ReadableStream PublicKeyCredential`.split(/\s+/));
// Le travailleur de service est servi derrière « parts.js » et « notice.js » : il dispose de leurs noms.
const AHEAD = { 'public/sw.js': ['public/parts.js', 'public/notice.js'] };
const bad = [];
const namesOf = (src) => {
  const declared = new Set(), uses = new Map(), ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true, locations: true });
  const pattern = (p) => {
    if (!p) return;
    if (p.type === 'Identifier') declared.add(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach((x) => pattern(x.type === 'RestElement' ? x.argument : x.value));
    else if (p.type === 'ArrayPattern') p.elements.forEach(pattern);
    else if (p.type === 'AssignmentPattern') pattern(p.left);
    else if (p.type === 'RestElement') pattern(p.argument);
  };
  walk.full(ast, (n) => {
    if (n.type === 'VariableDeclarator') pattern(n.id);
    if (/Function/.test(n.type)) { if (n.id) declared.add(n.id.name); n.params.forEach(pattern); }
    if (/^Class/.test(n.type) && n.id) declared.add(n.id.name);
    if (n.type === 'CatchClause') pattern(n.param);
    if (/^Import(?:Default|Namespace)?Specifier$/.test(n.type)) declared.add(n.local.name);
    if (n.type === 'Identifier' && !uses.has(n.name)) uses.set(n.name, n.loc.start.line);
  });
  return { ast, declared, uses };
};
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  let r;
  try { r = namesOf(src); } catch (e) { bad.push(`${f} : ${e.message}`); continue; }
  const ahead = new Set((AHEAD[f] || []).flatMap((x) => [...namesOf(fs.readFileSync(path.join(ROOT, x), 'utf8')).declared]));
  for (const [name, line] of r.uses) if (!r.declared.has(name) && !KNOWN.has(name) && !ahead.has(name)) bad.push(`${f}:${line} : ${name} n'est déclaré nulle part`);
  for (const n of r.ast.body) {
    if (n.type !== 'ImportDeclaration' || !n.source.value.startsWith('.')) continue;
    const to = path.join(ROOT, path.dirname(f), n.source.value);
    if (!fs.existsSync(to)) { bad.push(`${f} : ${n.source.value} n'existe pas`); continue; }
    const there = new Set(namesOf(fs.readFileSync(to, 'utf8')).ast.body.flatMap((x) => (x.type !== 'ExportNamedDeclaration' ? [] : x.declaration ? (x.declaration.id ? [x.declaration.id.name] : x.declaration.declarations.flatMap((d) => (d.id.type === 'Identifier' ? [d.id.name] : d.id.properties.map((p) => p.value.name)))) : x.specifiers.map((s) => s.exported.name))));
    for (const s of n.specifiers) if (s.type === 'ImportSpecifier' && !there.has(s.imported.name)) bad.push(`${f} : ${n.source.value} n'exporte pas ${s.imported.name}`);
  }
}
if (bad.length) console.error(bad.join('\n'));
process.exit(bad.length ? 1 : 0);
