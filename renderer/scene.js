// Cena pixel-art de um agente: uma oficina com estações de trabalho.
// O herói vai até a estação da ferramenta que está usando e trabalha lá:
//   read  -> estante (lê um livro)        write -> mesa com computador (digita código)
//   shell -> terminal/servidor (marreta)  web   -> globo/antena (pesquisa)
//   agent -> portal (invoca subagentes)   plan  -> quadro de missões (prega bilhetes)
//   magic -> caldeirão (ferramentas MCP)  ocioso -> cama · encerrado -> baú do tesouro
(function () {
  'use strict';
  const S = window.Sprites;

  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

  const THEMES = [
    { floor: '#6b4a32', alt: '#74513a', wall: '#3a2a4a', wall2: '#45335a', trim: '#22182e' },  // madeira
    { floor: '#3a3550', alt: '#423c5c', wall: '#25203a', wall2: '#2d2747', trim: '#15111f' },  // pedra
    { floor: '#3f6f4a', alt: '#467a52', wall: '#2a3a52', wall2: '#33456a', trim: '#18202e' },  // jardim interno
    { floor: '#5a5a6e', alt: '#64647a', wall: '#2a3048', wall2: '#333a56', trim: '#141826' },  // laboratório
    { floor: '#7a5a3a', alt: '#856444', wall: '#4a2a2a', wall2: '#5a3434', trim: '#2a1414' },  // taverna
  ];

  const K = '#1a1426';
  function R(c, col, x, y, w, h) { c.fillStyle = col; c.fillRect(x | 0, y | 0, w, h); }
  function shadeHex(hex, d) { const n = parseInt(hex.slice(1), 16); const f = v => Math.max(0, Math.min(255, v + d)).toString(16).padStart(2, '0'); return '#' + f(n >> 16 & 255) + f(n >> 8 & 255) + f(n & 255); }

  // ---------- estações (desenho + animação ativa) ----------
  let P = { w0: '#4a2a18', w1: '#7a4a2a', w2: '#a0662a' }; // madeira do mundo atual
  const STATIONS = {
    read: { w: 16, h: 20, draw(c, x, y, t, on) {
      R(c, K, x, y, 16, 20); R(c, P.w1, x + 1, y + 1, 14, 18);
      const cols = ['#e8435a', '#4aa3ff', '#ffd23f', '#5bd16b', '#b07aff', '#ff9a3c'];
      for (let row = 0; row < 3; row++) {
        R(c, P.w0, x + 1, y + 6 + row * 6, 14, 1);
        for (let i = 0; i < 6; i++) {
          const missing = on && row === 1 && i === 2;
          if (!missing) R(c, cols[(i + row * 2) % 6], x + 2 + i * 2, y + 2 + row * 6, 2, 4);
        }
      }
    } },
    write: { w: 20, h: 16, draw(c, x, y, t, on) {
      // monitor
      R(c, K, x + 3, y, 14, 11); R(c, '#2a3048', x + 4, y + 1, 12, 9);
      R(c, '#0b0f1a', x + 5, y + 2, 10, 7);
      if (on) {
        const cols = ['#5bd16b', '#4aa3ff', '#ffd23f', '#e8435a', '#c0c0e0'];
        for (let i = 0; i < 4; i++) {
          const len = 2 + ((t * 3 + i * 7) % 7);
          R(c, cols[(i + (t >> 2)) % cols.length], x + 6 + (i % 2), y + 3 + i * 1.6, Math.min(8, len), 1);
        }
        if ((t >> 2) & 1) R(c, '#fff8e8', x + 13, y + 7, 1, 1); // cursor
      } else R(c, '#22304a', x + 6, y + 3, 6, 1);
      R(c, K, x + 9, y + 11, 2, 2);
      // mesa
      R(c, K, x, y + 12, 20, 4); R(c, P.w2, x + 1, y + 12, 18, 2); R(c, P.w1, x + 1, y + 14, 2, 2); R(c, P.w1, x + 17, y + 14, 2, 2);
      // teclado
      R(c, '#c8c8d8', x + 6, y + 12, 8, 1);
    } },
    shell: { w: 16, h: 20, draw(c, x, y, t, on) {
      // rack de servidor com tela verde
      R(c, K, x, y, 16, 20); R(c, '#4a4a5e', x + 1, y + 1, 14, 18);
      R(c, '#0b1a0f', x + 2, y + 2, 12, 7);
      R(c, '#5bd16b', x + 3, y + 3, 1, 1); R(c, '#5bd16b', x + 4, y + 4, 1, 1); R(c, '#5bd16b', x + 3, y + 5, 1, 1);
      if (on) { const n = (t >> 1) % 8; R(c, '#5bd16b', x + 6, y + 5, n, 1); R(c, '#2f8a3f', x + 6, y + 3, 6, 1); R(c, '#2f8a3f', x + 3, y + 7, 9 - (n >> 1), 1); }
      for (let i = 0; i < 3; i++) {
        R(c, '#2a2a3a', x + 2, y + 11 + i * 3, 12, 2);
        const blink = on ? ((t + i * 3) >> 1) & 1 : i === 0;
        R(c, blink ? '#5bd16b' : '#1f4a2a', x + 12, y + 11 + i * 3, 1, 1);
        R(c, on && ((t + i) >> 2) & 1 ? '#ffd23f' : '#4a3a1a', x + 10, y + 11 + i * 3, 1, 1);
      }
    } },
    plan: { w: 18, h: 14, draw(c, x, y, t, on) {
      R(c, K, x, y, 18, 14); R(c, '#b8865a', x + 1, y + 1, 16, 12);
      const notes = [['#fff8e8', 2, 2], ['#ffd23f', 7, 3], ['#ff7eb6', 12, 2], ['#4aa3ff', 3, 8], ['#5bd16b', 9, 8]];
      const shown = on ? 3 + ((t >> 4) % 3) : 4;
      notes.slice(0, shown).forEach(([col, nx, ny], i) => {
        R(c, col, x + nx, y + ny, 4, 4); R(c, '#e8435a', x + nx + 1, y + ny, 1, 1);
        if (i < shown - 2) { R(c, '#2f8a3f', x + nx + 1, y + ny + 2, 1, 1); R(c, '#2f8a3f', x + nx + 2, y + ny + 1, 1, 1); }
      });
    } },
    web: { w: 14, h: 18, draw(c, x, y, t, on) {
      R(c, K, x + 1, y, 12, 12); R(c, '#4aa3ff', x + 2, y + 1, 10, 10);
      const sh = on ? (t >> 1) % 10 : 0;
      for (let i = 0; i < 3; i++) R(c, '#5bd16b', x + 2 + ((i * 4 + sh) % 10), y + 3 + i * 2, 3, 2);
      R(c, '#fff8e8', x + 4, y + 2, 2, 1);
      R(c, K, x + 6, y + 12, 2, 4); R(c, K, x + 3, y + 16, 8, 2); R(c, P.w2, x + 4, y + 16, 6, 1);
      if (on) { // ondas de sinal
        const k = (t >> 2) % 3;
        c.fillStyle = 'rgba(255,248,232,.8)';
        for (let i = 0; i <= k; i++) { c.fillRect(x + 13 + i * 2, y + 2 + i, 1, 4 - i); }
      }
    } },
    agent: { w: 20, h: 10, draw(c, x, y, t, on) {
      const glow = on ? ((t >> 1) & 1 ? '#b07aff' : '#ffd23f') : '#5a3a8a';
      R(c, K, x + 3, y, 14, 10); R(c, K, x, y + 3, 20, 4);
      R(c, glow, x + 4, y + 1, 12, 8); R(c, glow, x + 1, y + 4, 18, 2);
      R(c, '#1f1236', x + 6, y + 3, 8, 4);
      if (on) for (let i = 0; i < 3; i++) { const yy = (t * 2 + i * 9) % 18; R(c, '#fff8e8', x + 5 + i * 5, y - yy + 6, 1, 1); }
    } },
    magic: { w: 14, h: 12, draw(c, x, y, t, on) {
      R(c, K, x, y + 3, 14, 9); R(c, '#3a3a4a', x + 1, y + 4, 12, 7);
      R(c, on ? '#5bd16b' : '#2f6a3f', x + 2, y + 4, 10, 2);
      if (on) for (let i = 0; i < 3; i++) { const yy = (t + i * 5) % 10; R(c, '#9af0a8', x + 3 + i * 3, y + 2 - yy, 2, 2); }
      R(c, '#ff9a3c', x + 3, y + 11, 8, 1);
      if (on && (t >> 1) & 1) R(c, '#ffd23f', x + 5, y + 11, 4, 1);
    } },
  };

  // ---------- variações de cada estação (mesmo tamanho, outro móvel) ----------
  const ALT = {
    read: [
      // estante de pergaminhos
      function (c, x, y, t, on) {
        R(c, K, x, y, 16, 20); R(c, P.w1, x + 1, y + 1, 14, 18);
        for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) {
          const cx = x + 2 + i * 3.5, cy = y + 2 + r * 4.5;
          R(c, P.w0, cx, cy, 3, 4);
          if (!(on && r === 2 && i === 1)) { R(c, '#f0dcaa', cx, cy + 1, 3, 2); R(c, '#c8a060', cx + 1, cy + 1, 1, 2); }
        }
      },
      // púlpito com livro flutuante
      function (c, x, y, t, on) {
        R(c, K, x + 5, y + 11, 6, 9); R(c, P.w1, x + 6, y + 12, 4, 7); R(c, K, x + 2, y + 18, 12, 2); R(c, P.w2, x + 3, y + 18, 10, 1);
        const fy = y + 4 + (on ? ((t >> 2) & 1) : 0);
        R(c, K, x + 1, fy, 14, 7); R(c, '#fff8e8', x + 2, fy + 1, 5, 5); R(c, '#fff8e8', x + 9, fy + 1, 5, 5); R(c, P.accent, x + 7, fy, 2, 7);
        for (let i = 0; i < 3; i++) { R(c, '#8a8aa8', x + 3, fy + 2 + i * 1.3, 3, 1); R(c, '#8a8aa8', x + 10, fy + 2 + i * 1.3, 3, 1); }
        if (on && (t >> 1) & 1) { R(c, '#ffd23f', x + 1, fy - 2, 1, 1); R(c, '#ffd23f', x + 14, fy - 1, 1, 1); }
      },
    ],
    write: [
      // notebook numa mesinha
      function (c, x, y, t, on) {
        R(c, K, x + 4, y + 3, 12, 9); R(c, '#8a96a8', x + 5, y + 4, 10, 7); R(c, '#0b0f1a', x + 6, y + 5, 8, 5);
        if (on) for (let i = 0; i < 3; i++) R(c, ['#5bd16b', '#4aa3ff', '#ffd23f'][(i + (t >> 2)) % 3], x + 7, y + 6 + i * 1.4, 1 + ((t * 2 + i * 5) % 6), 1);
        R(c, '#b8c4d4', x + 3, y + 11, 14, 2);
        R(c, K, x, y + 12, 20, 4); R(c, P.w2, x + 1, y + 13, 18, 1); R(c, P.w1, x + 2, y + 14, 2, 2); R(c, P.w1, x + 16, y + 14, 2, 2);
        R(c, P.accent, x + 17, y + 10, 2, 2);
      },
      // escrivaninha com pergaminho e pena
      function (c, x, y, t, on) {
        R(c, K, x, y + 8, 20, 8); R(c, P.w2, x + 1, y + 8, 18, 3); R(c, P.w1, x + 1, y + 11, 18, 3); R(c, P.w0, x + 9, y + 12, 2, 1);
        R(c, '#f0dcaa', x + 4, y + 4, 10, 6); R(c, '#c8a060', x + 4, y + 9, 10, 1);
        const n = on ? 1 + ((t >> 2) % 4) : 2;
        for (let i = 0; i < n; i++) R(c, '#3a2410', x + 5, y + 5 + i, 7 - (i & 1) * 2, 1);
        const qx = x + 13 + (on ? ((t >> 1) & 1) : 0);
        R(c, '#fff8e8', qx, y, 2, 4); R(c, '#fff8e8', qx - 1, y + 1, 1, 2); R(c, K, qx, y + 4, 1, 2);
        R(c, K, x + 16, y + 6, 3, 2); R(c, '#1a1a3a', x + 16, y + 6, 3, 1);
      },
    ],
    shell: [
      // forja com bigorna
      function (c, x, y, t, on) {
        R(c, K, x, y + 2, 16, 18); R(c, '#5a5060', x + 1, y + 3, 14, 16);
        for (let i = 0; i < 4; i++) R(c, '#4a4050', x + 1, y + 5 + i * 4, 14, 1);
        R(c, K, x + 4, y + 7, 8, 6);
        const fire = on ? ((t >> 1) & 1 ? '#ffd23f' : '#ff9a3c') : '#a0402a';
        R(c, fire, x + 5, y + 8, 6, 5); if (on) R(c, '#fff8e8', x + 7, y + 10, 2, 2);
        R(c, K, x + 3, y + 15, 10, 3); R(c, '#8a8a9a', x + 4, y + 15, 8, 2); R(c, '#6a6a7a', x + 6, y + 17, 4, 3);
        if (on && (t >> 2) & 1) { R(c, '#ffd23f', x + 2, y + 13, 1, 1); R(c, '#ffd23f', x + 13, y + 12, 1, 1); }
      },
      // gabinete de fliperama com terminal
      function (c, x, y, t, on) {
        R(c, K, x + 1, y, 14, 20); R(c, P.accent, x + 2, y + 1, 12, 18); R(c, '#ffd23f', x + 2, y + 1, 12, 2);
        R(c, K, x + 3, y + 4, 10, 8); R(c, '#0b1a0f', x + 4, y + 5, 8, 6);
        R(c, '#5bd16b', x + 5, y + 6, 1, 1); R(c, '#5bd16b', x + 6, y + 7, 1, 1); R(c, '#5bd16b', x + 5, y + 8, 1, 1);
        if (on) R(c, '#5bd16b', x + 7, y + 8, 1 + ((t >> 1) % 4), 1); else if ((t >> 3) & 1) R(c, '#5bd16b', x + 7, y + 8, 1, 1);
        R(c, K, x + 3, y + 13, 10, 3); R(c, '#e8435a', x + 5, y + 14, 2, 1); R(c, '#4aa3ff', x + 9, y + 14, 2, 1);
      },
    ],
    plan: [
      // lousa de giz
      function (c, x, y, t, on) {
        R(c, K, x, y, 18, 14); R(c, P.w1, x + 1, y + 1, 16, 12); R(c, '#2a4a3a', x + 2, y + 2, 14, 9);
        const n = on ? 2 + ((t >> 3) % 3) : 3;
        for (let i = 0; i < n; i++) { R(c, '#e8f0e8', x + 3, y + 3 + i * 2, 1, 1); R(c, '#c8d8c8', x + 5, y + 3 + i * 2, 4 + (i * 3) % 6, 1); }
        R(c, '#fff8e8', x + 12, y + 11, 3, 1);
      },
      // mapa do tesouro num cavalete
      function (c, x, y, t, on) {
        R(c, P.w0, x + 3, y + 10, 1, 4); R(c, P.w0, x + 14, y + 10, 1, 4);
        R(c, K, x + 1, y, 16, 11); R(c, '#f0dcaa', x + 2, y + 1, 14, 9);
        R(c, '#5bd16b', x + 3, y + 2, 4, 3); R(c, '#4aa3ff', x + 10, y + 6, 5, 3);
        const steps = on ? ((t >> 2) % 6) + 1 : 6;
        for (let i = 0; i < steps; i++) R(c, '#a0402a', x + 4 + i * 2, y + 6 - (i & 1), 1, 1);
        R(c, '#e8435a', x + 13, y + 2, 1, 1); R(c, '#e8435a', x + 15, y + 2, 1, 1); R(c, '#e8435a', x + 14, y + 3, 1, 1); R(c, '#e8435a', x + 13, y + 4, 1, 1); R(c, '#e8435a', x + 15, y + 4, 1, 1);
      },
    ],
    web: [
      // antena parabólica
      function (c, x, y, t, on) {
        R(c, K, x + 1, y + 2, 10, 8); R(c, '#c8c8d8', x + 2, y + 3, 8, 6); R(c, '#9a9aaa', x + 3, y + 4, 6, 4);
        R(c, K, x + 6, y + 5, 3, 1); R(c, '#e8435a', x + 9, y + 4, 2, 2);
        R(c, K, x + 5, y + 10, 2, 6); R(c, K, x + 2, y + 16, 8, 2); R(c, '#8a8a9a', x + 3, y + 16, 6, 1);
        if (on) { const k = (t >> 2) % 3; c.fillStyle = 'rgba(255,248,232,.85)'; for (let i = 0; i <= k; i++) c.fillRect(x + 11 + i * 1, y + 1 - i, 1 + i, 1); }
      },
      // bola de cristal
      function (c, x, y, t, on) {
        R(c, K, x + 2, y + 1, 10, 10); R(c, '#7ac8ff', x + 3, y + 2, 8, 8); R(c, '#c8e8ff', x + 4, y + 3, 2, 2);
        if (on) { const a = t / 4; R(c, '#b07aff', x + 6 + Math.round(Math.cos(a) * 2), y + 6 + Math.round(Math.sin(a) * 2), 2, 2); R(c, '#fff8e8', x + 6 - Math.round(Math.cos(a) * 2), y + 6 - Math.round(Math.sin(a) * 2), 1, 1); }
        R(c, K, x + 3, y + 11, 8, 3); R(c, P.w1, x + 4, y + 11, 6, 2); R(c, K, x + 2, y + 15, 10, 3); R(c, P.w2, x + 3, y + 15, 8, 2);
      },
    ],
    agent: [
      // círculo de runas no chão
      function (c, x, y, t, on) {
        const col = on ? ((t >> 1) & 1 ? '#b07aff' : '#7ae8ff') : '#4a3a6a';
        R(c, col, x + 4, y + 1, 12, 1); R(c, col, x + 4, y + 8, 12, 1); R(c, col, x + 1, y + 3, 1, 4); R(c, col, x + 18, y + 3, 1, 4);
        R(c, col, x + 2, y + 2, 2, 1); R(c, col, x + 16, y + 2, 2, 1); R(c, col, x + 2, y + 7, 2, 1); R(c, col, x + 16, y + 7, 2, 1);
        for (let i = 0; i < 4; i++) { const a = (on ? t / 6 : 0) + i * Math.PI / 2; R(c, col, x + 9 + Math.round(Math.cos(a) * 6), y + 4 + Math.round(Math.sin(a) * 2.5), 2, 1); }
        if (on) for (let i = 0; i < 3; i++) { const yy = (t * 2 + i * 7) % 14; R(c, '#fff8e8', x + 6 + i * 4, y + 4 - yy, 1, 1); }
      },
      // plataforma de teleporte
      function (c, x, y, t, on) {
        R(c, K, x + 1, y + 4, 18, 6); R(c, '#6a7484', x + 2, y + 5, 16, 4); R(c, '#8a96a8', x + 3, y + 5, 14, 1);
        for (let i = 0; i < 4; i++) R(c, on && ((t >> 1) + i) % 4 === 0 ? '#7ae8ff' : '#2a4a6a', x + 4 + i * 4, y + 7, 2, 1);
        if (on) { c.fillStyle = 'rgba(122,232,255,.35)'; c.fillRect(x + 4, y - 6, 12, 11); for (let i = 0; i < 3; i++) R(c, '#c8f4ff', x + 5 + ((t + i * 5) % 10), y - 4 + i * 3, 1, 2); }
      },
    ],
    magic: [
      // mesa de alquimia
      function (c, x, y, t, on) {
        R(c, K, x, y + 7, 14, 5); R(c, P.w2, x + 1, y + 7, 12, 2); R(c, P.w1, x + 1, y + 9, 2, 3); R(c, P.w1, x + 11, y + 9, 2, 3);
        const fl = [['#5bd16b', 2], ['#b07aff', 6], ['#ff7eb6', 10]];
        for (const [col, fx] of fl) { R(c, '#c8e8ff', x + fx + 1, y + 1, 1, 3); R(c, '#c8e8ff', x + fx, y + 4, 3, 3); R(c, col, x + fx, y + 5, 3, 2); }
        if (on) for (let i = 0; i < 3; i++) { const yy = (t + i * 4) % 8; R(c, fl[i][0], x + fl[i][1] + 1, y + 1 - yy, 1, 1); }
      },
      // altar de pedra com gema
      function (c, x, y, t, on) {
        R(c, K, x + 1, y + 5, 12, 7); R(c, '#7a7a8a', x + 2, y + 6, 10, 5); R(c, '#9a9aaa', x + 2, y + 6, 10, 1); R(c, '#5a5a6a', x + 4, y + 8, 6, 1);
        const g = on ? ((t >> 1) & 1 ? '#7affb0' : '#c07aff') : '#5a8a7a';
        R(c, K, x + 5, y, 4, 6); R(c, g, x + 6, y + 1, 2, 4);
        if (on) { R(c, g, x + 3, y + 2 - ((t >> 2) & 1), 1, 1); R(c, g, x + 10, y + 1 + ((t >> 2) & 1), 1, 1); }
      },
    ],
  };
  // camas e baús alternativos
  function drawBed(c, b, v, pal) {
    if (v === 1) { // rede
      R(c, P.w0, b.x - 1, b.y - 3, 1, 10); R(c, P.w0, b.x + 18, b.y - 3, 1, 10);
      for (let i = 0; i < 18; i++) R(c, pal.accent, b.x + i, b.y + 2 + Math.round(Math.sin(i / 18 * Math.PI) * 3), 1, 3);
      R(c, '#fff8e8', b.x + 1, b.y + 2, 3, 2);
    } else if (v === 2) { // saco de dormir
      R(c, K, b.x - 1, b.y + 2, 20, 8); R(c, pal.accent2, b.x, b.y + 3, 18, 6); R(c, shadeHex(pal.accent2, -30), b.x + 5, b.y + 3, 1, 6); R(c, '#fff8e8', b.x + 1, b.y + 4, 4, 4);
    } else {
      R(c, K, b.x - 1, b.y - 1, 20, 11); R(c, pal.w1, b.x, b.y, 18, 9); R(c, pal.accent, b.x + 5, b.y, 13, 7); R(c, shadeHex(pal.accent, -30), b.x + 5, b.y + 5, 13, 2); R(c, '#fff8e8', b.x + 1, b.y + 1, 4, 4);
    }
  }
  function drawChest(c, ch, v, ended, t) {
    const open = ended ? 2 : 0;
    if (v === 1) { // cofre de metal
      R(c, K, ch.x - 1, ch.y - 1, 12, 9); R(c, '#6a7484', ch.x, ch.y, 10, 7); R(c, '#8a96a8', ch.x + 1, ch.y + 1, 8, 5);
      R(c, ended ? '#5bd16b' : '#e8435a', ch.x + 7, ch.y + 3, 1, 1); R(c, K, ch.x + 3, ch.y + 2, 3, 3); R(c, '#c8c8d8', ch.x + 4, ch.y + 3, 1, 1);
      if (ended) R(c, '#ffd23f', ch.x + 2, ch.y - 2 - ((t >> 2) & 1), 6, 2);
    } else if (v === 2) { // caixa mágica
      R(c, K, ch.x - 1, ch.y - 1, 12, 9); R(c, '#5a2a8a', ch.x, ch.y + open, 10, 7 - open); R(c, '#b07aff', ch.x, ch.y + open, 10, 1);
      R(c, '#7ae8ff', ch.x + 4, ch.y + 3, 2, 2);
      if (ended) for (let i = 0; i < 3; i++) R(c, (t >> 1) & 1 ? '#7ae8ff' : '#fff8e8', ch.x + 2 + i * 3, ch.y - 2 - ((t + i) >> 2) % 3, 1, 1);
    } else {
      R(c, K, ch.x - 1, ch.y - 1, 12, 9);
      R(c, P.w2, ch.x, ch.y + open, 10, 7 - open);
      R(c, '#ffd23f', ch.x + 4, ch.y + 3, 2, 2);
      if (ended) R(c, '#ffd23f', ch.x + 2, ch.y - 2 - ((t >> 2) & 1), 6, 2);
    }
  }

  class Scene {
    constructor(canvas, agent) {
      this.cv = canvas;
      this.cx = canvas.getContext('2d', { alpha: false });
      this.id = agent.id;
      const lk = S.look(agent.id);
      this.creature = lk.creature; this.hue = lk.hue;
      const h = S.hashStr(agent.id);
      this.world = window.World.generate(h, agent.biome);
      this.seed = h;
      this.w = 0; this.h = 0; this.scale = 3;
      this.x = 30; this.y = 30; this.flip = false;
      this.frame = 0; this.ft = 0; this.t = 0;
      this.parts = [];
      this.bubble = null;
      this.minions = [];
      this.trail = [];
      this.agent = agent;
      this.lastToolTs = agent.lastTool ? agent.lastTool.ts : 0;
      this.lastErrors = agent.errors || 0;
      this.lastTools = agent.tools || 0;
      this.placed = false;
    }

    resize(cssW, cssH) {
      const scale = cssH < 120 ? 2 : cssH < 260 ? 3 : 4;
      const w = Math.max(60, Math.ceil(cssW / scale)), h = Math.max(44, Math.ceil(cssH / scale));
      if (w === this.w && h === this.h && scale === this.scale) return;
      this.w = w; this.h = h; this.scale = scale;
      this.cv.width = w; this.cv.height = h;
      this.cv.style.width = w * scale + 'px'; this.cv.style.height = h * scale + 'px';
      this.cx.imageSmoothingEnabled = false;
      this.layout();
      this.buildGround();
      if (!this.placed) { const p = this.spotFor(this.goalCat()); this.x = p.x; this.y = p.y; this.placed = true; }
    }

    // posições das estações (parede em cima, chão embaixo)
    layout() {
      const w = this.w, h = this.h, wallH = 12;
      const st = {};
      const top = 2;
      const xs = n => Math.max(2, Math.min(w - 22, Math.round(n)));
      const W = this.world, dy = { read: 0, write: 6, shell: 0, plan: 2 };
      [0.05, 0.30, 0.56, 0.78].forEach((fx, i) => { const k = W.wallOrder[i]; st[k] = { x: xs(w * fx), y: top + dy[k] }; });
      const fy = Math.max(wallH + 22, h - 14);
      const fl = { magic: fy - 3, agent: fy, web: Math.max(wallH + 16, h - 22) };
      [0.24, 0.46, 0.70].forEach((fx, i) => { const k = W.floorOrder[i]; st[k] = { x: xs(w * fx), y: fl[k] }; });
      this.st = st;
      this.wallH = wallH;
      this.bed = { x: W.bedLeft ? 2 : w - 20, y: h - 12 };
      this.chest = { x: W.bedLeft ? w - 14 : 4, y: h - 10 };
    }

    spotFor(cat) {
      const s = this.st;
      if (cat === 'idle') return { x: this.bed.x + 2, y: this.bed.y - 13, flip: false };
      if (cat === 'ended') return { x: this.chest.x - 16, y: this.chest.y - 8, flip: false };
      const p = s[cat];
      if (!p) return { x: this.w / 2 - 8, y: this.h / 2 - 4 };
      const d = STATIONS[cat];
      if (cat === 'agent' || cat === 'magic') return { x: p.x + d.w / 2 - 8, y: p.y - 14, flip: false };
      if (cat === 'web') return { x: p.x - 15, y: p.y + 2, flip: false };
      return { x: p.x + d.w / 2 - 8, y: p.y + d.h - 6, flip: false };
    }

    goalCat() {
      const a = this.agent;
      if (a.ended) return 'ended';
      if (a.status === 'idle') return 'idle';
      if (a.status !== 'busy') return a.lastTool ? a.lastTool.cat : 'write';
      if (a.lastTool) return a.lastTool.cat;
      return 'plan';
    }

    buildGround() {
      const blocked = [];
      for (const k in this.st) { const p = this.st[k], d = STATIONS[k]; blocked.push({ x: p.x, y: p.y, w: d.w, h: d.h }); }
      blocked.push({ x: this.bed.x - 1, y: this.bed.y - 14, w: 20, h: 25 }, { x: this.chest.x - 18, y: this.chest.y - 9, w: 30, h: 18 });
      this.built = window.World.paint(this.world, this.w, this.h, this.wallH, blocked);
      const c = this.built.ground.getContext('2d'), b = this.bed, pal = this.world.pal;
      P = pal;
      drawBed(c, b, this.world.variant.bed, pal);
      this.ground = this.built.ground;
      this.phase = this.built.phase;
    }

    update(agent) {
      const prev = this.agent;
      this.agent = agent;
      if (agent.lastTool && agent.lastTool.ts !== this.lastToolTs) {
        this.lastToolTs = agent.lastTool.ts;
        this.bubble = { icon: agent.lastTool.cat, life: 2.2 };
        const gained = Math.max(1, (agent.tools || 0) - this.lastTools);
        this.lastTools = agent.tools || 0;
        this.parts.push({ type: 'coin', x: this.x + 4, y: this.y - 6, vy: -28, life: 0.9 });
        this.parts.push({ type: 'text', txt: '+' + gained * 10, x: this.x + 10, y: this.y - 4, vy: -16, life: 1.1, color: '#ffd23f' });
      }
      if ((agent.errors || 0) > this.lastErrors) {
        this.lastErrors = agent.errors;
        this.parts.push({ type: 'text', txt: '-1 HP', x: this.x + 2, y: this.y - 2, vy: -14, life: 1.3, color: '#e8435a' });
        this.hurt = 0.6;
      }
      if (prev && prev.status === 'busy' && agent.status === 'idle') {
        for (let i = 0; i < 12; i++) this.parts.push({ type: 'star', x: this.x + 8, y: this.y + 4, vx: (Math.random() - .5) * 60, vy: -20 - Math.random() * 40, life: 1 + Math.random() * .5 });
      }
      // ajudantes: entram pelo portal; quando terminam, comemoram e voltam por ele
      const want = new Set((agent.minions || []).map(m => m.id));
      const p = this.st ? this.st.agent : { x: this.x, y: this.y };
      for (const m of this.minions) {
        if (want.has(m.id)) { m.bye = 0; want.delete(m.id); }
        else if (!m.bye) {
          m.bye = 2.4;
          for (let i = 0; i < 7; i++) this.parts.push({ type: 'star', x: m.x + 4, y: m.y + 2, vx: (Math.random() - .5) * 40, vy: -15 - Math.random() * 25, life: .8 + Math.random() * .4 });
        }
      }
      for (const id of want) this.minions.push({ id, hue: S.hashStr(id) % 360, x: p.x + 8, y: p.y, ph: Math.random() * 6, bye: 0 });
    }

    step(dt) {
      if (!this.st) return;
      this.t++;
      const a = this.agent;
      const cat = this.goalCat();
      const goal = this.spotFor(cat);
      const busy = a.status === 'busy' && !a.ended;
      const speed = busy ? 40 : 22;
      const dx = goal.x - this.x, dy = goal.y - this.y, dist = Math.hypot(dx, dy);
      let moving = false;
      if (dist > 1) {
        const s = Math.min(dist, speed * dt);
        this.x += dx / dist * s; this.y += dy / dist * s;
        if (Math.abs(dx) > 0.5) this.flip = dx < 0;
        moving = true;
      } else if (goal.flip != null) this.flip = goal.flip;
      this.atStation = !moving;
      this.activeCat = busy && !moving && a.pendingTool ? cat : null;
      this.ft += dt;
      const fdur = moving ? 0.14 : this.activeCat ? 0.12 : a.status === 'idle' ? 0.9 : 0.45;
      if (this.ft > fdur) { this.ft = 0; this.frame ^= 1; }
      // faíscas ao trabalhar
      if (this.activeCat && this.t % 5 === 0) {
        const col = { write: '#5bd16b', shell: '#ffd23f', read: '#fff8e8', web: '#4aa3ff', agent: '#b07aff', plan: '#ff7eb6', magic: '#9af0a8' }[this.activeCat];
        this.parts.push({ type: 'spark', x: this.x + 4 + Math.random() * 8, y: this.y + 2, vx: (Math.random() - .5) * 30, vy: -20 - Math.random() * 20, life: .5, color: col });
      }
      this.trail.unshift({ x: this.x, y: this.y });
      if (this.trail.length > 60) this.trail.length = 60;
      const portal = this.st.agent;
      this.minions = this.minions.filter(m => !m.bye || (m.bye -= dt) > 0);
      this.minions.forEach((m, i) => {
        let tx, ty;
        if (m.bye) {
          m.ph += dt * 14;
          if (m.bye < 1.2) { m.x += (portal.x + 6 - m.x) * 0.2; m.y += (portal.y - m.y) * 0.2; }
          return;
        }
        if (this.activeCat === 'agent') { const ang = this.t / 8 + i * 2; tx = portal.x + 6 + Math.cos(ang) * 12; ty = portal.y - 4 + Math.sin(ang) * 5; }
        else { const tp = this.trail[Math.min(this.trail.length - 1, 8 + i * 7)]; const side = (i & 1 ? 1 : -1) * (9 + (i >> 1) * 7); tx = Math.max(1, Math.min(this.w - 9, tp.x + 4 + side)); ty = Math.min(this.h - 9, tp.y + 7 + (i >> 1) % 2 * 3); }
        m.x += (tx - m.x) * 0.25; m.y += (ty - m.y) * 0.25; m.ph += dt * 8;
      });
      for (let i = this.parts.length - 1; i >= 0; i--) {
        const p = this.parts[i];
        p.life -= dt; if (p.life <= 0) { this.parts.splice(i, 1); continue; }
        p.y += (p.vy || 0) * dt; p.x += (p.vx || 0) * dt;
        if (p.type === 'star' || p.type === 'spark') p.vy += 80 * dt; else if (p.vy) p.vy *= 0.94;
      }
      if (this.bubble) { this.bubble.life -= dt; if (this.bubble.life <= 0) this.bubble = null; }
      if (this.hurt) this.hurt = Math.max(0, this.hurt - dt);
      this.moving = moving;
    }

    // aura do nível de esforço: anel no chão, depois faíscas subindo, depois contorno aceso
    drawAura(c, hx, hy, fr) {
      const e = S.effort(this.agent.effort), m = S.model(this.agent.model);
      if (!e || e.n < 2) return;
      const n = e.n, t = this.t, col = m ? m.color : '#ffd23f', cx = hx + 8, cy = hy + 14;
      const rx = 7 + n, dots = 6 + n * 4;
      for (let i = 0; i < dots; i++) {
        const an = i / dots * Math.PI * 2 + t / (34 - n * 4);
        R(c, n === 5 && i % 3 === 0 ? '#fff8e8' : col, Math.round(cx + Math.cos(an) * rx), Math.round(cy + Math.sin(an) * 3), 1, 1);
      }
      for (let i = 0; i < (n - 2) * 3; i++) {
        const k = (t + i * 7) % 20, side = (i * 5) % (rx * 2);
        R(c, k > 12 ? '#fff8e8' : col, cx - rx + side, cy - k, 1, n === 5 ? 2 : 1);
      }
      if (n >= 4) {
        const pulse = n === 5 && (t >> 2) & 1;
        const s = S.silhouette(this.creature, fr, this.flip, pulse ? '#fff8e8' : col);
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) c.drawImage(s, hx + dx, hy + dy);
      }
    }

    // estandarte do modelo, preso às costas do herói
    drawBanner(c, hx, hy) {
      const m = S.model(this.agent.model); if (!m) return;
      const bx = Math.max(0, hx - 6), by = Math.max(0, hy - 5 + (this.moving ? this.frame : 0));
      R(c, K, bx + 6, by, 2, 16); R(c, '#a0662a', bx + 6, by + 1, 1, 14);
      c.drawImage(S.banner(m.fam), bx, by + 1);
    }

    drawHeroProp(c, hx, hy) {
      // objeto na mão conforme a atividade
      const k = this.activeCat; if (!k) return;
      const f = (this.t >> 1) & 1;
      if (k === 'read') { R(c, K, hx + 3, hy + 8, 10, 6); R(c, '#fff8e8', hx + 4, hy + 9, 4, 4); R(c, '#fff8e8', hx + 8, hy + 9, 4, 4); R(c, '#4aa3ff', hx + 8, hy + 9 + f, 4, 1); }
      else if (k === 'shell') { const up = f; R(c, '#7a4a2a', hx + 13, hy + 5 + up * 2, 1, 6); R(c, '#b8c4d4', hx + 12, hy + 4 + up * 2, 3, 2); }
      else if (k === 'plan') { R(c, '#ffd23f', hx + 12, hy + 6 - f, 3, 3); }
      else if (k === 'write') { R(c, '#c8c8d8', hx + 3 + f, hy + 11, 3, 1); R(c, '#c8c8d8', hx + 10 - f, hy + 11, 3, 1); }
      else if (k === 'web') { R(c, '#a0662a', hx + 12, hy + 3, 4, 2); R(c, '#4aa3ff', hx + 15, hy + 3, 1, 2); }
      else if (k === 'magic') { R(c, '#7a4a2a', hx + 13, hy + 4, 1, 9); if (f) R(c, '#9af0a8', hx + 12, hy + 3, 3, 1); }
      else if (k === 'agent') { R(c, '#7a4a2a', hx + 13, hy + 2, 1, 11); R(c, f ? '#ffd23f' : '#b07aff', hx + 12, hy, 3, 3); }
    }

    draw() {
      if (!this.st) return;
      const c = this.cx, a = this.agent;
      const ended = a.ended;
      if (this.t % 450 === 0 && window.World.dayPhase() !== this.phase) this.buildGround();
      P = this.world.pal;
      c.drawImage(this.ground, 0, 0);
      window.World.drawAnim(c, this.built, this.t, this.w, this.h, this.wallH);
      for (const key in STATIONS) {
        const p = this.st[key];
        const vv = this.world.variant[key];
        (vv ? ALT[key][vv - 1] : STATIONS[key].draw)(c, p.x, p.y, this.t, this.activeCat === key || (key === 'agent' && (a.minions || []).length > 0 && this.t % 30 < 15));
      }
      // baú
      drawChest(c, this.chest, this.world.variant.chest, ended, this.t);
      // minions (subagentes)
      this.minions.forEach((m, i) => c.drawImage(S.minion(m.hue, (this.t >> 2) + i), Math.round(m.x), Math.round(m.y - (m.bye ? Math.abs(Math.sin(m.ph)) * 5 : Math.sin(m.ph) * 1.5))));
      // herói
      const hx = Math.round(this.x), hy = Math.round(this.y);
      R(c, 'rgba(0,0,0,.3)', hx + 3, hy + 14, 10, 2);
      const sleeping = a.status === 'idle' && !ended && !this.moving;
      let fr = sleeping ? 0 : this.frame;
      this.drawBanner(c, hx, hy);
      if (!ended && !sleeping) this.drawAura(c, hx, hy, fr);
      if (!this.hurt || (this.t & 2)) {
        const spr = S.creature(this.creature, this.hue, fr, this.flip);
        const oy = ended ? -Math.abs(Math.sin(this.t / 3)) * 4 : 0;
        c.drawImage(spr, hx, hy + Math.round(oy));
        if (sleeping) { R(c, '#4a7ad8', hx + 1, hy + 10, 14, 5); R(c, K, hx + 1, hy + 10, 14, 1); }
      }
      this.drawHeroProp(c, hx, hy);
      // balão
      let bIcon = null;
      if (this.bubble) bIcon = this.bubble.icon;
      else if (a.status === 'busy' && !a.pendingTool && !ended) bIcon = 'think';
      else if (a.status !== 'busy' && a.status !== 'idle' && !ended) bIcon = 'alert';
      if (a.alert && !ended && !this.bubble) bIcon = 'alert';
      if (a.alert && a.alert.kind === 'stuck' && !ended) { const d = (this.t >> 2) % 6; R(c, '#7ac8ff', hx + 1, hy + 2 + d, 1, 2); R(c, '#7ac8ff', hx + 14, hy + 4 + ((d + 3) % 6), 1, 2); }
      const asking = a.alert && a.alert.kind === 'permission' && !ended;
      if (asking) {
        // levanta uma placa "?" pedindo aprovação (pula de leve e pisca)
        const up = (this.t >> 2) & 1, sx = hx + 9, sy = Math.max(0, hy - 15 - up);
        R(c, '#7a4a2a', sx + 5, sy + 9, 1, 8);
        R(c, K, sx - 1, sy - 1, 13, 11);
        R(c, (this.t >> 3) & 1 ? '#ff9a3c' : '#ffd23f', sx, sy, 11, 9);
        R(c, K, sx + 4, sy + 1, 3, 1); R(c, K, sx + 7, sy + 2, 1, 2); R(c, K, sx + 5, sy + 4, 2, 1); R(c, K, sx + 5, sy + 5, 1, 1); R(c, K, sx + 5, sy + 7, 1, 1);
        bIcon = null;
      }
      if (asking) { /* placa já desenhada */ }
      else if (sleeping) {
        const zt = (this.t % 40) / 40;
        c.globalAlpha = 1 - zt;
        c.drawImage(S.icon('zzz'), hx + 12 + Math.round(zt * 4), hy - 2 - Math.round(zt * 8));
        c.globalAlpha = 1;
      } else if (bIcon) {
        const by = Math.max(0, hy - 12 + ((this.t >> 3) & 1)), bx = hx + 10;
        R(c, K, bx - 1, by - 1, 11, 11); R(c, '#fff8e8', bx, by, 9, 9); R(c, '#fff8e8', bx + 1, by + 9, 2, 2);
        if (bIcon === 'think') { const k = (this.t >> 3) % 4; for (let i = 0; i < 3; i++) if (i < k) R(c, K, bx + 1 + i * 3, by + 4, 1, 1); }
        else c.drawImage(S.icon(bIcon), bx + 1, by + 1);
      }
      for (const p of this.parts) {
        if (p.type === 'coin') c.drawImage(S.coin(this.t >> 2), Math.round(p.x), Math.round(p.y));
        else if (p.type === 'star') R(c, (this.t >> 1) & 1 ? '#ffd23f' : '#fff8e8', p.x, p.y, 2, 2);
        else if (p.type === 'spark') R(c, p.color, p.x, p.y, 1, 1);
        else if (p.type === 'text') pixText(c, p.txt, Math.round(p.x), Math.round(p.y), p.color);
      }
      if (this.built.dark) c.drawImage(this.built.dark, 0, 0);
      if (ended) {
        const msg = 'GAME CLEAR';
        pixText(c, msg, Math.round((this.w - msg.length * 4) / 2), Math.round(this.h / 2) - 3, (this.t >> 3) & 1 ? '#ffd23f' : '#fff8e8');
      }
    }
  }

  // micro-fonte 3x5
  const GLYPH = {
    '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
    '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111',
    '+': '000010111010000', '-': '000000111000000', ' ': '000000000000000', 'H': '101101111101101', 'P': '111101111100100',
    'G': '111100101101111', 'A': '111101111101101', 'M': '101111111101101', 'E': '111100111100111', 'C': '111100100100111',
    'L': '100100100100111', 'R': '111101110101101', 'X': '101101010101101', 'V': '101101101101010',
  };
  function pixText(c, s, x, y, color) {
    c.fillStyle = K;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) c.fillStyle = color;
      for (let i = 0; i < s.length; i++) {
        const g = GLYPH[s[i]]; if (!g) continue;
        for (let k = 0; k < 15; k++) if (g[k] === '1') {
          const px = x + i * 4 + (k % 3), py = y + Math.floor(k / 3);
          if (pass) c.fillRect(px, py, 1, 1); else c.fillRect(px - 1, py - 1, 3, 3);
        }
      }
    }
  }

  window.Scene = Scene;
  window.pixText = pixText;
  window.STATION_NAMES = { read: 'Estante', write: 'Mesa de código', shell: 'Terminal', web: 'Globo', agent: 'Portal', plan: 'Quadro de missões', magic: 'Caldeirão' };
})();
