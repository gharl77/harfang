// Code QR, sans bibliothèque : de quoi afficher la clé de la validation en deux étapes pour qu'un téléphone
// la lise. Mode octets, correction d'erreurs de niveau M, versions 1 à 12 (jusqu'à 287 octets).
const EC = [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0], [16, 4, 27, 0, 0], [18, 4, 31, 0, 0],
  [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44], [30, 1, 50, 4, 51], [22, 6, 36, 2, 37]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58]];

// Corps de Galois GF(256), polynôme 0x11d, pour les codes de Reed-Solomon.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsRemainder(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = new Array(gen.length + 1).fill(0); gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); }); gen = next; }
  const rem = new Array(n).fill(0);
  for (const d of data) { const f = d ^ rem.shift(); rem.push(0); for (let j = 0; j < n; j++) rem[j] ^= mul(gen[j + 1], f); }
  return rem;
}
// Code BCH : la valeur suivie du reste de sa division par le polynôme (« ecBits » bits de contrôle).
const bitLen = (v) => 32 - Math.clz32(v);
const bch = (value, poly, ecBits) => { let rem = value << ecBits; while (bitLen(rem) > ecBits) rem ^= poly << (bitLen(rem) - ecBits - 1); return (value << ecBits) | rem; };

export function qrMatrix(text, forceMask = -1) {
  const bytes = [...new TextEncoder().encode(text)];
  let version = 0;
  for (let v = 1; v <= 12; v++) { const [, b1, d1, b2, d2] = EC[v]; if (bytes.length + (v < 10 ? 2 : 3) <= b1 * d1 + b2 * d2) { version = v; break; } }
  if (!version) throw new Error('Texte trop long pour un code QR');
  const [ecLen, b1, d1, b2, d2] = EC[version], dataLen = b1 * d1 + b2 * d2, size = 17 + 4 * version;
  // Suite de bits : mode octets, longueur, données, fin, puis remplissage.
  const bits = [];
  const push = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4); push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; data.length < dataLen; pad ^= 0xec ^ 0x11) data.push(pad);
  // Découpage en blocs, correction d'erreurs par bloc, puis entrelacement.
  const blocks = [];
  for (let i = 0, off = 0; i < b1 + b2; i++) { const n = i < b1 ? d1 : d2; const d = data.slice(off, off + n); off += n; blocks.push([d, rsRemainder(d, ecLen)]); }
  const stream = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const [d] of blocks) if (i < d.length) stream.push(d[i]);
  for (let i = 0; i < ecLen; i++) for (const [, e] of blocks) stream.push(e[i]);

  const m = Array.from({ length: size }, () => new Array(size).fill(null)), fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r, c, v) => { if (r >= 0 && c >= 0 && r < size && c < size) { m[r][c] = v ? 1 : 0; fixed[r][c] = true; } };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) set(r + i, c + j, i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4))); };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (const r of ALIGN[version]) for (const c of ALIGN[version]) {
    if (fixed[r][c]) continue;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  set(size - 8, 8, 1);
  // Zones réservées aux informations de format et de version.
  for (let i = 0; i < 9; i++) { if (!fixed[8][i]) set(8, i, 0); if (!fixed[i][8]) set(i, 8, 0); }
  for (let i = 0; i < 8; i++) { set(8, size - 1 - i, 0); set(size - 1 - i, 8, m[size - 1 - i][8] || 0); }
  if (version >= 7) {
    const info = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) { const bit = (info >> i) & 1, a = Math.floor(i / 3), b = size - 11 + (i % 3); set(a, b, bit); set(b, a, bit); }
  }
  // Pose des données en zigzag, de bas en haut, deux colonnes à la fois.
  const all = [];
  for (const byte of stream) for (let i = 7; i >= 0; i--) all.push((byte >> i) & 1);
  let k = 0;
  for (let col = size - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const c of [col, col - 1]) if (!fixed[r][c]) m[r][c] = all[k++] || 0;
    }
  }
  const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  const build = (mask) => {
    const g = m.map((row, r) => row.map((v, c) => (fixed[r][c] ? v : v ^ (MASKS[mask](r, c) ? 1 : 0))));
    const f = bch(mask, 0x537, 10) ^ 0x5412; // niveau M = 00, puis le masque
    const bit = (i) => (f >> i) & 1;
    // Deux copies des 15 bits de format : autour du repère en haut à gauche, puis réparties sur les deux autres.
    for (let i = 0; i <= 5; i++) g[i][8] = bit(i);
    g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
    for (let i = 9; i <= 14; i++) g[8][14 - i] = bit(i);
    for (let i = 0; i <= 7; i++) g[8][size - 1 - i] = bit(i);
    for (let i = 8; i <= 14; i++) g[size - 15 + i][8] = bit(i);
    g[size - 8][8] = 1;
    return g;
  };
  // Le masque retenu est celui qui donne le motif le plus lisible (règles de pénalité de la norme).
  const penalty = (g) => {
    let p = 0;
    const lines = [...g, ...g[0].map((_, c) => g.map((row) => row[c]))];
    for (const line of lines) {
      for (let i = 0, run = 1; i < size; i++) { if (i + 1 < size && line[i + 1] === line[i]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
      const s = line.join('');
      for (let i = 0; i + 11 <= size; i++) { const w = s.substr(i, 11); if (w === '10111010000' || w === '00001011101') p += 40; }
    }
    for (let r = 0; r + 1 < size; r++) for (let c = 0; c + 1 < size; c++) if (g[r][c] === g[r][c + 1] && g[r][c] === g[r + 1][c] && g[r][c] === g[r + 1][c + 1]) p += 3;
    const dark = g.flat().reduce((a, b) => a + b, 0);
    return p + Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
  };
  if (forceMask >= 0) return build(forceMask);
  let best = null, bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) { const g = build(mask), s = penalty(g); if (s < bestScore) { best = g; bestScore = s; } }
  return best;
}

// Dessin en SVG : modules noirs sur fond blanc, avec la marge blanche que les lecteurs attendent.
export function qrSvg(text, px = 4) {
  const g = qrMatrix(text), n = g.length, quiet = 4, total = (n + quiet * 2) * px;
  let path = '';
  g.forEach((row, r) => row.forEach((v, c) => { if (v) path += `M${(c + quiet) * px} ${(r + quiet) * px}h${px}v${px}h-${px}z`; }));
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${total} ${total}`); svg.setAttribute('width', String(total)); svg.setAttribute('height', String(total));
  svg.setAttribute('role', 'img');
  svg.innerHTML = `<rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#000"/>`;
  return svg;
}
