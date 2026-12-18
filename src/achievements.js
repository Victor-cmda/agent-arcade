'use strict';
// Conquistas (medalhas). Ficam salvas em state.json; cada uma desbloqueia uma vez só.
const { EventEmitter } = require('events');

const LIST = [
  { id: 'first', icon: '🥚', name: 'Primeiro passo', desc: 'Acompanhe a sua primeira sessão' },
  { id: 'squad', icon: '👥', name: 'Esquadrão', desc: '3 agentes trabalhando ao mesmo tempo' },
  { id: 'army', icon: '⚔', name: 'Exército', desc: '6 agentes trabalhando ao mesmo tempo' },
  { id: 'clean100', icon: '✨', name: 'Mão limpa', desc: '100 ações seguidas sem erro numa sessão' },
  { id: 'clean500', icon: '💎', name: 'Perfeccionista', desc: '500 ações seguidas sem erro numa sessão' },
  { id: 'edits100', icon: '🔨', name: 'Mão na massa', desc: '100 arquivos editados no total' },
  { id: 'arch', icon: '🏛', name: 'Arquiteto', desc: '30 arquivos editados numa única sessão' },
  { id: 'act1k', icon: '🗡', name: 'Mil golpes', desc: '1.000 ações no total' },
  { id: 'act10k', icon: '🐉', name: 'Lendário', desc: '10.000 ações no total' },
  { id: 'summoner', icon: '🌀', name: 'Invocador', desc: '5 subagentes ativos numa sessão' },
  { id: 'marathon', icon: '🏃', name: 'Maratona', desc: 'Um agente trabalhando 30 min sem parar' },
  { id: 'owl', icon: '🦉', name: 'Coruja', desc: 'Agente trabalhando entre meia-noite e 5h' },
  { id: 'bigctx', icon: '🧠', name: 'Cérebro gigante', desc: 'Sessão com 500 mil tokens de contexto' },
  { id: 'phoenix', icon: '🔥', name: 'Fênix', desc: 'Terminar um turno depois de 3+ erros seguidos' },
  { id: 'rich', icon: '💰', name: 'Magnata', desc: 'US$ 100 equivalentes em API num só dia' },
  { id: 'edge', icon: '📊', name: 'No limite', desc: 'Chegar a 90% de um limite do plano' },
  { id: 'saver', icon: '🌱', name: 'Econômico', desc: 'Semana encerrada abaixo de 50% do limite' },
];

class Achievements extends EventEmitter {
  constructor(store, save) {
    super();
    this.store = store; this.save = save;
    this.prev = new Map();
  }
  get got() { return this.store.medals || (this.store.medals = {}); }
  get st() { return this.store.mstats || (this.store.mstats = { sess: {}, totalTools: 0, totalEdited: 0 }); }

  unlock(id, extra) {
    if (this.got[id]) return;
    const m = LIST.find(x => x.id === id); if (!m) return;
    this.got[id] = Date.now();
    this.save();
    this.emit('medal', Object.assign({}, m, { ts: this.got[id], extra: extra || '' }));
  }

  list() { return LIST.map(m => Object.assign({}, m, { ts: this.got[m.id] || 0 })); }

  check(agents) {
    const st = this.st, now = Date.now();
    const live = agents.filter(a => !a.ended);
    if (agents.length) this.unlock('first');
    const busy = live.filter(a => a.status === 'busy');
    if (busy.length >= 3) this.unlock('squad');
    if (busy.length >= 6) this.unlock('army');
    const h = new Date().getHours();
    if (busy.length && h < 5) this.unlock('owl', busy[0].name);
    for (const a of agents) {
      let s = st.sess[a.id];
      if (!s) {
        // sessão nova para nós: conta o que já foi feito como base, sem medalhas retroativas por sequência
        s = st.sess[a.id] = { tools: a.tools || 0, errors: a.errors || 0, edited: a.edited || 0, clean: 0, seen: now };
        st.totalTools += a.tools || 0; st.totalEdited += a.edited || 0;
      }
      const dt = Math.max(0, (a.tools || 0) - s.tools), de = Math.max(0, (a.errors || 0) - s.errors), ded = Math.max(0, (a.edited || 0) - s.edited);
      st.totalTools += dt; st.totalEdited += ded;
      if (de) s.clean = 0; else s.clean += dt;
      s.tools = a.tools || 0; s.errors = a.errors || 0; s.edited = a.edited || 0; s.seen = now;
      if (s.clean >= 100) this.unlock('clean100', a.name);
      if (s.clean >= 500) this.unlock('clean500', a.name);
      if ((a.edited || 0) >= 30) this.unlock('arch', a.name);
      if ((a.minions || []).length >= 5) this.unlock('summoner', a.name);
      if ((a.ctx || 0) >= 500000) this.unlock('bigctx', a.name);
      if (a.status === 'busy' && !a.ended && a.statusSince && now - a.statusSince >= 30 * 60000) this.unlock('marathon', a.name);
      // fênix: estava com alerta de erros e terminou o turno
      const p = this.prev.get(a.id);
      if (p && p.errAlert && p.status === 'busy' && a.status === 'idle') this.unlock('phoenix', a.name);
      this.prev.set(a.id, { status: a.status, errAlert: (a.alert && a.alert.kind === 'errors') || (p && p.status === a.status && p.errAlert) });
    }
    if (st.totalEdited >= 100) this.unlock('edits100');
    if (st.totalTools >= 1000) this.unlock('act1k');
    if (st.totalTools >= 10000) this.unlock('act10k');
    // esquece sessões antigas (30 dias)
    for (const k in st.sess) if (now - st.sess[k].seen > 30 * 86400000) delete st.sess[k];
    this.save();
  }

  checkUsage(u) {
    if (!u) return;
    if (u.today && u.today.c >= 100) this.unlock('rich');
    if ((u.five && u.five.pct >= 90) || (u.seven && u.seven.pct >= 90)) this.unlock('edge');
    // semana anterior fechou abaixo de 50%: guarda o pico da semana corrente e avalia na virada
    const st = this.st;
    if (u.seven && u.seven.pct != null) {
      if (st.weekEnd && st.weekEnd !== u.seven.end && st.weekEnd < Date.now() && st.weekPeak != null && st.weekPeak < 50) this.unlock('saver');
      if (st.weekEnd !== u.seven.end) { st.weekEnd = u.seven.end; st.weekPeak = 0; }
      st.weekPeak = Math.max(st.weekPeak || 0, u.seven.pct);
    }
  }
}

module.exports = { Achievements, MEDALS: LIST };
