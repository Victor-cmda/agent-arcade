// Sprites pixel-art originais do Agent Arcade (UMD: usado no renderer e no processo principal).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Sprites = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FIXED = {
    K: '#1a1426', W: '#fff8e8', E: '#14101e', P: '#f2b48c', Y: '#ffd23f', R: '#e8435a',
    S: '#b8c4d4', s: '#6c7a90', G: '#5bd16b', D: '#7a4a2a', U: '#4aa3ff', O: '#ff9a3c',
  };

  // Criaturas 16x16. A/B/C = cor do agente (base / sombra / brilho). legs = linhas alternativas p/ o 2º quadro.
  const CREATURES = {
    slime: { label: 'Slime', rows: [
      '................',
      '................',
      '................',
      '................',
      '......KKKK......',
      '....KKAAAAKK....',
      '...KAACCAAAAK...',
      '..KAACCAAAAAAK..',
      '..KAAWEAAWEAAK..',
      '.KAAAWEAAWEAAAK.',
      '.KAAAAAAAAAAAAK.',
      '.KABAAAKKAAAABK.',
      '.KBBAAAAAAAABBK.',
      '..KBBBBBBBBBBK..',
      '...KKKKKKKKKK...',
      '................'] , squish: true },
    robot: { label: 'Robô', rows: [
      '.......KK.......',
      '.......RK.......',
      '....KKKKKKKK....',
      '...KCCCCCCCCK...',
      '...KCAAAAAACK...',
      '...KAEEAAEEAK...',
      '...KAEWAAEWAK...',
      '...KAAAAAAAAK...',
      '...KAAKKKKAAK...',
      '....KKKKKKKK....',
      '..KKSSSSSSSSKK..',
      '..KSKSYAAYSKSK..',
      '..KSKSSSSSSKSK..',
      '....KsK..KsK....',
      '....KKK..KKK....',
      '................'],
      legs: { 13: '...KsK....KsK...', 14: '...KKK....KKK...' } },
    cat: { label: 'Gato', rows: [
      '................',
      '..KK......KK....',
      '..KAK....KAK....',
      '..KAAKKKKAAK....',
      '..KAAAAAAAAK....',
      '.KAWEAAAAWEAK...',
      '.KAEEAAAAEEAK...',
      '.KACCAKKACCAK...',
      '..KAAAAAAAAK..K.',
      '...KKAAAAKK..KAK',
      '...KAAAAAAAKKAK.',
      '...KAABAABAAAK..',
      '...KABBAABBAK...',
      '...KAK.KAK.K....',
      '...KK..KK.......',
      '................'],
      legs: { 13: '....KAK.KAK.....', 14: '....KK..KK......' } },
    knight: { label: 'Cavaleiro', rows: [
      '......KKKK......',
      '.....KSSSSK..K..',
      '....KSSSSSSK.KW.',
      '....KSKKKKSK.KW.',
      '....KKEWEWKK.KW.',
      '....KSKKKKSK.KW.',
      '.....KSSSSK..KW.',
      '....KKKKKKKK.KK.',
      '...KAAAAAAAAKYYK',
      '..KAAKACCAKAAKK.',
      '..KAKAACCAAKAK..',
      '..KK.KAAAAAK.K..',
      '.....KBBBBBK....',
      '.....KsK.KsK....',
      '.....KKK.KKK....',
      '................'],
      legs: { 13: '....KsK...KsK...', 14: '....KKK...KKK...' } },
    wizard: { label: 'Mago', rows: [
      '.......KK.......',
      '......KAAK......',
      '.....KAAYAK.....',
      '.....KAAAAK.....',
      '....KAAAYAAK....',
      '...KKKKKKKKKK...',
      '..KBBBBBBBBBBK..',
      '....KPPPPPPK....',
      '....KPEPPEPK....',
      '....KPPPPPPK....',
      '....KWWWWWWK....',
      '...KAKWWWWKAK...',
      '..KAAAKWWKAAAK..',
      '..KAAAAAAAAAAK..',
      '...KKKKKKKKKK...',
      '................'] },
    frog: { label: 'Sapo', rows: [
      '................',
      '................',
      '...KKK....KKK...',
      '..KWWEK..KWWEK..',
      '..KWEEKKKKWEEK..',
      '..KAAAAAAAAAAK..',
      '.KAAAAAAAAAAAAK.',
      '.KACAAAAAAAACAK.',
      '.KAAKKKKKKKKAAK.',
      '..KAARRRRRRAAK..',
      '..KAAAAAAAAAAK..',
      '.KAKBBBBBBBBKAK.',
      'KAAKBBBBBBBBKAAK',
      'KKKK.KKKKKK.KKKK',
      '................',
      '................'], squish: true },
    dragon: { label: 'Dragãozinho', rows: [
      '................',
      '.........KK.K...',
      '........KAAKAK..',
      '....KK.KAAAAAK..',
      '...KCAKKAWEAAK..',
      '...KCCKAAEEAAAK.',
      '...KCCKAAAAAKKK.',
      '....KCKAAAAKRK..',
      '.....KAAAAAAK...',
      '....KAAYYYAAK...',
      '...KAAAYYYAAK.K.',
      '..KAKAAYYYAAKKAK',
      '..KK.KAAAAAAAAK.',
      '.....KAK.KAK.K..',
      '.....KKK.KKK....',
      '................'],
      legs: { 13: '....KAK...KAK...', 14: '....KKK...KKK...' } },
    spirit: { label: 'Espírito', rows: [
      '................',
      '.....KKKKKK.....',
      '....KCCAAAAK....',
      '...KCAAAAAAAK...',
      '...KAWWAAWWAK...',
      '..KAAWEAAWEAAK..',
      '..KAAAAAAAAAAK..',
      '..KAAAAKKAAAAK..',
      '..KAAAAAAAAAAK..',
      '..KAAAAAAAAAAK..',
      '..KBAAAAAAAABK..',
      '..KBBAAAAAABBK..',
      '...KBBBBBBBBK...',
      '....KKBBBBKK....',
      '......KBBK......',
      '.......KK.......'] },
  };
  const CREATURE_KEYS = Object.keys(CREATURES);

  const MINION = [
    ['.K....K.', 'KAK..KAK', 'KAAKKAAK', '.KAWWAK.', '.KAEEAK.', '..KAAK..', '...KK...'],
    ['........', '.K....K.', 'KAKKKKAK', '.KAWWAK.', '.KAEEAK.', '..KAAK..', '...KK...'],
  ];

  const ICONS = {
    read: ['.KKK...', 'KWWWK..', 'KWUWK..', 'KWWWK..', '.KKKK..', '....KK.', '.....KK'],
    write: ['.....KK', '....KYK', '...KYK.', '..KYK..', '.KYK...', 'KPK....', 'KK.....'],
    shell: ['KKKKKKK', 'KGKKKKK', 'KKGKKKK', 'KGKKKKK', 'KKKKGGK', 'KKKKKKK', '.......'],
    web: ['..KKK..', '.KUWUK.', 'KUWUWUK', 'KWUWUWK', 'KUWUWUK', '.KUWUK.', '..KKK..'],
    agent: ['...Y...', '..YYY..', 'YYYYYYY', '.YYYYY.', '..YYY..', '.YY.YY.', '.Y...Y.'],
    plan: ['.KKKKK.', 'KWWWWWK', 'KWKKKWK', 'KWWWWWK', 'KWKKWWK', 'KWWWWWK', '.KKKKK.'],
    magic: ['..KKK..', '...K...', '..KRK..', '.KRRRK.', 'KRRWRRK', 'KRRRRRK', '.KKKKK.'],
    think: ['.......', '.......', '.......', 'K.K.K..', '.......', '.......', '.......'],
    zzz: ['KKKK...', '..K....', '.K.....', 'KKKK...', '.......', '.......', '.......'],
    alert: ['..R....', '..R....', '..R....', '..R....', '.......', '..R....', '.......'],
    heart: ['.RR.RR.', 'RRRRRRR', 'RRWRRRR', 'RRRRRRR', '.RRRRR.', '..RRR..', '...R...'],
  };
  const COIN = [['.KKK.', 'KYYWK', 'KYYYK', 'KYYYK', '.KKK.'], ['..K..', '.KYK.', '.KYK.', '.KYK.', '..K..']];
  const PELLET = ['.Y.', 'YWY', '.Y.'];

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function hsl(h, s, l) {
    s /= 100; l /= 100;
    const k = n => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
  }
  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  const FIXED_RGB = {}; for (const k in FIXED) FIXED_RGB[k] = hex(FIXED[k]);

  // ---- modelo e esforço: cada família tem um estandarte, cada nível uma aura ----
  const MODELS = {
    fable:  { label: 'Fable',  color: '#ffb43c', dark: '#a85a10', mark: ['..#..', '.###.', '#####', '.#.#.'] },   // estrela
    mythos: { label: 'Mythos', color: '#e8435a', dark: '#8a1a30', mark: ['..#..', '.###.', '#####', '.#.#.'] },
    opus:   { label: 'Opus',   color: '#b07aff', dark: '#5a2a9a', mark: ['..#..', '.###.', '.###.', '..#..'] },   // gema
    sonnet: { label: 'Sonnet', color: '#4aa3ff', dark: '#1a4a9a', mark: ['..##.', '..#..', '.##..', '.##..'] },   // nota
    haiku:  { label: 'Haiku',  color: '#5bd16b', dark: '#1f6a30', mark: ['...#.', '.###.', '.##..', '.#...'] },   // folha
  };
  function model(id) {
    const s = String(id || '').toLowerCase(), f = (/fable|mythos|opus|sonnet|haiku/.exec(s) || [])[0];
    if (!f) return null;
    const v = new RegExp(f + '-(\\d{1,2})(?!\\d)(?:-(\\d{1,2})(?!\\d))?').exec(s);
    return Object.assign({ fam: f, name: MODELS[f].label + (v ? ' ' + v[1] + (v[2] && v[2] !== '0' ? '.' + v[2] : '') : '') }, MODELS[f]);
  }
  const EFFORT = {
    low: { n: 1, label: 'baixo' }, medium: { n: 2, label: 'médio' }, high: { n: 3, label: 'alto' },
    xhigh: { n: 4, label: 'muito alto' }, max: { n: 5, label: 'máximo' },
  };
  const effort = e => (Object.hasOwn(EFFORT, e || '') ? EFFORT[e] : null);

  function look(id) {
    const h = hashStr(id || 'x');
    return { creature: CREATURE_KEYS[h % CREATURE_KEYS.length], hue: (h >>> 8) % 360 };
  }

  function paletteFor(hue) {
    return Object.assign({}, FIXED_RGB, { A: hsl(hue, 68, 54), B: hsl(hue, 62, 36), C: hsl(hue, 85, 76) });
  }

  function framesOf(key) {
    const c = CREATURES[key] || CREATURES.slime;
    const a = c.rows;
    let b;
    if (c.legs) b = a.map((r, i) => c.legs[i] || r);
    else b = ['................'].concat(a.slice(0, 15)); // quadro 2 = "pulinho" (desce 1px)
    return [a, b];
  }

  // rasteriza linhas -> RGBA
  function raster(rows, pal) {
    const h = rows.length, w = rows[0].length;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      const c = pal[ch]; if (!c) continue;
      const o = (y * w + x) * 4;
      data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255;
    }
    return { w, h, data };
  }

  // ---- parte de navegador: cache de canvases ----
  const cache = new Map();
  function toCanvas(r, flip) {
    const cv = document.createElement('canvas');
    cv.width = r.w; cv.height = r.h;
    const cx = cv.getContext('2d');
    const img = new ImageData(r.data, r.w, r.h);
    if (!flip) cx.putImageData(img, 0, 0);
    else {
      const t = document.createElement('canvas'); t.width = r.w; t.height = r.h;
      t.getContext('2d').putImageData(img, 0, 0);
      cx.translate(r.w, 0); cx.scale(-1, 1); cx.drawImage(t, 0, 0);
    }
    return cv;
  }
  function creature(key, hue, frame, flip) {
    const k = 'c' + key + hue + frame + (flip ? 1 : 0);
    let c = cache.get(k);
    if (!c) { c = toCanvas(raster(framesOf(key)[frame & 1], paletteFor(hue)), flip); cache.set(k, c); }
    return c;
  }
  // silhueta de uma cor só, para o contorno da aura
  function silhouette(key, frame, flip, color) {
    const k = 's' + key + (frame & 1) + (flip ? 1 : 0) + color;
    let c = cache.get(k);
    if (!c) {
      const r = raster(framesOf(key)[frame & 1], paletteFor(0)), rgb = hex(color);
      for (let i = 0; i < r.data.length; i += 4) if (r.data[i + 3]) { r.data[i] = rgb[0]; r.data[i + 1] = rgb[1]; r.data[i + 2] = rgb[2]; }
      c = toCanvas(r, flip); cache.set(k, c);
    }
    return c;
  }
  // estandarte 7x8 com o símbolo da família
  function banner(fam) {
    const k = 'b' + fam;
    let c = cache.get(k);
    if (!c) {
      const m = MODELS[fam], mk = m.mark;
      const rows = ['KKKKKKK', 'KAAAAAK', ...mk.map(l => 'K' + l.replace(/[.]/g, 'A').replace(/#/g, 'W') + 'K'), 'KBBKBBK', '.K...K.'];
      c = toCanvas(raster(rows, Object.assign({}, FIXED_RGB, { A: hex(m.color), B: hex(m.dark) }))); cache.set(k, c);
    }
    return c;
  }
  function minion(hue, frame) {
    const k = 'm' + hue + (frame & 1);
    let c = cache.get(k);
    if (!c) { c = toCanvas(raster(MINION[frame & 1], paletteFor(hue))); cache.set(k, c); }
    return c;
  }
  function icon(name) {
    const k = 'i' + name;
    let c = cache.get(k);
    if (!c) { c = toCanvas(raster(ICONS[name] || ICONS.magic, FIXED_RGB)); cache.set(k, c); }
    return c;
  }
  function coin(frame) {
    const k = 'coin' + (frame & 1);
    let c = cache.get(k);
    if (!c) { c = toCanvas(raster(COIN[frame & 1], FIXED_RGB)); cache.set(k, c); }
    return c;
  }
  function pellet() {
    let c = cache.get('pellet');
    if (!c) { c = toCanvas(raster(PELLET, FIXED_RGB)); cache.set('pellet', c); }
    return c;
  }

  return {
    CREATURES, CREATURE_KEYS, ICONS, FIXED, hashStr, hsl, look, paletteFor, framesOf, raster,
    creature, minion, icon, coin, pellet, silhouette, banner, model, effort, MODELS, EFFORT,
  };
});
