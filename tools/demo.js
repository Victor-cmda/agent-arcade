'use strict';
// Equipe de demonstração: cria uma pasta de usuário falsa com sessões e subagentes fictícios que "trabalham" ao vivo.
// Serve para prints, GIFs e testes sem gastar tokens nem expor sessões reais.
// Uso: node tools/demo.js <pasta>   e, em outro terminal, abra o app com USERPROFILE=<pasta>
const fs = require('fs');
const path = require('path');

const T = {
  Read: f => ({ file_path: f }), Edit: f => ({ file_path: f, old_string: 'a\nb', new_string: 'a\nb\nc\nd' }), Write: f => ({ file_path: f, content: 'x\n'.repeat(40) }),
  Bash: c => ({ command: c, description: c }), Grep: p => ({ pattern: p }), WebSearch: q => ({ query: q }), TodoWrite: q => ({ title: q }), mcp__figma__get_design: q => ({ title: q }), Agent: q => ({ description: q, prompt: q }),
};
const HEROES = [
  { name: 'Loja virtual', dir: 'loja-virtual', model: 'claude-opus-5-6', effort: 'xhigh', app: true, ask: 'Refaça o checkout e cubra com testes', plan: [['TodoWrite', 'Plano do novo checkout'], ['Read', 'checkout.ts'], ['Edit', 'checkout.ts'], ['Bash', 'npm test'], ['Agent', 'Revisar segurança'], ['Edit', 'carrinho.ts']],
    subs: [
      { name: 'Revisar segurança', model: 'claude-sonnet-5-6', effort: 'high', plan: [['Grep', 'token|senha'], ['Read', 'auth.ts'], ['Read', 'sessao.ts'], ['Bash', 'npm audit']] },
      { name: 'Escrever testes', model: 'claude-haiku-5-5', plan: [['Read', 'checkout.ts'], ['Write', 'checkout.test.ts'], ['Bash', 'npm test checkout'], ['Edit', 'checkout.test.ts']] },
      { name: 'Pesquisar gateways', model: 'claude-haiku-5-5', plan: [['WebSearch', 'comparar gateways de pagamento'], ['WebSearch', 'taxas pix'], ['Write', 'gateways.md']] },
      { name: 'Otimizar imagens', model: 'claude-haiku-5-5', plan: [['Bash', 'npm run images'], ['Grep', '<img'], ['Edit', 'Galeria.tsx']] },
      { name: 'Conferir o design', model: 'claude-sonnet-5-5', plan: [['mcp__figma__get_design', 'Tela de pagamento'], ['Read', 'Pagamento.tsx'], ['Edit', 'Pagamento.css']] },
      { name: 'Mapear rotas', model: 'claude-haiku-5-5', done: 'Encontrei 14 rotas. As 3 de pagamento não validam o CEP antes de calcular o frete.', plan: [['Grep', 'router\\.'], ['Read', 'rotas.ts'], ['Read', 'frete.ts']] },
    ] },
  { name: 'API de pedidos', dir: 'api-pedidos', model: 'claude-sonnet-5-6', effort: 'medium', ask: 'Migre para o banco novo', plan: [['Read', 'schema.sql'], ['Write', 'migracao_042.sql'], ['Bash', 'npm run migrate'], ['Read', 'pedidos.ts'], ['Edit', 'pedidos.ts']], subs: [] },
  { name: 'Jogo de naves', dir: 'jogo-naves', model: 'claude-fable-5-2', effort: 'max', ask: 'Adicione um chefão na fase 3', plan: [['WebSearch', 'padrões de ataque de chefões'], ['Edit', 'chefao.js'], ['Bash', 'npm run build'], ['mcp__figma__get_design', 'Sprite do chefão'], ['Write', 'fase3.json']], subs: [] },
  { name: 'Site da padaria', dir: 'site-padaria', model: 'claude-haiku-5-5', effort: 'low', idle: true, ask: 'Atualize o cardápio', plan: [['Read', 'cardapio.json'], ['Edit', 'cardapio.json']], subs: [] },
];

function start(home) {
  const root = path.join(home, '.claude'), sdir = path.join(root, 'sessions');
  fs.mkdirSync(sdir, { recursive: true });
  let seq = 0; const now = Date.now(), timers = [];
  const uid = p => p + String(++seq).padStart(6, '0');
  const write = (f, o) => fs.appendFileSync(f, JSON.stringify(o) + '\n');
  const actor = (file, a, cwd, t0) => {
    let i = 0, open = null;
    write(file, { type: 'user', timestamp: new Date(t0).toISOString(), cwd, message: { role: 'user', content: a.ask || a.name } });
    return {
      step(ts) {
        if (open) { write(file, { type: 'user', timestamp: new Date(ts).toISOString(), cwd, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: open, content: 'ok\n12 itens verificados' }] } }); open = null; if (Math.random() < .35) return; }
        const [n, arg] = a.plan[i++ % a.plan.length]; open = uid('toolu_');
        const inp = T[n](/^(Read|Edit|Write)$/.test(n) ? path.join(cwd, 'src', arg) : arg);
        write(file, { type: 'assistant', timestamp: new Date(ts).toISOString(), cwd, effort: a.effort || 'medium', message: { id: uid('msg_'), model: a.model, role: 'assistant', content: [{ type: 'tool_use', id: open, name: n, input: inp }], usage: { input_tokens: 900, output_tokens: 700, cache_read_input_tokens: 42000 + i * 900, cache_creation_input_tokens: 2500 } } });
      },
      say(ts, text) { open = null; write(file, { type: 'assistant', timestamp: new Date(ts).toISOString(), cwd, effort: a.effort || 'medium', message: { id: uid('msg_'), model: a.model, role: 'assistant', content: [{ type: 'text', text }], usage: { input_tokens: 10, output_tokens: 90, cache_read_input_tokens: 40000, cache_creation_input_tokens: 0 } } }); },
      handback(ts, text) { write(file, { type: 'assistant', timestamp: new Date(ts).toISOString(), cwd, effort: a.effort || 'medium', message: { id: uid('msg_'), model: a.model, role: 'assistant', content: [{ type: 'tool_use', id: uid('toolu_'), name: 'SubagentHandback', input: { message: text } }], usage: {} } }); },
    };
  };
  const loop = (fn, ms) => { const go = () => { fn(); timers.push(setTimeout(go, ms * (.7 + Math.random() * .6))); }; timers.push(setTimeout(go, ms * Math.random())); };
  HEROES.forEach((h, n) => {
    const cwd = 'C:\\projetos\\' + h.dir, sid = `demo000${n}-0000-4000-8000-000000000000`;
    const pdir = path.join(root, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-')); fs.mkdirSync(pdir, { recursive: true });
    const begin = now - (25 + n * 17) * 60000;
    fs.writeFileSync(path.join(sdir, `${n + 1}.json`), JSON.stringify({ pid: process.pid, sessionId: sid, cwd, name: h.name, status: h.idle ? 'idle' : 'busy', statusUpdatedAt: now - 240000, startedAt: begin, entrypoint: h.app ? 'claude-desktop' : 'cli' }));
    const a = actor(path.join(pdir, sid + '.jsonl'), h, cwd, begin);
    for (let k = 0; k < 60; k++) a.step(begin + k * 20000);
    if (h.idle) a.say(now - 240000, 'Cardápio atualizado com os 6 itens novos.');
    else loop(() => a.step(Date.now()), 4200);
    if (h.subs.length) fs.mkdirSync(path.join(pdir, sid, 'subagents'), { recursive: true });
    h.subs.forEach((s, j) => {
      const base = path.join(pdir, sid, 'subagents', `agent-demo${n}${j}`), t0 = now - (50 + j * 21) * 1000;
      fs.writeFileSync(base + '.meta.json', JSON.stringify({ agentType: 'general-purpose', description: s.name, model: s.model }));
      const b = actor(base + '.jsonl', s, cwd, t0);
      for (let k = 0; k < 9; k++) b.step(t0 + k * 4000);
      if (s.done) b.handback(now - 9000, s.done); else loop(() => b.step(Date.now()), 2600);
    });
  });
  // limites fictícios do plano
  const iso = h => new Date(now + h * 3600000).toISOString();
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ cachedUsageUtilization: { fetchedAtMs: now, utilization: {
    five_hour: { utilization: 38, resets_at: iso(2.6) }, seven_day: { utilization: 46, resets_at: iso(80) }, meter: { warning: 75, critical: 90 },
    seven_day_breakdown: { rows: [{ key: 'claude_code', display_name: 'Claude Code', percent_of_limit: 39, percent: 85 }, { key: 'chat', display_name: 'Chat', percent_of_limit: 7, percent: 15 }] } } } }));
  return () => timers.forEach(clearTimeout);
}

module.exports = { start };
if (require.main === module) { start(path.resolve(process.argv[2])); console.log('Demonstração rodando. Ctrl+C para parar.'); setInterval(() => {}, 1e6); }
