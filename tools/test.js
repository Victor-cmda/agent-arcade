'use strict';
// Teste rápido: sintaxe de todos os arquivos + leitura da equipe de demonstração.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
for (const d of ['.', 'src', 'renderer', 'tools']) for (const f of fs.readdirSync(path.join(root, d))) if (f.endsWith('.js')) execFileSync(process.execPath, ['--check', path.join(root, d, f)]);
// preços: um modelo novo não pode herdar o preço de um antigo sem avisar
const { priceFor, isKnown, costOf } = require('../src/pricing');
assert.deepStrictEqual(priceFor('claude-opus-5-6'), [4, 5, 8, 0.20, 20]);
assert.deepStrictEqual(priceFor('claude-sonnet-5-6'), [2, 2.5, 4, 0.10, 10]);
assert.strictEqual(priceFor('claude-opus-5')[0], 5);
assert.strictEqual(priceFor('claude-opus-4-20250514')[0], 15);
assert.strictEqual(priceFor('claude-opus-4-5-20251101')[0], 5);
assert.strictEqual(priceFor('us.anthropic.claude-opus-4-1-20250805-v1:0')[0], 15);
for (const m of ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5', 'claude-fable-5-2', 'claude-haiku-4-5-20251001']) assert.ok(isKnown(m), m);
for (const m of ['claude-opus-5-7', 'claude-opus-6', 'claude-sonnet-5-10', 'outro-modelo', '']) assert.ok(!isKnown(m), m);
assert.deepStrictEqual(priceFor('claude-sonnet-9'), priceFor('claude-sonnet-5-6'));
assert.ok(Math.abs(costOf('claude-opus-5-6', { input_tokens: 2, output_tokens: 2000, cache_read_input_tokens: 300000 }) - 0.100008) < 1e-9);
const { model, effort } = require('../renderer/sprites');
assert.strictEqual(model('claude-opus-5-6').name, 'Opus 5.6'); assert.strictEqual(model('claude-opus-4-20250514').name, 'Opus 4'); assert.strictEqual(model('outro'), null);
assert.strictEqual(effort('max').n, 5); assert.strictEqual(effort('toString'), null);
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-'));
const stop = require('./demo').start(home);
const { Monitor } = require('../src/monitor');
(async () => {
  const m = new Monitor(home); await m.scan();
  const list = m.snapshot(); assert.strictEqual(list.length, 4, 'quatro heróis');
  const loja = list.find(a => a.name === 'Loja virtual');
  assert.strictEqual(loja.effort, 'xhigh', 'nível de esforço');
  assert.strictEqual(loja.minions.length, 5, 'cinco subagentes em ação');
  const sq = await m.squad(loja.id); assert.strictEqual(sq.length, 6, 'seis no esquadrão');
  const fim = sq.find(s => s.state === 'done');
  assert.strictEqual(fim.name, 'Mapear rotas'); assert.match(fim.result, /14 rotas/); assert.ok(fim.cost > 0); assert.strictEqual(fim.est, false);
  assert.ok(!fim.log.some(e => e.name === 'SubagentHandback'), 'a entrega não conta como ação');
  stop(); fs.rmSync(home, { recursive: true, force: true }); console.log('tudo certo'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
