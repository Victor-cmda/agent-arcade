'use strict';
// Teste rápido: sintaxe de todos os arquivos + leitura da equipe de demonstração.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '..');
for (const d of ['.', 'src', 'renderer', 'tools']) for (const f of fs.readdirSync(path.join(root, d))) if (f.endsWith('.js')) execFileSync(process.execPath, ['--check', path.join(root, d, f)]);
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'arcade-'));
const stop = require('./demo').start(home);
const { Monitor } = require('../src/monitor');
(async () => {
  const m = new Monitor(home); await m.scan();
  const list = m.snapshot(); assert.strictEqual(list.length, 4, 'quatro heróis');
  const loja = list.find(a => a.name === 'Loja virtual');
  assert.strictEqual(loja.minions.length, 5, 'cinco subagentes em ação');
  const sq = await m.squad(loja.id); assert.strictEqual(sq.length, 6, 'seis no esquadrão');
  const fim = sq.find(s => s.state === 'done');
  assert.strictEqual(fim.name, 'Mapear rotas'); assert.match(fim.result, /14 rotas/); assert.ok(fim.cost > 0);
  assert.ok(!fim.log.some(e => e.name === 'SubagentHandback'), 'a entrega não conta como ação');
  stop(); fs.rmSync(home, { recursive: true, force: true }); console.log('tudo certo'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
