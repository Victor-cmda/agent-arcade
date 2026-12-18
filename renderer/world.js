// Gerador procedural de cenários. Cada sessão (id) gera um mundo único e estável:
// bioma, paleta, piso, parede, cor da madeira dos móveis, ordem das estações,
// decoração de parede e de chão, clima e luzes. A hora do dia escurece a cena à noite.
(function () {
  'use strict';
  const K = '#1a1426';

  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000000) / 1000000; }; }
  const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
  function R(c, col, x, y, w, h) { c.fillStyle = col; c.fillRect(x | 0, y | 0, w | 0, h | 0); }

  // ---- cores ----
  function hex2hsl(h) {
    const n = parseInt(h.slice(1), 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
    if (mx === mn) return [0, 0, l];
    const d = mx - mn, s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    let hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [hh * 60, s, l];
  }
  function hsl2hex(h, s, l) {
    h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l));
    const f = n => { const k = (n + h / 30) % 12, a = s * Math.min(l, 1 - l); const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); return Math.round(v * 255).toString(16).padStart(2, '0'); };
    return '#' + f(0) + f(8) + f(4);
  }
  const shift = (hex, dh, ds = 0, dl = 0) => { const [h, s, l] = hex2hsl(hex); return hsl2hex(h + dh, s + ds, l + dl); };
  const shade = (hex, dl) => shift(hex, 0, 0, dl);

  // ---- biomas ----
  const BIOMES = {
    oficina:   { floor: ['#6b4a32', '#74513a'], fs: 'planks', wall: ['#3a2a4a', '#45335a', '#22182e'], ws: 'bricks', wood: '#7a4a2a', floorDeco: ['plant', 'crate', 'barrel', 'stool', 'papers', 'rug', 'lamp', 'cat'], wallDeco: ['window', 'painting', 'clock', 'shelf', 'banner', 'torch'], amb: 'dust' },
    floresta:  { floor: ['#3f7a3a', '#4a8a42'], fs: 'grass', wall: ['#2a4a2a', '#345a30', '#16281a'], ws: 'hedge', wood: '#6a4a2a', floorDeco: ['flowers', 'mushrooms', 'stump', 'rock', 'bush', 'flowers', 'pond'], wallDeco: ['vines', 'birdhouse', 'lantern', 'vines'], amb: 'fireflies', outdoor: true },
    caverna:   { floor: ['#4a4450', '#544e5a'], fs: 'stone', wall: ['#2a2430', '#363040', '#141018'], ws: 'rock', wood: '#5a3a24', floorDeco: ['crystal', 'rock', 'mushrooms', 'crystal', 'bones', 'puddle', 'chestsmall'], wallDeco: ['torch', 'crystalwall', 'torch', 'vines'], amb: 'drip' },
    castelo:   { floor: ['#5a5a6e', '#64647a'], fs: 'tiles', wall: ['#4a4a5e', '#56566c', '#2a2a38'], ws: 'bricks', wood: '#6a3a2a', floorDeco: ['armor', 'rug', 'vase', 'candles', 'rug', 'barrel'], wallDeco: ['banner', 'torch', 'shield', 'painting', 'window'], amb: null },
    praia:     { floor: ['#e0c88a', '#d6bc7c'], fs: 'sand', wall: ['#4aa3d8', '#5ab4e6', '#2a6a9a'], ws: 'sea', wood: '#9a6a3a', floorDeco: ['shell', 'palm', 'umbrella', 'crab', 'starfish', 'bucket'], wallDeco: ['sun', 'gull', 'boat'], amb: 'wave', outdoor: true },
    neve:      { floor: ['#e8eef8', '#d8e2f0'], fs: 'snow', wall: ['#9ab8d8', '#aac6e4', '#5a7a9a'], ws: 'ice', wood: '#7a5a3a', floorDeco: ['snowman', 'pine', 'rock', 'icicle', 'sled', 'pine'], wallDeco: ['icicles', 'window', 'lantern'], amb: 'snow', outdoor: true },
    nave:      { floor: ['#3a4250', '#424a5a'], fs: 'metal', wall: ['#2a3040', '#343c4e', '#141822'], ws: 'panels', wood: '#5a6070', floorDeco: ['console', 'crate', 'pipe', 'robotpet', 'plantpod', 'cable'], wallDeco: ['porthole', 'screen', 'pipes', 'lightstrip'], amb: 'stars' },
    deserto:   { floor: ['#d8a860', '#cc9c54'], fs: 'sand', wall: ['#c07840', '#cc8648', '#7a4a24'], ws: 'adobe', wood: '#8a5a2a', floorDeco: ['cactus', 'rock', 'bones', 'pot', 'cactus', 'rug'], wallDeco: ['sun', 'window', 'painting', 'banner'], amb: 'dust', outdoor: false },
    pantano:   { floor: ['#4a5a3a', '#526440'], fs: 'grass', wall: ['#2a3a2a', '#324432', '#141c14'], ws: 'logs', wood: '#4a3a24', floorDeco: ['pond', 'mushrooms', 'reeds', 'stump', 'frogpad', 'reeds'], wallDeco: ['vines', 'lantern', 'skullsign'], amb: 'fireflies' },
    biblioteca:{ floor: ['#5a2a3a', '#642e40'], fs: 'carpet', wall: ['#3a2418', '#46301e', '#20140c'], ws: 'shelves', wood: '#6a3a1a', floorDeco: ['bookpile', 'globe2', 'candles', 'lamp', 'bookpile', 'stool'], wallDeco: ['clock', 'painting', 'window', 'candlewall'], amb: 'dust' },
    laboratorio:{ floor: ['#d0d4dc', '#c4c8d2'], fs: 'tiles', wall: ['#7a8aa0', '#8698ae', '#3a4658'], ws: 'panels', wood: '#5a6470', floorDeco: ['flask', 'console', 'plantpod', 'crate', 'flask', 'robotpet'], wallDeco: ['screen', 'poster', 'clock', 'lightstrip'], amb: 'bubbles' },
    taverna:   { floor: ['#7a5a3a', '#856444'], fs: 'planks', wall: ['#4a2a2a', '#5a3434', '#2a1414'], ws: 'logs', wood: '#7a4a2a', floorDeco: ['barrel', 'table', 'stool', 'barrel', 'cat', 'candles'], wallDeco: ['torch', 'shield', 'banner', 'mug', 'window'], amb: 'dust' },
  };
  const BIOME_NAMES = Object.keys(BIOMES);
  const LABEL = { oficina: 'Oficina', floresta: 'Floresta', caverna: 'Caverna', castelo: 'Castelo', praia: 'Praia', neve: 'Neve', nave: 'Nave espacial', deserto: 'Deserto', pantano: 'Pântano', biblioteca: 'Biblioteca', laboratorio: 'Laboratório', taverna: 'Taverna' };

  function generate(seed, forced) {
    const r = rng((Math.imul(seed | 0, 2654435761) + 7) >>> 0);
    const name = forced && BIOMES[forced] ? forced : BIOME_NAMES[Math.floor(r() * BIOME_NAMES.length)];
    const b = BIOMES[name];
    // paleta com variação leve de matiz/luz (dois mundos do mesmo bioma não ficam iguais)
    const dh = (r() - .5) * 36, dl = (r() - .5) * .08;
    const f = b.floor.map(c => shift(c, dh, 0, dl)), w = b.wall.map(c => shift(c, dh * 1.4, 0, dl));
    const wood = shift(b.wood, (r() - .5) * 30, (r() - .5) * .2, (r() - .5) * .1);
    const pal = { floor: f[0], alt: f[1], wall: w[0], wall2: w[1], trim: w[2], w0: shade(wood, -.12), w1: wood, w2: shade(wood, .1), accent: hsl2hex(r() * 360, .65, .55), accent2: hsl2hex(r() * 360, .6, .6) };
    return {
      seed, biome: name, label: LABEL[name], b, pal, r,
      wallOrder: shuffle(r, ['read', 'write', 'shell', 'plan']),
      floorOrder: shuffle(r, ['magic', 'agent', 'web']),
      bedLeft: r() < .6,
      rugStyle: Math.floor(r() * 4),
      decoSeed: Math.floor(r() * 1e9),
      // qual móvel cada estação usa (0 = clássico, 1 e 2 = variações)
      variant: Object.fromEntries(['read', 'write', 'shell', 'plan', 'web', 'agent', 'magic', 'bed', 'chest'].map(k => [k, Math.floor(r() * 3)])),
    };
  }
  function shuffle(r, a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // ---- hora do dia ----
  function dayPhase(d = new Date()) {
    const h = d.getHours() + d.getMinutes() / 60;
    if (h >= 7 && h < 17) return 'day';
    if (h >= 17 && h < 19.5) return 'dusk';
    if (h >= 5 && h < 7) return 'dawn';
    return 'night';
  }
  const SKY = { day: ['#7ac8ff', '#a8dcff'], dusk: ['#ff9a5c', '#c86a9a'], dawn: ['#ffb0c8', '#9ab8ff'], night: ['#141a3a', '#0a0e22'] };

  // ---- pisos ----
  function paintFloor(c, W, H, top, world, r) {
    const p = world.pal, st = world.b.fs;
    R(c, p.floor, 0, top, W, H - top);
    if (st === 'planks') {
      for (let y = top; y < H; y += 5) { R(c, shade(p.floor, -.05), 0, y, W, 1); for (let x = Math.floor(r() * 20); x < W; x += 14 + Math.floor(r() * 16)) R(c, shade(p.floor, -.08), x, y, 1, 5); }
      for (let i = 0; i < W * H / 120; i++) R(c, p.alt, r() * W, top + r() * (H - top), 2, 1);
    } else if (st === 'tiles') {
      const s = 8; for (let y = top; y < H; y += s) for (let x = 0; x < W; x += s) if (((x / s) + ((y - top) / s)) % 2 === 0) R(c, p.alt, x, y, s, s);
      c.fillStyle = 'rgba(0,0,0,.12)'; for (let y = top; y < H; y += s) c.fillRect(0, y, W, 1); for (let x = 0; x < W; x += s) c.fillRect(x, top, 1, H);
    } else if (st === 'grass') {
      for (let i = 0; i < W * H / 14; i++) { const x = r() * W, y = top + r() * (H - top); R(c, r() < .5 ? p.alt : shade(p.floor, -.06), x, y, 1, 2); }
      for (let i = 0; i < W * H / 400; i++) { const x = r() * W, y = top + 4 + r() * (H - top - 4); R(c, shade(p.floor, .1), x, y, 1, 1); R(c, shade(p.floor, .1), x + 2, y - 1, 1, 2); }
    } else if (st === 'sand') {
      for (let i = 0; i < W * H / 10; i++) R(c, r() < .5 ? p.alt : shade(p.floor, .05), r() * W, top + r() * (H - top), 1, 1);
      for (let y = top + 6; y < H; y += 9) for (let x = Math.floor(r() * 10); x < W; x += 18 + r() * 10) R(c, shade(p.floor, -.05), x, y + Math.floor(r() * 3), 6, 1);
    } else if (st === 'snow') {
      for (let i = 0; i < W * H / 16; i++) R(c, r() < .7 ? p.alt : '#ffffff', r() * W, top + r() * (H - top), 1, 1);
      for (let i = 0; i < W / 10; i++) { const x = r() * W, y = top + r() * (H - top); R(c, shade(p.floor, -.06), x, y, 4 + r() * 4, 1); }
    } else if (st === 'metal') {
      const s = 12; for (let y = top; y < H; y += s) for (let x = 0; x < W; x += s) { R(c, p.alt, x + 1, y + 1, s - 2, s - 2); R(c, shade(p.floor, .12), x + 2, y + 2, 1, 1); R(c, shade(p.floor, .12), x + s - 3, y + s - 3, 1, 1); }
      for (let x = Math.floor(r() * 30); x < W; x += 40 + r() * 30) R(c, '#e8c84a', x, top + 2, 1, H);
    } else if (st === 'stone') {
      for (let y = top; y < H; y += 6) { let x = -Math.floor(r() * 8); while (x < W) { const w = 6 + Math.floor(r() * 9); R(c, r() < .5 ? p.alt : shade(p.floor, (r() - .5) * .06), x + 1, y + 1, w - 1, 5); x += w; } }
    } else if (st === 'carpet') {
      R(c, p.alt, 3, top + 3, W - 6, H - top - 6); R(c, shade(p.floor, .15), 4, top + 4, W - 8, 1); R(c, shade(p.floor, .15), 4, H - 5, W - 8, 1);
      for (let x = 8; x < W - 8; x += 8) for (let y = top + 8; y < H - 8; y += 8) R(c, shade(p.alt, .08), x, y, 2, 2);
    }
    // sombra sob a parede
    c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, top, W, 2);
  }

  // ---- paredes ----
  function paintWall(c, W, top, world, r, phase) {
    const p = world.pal, st = world.b.ws;
    R(c, p.wall, 0, 0, W, top);
    if (st === 'bricks' || st === 'adobe') {
      const bw = st === 'adobe' ? 12 : 8;
      c.fillStyle = p.wall2; for (let y = 0; y < top; y += 4) for (let x = (y % 8 ? bw / 2 : 0); x < W; x += bw) c.fillRect(x, y, bw - 1, 3);
      if (st === 'adobe') for (let i = 0; i < W / 8; i++) R(c, shade(p.wall, .06), r() * W, r() * top, 2, 1);
    } else if (st === 'logs') {
      for (let y = 0; y < top; y += 4) { R(c, p.wall2, 0, y, W, 3); R(c, shade(p.wall, -.08), 0, y + 3, W, 1); }
      for (let i = 0; i < W / 14; i++) R(c, shade(p.wall, -.1), r() * W, Math.floor(r() * top / 4) * 4 + 1, 2, 1);
    } else if (st === 'rock') {
      for (let i = 0; i < W * top / 18; i++) { const x = r() * W, y = r() * top; R(c, r() < .5 ? p.wall2 : shade(p.wall, -.06), x, y, 2 + r() * 4, 1 + r() * 2); }
    } else if (st === 'panels') {
      for (let x = 0; x < W; x += 16) { R(c, p.wall2, x + 1, 1, 14, top - 2); R(c, shade(p.wall, .15), x + 2, 2, 1, 1); R(c, shade(p.wall, .15), x + 13, 2, 1, 1); }
    } else if (st === 'hedge') {
      for (let i = 0; i < W * top / 6; i++) R(c, r() < .5 ? p.wall2 : shade(p.wall, .08), r() * W, r() * top, 2, 2);
    } else if (st === 'ice') {
      for (let i = 0; i < W / 10; i++) { let x = r() * W, y = 0; c.fillStyle = shade(p.wall, .15); while (y < top) { c.fillRect(x, y, 1, 1); x += Math.round(r() * 2 - 1); y++; } }
      R(c, shade(p.wall, .2), 0, 0, W, 1);
    } else if (st === 'sea') {
      // céu + mar ao fundo
      const sky = SKY[phase];
      R(c, sky[0], 0, 0, W, Math.floor(top / 2)); R(c, p.wall, 0, Math.floor(top / 2), W, top - Math.floor(top / 2));
      for (let x = 0; x < W; x += 6) R(c, p.wall2, x + (Math.floor(r() * 3)), Math.floor(top / 2) + 2 + Math.floor(r() * 3), 3, 1);
    } else if (st === 'shelves') {
      const cols = ['#e8435a', '#4aa3ff', '#ffd23f', '#5bd16b', '#b07aff', '#ff9a3c', '#c8c8d8'];
      for (let y = 1; y < top - 1; y += 5) { R(c, p.wall2, 0, y + 4, W, 1); for (let x = 0; x < W; x += 2) if (r() < .8) R(c, pick(r, cols), x, y + Math.floor(r() * 2), 2, 4 - Math.floor(r() * 2)); }
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, W, top);
    }
    R(c, p.trim, 0, top, W, 2);
  }

  // ---- decoração ----
  // cada decoração: largura, altura, desenho estático, e se anima/emite luz
  const D = {
    plant:  { w: 6, h: 9, draw(c, x, y, r, p) { R(c, p.w1, x, y + 5, 6, 4); R(c, K, x, y + 5, 6, 1); const g = pick(r, ['#2f8a3f', '#3a9a5a', '#5a8a2a']); R(c, g, x - 1, y, 8, 5); R(c, shade(g, .15), x + 1, y + 1, 3, 2); } },
    crate:  { w: 8, h: 7, draw(c, x, y, r, p) { R(c, K, x, y, 8, 7); R(c, p.w2, x + 1, y + 1, 6, 5); R(c, p.w0, x + 1, y + 3, 6, 1); R(c, p.w0, x + 3, y + 1, 1, 5); } },
    barrel: { w: 7, h: 8, draw(c, x, y, r, p) { R(c, K, x, y, 7, 8); R(c, p.w1, x + 1, y + 1, 5, 6); R(c, '#8a8a9a', x + 1, y + 2, 5, 1); R(c, '#8a8a9a', x + 1, y + 5, 5, 1); } },
    stool:  { w: 6, h: 5, draw(c, x, y, r, p) { R(c, p.w2, x, y, 6, 2); R(c, p.w0, x, y + 2, 1, 3); R(c, p.w0, x + 5, y + 2, 1, 3); } },
    table:  { w: 12, h: 7, draw(c, x, y, r, p) { R(c, K, x, y, 12, 3); R(c, p.w2, x + 1, y, 10, 2); R(c, p.w0, x + 1, y + 3, 1, 4); R(c, p.w0, x + 10, y + 3, 1, 4); R(c, '#ffd23f', x + 4, y - 2, 2, 2); R(c, '#c8c8d8', x + 7, y - 1, 2, 1); } },
    papers: { w: 7, h: 4, draw(c, x, y, r) { for (let i = 0; i < 3; i++) R(c, i % 2 ? '#e8e0cc' : '#fff8e8', x + i * 2, y + (i & 1), 4, 3); } },
    rug:    { w: 16, h: 7, draw(c, x, y, r, p) { const a = p.accent, b = p.accent2; R(c, a, x, y, 16, 7); R(c, b, x + 1, y + 1, 14, 1); R(c, b, x + 1, y + 5, 14, 1); for (let i = 3; i < 13; i += 4) R(c, shade(a, .15), x + i, y + 3, 2, 1); } },
    lamp:   { w: 5, h: 11, light: 18, draw(c, x, y, r, p) { R(c, p.w0, x + 2, y + 4, 1, 6); R(c, p.w0, x + 1, y + 10, 3, 1); R(c, '#ffe08a', x, y, 5, 4); R(c, K, x, y + 4, 5, 1); } },
    cat:    { w: 6, h: 4, anim: true, draw(c, x, y, r) { } },
    flowers:{ w: 7, h: 4, draw(c, x, y, r) { for (let i = 0; i < 4; i++) { const fx = x + Math.floor(r() * 6), fy = y + Math.floor(r() * 3); R(c, '#2f8a3f', fx, fy + 1, 1, 2); R(c, pick(r, ['#ff7eb6', '#ffd23f', '#fff8e8', '#b07aff', '#e8435a']), fx, fy, 1, 1); } } },
    mushrooms:{ w: 7, h: 5, draw(c, x, y, r) { for (let i = 0; i < 3; i++) { const mx = x + i * 2 + Math.floor(r() * 2), h = 2 + Math.floor(r() * 2), col = pick(r, ['#e8435a', '#ffd23f', '#b07aff', '#ff9a3c']); R(c, '#e8e0cc', mx + 1, y + 5 - h, 1, h); R(c, col, mx, y + 4 - h, 3, 1); R(c, '#fff8e8', mx + 1, y + 4 - h, 1, 1); } } },
    stump:  { w: 8, h: 6, draw(c, x, y, r, p) { R(c, K, x, y + 1, 8, 5); R(c, p.w1, x + 1, y + 2, 6, 4); R(c, p.w2, x + 1, y + 1, 6, 1); R(c, p.w0, x + 3, y + 1, 2, 1); } },
    rock:   { w: 7, h: 5, draw(c, x, y, r) { const g = pick(r, ['#7a7a8a', '#6a6478', '#8a8478']); R(c, K, x, y + 1, 7, 4); R(c, g, x + 1, y + 1, 5, 3); R(c, shade(g, .15), x + 1, y + 1, 2, 1); } },
    bush:   { w: 9, h: 6, draw(c, x, y, r) { R(c, '#1f5a2a', x, y + 1, 9, 5); R(c, '#2f8a3f', x + 1, y, 7, 4); R(c, '#e8435a', x + 2, y + 1, 1, 1); R(c, '#e8435a', x + 6, y + 2, 1, 1); } },
    pond:   { w: 14, h: 6, anim: true, draw(c, x, y, r) { R(c, '#2a4a6a', x + 1, y, 12, 6); R(c, '#2a4a6a', x, y + 1, 14, 4); R(c, '#4a7ad8', x + 2, y + 1, 10, 4); } },
    crystal:{ w: 6, h: 8, light: 10, anim: true, draw(c, x, y, r, p) { const col = pick(r, ['#7ae8ff', '#c07aff', '#7affb0', '#ff7ac8']); R(c, K, x + 1, y, 4, 8); R(c, col, x + 2, y + 1, 2, 7); R(c, shade(col, .2), x + 2, y + 1, 1, 3); R(c, col, x, y + 4, 2, 4); } },
    bones:  { w: 7, h: 3, draw(c, x, y) { R(c, '#e8e0cc', x, y + 1, 7, 1); R(c, '#e8e0cc', x, y, 1, 3); R(c, '#e8e0cc', x + 6, y, 1, 3); } },
    puddle: { w: 9, h: 3, draw(c, x, y) { R(c, '#3a5a7a', x + 1, y, 7, 3); R(c, '#3a5a7a', x, y + 1, 9, 1); R(c, '#6a9ad8', x + 2, y + 1, 2, 1); } },
    chestsmall:{ w: 7, h: 5, draw(c, x, y, r, p) { R(c, K, x, y, 7, 5); R(c, p.w1, x + 1, y + 1, 5, 3); R(c, '#ffd23f', x + 3, y + 2, 1, 1); } },
    armor:  { w: 6, h: 12, draw(c, x, y) { R(c, K, x + 1, y, 4, 12); R(c, '#b8c4d4', x + 2, y + 1, 2, 3); R(c, '#8a96a8', x + 1, y + 4, 4, 5); R(c, '#b8c4d4', x + 2, y + 9, 1, 3); R(c, '#b8c4d4', x + 3, y + 9, 1, 3); R(c, '#e8435a', x + 2, y, 2, 1); } },
    vase:   { w: 5, h: 7, draw(c, x, y, r, p) { R(c, K, x, y + 1, 5, 6); R(c, p.accent, x + 1, y + 2, 3, 4); R(c, p.accent, x + 2, y + 1, 1, 1); R(c, shade(p.accent, .2), x + 1, y + 3, 3, 1); } },
    candles:{ w: 6, h: 5, light: 12, anim: true, draw(c, x, y) { R(c, '#fff8e8', x, y + 2, 1, 3); R(c, '#fff8e8', x + 2, y + 1, 1, 4); R(c, '#fff8e8', x + 4, y + 3, 1, 2); } },
    shell:  { w: 4, h: 3, draw(c, x, y) { R(c, '#ffc0c8', x, y + 1, 4, 2); R(c, '#fff8e8', x + 1, y, 2, 1); } },
    palm:   { w: 12, h: 14, draw(c, x, y) { R(c, '#8a5a2a', x + 5, y + 4, 2, 10); R(c, '#2f8a3f', x, y + 2, 12, 2); R(c, '#2f8a3f', x + 2, y, 8, 2); R(c, '#3aa84d', x + 1, y + 4, 3, 1); R(c, '#3aa84d', x + 8, y + 4, 3, 1); R(c, '#8a5a2a', x + 4, y + 3, 1, 1); } },
    umbrella:{ w: 12, h: 11, draw(c, x, y, r, p) { R(c, '#c8c8d8', x + 6, y + 3, 1, 8); R(c, p.accent, x, y + 2, 12, 2); R(c, p.accent, x + 2, y + 1, 8, 1); R(c, '#fff8e8', x + 3, y + 2, 2, 2); R(c, '#fff8e8', x + 8, y + 2, 2, 2); } },
    crab:   { w: 6, h: 3, anim: true, draw() {} },
    starfish:{ w: 5, h: 5, draw(c, x, y) { R(c, '#ff9a3c', x + 2, y, 1, 5); R(c, '#ff9a3c', x, y + 2, 5, 1); R(c, '#ff9a3c', x + 1, y + 1, 3, 3); } },
    bucket: { w: 4, h: 4, draw(c, x, y, r, p) { R(c, p.accent2, x, y + 1, 4, 3); R(c, K, x, y, 4, 1); } },
    snowman:{ w: 7, h: 11, draw(c, x, y) { R(c, '#fff8e8', x + 1, y + 5, 5, 6); R(c, '#fff8e8', x + 2, y + 1, 3, 4); R(c, K, x + 2, y + 2, 1, 1); R(c, K, x + 4, y + 2, 1, 1); R(c, '#ff9a3c', x + 3, y + 3, 2, 1); R(c, '#e8435a', x + 1, y + 5, 5, 1); R(c, K, x + 2, y, 3, 1); } },
    pine:   { w: 9, h: 13, draw(c, x, y) { R(c, '#6a4a2a', x + 4, y + 10, 1, 3); R(c, '#1f5a3a', x + 3, y, 3, 3); R(c, '#1f5a3a', x + 2, y + 3, 5, 3); R(c, '#1f5a3a', x, y + 6, 9, 4); R(c, '#fff8e8', x + 3, y, 3, 1); R(c, '#fff8e8', x + 2, y + 3, 2, 1); R(c, '#fff8e8', x, y + 6, 3, 1); } },
    icicle: { w: 5, h: 6, draw(c, x, y) { R(c, '#c8e8ff', x, y + 3, 5, 3); R(c, '#e8f4ff', x + 1, y, 3, 3); } },
    sled:   { w: 10, h: 4, draw(c, x, y, r, p) { R(c, '#e8435a', x + 1, y, 8, 2); R(c, '#8a8a9a', x, y + 3, 10, 1); R(c, '#8a8a9a', x + 2, y + 2, 1, 1); R(c, '#8a8a9a', x + 7, y + 2, 1, 1); } },
    console:{ w: 10, h: 8, anim: true, light: 10, draw(c, x, y) { R(c, K, x, y, 10, 8); R(c, '#4a5060', x + 1, y + 1, 8, 6); R(c, '#0b1a2a', x + 2, y + 2, 6, 2); } },
    pipe:   { w: 12, h: 4, draw(c, x, y) { R(c, '#8a96a8', x, y + 1, 12, 2); R(c, '#5a6470', x + 3, y, 2, 4); R(c, '#5a6470', x + 8, y, 2, 4); } },
    robotpet:{ w: 6, h: 5, anim: true, draw() {} },
    plantpod:{ w: 6, h: 8, draw(c, x, y) { R(c, '#8a96a8', x, y + 5, 6, 3); R(c, '#9ad8ff', x + 1, y, 4, 5); R(c, '#3aa84d', x + 2, y + 2, 2, 3); } },
    cable:  { w: 14, h: 3, draw(c, x, y) { for (let i = 0; i < 14; i++) R(c, '#2a2a3a', x + i, y + Math.round(Math.sin(i / 2) + 1), 1, 1); } },
    cactus: { w: 7, h: 11, draw(c, x, y) { R(c, '#2f8a3f', x + 2, y, 3, 11); R(c, '#2f8a3f', x, y + 3, 2, 4); R(c, '#2f8a3f', x + 5, y + 2, 2, 3); R(c, '#5bd16b', x + 3, y + 1, 1, 8); R(c, '#ff7eb6', x + 3, y - 1, 1, 1); } },
    pot:    { w: 6, h: 6, draw(c, x, y, r, p) { R(c, K, x, y + 1, 6, 5); R(c, '#c86a3a', x + 1, y + 1, 4, 4); R(c, '#e8904a', x + 1, y + 2, 4, 1); } },
    reeds:  { w: 6, h: 8, draw(c, x, y) { for (let i = 0; i < 4; i++) { R(c, '#5a7a3a', x + i * 2 - (i > 2 ? 1 : 0), y + 2, 1, 6); R(c, '#6a4a2a', x + i * 2 - (i > 2 ? 1 : 0), y + 1 + (i & 1), 1, 2); } } },
    frogpad:{ w: 10, h: 5, draw(c, x, y) { R(c, '#2a4a5a', x, y + 1, 10, 4); R(c, '#3aa84d', x + 2, y + 2, 4, 2); R(c, '#5bd16b', x + 3, y + 1, 2, 1); } },
    bookpile:{ w: 6, h: 6, draw(c, x, y, r) { for (let i = 0; i < 3; i++) R(c, pick(r, ['#e8435a', '#4aa3ff', '#ffd23f', '#5bd16b', '#b07aff']), x + (i & 1), y + 4 - i * 2, 5, 2); } },
    globe2: { w: 6, h: 9, draw(c, x, y, r, p) { R(c, '#4a7ad8', x, y, 6, 6); R(c, '#5bd16b', x + 1, y + 1, 2, 2); R(c, '#5bd16b', x + 3, y + 3, 2, 2); R(c, p.w0, x + 2, y + 6, 2, 3); } },
    flask:  { w: 5, h: 7, anim: true, draw(c, x, y, r) { const col = pick(r, ['#5bd16b', '#b07aff', '#ff7eb6', '#4aa3ff']); R(c, '#c8e8ff', x + 2, y, 1, 3); R(c, '#c8e8ff', x, y + 3, 5, 4); R(c, col, x + 1, y + 4, 3, 3); } },
  };
  const WD = {
    window:  { w: 10, h: 8, draw(c, x, y, r, p, ph) { const s = SKY[ph]; R(c, K, x, y, 10, 8); R(c, s[0], x + 1, y + 1, 8, 6); R(c, s[1], x + 1, y + 4, 8, 3); R(c, p.w2, x + 5, y + 1, 1, 6); R(c, p.w2, x + 1, y + 4, 8, 1); if (ph === 'night') { R(c, '#fff8e8', x + 2, y + 2, 1, 1); R(c, '#fff8e8', x + 7, y + 5, 1, 1); R(c, '#ffe08a', x + 7, y + 2, 1, 1); } else if (ph === 'day') R(c, '#ffe08a', x + 2, y + 2, 2, 1); } },
    painting:{ w: 9, h: 7, draw(c, x, y, r, p) { R(c, '#c8a04a', x, y, 9, 7); for (let i = 0; i < 7; i++) for (let j = 0; j < 5; j++) R(c, j < 2 ? shade(p.accent2, .2) : r() < .5 ? p.accent : shade(p.accent, -.2), x + 1 + i, y + 1 + j, 1, 1); } },
    clock:   { w: 7, h: 7, draw(c, x, y) { R(c, K, x, y, 7, 7); R(c, '#fff8e8', x + 1, y + 1, 5, 5); const h = new Date().getHours() % 12; R(c, K, x + 3, y + 1, 1, 3); R(c, K, x + 3 + (h < 6 ? 1 : -1), y + 3, 1, 1); } },
    shelf:   { w: 12, h: 6, draw(c, x, y, r, p) { R(c, p.w1, x, y + 5, 12, 1); for (let i = 0; i < 4; i++) R(c, pick(r, ['#5bd16b', '#4aa3ff', '#ff9a3c', '#c8c8d8']), x + 1 + i * 3, y + 1 + Math.floor(r() * 2), 2, 4 - Math.floor(r() * 2)); } },
    banner:  { w: 6, h: 10, draw(c, x, y, r, p) { R(c, p.w0, x - 1, y, 8, 1); R(c, p.accent, x, y + 1, 6, 8); R(c, p.accent, x + 1, y + 9, 1, 1); R(c, p.accent, x + 4, y + 9, 1, 1); R(c, '#ffd23f', x + 2, y + 3, 2, 3); } },
    torch:   { w: 4, h: 8, light: 22, anim: true, draw(c, x, y, r, p) { R(c, p.w0, x + 1, y + 3, 2, 5); } },
    lantern: { w: 5, h: 7, light: 16, anim: true, draw(c, x, y) { R(c, K, x + 2, y, 1, 2); R(c, K, x, y + 2, 5, 5); R(c, '#ffd23f', x + 1, y + 3, 3, 3); } },
    vines:   { w: 8, h: 10, draw(c, x, y, r) { for (let i = 0; i < 3; i++) { const len = 4 + Math.floor(r() * 7); for (let k = 0; k < len; k++) R(c, k % 3 ? '#2f8a3f' : '#5bd16b', x + i * 3 + (k & 1), y + k, 1, 1); } } },
    birdhouse:{ w: 6, h: 8, draw(c, x, y, r, p) { R(c, '#e8435a', x, y, 6, 2); R(c, p.w2, x + 1, y + 2, 4, 4); R(c, K, x + 2, y + 3, 2, 2); R(c, p.w0, x + 2, y + 6, 2, 2); } },
    crystalwall:{ w: 6, h: 6, light: 10, anim: true, draw(c, x, y) { R(c, '#c07aff', x + 1, y, 2, 6); R(c, '#7ae8ff', x + 3, y + 2, 2, 4); } },
    shield:  { w: 7, h: 8, draw(c, x, y, r, p) { R(c, K, x, y, 7, 6); R(c, K, x + 1, y + 6, 5, 1); R(c, K, x + 2, y + 7, 3, 1); R(c, p.accent, x + 1, y + 1, 5, 5); R(c, '#ffd23f', x + 3, y + 1, 1, 6); } },
    sun:     { w: 8, h: 8, draw(c, x, y, r, p, ph) { const col = ph === 'night' ? '#fff8e8' : ph === 'day' ? '#ffd23f' : '#ff9a5c'; R(c, col, x + 2, y + 1, 4, 6); R(c, col, x + 1, y + 2, 6, 4); } },
    gull:    { w: 6, h: 3, anim: true, draw() {} },
    boat:    { w: 10, h: 6, draw(c, x, y) { R(c, '#8a5a2a', x, y + 4, 10, 2); R(c, '#fff8e8', x + 4, y, 4, 4); R(c, '#8a5a2a', x + 3, y, 1, 4); } },
    icicles: { w: 12, h: 5, draw(c, x, y) { for (let i = 0; i < 12; i += 2) R(c, '#e8f4ff', x + i, y, 1, 2 + (i * 7 % 4)); } },
    porthole:{ w: 9, h: 9, anim: true, draw(c, x, y) { R(c, '#8a96a8', x, y + 2, 9, 5); R(c, '#8a96a8', x + 2, y, 5, 9); R(c, '#0a0e22', x + 2, y + 2, 5, 5); } },
    screen:  { w: 12, h: 8, anim: true, light: 12, draw(c, x, y) { R(c, K, x, y, 12, 8); R(c, '#0b1a2a', x + 1, y + 1, 10, 6); } },
    pipes:   { w: 14, h: 10, draw(c, x, y) { R(c, '#6a7484', x, y + 2, 14, 2); R(c, '#6a7484', x + 10, y + 2, 2, 8); R(c, '#e8c84a', x + 4, y + 1, 2, 4); } },
    lightstrip:{ w: 16, h: 2, anim: true, light: 8, draw() {} },
    poster:  { w: 8, h: 10, draw(c, x, y, r, p) { R(c, '#fff8e8', x, y, 8, 10); R(c, p.accent, x + 1, y + 1, 6, 5); R(c, K, x + 1, y + 7, 6, 1); R(c, K, x + 1, y + 8, 4, 1); } },
    candlewall:{ w: 5, h: 6, light: 12, anim: true, draw(c, x, y) { R(c, '#c8a04a', x, y + 4, 5, 2); R(c, '#fff8e8', x + 2, y + 1, 1, 3); } },
    mug:     { w: 5, h: 5, draw(c, x, y) { R(c, '#c8a04a', x, y + 1, 4, 4); R(c, '#fff8e8', x, y, 4, 1); R(c, '#c8a04a', x + 4, y + 2, 1, 2); } },
    skullsign:{ w: 8, h: 8, draw(c, x, y, r, p) { R(c, p.w1, x, y, 8, 6); R(c, p.w0, x + 3, y + 6, 2, 2); R(c, '#e8e0cc', x + 2, y + 1, 4, 3); R(c, K, x + 3, y + 2, 1, 1); R(c, K, x + 5, y + 2, 1, 1); } },
  };

  function overlaps(a, list) { for (const b of list) if (a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y) return true; return false; }

  // monta o chão completo: piso + parede + decoração + sombra de noite (com buracos de luz)
  function paint(world, W, H, wallH, blocked) {
    const ph = dayPhase();
    const r = rng(world.decoSeed);
    const g = document.createElement('canvas'); g.width = W; g.height = H;
    const c = g.getContext('2d');
    paintFloor(c, W, H, wallH, world, rng(world.decoSeed + 1));
    paintWall(c, W, wallH, world, rng(world.decoSeed + 2), ph);
    const anim = [], lights = [];
    const occ = blocked.map(b => ({ x: b.x - 2, y: b.y - 2, w: b.w + 4, h: b.h + 4 }));
    // parede: preenche os vãos entre estações
    const wd = world.b.wallDeco, nWall = Math.max(1, Math.round(W / 45));
    for (let i = 0, tries = 0; i < nWall && tries < 40; tries++) {
      const k = pick(r, wd), d = WD[k]; const x = Math.floor(2 + r() * (W - d.w - 4)), y = Math.max(0, Math.floor((wallH - d.h) / 2 - 1 + r() * 2));
      const box = { x, y, w: d.w, h: d.h }; if (overlaps(box, occ)) continue;
      occ.push({ x: x - 3, y, w: d.w + 6, h: d.h });
      d.draw(c, x, y, rng(world.decoSeed + i * 31 + 5), world.pal, ph);
      if (d.anim || d.light) anim.push({ k, wall: true, x, y, w: d.w, h: d.h, ph: r() * 6 });
      if (d.light) lights.push({ x: x + d.w / 2, y: y + d.h / 2, r: d.light });
      i++;
    }
    // chão
    const fd = world.b.floorDeco, nFloor = Math.max(3, Math.round(W * (H - wallH) / 1100));
    for (let i = 0, tries = 0; i < nFloor && tries < 80; tries++) {
      const k = pick(r, fd), d = D[k]; const x = Math.floor(2 + r() * (W - d.w - 4)), y = Math.floor(wallH + 4 + r() * Math.max(1, H - wallH - d.h - 6));
      const box = { x, y, w: d.w, h: d.h }; if (overlaps(box, occ)) continue;
      occ.push(box);
      d.draw(c, x, y, rng(world.decoSeed + i * 17 + 99), world.pal, ph);
      if (d.anim || d.light) anim.push({ k, x, y, w: d.w, h: d.h, ph: r() * 6 });
      if (d.light) lights.push({ x: x + d.w / 2, y: y + d.h / 2, r: d.light });
    }
    // clima / partículas ambientes
    const amb = [];
    const ambKind = world.b.amb === 'fireflies' && ph !== 'night' && ph !== 'dusk' ? 'pollen' : world.b.amb;
    if (ambKind) for (let i = 0; i < Math.round(W * H / 900); i++) amb.push({ x: r() * W, y: r() * H, v: .3 + r(), ph: r() * 6 });
    // escuridão da noite com buracos de luz
    let dark = null;
    const alpha = { day: 0, dawn: .12, dusk: .16, night: .34 }[ph];
    if (alpha) {
      dark = document.createElement('canvas'); dark.width = W; dark.height = H;
      const d = dark.getContext('2d');
      d.fillStyle = ph === 'dusk' ? `rgba(60,20,40,${alpha})` : ph === 'dawn' ? `rgba(40,30,70,${alpha})` : `rgba(8,10,40,${alpha})`;
      d.fillRect(0, 0, W, H);
      d.globalCompositeOperation = 'destination-out';
      for (const L of lights) { const gr = d.createRadialGradient(L.x, L.y, 1, L.x, L.y, L.r); gr.addColorStop(0, 'rgba(0,0,0,.95)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); d.fillStyle = gr; d.fillRect(L.x - L.r, L.y - L.r, L.r * 2, L.r * 2); }
    }
    return { ground: g, anim, amb, ambKind, dark, phase: ph, lights };
  }

  // animações (tochas, cristais, telas, bichinhos, clima)
  function drawAnim(c, built, t, W, H, wallH) {
    for (const a of built.anim) {
      const f = (t + Math.floor(a.ph * 10)) >> 1;
      const x = a.x, y = a.y;
      switch (a.k) {
        case 'torch': R(c, f & 1 ? '#ffd23f' : '#ff9a3c', x, y, 4, 3); R(c, '#fff8e8', x + 1 + (f & 1), y + 1, 1, 1); if (f % 3 === 0) R(c, '#ff9a3c', x + 1, y - 1, 1, 1); break;
        case 'lantern': if ((f >> 2) % 5) R(c, '#fff8e8', x + 2, y + 4, 1, 1); break;
        case 'candles': case 'candlewall': { const fl = f & 1 ? '#ffd23f' : '#ff9a3c'; if (a.k === 'candles') { R(c, fl, x, y + 1, 1, 1); R(c, fl, x + 2, y, 1, 1); R(c, fl, x + 4, y + 2, 1, 1); } else R(c, fl, x + 2, y, 1, 1); break; }
        case 'crystal': case 'crystalwall': if ((f >> 1) % 6 === 0) R(c, '#ffffff', x + 2, y + 2, 1, 1); break;
        case 'pond': if ((f >> 2) % 4 === 0) R(c, '#9ac8ff', x + 3 + ((f >> 3) % 7), y + 2, 2, 1); break;
        case 'console': case 'screen': { const cols = ['#5bd16b', '#4aa3ff', '#ffd23f']; const n = a.k === 'console' ? 3 : 4; for (let i = 0; i < n; i++) R(c, cols[(i + (f >> 2)) % 3], x + 2, y + 2 + i * (a.k === 'console' ? 0.7 : 1.4), 1 + ((f + i * 5) % (a.w - 4)), 1); break; }
        case 'flask': if ((f >> 1) % 4 === 0) R(c, '#fff8e8', x + 2, y + 4 - ((f >> 1) % 3), 1, 1); break;
        case 'porthole': { const sx = (t + a.ph * 9) % 5; R(c, '#fff8e8', x + 2 + sx, y + 3, 1, 1); R(c, '#9ac8ff', x + 6 - (sx >> 1), y + 5, 1, 1); break; }
        case 'lightstrip': for (let i = 0; i < 16; i += 2) R(c, ((i >> 1) + (f >> 1)) % 6 ? '#4aa3ff' : '#fff8e8', x + i, y, 1, 1); break;
        case 'gull': { const gx = (x + t * .4) % (W - 6); R(c, '#fff8e8', gx, y + ((f >> 2) & 1), 2, 1); R(c, '#fff8e8', gx + 3, y + ((f >> 2) & 1), 2, 1); R(c, '#fff8e8', gx + 2, y + 1, 1, 1); break; }
        case 'cat': { const s = (f >> 3) & 1; R(c, '#8a8a9a', x, y + 1, 5, 3); R(c, '#8a8a9a', x + 4, y, 2, 2); R(c, K, x + 5, y + 1, 1, 1); R(c, '#8a8a9a', x - 1, y + s, 1, 2); break; }
        case 'crab': { const cx = x + Math.round(Math.sin((t + a.ph * 20) / 20) * 6); R(c, '#e8435a', cx + 1, y + 1, 4, 2); R(c, '#e8435a', cx, y + ((f >> 1) & 1), 1, 1); R(c, '#e8435a', cx + 5, y + ((f >> 1) & 1), 1, 1); R(c, K, cx + 2, y, 1, 1); R(c, K, cx + 3, y, 1, 1); break; }
        case 'robotpet': { const rx = x + Math.round(Math.sin((t + a.ph * 20) / 26) * 8); R(c, '#b8c4d4', rx, y + 1, 6, 3); R(c, K, rx + 1, y + 4, 1, 1); R(c, K, rx + 4, y + 4, 1, 1); R(c, (f >> 2) & 1 ? '#5bd16b' : '#e8435a', rx + 2, y, 2, 1); break; }
      }
    }
    // partículas ambientes
    const k = built.ambKind; if (!k) return;
    for (const p of built.amb) {
      let x, y;
      if (k === 'snow') { y = (p.y + t * p.v * .8) % H; x = (p.x + Math.sin(t / 15 + p.ph) * 3 + W) % W; R(c, '#ffffff', x, y, 1, 1); }
      else if (k === 'fireflies') { x = (p.x + Math.sin(t / 22 + p.ph) * 8 + W) % W; y = wallH + ((p.y + Math.cos(t / 30 + p.ph) * 5) % (H - wallH)); if (((t >> 2) + Math.floor(p.ph * 3)) % 5) R(c, '#e8ff8a', x, y, 1, 1); }
      else if (k === 'pollen') { x = (p.x + t * p.v * .2) % W; y = (p.y + Math.sin(t / 18 + p.ph) * 3 + H) % H; if (p.v > 1) R(c, '#fff8c8', x, y, 1, 1); }
      else if (k === 'dust') { if (p.v < .9) continue; x = (p.x + t * .15 * p.v) % W; y = (p.y + Math.sin(t / 25 + p.ph) * 4 + H) % H; R(c, 'rgba(255,248,232,.35)', x, y, 1, 1); }
      else if (k === 'drip') { if (p.v < 1.1) continue; const cyc = (t * p.v + p.ph * 40) % 120; if (cyc < 30) R(c, '#7ac8ff', p.x, wallH + cyc * 1.5, 1, 2); }
      else if (k === 'stars') { if (p.y > wallH) continue; if (((t >> 3) + Math.floor(p.ph * 4)) % 6) R(c, '#c8d8ff', p.x, p.y, 1, 1); }
      else if (k === 'bubbles') { if (p.v < 1) continue; y = H - ((t * p.v * .5 + p.y) % (H - wallH)); R(c, 'rgba(200,232,255,.6)', p.x, y, 1, 1); }
      else if (k === 'wave') { if (p.v < 1.1 || p.y > wallH) continue; x = (p.x + t * .3) % W; R(c, '#fff8e8', x, Math.floor(wallH / 2) + 3 + (p.ph | 0) % 3, 2, 1); }
    }
  }

  window.World = { generate, paint, drawAnim, dayPhase, BIOMES: BIOME_NAMES, LABEL };
})();
