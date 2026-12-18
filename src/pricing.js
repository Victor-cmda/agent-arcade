'use strict';
// Preços por milhão de tokens (USD), da página oficial de preços da Anthropic (dez/2026).
// [entrada, escrita de cache 5m, escrita de cache 1h, leitura de cache, saída]
const P = {
  'fable-5-2': [8, 10, 16, 0.20, 40], 'mythos-5-2': [8, 10, 16, 0.20, 40],
  'fable-5-1': [10, 12.5, 20, 0.25, 50], 'mythos-5-1': [10, 12.5, 20, 0.25, 50],
  'fable-5': [10, 12.5, 20, 1, 50], 'mythos-5': [10, 12.5, 20, 1, 50],
  'opus-5-5': [4, 5, 8, 0.20, 20], 'opus-5': [5, 6.25, 10, 0.5, 25],
  'opus-4-8': [5, 6.25, 10, 0.5, 25], 'opus-4-7': [5, 6.25, 10, 0.5, 25], 'opus-4-6': [5, 6.25, 10, 0.5, 25], 'opus-4-5': [5, 6.25, 10, 0.5, 25],
  'opus-4-1': [15, 18.75, 30, 1.5, 75], 'opus-4': [15, 18.75, 30, 1.5, 75],
  'sonnet-5-5': [2, 2.5, 4, 0.10, 10], 'sonnet-5': [2, 2.5, 4, 0.20, 10],
  'sonnet-4-6': [3, 3.75, 6, 0.3, 15], 'sonnet-4-5': [3, 3.75, 6, 0.3, 15], 'sonnet-4': [3, 3.75, 6, 0.3, 15],
  'haiku-5-5': [0.10, 0.125, 0.20, 0.01, 0.50], 'haiku-5-5-long': [0.50, 0.625, 1, 0.05, 2.50],
  'haiku-4-5': [1, 1.25, 2, 0.1, 5],
};
const KEYS = Object.keys(P).sort((a, b) => b.length - a.length);

function priceFor(model) {
  const m = String(model || '').toLowerCase();
  for (const k of KEYS) if (m.includes(k)) return P[k];
  return P['opus-5-5']; // modelo desconhecido: usa o padrão do Claude Code
}

// custo em USD de uma resposta (objeto usage da API)
function costOf(model, u) {
  if (!u) return 0;
  const inp = u.input_tokens || 0, out = u.output_tokens || 0, cr = u.cache_read_input_tokens || 0;
  let w5 = 0, w1h = 0;
  if (u.cache_creation) { w5 = u.cache_creation.ephemeral_5m_input_tokens || 0; w1h = u.cache_creation.ephemeral_1h_input_tokens || 0; }
  else w5 = u.cache_creation_input_tokens || 0;
  let p = priceFor(model);
  if (/haiku-5-5/.test(model) && inp + cr + w5 + w1h > 100000) p = P['haiku-5-5-long'];
  let c = (inp * p[0] + w5 * p[1] + w1h * p[2] + cr * p[3] + out * p[4]) / 1e6;
  if (u.speed === 'fast') c *= 2;            // fast mode: 2x
  if (u.inference_geo === 'us') c *= 1.1;    // residência de dados nos EUA
  return c;
}

module.exports = { costOf, priceFor };
