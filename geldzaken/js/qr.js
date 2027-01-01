/* =====================================================================
   GELDZAKEN — een QR-code tekenen
   =====================================================================
   Voor de uitnodiging: je huisgenoot houdt de camera erop en is er.
   Dit gebeurt op je eigen telefoon. Een website die QR-codes maakt zou
   de code van je huishouden te zien krijgen, en dat is nou net wat
   niemand anders hoort te hebben.

   Alleen wat we nodig hebben: gewone tekst, versie 1 tot en met 10
   (ruim 200 tekens), foutcorrectie M.
   ===================================================================== */

/* Per versie: correctiebytes per blok, en de blokken als [aantal, databytes]. */
const BLOKKEN = [null,
  [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
  [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]];
const UITLIJNING = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x; LOG[x] = i;
  x <<= 1; if (x & 256) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const maal = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function correctie(data, n) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const v = new Array(g.length + 1).fill(0);
    g.forEach((c, j) => { v[j] ^= c; v[j + 1] ^= maal(c, EXP[i]); });
    g = v;
  }
  const rest = new Array(n).fill(0);
  for (const b of data) {
    const f = b ^ rest.shift();
    rest.push(0);
    for (let j = 0; j < n; j++) rest[j] ^= maal(g[j + 1], f);
  }
  return rest;
}

const MASKERS = [
  (r, k) => (r + k) % 2 === 0, r => r % 2 === 0, (r, k) => k % 3 === 0, (r, k) => (r + k) % 3 === 0,
  (r, k) => ((r >> 1) + Math.floor(k / 3)) % 2 === 0, (r, k) => ((r * k) % 2) + ((r * k) % 3) === 0,
  (r, k) => (((r * k) % 2) + ((r * k) % 3)) % 2 === 0, (r, k) => (((r + k) % 2) + ((r * k) % 3)) % 2 === 0,
];

/* Het rooster: true is zwart. */
export function qrRooster(tekst) {
  const bytes = [...new TextEncoder().encode(tekst)];
  const ruimte = v => BLOKKEN[v].slice(1).reduce((s, [n, d]) => s + n * d, 0);
  let v = 1;
  while (v <= 10 && ruimte(v) * 8 < 4 + (v < 10 ? 8 : 16) + bytes.length * 8) v++;
  if (v > 10) throw new Error("Te lang voor een QR-code.");

  /* De databytes, aangevuld tot de maat. */
  const bits = [];
  const zet = (w, n) => { for (let i = n - 1; i >= 0; i--) bits.push((w >> i) & 1); };
  zet(4, 4); zet(bytes.length, v < 10 ? 8 : 16);
  bytes.forEach(b => zet(b, 8));
  const totaal = ruimte(v) * 8;
  for (let i = 0; i < 4 && bits.length < totaal; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  for (let i = 0; data.length < ruimte(v); i++) data.push(i % 2 ? 0x11 : 0xec);

  /* In blokken, met correctie, en door elkaar gevlochten. */
  const [ec, ...soorten] = BLOKKEN[v];
  const blok = [];
  let p = 0;
  for (const [n, d] of soorten) for (let i = 0; i < n; i++) { const b = data.slice(p, p + d); p += d; blok.push({ b, c: correctie(b, ec) }); }
  const stroom = [];
  for (let i = 0; i < Math.max(...blok.map(x => x.b.length)); i++) for (const x of blok) if (i < x.b.length) stroom.push(x.b[i]);
  for (let i = 0; i < ec; i++) for (const x of blok) stroom.push(x.c[i]);

  /* De vaste patronen. */
  const n = 17 + v * 4;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const vast = Array.from({ length: n }, () => new Array(n).fill(false));
  const stip = (r, k, aan) => { if (r >= 0 && k >= 0 && r < n && k < n) { m[r][k] = !!aan; vast[r][k] = true; } };
  for (let i = 0; i < n; i++) { stip(6, i, i % 2 === 0); stip(i, 6, i % 2 === 0); }
  for (const [r0, k0] of [[3, 3], [3, n - 4], [n - 4, 3]]) {
    for (let r = -4; r <= 4; r++) for (let k = -4; k <= 4; k++) {
      const a = Math.max(Math.abs(r), Math.abs(k));
      stip(r0 + r, k0 + k, a !== 2 && a !== 4);
    }
  }
  const u = UITLIJNING[v];
  for (const r0 of u) for (const k0 of u) {
    if ((r0 === 6 && (k0 === 6 || k0 === u.at(-1))) || (k0 === 6 && r0 === u.at(-1))) continue;
    for (let r = -2; r <= 2; r++) for (let k = -2; k <= 2; k++) stip(r0 + r, k0 + k, Math.max(Math.abs(r), Math.abs(k)) !== 1);
  }

  const opmaak = masker => {
    const d = masker;                                   // niveau M is 00
    let rest = d;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const w = ((d << 10) | rest) ^ 0x5412;
    const b = i => (w >> i) & 1;
    for (let i = 0; i <= 5; i++) stip(i, 8, b(i));
    stip(7, 8, b(6)); stip(8, 8, b(7)); stip(8, 7, b(8));
    for (let i = 9; i < 15; i++) stip(8, 14 - i, b(i));
    for (let i = 0; i < 8; i++) stip(8, n - 1 - i, b(i));
    for (let i = 8; i < 15; i++) stip(n - 15 + i, 8, b(i));
    stip(n - 8, 8, 1);
  };
  opmaak(0);
  if (v >= 7) {
    let rest = v;
    for (let i = 0; i < 12; i++) rest = (rest << 1) ^ ((rest >> 11) * 0x1f25);
    const w = (v << 12) | rest;
    for (let i = 0; i < 18; i++) {
      const a = n - 11 + (i % 3), b = Math.floor(i / 3);
      stip(a, b, (w >> i) & 1); stip(b, a, (w >> i) & 1);
    }
  }

  /* De gegevens, slingerend van rechtsonder naar links. */
  let i = 0;
  for (let rechts = n - 1; rechts >= 1; rechts -= 2) {
    if (rechts === 6) rechts = 5;
    for (let s = 0; s < n; s++) for (let j = 0; j < 2; j++) {
      const k = rechts - j;
      const r = ((rechts + 1) & 2) === 0 ? n - 1 - s : s;
      if (!vast[r][k]) { m[r][k] = i < stroom.length * 8 && !!((stroom[i >> 3] >> (7 - (i & 7))) & 1); i++; }
    }
  }

  /* Het masker dat het rustigste beeld geeft. */
  const keer = masker => { for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (!vast[r][k] && MASKERS[masker](r, k)) m[r][k] = !m[r][k]; };
  let beste = 0, laagst = Infinity;
  for (let masker = 0; masker < 8; masker++) {
    opmaak(masker); keer(masker);
    const s = strafpunten(m);
    if (s < laagst) { laagst = s; beste = masker; }
    keer(masker);
  }
  opmaak(beste); keer(beste);
  return m;
}

function strafpunten(m) {
  const n = m.length;
  let straf = 0, zwart = 0;
  const regels = [...m, ...m.map((_, k) => m.map(r => r[k]))];
  for (const r of regels) {
    let reeks = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && r[i] === r[i - 1]) { reeks++; continue; }
      if (reeks >= 5) straf += reeks - 2;
      reeks = 1;
    }
    const s = r.map(x => (x ? "1" : "0")).join("");
    for (const patroon of ["10111010000", "00001011101"]) for (let i = s.indexOf(patroon); i >= 0; i = s.indexOf(patroon, i + 1)) straf += 40;
  }
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
    if (m[r][k]) zwart++;
    if (r && k && m[r][k] === m[r - 1][k] && m[r][k] === m[r][k - 1] && m[r][k] === m[r - 1][k - 1]) straf += 3;
  }
  return straf + Math.floor(Math.abs(zwart * 20 - n * n * 10) / (n * n)) * 10;
}

/* Altijd zwart op wit met een rand eromheen, ook in het donkere thema:
   anders leest een camera hem niet. */
export function qrSvg(tekst) {
  const m = qrRooster(tekst);
  const n = m.length + 8;
  let pad = "";
  m.forEach((r, y) => r.forEach((aan, x) => { if (aan) pad += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg viewBox="0 0 ${n} ${n}" role="img" aria-label="QR-code met de uitnodiging" shape-rendering="crispEdges"
    style="display:block;width:100%;max-width:240px;margin:0 auto;border-radius:12px;background:#fff"><path d="${pad}" fill="#000"/></svg>`;
}
