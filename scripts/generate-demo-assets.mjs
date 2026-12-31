/**
 * Génère les illustrations provisoires (SVG) et le catalogue du dressing.
 * Usage : node scripts/generate-demo-assets.mjs
 * À remplacer plus tard par de vraies illustrations hébergées sur Supabase Storage.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const OUT = "public/assets";
function save(key, content) {
  const file = join(OUT, key);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}
mkdirSync("src/data/local/seed", { recursive: true });
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>`;
const r1 = (n) => Math.round(n * 10) / 10;
function rng(seed) {
  let s = seed * 9301 + 49297;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return "#" + [n >> 16, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, "0")).join("");
}
const P = (d, fill, extra = "") => `<path d="${d}" fill="${fill}" ${extra}/>`;
const S = (d, stroke, w = 3, extra = "") =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const C = (x, y, r, fill, extra = "") => `<circle cx="${r1(x)}" cy="${r1(y)}" r="${r1(r)}" fill="${fill}" ${extra}/>`;
const E = (x, y, rx, ry, fill, extra = "") =>
  `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(rx)}" ry="${r1(ry)}" fill="${fill}" ${extra}/>`;
const mirror = (g) => `<g>${g}</g><g transform="translate(400 0) scale(-1 1)">${g}</g>`;

/* ------------------------------------------------------------------ */
/* Personnages : gabarit 400 x 1000                                    */
/* ------------------------------------------------------------------ */
const RIGS = {
  a: { sh: 66, wa: 40, hi: 62, arm: 15, leg: 30, jaw: 0 },
  b: { sh: 84, wa: 56, hi: 58, arm: 19, leg: 31, jaw: 1 },
};

function torsoPath(g, pad = 0, bottom = 540, top = 262) {
  const sh = g.sh + pad, wa = g.wa + pad, hi = g.hi + pad;
  return `M${200 - 22} ${top - 14} C${200 - 30} ${top} ${200 - sh} ${top - 4} ${200 - sh} ${top + 26}
    C${200 - sh + 6} ${top + 80} ${200 - wa - 4} 370 ${200 - wa} 410
    C${200 - wa} 440 ${200 - hi} 460 ${200 - hi} ${Math.min(505, bottom)}
    L${200 - hi + 2} ${bottom} L${200 + hi - 2} ${bottom} L${200 + hi} ${Math.min(505, bottom)}
    C${200 + hi} 460 ${200 + wa} 440 ${200 + wa} 410
    C${200 + wa + 4} 370 ${200 + sh - 6} ${top + 80} ${200 + sh} ${top + 26}
    C${200 + sh} ${top - 4} ${200 + 30} ${top} ${200 + 22} ${top - 14} Z`;
}
function armPath(g, pad = 0, len = 1) {
  const x = 200 - g.sh + 4, a = g.arm + pad;
  const ex = x - 16, hx = x - 20;
  const y0 = 272, y1 = 272 + 270 * len;
  const endX = len < 0.55 ? x - 12 * len * 2 : hx;
  const endW = len < 0.55 ? a : a * 0.62;
  if (len < 0.7) {
    const bx = x - 16 * (len / 0.5), bw = a - 1;
    return `M${x + a} ${y0 + 20} C${x + a} ${y0 - 12} ${x - a} ${y0 - 14} ${x - a} ${y0 + 22} L${bx - bw} ${y1} L${bx + bw} ${y1 + 4} Z`;
  }
  return `M${x + a} ${y0 + 20} C${x + a} ${y0 - 12} ${x - a} ${y0 - 14} ${x - a} ${y0 + 22}
    C${x - a - 8} ${y0 + 70} ${ex - a} 400 ${endX - endW} ${y1}
    L${endX + endW} ${y1 + 4}
    C${ex + a - 4} 410 ${x + a - 2} ${y0 + 90} ${x + a} ${y0 + 20} Z`;
}
function legPath(g, pad = 0, bottom = 920, flare = 0) {
  const outer = 200 - g.hi + 2 - pad;
  const kx = 200 - 30, ax = 200 - 28;
  const kw = 17 + pad, aw = 11 + pad + flare;
  if (bottom < 760) {
    return `M${outer} 500 C${outer - 2} 580 ${kx - kw - 6} ${bottom - 60} ${kx - kw - 4} ${bottom} L${kx + kw + 6} ${bottom} L201 560 L201 500 Z`;
  }
  return `M${outer} 500 C${outer - 2} 590 ${kx - kw - 2} 660 ${kx - kw} 720 C${kx - kw - 4} 790 ${ax - aw} ${bottom - 60} ${ax - aw} ${bottom}
    L${ax + aw} ${bottom} C${ax + aw} ${bottom - 60} ${kx + kw + 2} 790 ${kx + kw} 720 C${kx + kw + 4} 660 200 600 201 560 L201 500 Z`;
}

function body(rig, skin, lips) {
  const g = RIGS[rig];
  const dark = shade(skin, -0.22);
  const hx = 200 - g.sh - 16;
  const hand = P(`M${hx - 9} 536 C${hx - 14} 560 ${hx - 10} 590 ${hx} 596 C${hx + 8} 596 ${hx + 12} 570 ${hx + 10} 540 Z`, skin);
  const foot = P(`M162 915 L182 915 C184 935 186 948 180 956 L150 956 C146 948 158 936 162 915 Z`, dark);
  const face = g.jaw
    ? "M148 150 C148 100 252 100 252 150 C252 190 246 214 226 230 C214 240 186 240 174 230 C154 214 148 190 148 150 Z"
    : "M150 150 C150 102 250 102 250 150 C250 192 236 218 214 232 C206 237 194 237 186 232 C164 218 150 192 150 150 Z";
  const neckW = g.jaw ? 24 : 19;
  const eye = `${P("M166 166 C172 158 186 158 191 167 C184 172 172 172 166 166 Z", "#f6ece2")}
    ${C(179, 166, 5.6, "#1c100c")}${C(181, 164, 1.7, "#fff")}
    ${S("M165 166 C172 157 186 157 192 166", "#1a0f0b", g.jaw ? 2.6 : 3.4)}
    ${g.jaw ? "" : S("M166 165 L161 161", "#1a0f0b", 2.4)}
    ${S(g.jaw ? "M164 152 C172 147 184 148 192 151" : "M165 152 C172 145 184 145 191 150", "#1a0f0b", g.jaw ? 5 : 3.4)}`;
  return [
    mirror(P(legPath(g), skin) + foot),
    P(torsoPath(g), skin),
    // sous-vêtements neutres
    P(`M${200 - g.hi + 1} 490 Q200 505 ${200 + g.hi - 1} 490 L${200 + g.hi - 2} 530 L212 572 L188 572 L${200 - g.hi + 2} 530 Z`, "#3a2f3d"),
    g.jaw ? "" : P(`M${200 - g.sh + 8} 318 Q200 336 ${200 + g.sh - 8} 318 L${200 + g.wa + 6} 362 Q200 372 ${200 - g.wa - 6} 362 Z`, "#3a2f3d"),
    mirror(P(armPath(g), skin) + hand + S(`M${200 - g.sh + 14} 320 C${200 - g.sh + 8} 380 ${hx + 12} 440 ${hx + 9} 530`, dark, 3, 'opacity=".5"')),
    P(`M${200 - neckW} 205 L${200 - neckW} 252 Q200 272 ${200 + neckW} 252 L${200 + neckW} 205 Z`, skin),
    P(`M${200 - neckW} 215 L${200 + neckW} 215 L${200 + neckW} 236 Q200 256 ${200 - neckW} 236 Z`, dark),
    mirror(E(149, 172, 8, 13, dark)),
    P(face, skin),
    P("M236 128 C250 150 248 200 214 230 C226 200 236 170 232 130 Z", dark, 'opacity=".35"'),
    mirror(eye + E(172, 188, 10, 6, "#c2543e", 'opacity=".18"')),
    S("M201 170 C199 180 196 186 196 190", dark, 2.5, 'opacity=".7"'),
    S("M192 192 Q196 196 200 193 Q204 196 208 192", dark, 3),
    P("M185 207 C191 201 196 202 200 205 C204 202 209 201 215 207 C208 219 192 219 185 207 Z", lips),
    S("M186 207 Q200 211 214 207", shade(lips, -0.4), 1.8),
    E(200, 212, 5, 1.6, "#fff", 'opacity=".25"'),
  ].join("");
}

function pattern(id, kind, [bg, c1, c2]) {
  const inner = {
    wax: `<rect width="48" height="48" fill="${bg}"/>${C(24, 24, 15, c1)}${C(24, 24, 9, bg)}${C(24, 24, 4.5, c2)}${C(0, 0, 9, c2)}${C(48, 0, 9, c2)}${C(0, 48, 9, c2)}${C(48, 48, 9, c2)}`,
    kuba: `<rect width="40" height="40" fill="${bg}"/>${S("M20 2 L38 20 L20 38 L2 20 Z", c1, 3.5)}${S("M20 11 L29 20 L20 29 L11 20 Z", c2, 3)}${C(20, 20, 2.5, c1)}`,
    stripes: `<rect width="32" height="32" fill="${bg}"/><rect width="32" height="8" fill="${c1}"/><rect y="14" width="32" height="3" fill="${c2}"/>`,
    leaf: `<rect width="56" height="56" fill="${bg}"/>${P("M8 40 C8 18 24 8 40 8 C40 26 28 40 8 40 Z", c1)}${S("M8 40 L32 16", c2, 2.5)}${C(46, 46, 5, c2)}`,
  }[kind];
  const size = { wax: 48, kuba: 40, stripes: 32, leaf: 56 }[kind];
  return `<defs><pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(12)">${inner}</pattern></defs>`;
}
const shading = `<defs><linearGradient id="sh" x1="0" x2="1"><stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".35" stop-color="#000" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient></defs>`;
const cloth = (d, fill) => P(d, fill) + P(d, "url(#sh)");

const outfits = {
  gown(g, fill, trim) {
    const d = `M${200 - g.sh} 300 Q170 290 200 318 Q230 290 ${200 + g.sh} 300 C${200 + g.sh - 2} 345 ${200 + g.wa + 8} 372 ${200 + g.wa + 3} 410
      C${200 + g.wa + 6} 450 ${200 + g.hi + 8} 470 ${200 + g.hi + 6} 530 C${200 + g.hi} 680 ${200 + g.hi + 20} 820 ${200 + 112} 940 Q200 968 ${200 - 112} 940
      C${200 - g.hi - 20} 820 ${200 - g.hi} 680 ${200 - g.hi - 6} 530 C${200 - g.hi - 8} 470 ${200 - g.wa - 6} 450 ${200 - g.wa - 3} 410 C${200 - g.wa - 8} 372 ${200 - g.sh + 2} 345 ${200 - g.sh} 300 Z`;
    return cloth(d, fill) + S("M180 560 C176 700 160 820 150 945 M222 560 C230 700 240 820 256 945", "#000", 4, 'opacity=".15"') +
      P(`M${200 - g.wa - 4} 402 Q200 414 ${200 + g.wa + 4} 402 L${200 + g.wa + 5} 422 Q200 434 ${200 - g.wa - 5} 422 Z`, trim) +
      mirror(P(`M${200 - g.sh + 8} 304 L${200 - 34} 254 L${200 - 26} 252 L${200 - g.sh + 22} 300 Z`, trim));
  },
  peplum(g, fill, trim) {
    const skirt = `M${200 - g.wa - 3} 410 C${200 - g.hi - 10} 460 ${200 - g.hi - 6} 560 ${200 - g.hi + 4} 860 Q200 876 ${200 + g.hi - 4} 860 C${200 + g.hi + 6} 560 ${200 + g.hi + 10} 460 ${200 + g.wa + 3} 410 Z`;
    const top = `M176 250 Q200 300 224 250 C240 260 ${200 + g.sh} 260 ${200 + g.sh} 290 C${200 + g.sh - 8} 350 ${200 + g.wa + 4} 380 ${200 + g.wa + 4} 410 L${200 + g.hi + 26} 500 Q200 530 ${200 - g.hi - 26} 500 L${200 - g.wa - 4} 410 C${200 - g.wa - 4} 380 ${200 - g.sh + 8} 350 ${200 - g.sh} 290 C${200 - g.sh} 260 160 260 176 250 Z`;
    const x = 200 - g.sh;
    return cloth(skirt, fill) + S("M230 500 C220 620 236 740 226 866", "#000", 4, 'opacity=".25"') +
      mirror(cloth(`M${x + 20} 262 C${x - 30} 240 ${x - 44} 310 ${x - 22} 350 L${x + 18} 350 Z`, fill)) +
      cloth(top, fill) + S(`M${200 - g.hi - 24} 500 Q200 530 ${200 + g.hi + 24} 500`, trim, 7) +
      S("M178 252 Q200 300 222 252", trim, 6) + S(`M${200 - g.wa - 3} 412 Q200 422 ${200 + g.wa + 3} 412`, trim, 10);
  },
  suit(g, fill, trim, shirt = "#f4ece0") {
    const jacket = `M178 246 C160 258 ${200 - g.sh - 4} 258 ${200 - g.sh - 4} 290 C${200 - g.sh + 4} 350 ${200 - g.wa - 6} 380 ${200 - g.wa - 6} 415 L${200 - g.hi - 8} 560 Q200 572 ${200 + g.hi + 8} 560 L${200 + g.wa + 6} 415 C${200 + g.wa + 6} 380 ${200 + g.sh - 4} 350 ${200 + g.sh + 4} 290 C${200 + g.sh + 4} 258 240 258 222 246 Z`;
    return mirror(cloth(legPath(g, 7, 918, 8), fill)) + mirror(cloth(armPath(g, 5, 0.97), fill)) + cloth(jacket, fill) +
      P("M178 248 L222 248 L200 370 Z", shirt) +
      mirror(P("M178 246 L160 270 L176 300 L168 312 L200 378 Z", trim)) +
      S("M200 376 L200 564", "#000", 3, 'opacity=".3"') + C(200, 420, 4.5, trim) + C(200, 470, 4.5, trim) +
      mirror(S(`M${200 - g.hi + 10} 480 L${200 - 26} 484`, "#000", 4, 'opacity=".25"')) +
      P(`M${200 + 28} 330 L${200 + 50} 328 L${200 + 46} 316 L${200 + 38} 322 L${200 + 32} 316 Z`, shirt);
  },
  casual(g, fill, trim, pants = "#2c3e66") {
    const top = `M176 250 Q200 280 224 250 C240 260 ${200 + g.sh + 3} 260 ${200 + g.sh + 3} 290 L${200 + g.hi + 4} 520 Q200 534 ${200 - g.hi - 4} 520 L${200 - g.sh - 3} 290 C${200 - g.sh - 3} 260 160 260 176 250 Z`;
    return mirror(cloth(legPath(g, 6, 912, 4), pants)) + mirror(cloth(armPath(g, 7, 0.4), fill)) + cloth(top, fill) +
      S("M178 252 Q200 280 222 252", trim, 6);
  },
  abacost(g, fill, trim) {
    const top = `M176 244 L224 244 C244 258 ${200 + g.sh + 4} 258 ${200 + g.sh + 4} 290 L${200 + g.hi + 8} 580 Q200 592 ${200 - g.hi - 8} 580 L${200 - g.sh - 4} 290 C${200 - g.sh - 4} 258 156 258 176 244 Z`;
    const pocket = (x, y) => `<rect x="${x}" y="${y}" width="30" height="34" rx="3" fill="#000" opacity=".14"/>` + S(`M${x} ${y + 8} H${x + 30}`, trim, 3);
    return mirror(cloth(legPath(g, 7, 918, 6), fill)) + mirror(cloth(armPath(g, 6, 0.45), fill)) + cloth(top, fill) +
      P("M174 236 L226 236 L230 258 L200 270 L170 258 Z", trim) + S("M200 270 V584", "#000", 3, 'opacity=".25"') +
      [300, 360, 420, 480, 540].map((y) => C(200, y, 4, trim)).join("") +
      pocket(200 - g.wa + 4, 310) + pocket(200 + g.wa - 34, 310) + pocket(200 - g.hi + 6, 470) + pocket(200 + g.hi - 36, 470);
  },
  midi(g, fill, trim) {
    const d = `M176 250 Q200 310 224 250 C240 260 ${200 + g.sh} 260 ${200 + g.sh} 290 C${200 + g.sh - 8} 350 ${200 + g.wa + 3} 380 ${200 + g.wa + 3} 410 L${200 + 120} 760 Q200 790 ${200 - 120} 760 L${200 - g.wa - 3} 410 C${200 - g.wa - 3} 380 ${200 - g.sh + 8} 350 ${200 - g.sh} 290 C${200 - g.sh} 260 160 260 176 250 Z`;
    return mirror(cloth(armPath(g, 6, 0.62), fill)) + cloth(d, fill) +
      S("M170 440 L130 760 M200 440 V772 M230 440 L270 760", "#000", 4, 'opacity=".12"') +
      P(`M${200 - g.wa - 4} 400 H${200 + g.wa + 4} V420 H${200 - g.wa - 4} Z`, trim);
  },
};

const shoes = {
  heels: (c) => mirror(P("M160 918 L184 918 C188 940 186 958 176 962 L148 962 C142 954 154 940 160 918 Z", c) + S("M160 924 H184", shade(c, 0.3), 4)),
  sneakers: (c, a) => mirror(P("M158 912 L188 912 C192 930 194 950 190 958 L138 958 C134 944 150 934 158 912 Z", c) + `<rect x="136" y="954" width="56" height="11" rx="5" fill="#f5f1ea"/>` + S("M160 930 L176 934 M156 940 L174 944", a, 4)),
  loafers: (c) => mirror(P("M160 922 L186 922 C192 940 192 956 188 962 L136 962 C132 948 150 940 160 922 Z", c) + S("M154 940 L176 944", "#e2b45a", 4)),
  boots: (c) => mirror(P("M152 840 L192 840 L190 930 C194 946 194 958 190 964 L136 964 C134 948 152 940 156 924 Z", c) + S("M154 850 H190", shade(c, 0.25), 5)),
  sandals: (c) => mirror(`<rect x="144" y="954" width="42" height="8" rx="4" fill="${c}"/>` + S("M156 944 L182 950 M162 926 L184 926 M160 934 L182 940", c, 5)),
};

const HAIR = "#1d1311", HAIR_L = "#3d2a24";
const cap = (c = HAIR) => P("M146 168 C136 110 168 94 200 94 C232 94 264 110 254 168 C250 146 240 132 226 128 C210 136 190 136 174 128 C160 132 150 146 146 168 Z", c);
function curls(cx, cy, rx, ry, n, r, c, seed = 1) {
  const rand = rng(seed);
  let out = E(cx, cy, rx, ry, c);
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    out += C(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry, r * (0.8 + rand() * 0.4), c);
  }
  return out;
}
const hairs = {
  afro: () => ({
    hair_back: curls(200, 140, 88, 84, 22, 24, HAIR),
    hair_front: cap() + S("M160 118 C176 104 196 102 210 104", HAIR_L, 5),
  }),
  puff: () => ({
    hair_back: curls(200, 78, 46, 38, 16, 18, HAIR, 3) + `<rect x="172" y="104" width="56" height="12" rx="6" fill="#e2b45a"/>`,
    hair_front: cap() + S("M168 124 C176 112 188 106 200 104 M232 124 C224 112 212 106 200 104", HAIR_L, 3),
  }),
  braids: () => {
    let back = P("M140 150 C130 90 270 90 260 150 L280 420 L120 420 Z", HAIR);
    for (let i = 0; i < 12; i++) {
      const x = 124 + i * 13.8;
      back += S(`M${x} 200 L${x + (i - 6) * 3} ${420 + (i % 3) * 18}`, i % 2 ? HAIR : "#2a1c18", 13) + C(x + (i - 6) * 3, 400 + (i % 3) * 18, 6, "#e2b45a");
    }
    return {
      hair_back: back,
      hair_front: cap() + S("M200 98 V132 M180 102 C172 112 170 120 170 128 M220 102 C228 112 230 120 230 128", HAIR_L, 3) +
        mirror(S("M150 150 C144 220 150 290 146 360", HAIR, 12) + S("M150 160 C144 220 150 290 146 350", HAIR_L, 3, 'stroke-dasharray="6 8"') + C(146, 340, 7, "#e2b45a")),
    };
  },
  bantu: () => ({
    hair_back: [[152, 118], [176, 94], [224, 94], [248, 118], [200, 86]].map(([x, y]) => C(x, y, 20, HAIR) + S(`M${x - 8} ${y} a8 8 0 1 1 8 8`, HAIR_L, 3)).join(""),
    hair_front: cap() + S("M200 98 V132 M176 104 L184 132 M224 104 L216 132", HAIR_L, 3),
  }),
  wrap: (fill, trim) => ({
    hair_back: P("M130 150 C90 90 120 40 170 60 C190 20 250 30 250 64 C300 60 310 120 268 156 Z", fill) + P("M130 150 C90 90 120 40 170 60 C190 20 250 30 250 64 C300 60 310 120 268 156 Z", "url(#sh)"),
    hair_front: P("M144 164 C136 110 170 96 200 96 C230 96 264 110 256 164 C240 140 220 132 200 132 C180 132 160 140 144 164 Z", fill) +
      S("M150 146 C170 118 230 118 250 146", trim, 5) + S("M160 128 C180 108 220 108 240 128", "#000", 3, 'opacity=".25"') + C(236, 112, 14, trim),
  }),
  fade: (c = HAIR) => ({ hair_front: P("M146 160 C142 104 170 96 200 96 C230 96 258 104 254 160 C250 140 244 128 230 126 L170 126 C156 128 150 140 146 160 Z", c) }),
  locs: () => {
    let back = "";
    for (let i = 0; i < 11; i++) {
      const x = 140 + i * 12;
      back += S(`M${x} 130 Q${x + (i - 5) * 6} 220 ${x + (i - 5) * 8} ${290 + (i % 2) * 24}`, i % 2 ? HAIR : "#2c1e1a", 14);
    }
    return { hair_back: back, hair_front: cap() + [160, 176, 192, 208, 224, 240].map((x) => S(`M${x} 104 Q${x - 4} 120 ${x - 6} 132`, HAIR_L, 4)).join("") };
  },
  beard: (c = HAIR) => ({
    hair_front: hairs.fade(c).hair_front + P("M149 180 C152 214 170 244 200 246 C230 244 248 214 251 180 C244 206 232 222 218 222 C210 226 190 226 182 222 C168 222 156 206 149 180 Z", c) + P("M184 204 C192 196 208 196 216 204 C208 202 192 202 184 204 Z", c),
  }),
};

const GOLD = "#e8b95a";
const accessories = {
  hoops: () => mirror(`<circle cx="148" cy="198" r="13" fill="none" stroke="${GOLD}" stroke-width="4"/>`),
  glasses: () => mirror(`<circle cx="179" cy="167" r="15" fill="#fff" fill-opacity=".08" stroke="${GOLD}" stroke-width="3"/>` + S("M164 165 L150 162", GOLD, 3)) + S("M194 165 Q200 161 206 165", GOLD, 3),
  shades: () => mirror(P("M160 156 L196 158 C196 178 186 184 176 182 C164 180 160 170 160 156 Z", "#120d10")) + S("M194 160 H206 M160 158 L148 162", "#120d10", 3),
  necklace: () => S("M178 252 Q200 300 222 252", GOLD, 4) + S("M172 258 Q200 322 228 258", GOLD, 3) + P("M200 296 L208 308 L200 322 L192 308 Z", "#d9542f", `stroke="${GOLD}" stroke-width="2.5"`),
  beads: () => Array.from({ length: 13 }, (_, i) => { const t = i / 12, a = Math.PI * t; return C(200 - Math.cos(a) * 28, 254 + Math.sin(a) * 26, 6, ["#d9542f", GOLD, "#2f8f7a"][i % 3]); }).join(""),
  bag: (g, c) => { const x = 200 + g.sh + 16; return S(`M${x - 14} 612 C${x - 14} 580 ${x + 14} 580 ${x + 14} 612`, shade(c, -0.3), 5) + P(`M${x - 34} 610 H${x + 34} L${x + 40} 670 H${x - 40} Z`, c) + P(`M${x - 34} 610 H${x + 34} L${x} 640 Z`, shade(c, -0.2)) + C(x, 636, 5, GOLD); },
  hat: (c, band) => E(200, 122, 92, 16, shade(c, -0.15)) + P("M148 120 C150 70 170 62 200 70 C230 62 250 70 252 120 Z", c) + P("M149 106 Q200 116 251 106 L252 120 Q200 130 148 120 Z", band),
  bowtie: (c) => P("M200 262 L176 250 L176 276 Z M200 262 L224 250 L224 276 Z", c) + C(200, 262, 6, shade(c, -0.2)),
};

/* Catalogue ---------------------------------------------------------- */
const bodies = [
  ["a1", "Caramel", "a", "#a8693f", "#8c3b34"],
  ["a2", "Ébène", "a", "#6e4129", "#6b2a2e"],
  ["a3", "Cannelle", "a", "#8a5232", "#9a3a3a"],
  ["b1", "Ébène", "b", "#6a3e27", "#5a2c26"],
  ["b2", "Caramel", "b", "#9c6039", "#7a3b30"],
];
const bodiesOf = (rigs) => bodies.filter((b) => rigs.includes(b[2])).map((b) => b[0]);
const items = [];
function item(id, name, category, slot, rigs, layers, defs = "") {
  items.push({
    id, name, category, slot,
    layers: Object.entries(layers).map(([depth, content]) => {
      const asset = `wardrobe/${id}/${depth}.svg`;
      save(asset, svg(400, 1000, shading + defs + content));
      return { depth, asset };
    }),
    compatibleBodies: bodiesOf(rigs),
    price: null,
  });
}
for (const [id, , rig, skin, lips] of bodies) save(`bodies/${id}.svg`, svg(400, 1000, body(rig, skin, lips)));

const A = RIGS.a, B = RIGS.b;
const wax = (cols, kind = "wax") => pattern("p", kind, cols);
const F = "url(#p)";
item("robe-soleil", "Robe Soleil de Gombe", "clothing", "outfit", "a", { clothing: outfits.gown(A, F, GOLD) }, wax(["#c8502a", "#f2b544", "#2a1a3a"]));
item("liputa-emeraude", "Liputa émeraude", "clothing", "outfit", "a", { clothing: outfits.peplum(A, F, GOLD) }, wax(["#146b5c", "#e9c46a", "#0b2e33"], "leaf"));
item("ensemble-kuba", "Ensemble velours kuba", "clothing", "outfit", "a", { clothing: outfits.midi(A, F, "#2a1a14") }, wax(["#d9b382", "#5a3420", "#a4442a"], "kuba"));
item("tailleur-cuivre", "Tailleur cuivre", "clothing", "outfit", "a", { clothing: outfits.suit(A, "#b5643a", "#8a4526") });
item("robe-indigo", "Robe nuit indigo", "clothing", "outfit", "a", { clothing: outfits.gown(A, "#2f3a8f", GOLD) });
item("tenue-ville", "Tenue de ville", "clothing", "outfit", "a", { clothing: outfits.casual(A, "#efe4d2", "#c8502a") });
item("trench-enquete", "Veste d'enquêtrice", "clothing", "outfit", "a", { clothing: outfits.suit(A, "#7d6a55", "#5c4c3c", "#1f2a33") });
item("costume-sape", "Costume de sapeur", "clothing", "outfit", "b", { clothing: outfits.suit(B, "#1f8a5b", "#136040") });
item("costume-rumba", "Costume rumba", "clothing", "outfit", "b", { clothing: outfits.suit(B, "#7a1f3d", "#4e1228") });
item("costume-nuit", "Costume nuit", "clothing", "outfit", "b", { clothing: outfits.suit(B, "#262c44", "#151a2c") });
item("abacost-sable", "Abacost sable", "clothing", "outfit", "b", { clothing: outfits.abacost(B, "#b89a6e", "#7a5e3a") });
item("chemise-wax", "Chemise wax", "clothing", "outfit", "b", { clothing: outfits.casual(B, F, "#1d2a5a", "#2a2430") }, wax(["#2b4c9b", "#f0a43a", "#e85d4a"]));
item("chemise-fleuve", "Chemise d'explorateur", "clothing", "outfit", "b", { clothing: outfits.casual(B, "#6f7a4a", "#4a5230", "#5a4632") });

item("escarpins-or", "Escarpins dorés", "shoes", "shoes", "a", { shoes: shoes.heels("#d9a441") });
item("sandales-cuir", "Sandales en cuir", "shoes", "shoes", "ab", { shoes: shoes.sandals("#8a4b2a") });
item("baskets-kin", "Baskets Kin", "shoes", "shoes", "ab", { shoes: shoes.sneakers("#d9542f", "#fff") });
item("mocassins", "Mocassins vernis", "shoes", "shoes", "ab", { shoes: shoes.loafers("#1e1719") });
item("bottines", "Bottines", "shoes", "shoes", "ab", { shoes: shoes.boots("#4a2e22") });

item("afro", "Afro", "hair", "hair", "ab", hairs.afro());
item("puff", "Chignon afro", "hair", "hair", "a", hairs.puff());
item("tresses", "Tresses longues", "hair", "hair", "a", hairs.braids());
item("bantu", "Nœuds bantous", "hair", "hair", "a", hairs.bantu());
item("foulard", "Foulard noué", "hair", "hair", "a", hairs.wrap(F, GOLD), wax(["#c8502a", "#f2b544", "#2a1a3a"]));
item("foulard-vert", "Foulard émeraude", "hair", "hair", "a", hairs.wrap(F, GOLD), wax(["#146b5c", "#e9c46a", "#0b2e33"], "leaf"));
item("degrade", "Dégradé", "hair", "hair", "b", hairs.fade());
item("locs", "Locks", "hair", "hair", "b", hairs.locs());
item("barbe", "Dégradé et barbe", "hair", "hair", "b", hairs.beard());
item("gris", "Tempes grises", "hair", "hair", "b", hairs.beard("#8d8784"));

item("creoles", "Créoles dorées", "accessory", "head", "a", { accessory_head: accessories.hoops() });
item("lunettes", "Lunettes rondes", "accessory", "head", "ab", { accessory_head: accessories.glasses() });
item("solaires", "Lunettes de soleil", "accessory", "head", "ab", { accessory_head: accessories.shades() });
item("collier", "Collier pendentif", "accessory", "neck", "ab", { accessory_body: accessories.necklace() });
item("perles", "Collier de perles", "accessory", "neck", "ab", { accessory_body: accessories.beads() });
item("sac", "Sac à main", "accessory", "hand", "a", { accessory_body: accessories.bag(A, "#7a1f3d") });
item("chapeau", "Fedora", "accessory", "head", "b", { accessory_head: accessories.hat("#efe4d2", "#c8502a") });
item("noeud", "Nœud papillon", "accessory", "neck", "b", { accessory_body: accessories.bowtie("#d9a441") });

writeFileSync(
  "src/data/local/seed/wardrobe.json",
  JSON.stringify({
    bodies: bodies.map(([id, name, rig]) => ({ id, name, rig, layers: [{ depth: "body", asset: `bodies/${id}.svg` }] })),
    items,
    defaultAppearance: { bodyId: "a3", outfit: { outfit: "robe-soleil", shoes: "escarpins-or", hair: "afro", head: "creoles" } },
  }, null, 2) + "\n",
);

/* ------------------------------------------------------------------ */
/* Décors et affiches                                                  */
/* ------------------------------------------------------------------ */
function skyline(w, base, hMax, color, rand, lights) {
  let out = "", x = -10;
  while (x < w) {
    const bw = 30 + rand() * 60, bh = hMax * (0.3 + rand() * 0.7);
    out += `<rect x="${r1(x)}" y="${r1(base - bh)}" width="${r1(bw)}" height="${r1(bh + 2)}" fill="${color}"/>`;
    if (rand() > 0.7) out += `<rect x="${r1(x + bw / 2)}" y="${r1(base - bh - 30)}" width="3" height="30" fill="${color}"/>`;
    if (lights) for (let wy = base - bh + 10; wy < base - 10; wy += 16) for (let wx = x + 7; wx < x + bw - 8; wx += 12)
      if (rand() > 0.62) out += `<rect x="${r1(wx)}" y="${r1(wy)}" width="5" height="7" fill="${lights}" opacity="${r1(0.4 + rand() * 0.6)}"/>`;
    x += bw + rand() * 6;
  }
  return out;
}
function limete(x, base, s, color) {
  return `<g transform="translate(${x} ${base}) scale(${s})" fill="${color}"><path d="M-22 0 L-8 -220 L8 -220 L22 0 Z"/><path d="M-40 -250 L40 -250 L14 -215 L-14 -215 Z"/><path d="M-30 -262 L30 -262 L40 -250 L-40 -250 Z"/><rect x="-3" y="-340" width="6" height="80"/><path d="M-12 -300 L12 -300 L6 -290 L-6 -290 Z"/></g>`;
}
function palm(x, base, h, color, lean = 20) {
  const tx = x + lean, ty = base - h;
  let out = S(`M${x} ${base} Q${x + lean * 0.1} ${base - h / 2} ${tx} ${ty}`, color, h / 28);
  for (let i = 0; i < 8; i++) {
    const a = (-200 + i * 31) * (Math.PI / 180), L = h * 0.36;
    const ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L * 0.6 + L * 0.35;
    const mx = tx + Math.cos(a) * L * 0.6, my = ty + Math.sin(a) * L * 0.6 - L * 0.2;
    out += P(`M${tx} ${ty} Q${r1(mx)} ${r1(my - 14)} ${r1(ex)} ${r1(ey)} Q${r1(mx)} ${r1(my + 22)} ${tx} ${ty + 6} Z`, color);
  }
  return out;
}
function hills(w, h, base, amp, color, rand) {
  let d = `M0 ${h} L0 ${base}`;
  for (let x = 0; x <= w; x += w / 6) d += ` Q${r1(x + w / 12)} ${r1(base - amp * rand())} ${r1(x + w / 6)} ${r1(base - amp * 0.4 * rand())}`;
  return P(d + ` L${w} ${h} Z`, color);
}
function canopy(w, h, base, r, color, rand) {
  let out = `<rect x="0" y="${base}" width="${w}" height="${h}" fill="${color}"/>`;
  for (let x = -r; x < w + r; x += r * 0.9) out += C(x, base - rand() * r * 0.6, r * (0.7 + rand() * 0.6), color);
  return out;
}
function water(w, h, y, top, bottom, glint, cx, rand) {
  let out = `<defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><rect y="${y}" width="${w}" height="${h - y}" fill="url(#w)"/>`;
  for (let i = 0; i < 40; i++) {
    const t = rand(), yy = y + 6 + t * (h - y), len = 20 + rand() * 90 * (0.5 + t);
    const xx = cx + (rand() - 0.5) * (120 + t * 300);
    out += S(`M${r1(xx - len / 2)} ${r1(yy)} h${r1(len)}`, glint, 2 + t * 3, `opacity="${r1(0.7 - t * 0.5)}"`);
  }
  return out;
}
function stars(w, h, rand, n = 60) {
  let out = "";
  for (let i = 0; i < n; i++) out += C(rand() * w, rand() * h, 0.8 + rand() * 1.6, "#fff", `opacity="${r1(0.2 + rand() * 0.6)}"`);
  return out;
}
function garland(w, y, sag, color, glow) {
  let out = S(`M-10 ${y} Q${w / 2} ${y + sag * 2} ${w + 10} ${y}`, "#120c10", 3);
  const n = Math.round(w / 60);
  for (let i = 1; i < n; i++) {
    const t = i / n, x = -10 + (w + 20) * t, yy = y + 4 * sag * t * (1 - t) + 10;
    out += C(x, yy, 22, glow, 'opacity=".18"') + C(x, yy, 7, color);
  }
  return out;
}
function leaf(x, y, L, rot, color) {
  return `<g transform="translate(${x} ${y}) rotate(${rot})">${P(`M0 0 C${L * 0.3} ${-L * 0.3} ${L * 0.7} ${-L * 0.25} ${L} 0 C${L * 0.7} ${L * 0.25} ${L * 0.3} ${L * 0.3} 0 0 Z`, color)}${S(`M0 0 H${L * 0.9}`, "#000", 3, 'opacity=".25"')}</g>`;
}
function kubaFrame(w, h, color, op = 0.12) {
  return `<defs><pattern id="k" width="80" height="80" patternUnits="userSpaceOnUse">${S("M40 4 L76 40 L40 76 L4 40 Z M40 20 L60 40 L40 60 L20 40 Z M0 0 L16 16 M80 0 L64 16 M0 80 L16 64 M80 80 L64 64", color, 3)}</pattern></defs><rect width="${w}" height="${h}" fill="url(#k)" opacity="${op}"/>`;
}

const scenes = {
  rumba: {
    sky: ["#1a0f2e", "#6b1f4a", "#e0663a"], rim: "#ffb35c", ink: "#140a18",
    draw: (w, h, cx, rand) => stars(w, h * 0.4, rand) + C(cx, h * 0.42, h * 0.2, "#ffb35c", 'opacity=".9"') +
      skyline(w, h * 0.72, h * 0.3, "#3a1636", rand, "#ffcf7a") + `<rect y="${h * 0.72}" width="${w}" height="${h}" fill="#1e0d22"/>` +
      garland(w, h * 0.06, h * 0.06, "#ffe2a0", "#ffb35c") + garland(w, h * 0.16, h * 0.05, "#ffc27a", "#ff8a5c") +
      palm(w * 0.08, h, h * 0.7, "#140a18", 30) + palm(w * 0.94, h, h * 0.6, "#140a18", -30),
  },
  mystere: {
    sky: ["#050d18", "#0e2f3d", "#1f5a63"], rim: "#ff4d5e", ink: "#05090f",
    draw: (w, h, cx, rand) => {
      let rain = "";
      for (let i = 0; i < 120; i++) { const x = rand() * w, y = rand() * h; rain += S(`M${r1(x)} ${r1(y)} l-8 26`, "#9fd8e0", 1.5, 'opacity=".25"'); }
      return C(cx, h * 0.36, h * 0.17, "#ff4d5e", 'opacity=".75"') + skyline(w, h * 0.7, h * 0.5, "#0b2230", rand, "#5fd0d8") +
        skyline(w, h * 0.78, h * 0.3, "#071620", rand, "#ffcf5a") + `<rect y="${h * 0.78}" width="${w}" height="${h}" fill="#07121a"/>` +
        Array.from({ length: 14 }, () => S(`M${r1(rand() * w)} ${r1(h * 0.82 + rand() * h * 0.16)} h${r1(40 + rand() * 120)}`, rand() > 0.5 ? "#ffc93c" : "#ff4d5e", 5, 'opacity=".5"')).join("") +
        [0.15, 0.7].map((t) => `<g transform="translate(${w * t} ${h * 0.8})"><rect width="150" height="40" rx="10" fill="#e8b923"/><path d="M25 0 L45 -26 H105 L125 0 Z" fill="#e8b923"/><rect y="16" width="150" height="10" fill="#1f5fae"/>${C(35, 42, 13, "#05090f")}${C(115, 42, 13, "#05090f")}</g>`).join("") + rain;
    },
  },
  heritage: {
    sky: ["#3b1a12", "#b4532a", "#f2b25c"], rim: "#ffd98a", ink: "#1f0e0a",
    draw: (w, h, cx, rand) => {
      let arches = `<rect y="${h * 0.45}" width="${w}" height="${h}" fill="#7a3420"/>`;
      for (let x = 20; x < w; x += 140) arches += P(`M${x} ${h} V${h * 0.6} a50 50 0 0 1 100 0 V${h} Z`, "#f2b25c", 'opacity=".55"');
      let flowers = "";
      for (let i = 0; i < 90; i++) flowers += C(rand() * w, h * 0.45 + rand() * 50 - 20, 6 + rand() * 12, rand() > 0.4 ? "#d6336c" : "#f06595");
      return kubaFrame(w, h, "#ffd98a", 0.1) + C(cx, h * 0.36, h * 0.2, "#ffd98a", 'opacity=".85"') + palm(w * 0.15, h * 0.5, h * 0.35, "#5a2416") + palm(w * 0.85, h * 0.5, h * 0.3, "#5a2416", -20) + arches + flowers;
    },
  },
  fleuve: {
    sky: ["#123c3a", "#d98a4a", "#ffd27a"], rim: "#ffe3a0", ink: "#0a1a16",
    draw: (w, h, cx, rand) => C(cx, h * 0.5, h * 0.16, "#fff0c0") + canopy(w, h * 0.1, h * 0.52, 40, "#3f6b55", rand) + canopy(w, h * 0.1, h * 0.57, 30, "#1f4a3a", rand) +
      water(w, h, h * 0.6, "#e8a35a", "#123c3a", "#fff0c0", cx, rand) +
      `<g transform="translate(${w * 0.3} ${h * 0.72})">${P("M-90 0 Q0 24 90 0 L70 14 H-70 Z", "#0a1a16")}${S("M20 0 L20 -50", "#0a1a16", 8)}${C(20, -58, 8, "#0a1a16")}${S("M0 -60 L50 20", "#0a1a16", 3)}</g>` +
      leaf(-20, 40, 260, 30, "#0a1a16") + leaf(-20, 120, 200, 60, "#0f2a22") + leaf(w + 20, 60, 260, 150, "#0a1a16") + leaf(w + 20, h, 280, 220, "#0a1a16"),
  },
  legende: {
    sky: ["#04161a", "#0c3b3a", "#1d6b5a"], rim: "#f5c451", ink: "#031012",
    draw: (w, h, cx, rand) => {
      let rays = "";
      for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; rays += S(`M${r1(cx + Math.cos(a) * h * 0.24)} ${r1(h * 0.38 + Math.sin(a) * h * 0.24)} L${r1(cx + Math.cos(a) * h * (i % 2 ? 0.3 : 0.36))} ${r1(h * 0.38 + Math.sin(a) * h * (i % 2 ? 0.3 : 0.36))}`, "#f5c451", 4, 'opacity=".6"'); }
      let flies = "";
      for (let i = 0; i < 40; i++) flies += C(rand() * w, h * 0.3 + rand() * h * 0.6, 2 + rand() * 3, "#f5e08a", 'opacity=".8"');
      return kubaFrame(w, h, "#f5c451", 0.08) + rays + `<circle cx="${cx}" cy="${h * 0.38}" r="${h * 0.21}" fill="#f5c451" fill-opacity=".2" stroke="#f5c451" stroke-width="5"/>` +
        canopy(w, h, h * 0.7, 60, "#082a28", rand) + canopy(w, h, h * 0.82, 50, "#051c1b", rand) + flies +
        [0.05, 0.92].map((t) => `<rect x="${w * t}" width="40" height="${h}" fill="#031012"/>`).join("") + leaf(0, h * 0.9, 240, -40, "#031012") + leaf(w, h * 0.85, 240, 200, "#031012");
    },
  },
  sape: {
    sky: ["#0f6b5c", "#f2a33a", "#ffd166"], rim: "#fff1c1", ink: "#0d2a24",
    draw: (w, h, cx, rand) => {
      let burst = "";
      for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2, b = a + 0.17; burst += P(`M${cx} ${h * 0.4} L${r1(cx + Math.cos(a) * 2000)} ${r1(h * 0.4 + Math.sin(a) * 2000)} L${r1(cx + Math.cos(b) * 2000)} ${r1(h * 0.4 + Math.sin(b) * 2000)} Z`, "#fff", 'opacity=".1"'); }
      const cols = ["#e4572e", "#2e86ab", "#f2c14e", "#a23b72", "#3bb273"];
      let houses = "";
      for (let x = -20, i = 0; x < w; x += 130, i++) {
        const top = h * 0.6 + rand() * 60;
        houses += `<rect x="${x}" y="${r1(top)}" width="126" height="${h}" fill="${cols[i % 5]}"/>` + P(`M${x - 8} ${r1(top)} L${x + 63} ${r1(top - 40)} L${x + 134} ${r1(top)} Z`, "#5a3a3a") +
          `<rect x="${x + 20}" y="${r1(top + 30)}" width="34" height="40" fill="#1d2a3a"/><rect x="${x + 72}" y="${r1(top + 30)}" width="34" height="${h}" fill="#1d2a3a" opacity=".7"/>`;
      }
      return burst + C(cx, h * 0.4, h * 0.2, "#fff1c1", 'opacity=".8"') + houses + palm(w * 0.1, h, h * 0.65, "#0d2a24");
    },
  },
  cuivre: {
    sky: ["#24123d", "#8a3b6e", "#e88a5a"], rim: "#ffb07a", ink: "#170c22",
    draw: (w, h, cx, rand) => {
      const tree = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})">${S("M0 0 V-120 M0 -80 L-40 -130 M0 -90 L40 -140", "#2a1530", 12)}${curls(0, -160, 80, 45, 14, 30, "#9b6bd6", 4)}${curls(-20, -175, 40, 20, 8, 18, "#c3a0f0", 5)}</g>`;
      return C(cx, h * 0.42, h * 0.18, "#ffb07a", 'opacity=".9"') +
        P(`M${w * 0.55} ${h * 0.7} L${w * 0.72} ${h * 0.42} L${w * 0.8} ${h * 0.42} L${w * 0.98} ${h * 0.7} Z`, "#3a1c3a") +
        `<rect x="${w * 0.2}" y="${h * 0.3}" width="22" height="${h * 0.4}" fill="#3a1c3a"/>` +
        hills(w, h, h * 0.7, 60, "#a8482e", rand) + tree(w * 0.12, h * 0.85, 1.3) + tree(w * 0.9, h * 0.88, 1.5) + hills(w, h, h * 0.88, 30, "#5a2420", rand);
    },
  },
  kivu: {
    sky: ["#070b1f", "#1c2a55", "#7a3a4a"], rim: "#ff7a3c", ink: "#060914",
    draw: (w, h, cx, rand) => stars(w, h * 0.4, rand, 80) +
      `<defs><radialGradient id="v"><stop offset="0" stop-color="#ff7a3c" stop-opacity=".9"/><stop offset="1" stop-color="#ff7a3c" stop-opacity="0"/></radialGradient></defs>` +
      C(cx, h * 0.3, h * 0.35, "url(#v)") + P(`M${cx - h * 0.6} ${h * 0.66} Q${cx - h * 0.15} ${h * 0.5} ${cx - 60} ${h * 0.32} H${cx + 60} Q${cx + h * 0.15} ${h * 0.5} ${cx + h * 0.6} ${h * 0.66} Z`, "#141a36") +
      S(`M${cx - 60} ${h * 0.32} H${cx + 60}`, "#ffb35c", 6) + S(`M${cx - 10} ${h * 0.33} q-20 60 -60 120 M${cx + 20} ${h * 0.33} q10 50 50 90`, "#ff7a3c", 4, 'opacity=".7"') +
      hills(w, h, h * 0.66, 70, "#0e1430", rand) + water(w, h, h * 0.68, "#3a2a50", "#070b1f", "#ff9a5c", cx, rand),
  },
  kinshasa: {
    sky: ["#120c24", "#5a2350", "#f08a4b"], rim: "#ffc27a", ink: "#0e0918",
    draw: (w, h, cx, rand) => stars(w, h * 0.35, rand, 70) + C(cx, h * 0.55, h * 0.2, "#ffc27a", 'opacity=".9"') +
      hills(w, h, h * 0.62, 60, "#7a3050", rand) + limete(cx + w * 0.16, h * 0.66, h / 900, "#3a1a40") +
      skyline(w, h * 0.66, h * 0.22, "#3a1a40", rand, "#ffcf7a") + water(w, h, h * 0.66, "#c8604a", "#120c24", "#ffc27a", cx, rand) +
      palm(w * 0.97, h, h * 0.75, "#0e0918", -40),
  },
};

const ORDER = ["hair_back", "body", "shoes", "clothing", "clothing_outer", "accessory_body", "hair_front", "accessory_head"];
const inner = (key, uid) =>
  readFileSync(join(OUT, key), "utf8").replace(/^<svg[^>]*>|<\/svg>$/g, "").replace(/id="(p|sh)"/g, `id="$1${uid}"`).replace(/url\(#(p|sh)\)/g, `url(#$1${uid})`);
const cast = Object.fromEntries(JSON.parse(readFileSync("src/data/local/seed/stories.json", "utf8")).map((s) => [s.id, s.characters]));

/** Place un personnage composé de ses calques sur l'affiche. */
function portrait(character, x, top, s, uid) {
  const { bodyId, outfit } = character.appearance;
  const layers = [{ depth: "body", asset: `bodies/${bodyId}.svg` }, ...Object.values(outfit).flatMap((id) => items.find((i) => i.id === id).layers)]
    .sort((a, b) => ORDER.indexOf(a.depth) - ORDER.indexOf(b.depth));
  return `<g transform="translate(${r1(x - 200 * s)} ${r1(top)}) scale(${s})" filter="url(#glow)">${layers.map((l, i) => inner(l.asset, `${uid}_${i}`)).join("")}</g>`;
}

function scene(name, w, h, { cx = w / 2, figs = false, figY = 0.62, figScale = 1 } = {}) {
  const sc = scenes[name];
  const rand = rng(name.length * 7 + w);
  const [a, b, c] = sc.sky;
  let body = `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".45" stop-color="${b}"/><stop offset=".75" stop-color="${c}"/></linearGradient>
    <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset=".55" stop-color="${sc.ink}" stop-opacity="0"/><stop offset="1" stop-color="${sc.ink}" stop-opacity=".9"/></linearGradient></defs>
    <rect width="${w}" height="${h}" fill="url(#s)"/>` + sc.draw(w, h, cx, rand);
  if (figs) {
    const [main, second] = cast[name];
    const s = (h / 800) * 1.55 * figScale;
    body += `<defs><filter id="glow" x="-30%" y="-10%" width="160%" height="120%"><feDropShadow dx="0" dy="0" stdDeviation="10" flood-color="${sc.rim}" flood-opacity=".55"/></filter></defs>`;
    if (second) body += `<g opacity=".92">${portrait(second, cx + 95 * figScale, h * figY - 40, s * 0.86, "b")}</g>`;
    body += portrait(main, second ? cx - 70 * figScale : cx, h * figY + (second ? 30 : 0), s, "a");
  }
  body += `<rect width="${w}" height="${h}" fill="url(#f)"/>`;
  return svg(w, h, body);
}

for (const name of Object.keys(scenes)) {
  if (name === "kinshasa") continue;
  save(`stories/${name}/cover.svg`, scene(name, 600, 800, { figs: true, figY: 0.1, figScale: 0.95 }));
  save(`stories/${name}/banner.svg`, scene(name, 1600, 900, { cx: 1100, figs: true, figY: 0.12, figScale: 1.05 }));
  save(`stories/${name}/background.svg`, scene(name, 1600, 1000));
}
save("brand/hero.svg", scene("kinshasa", 1600, 1000, { cx: 1000 }));
