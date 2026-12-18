'use strict';
// Detecta situações que merecem aviso:
//   done    - o agente terminou o turno (trabalhando -> ocioso)
//   waiting - status diferente de trabalhando/ocioso (ex.: esperando sua resposta/aprovação)
//   stuck   - trabalhando, mas sem nenhuma atividade no histórico há N minutos
//   errors  - 3+ ferramentas seguidas falharam
//   crash   - a sessão fechou enquanto ainda trabalhava
const { EventEmitter } = require('events');

const QUIET_STATUSES = new Set(['busy', 'idle', 'shell']);

function mins(ms) { const m = Math.round(ms / 60000); return m < 1 ? 'menos de 1 min' : m === 1 ? '1 min' : m + ' min'; }
function clip(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

// caminhos que costumam guardar segredos
const SENSITIVE = /(^|[\\/\s"'])(\.env(\.[\w-]+)?|id_rsa|id_ed25519|[\w-]*\.pem|[\w-]*\.pfx|[\w-]*\.p12|[\w-]*\.key|credentials(\.json)?|secrets?\.(json|ya?ml|toml)|\.npmrc|\.pypirc|\.netrc|\.aws[\\/]|\.ssh[\\/]|\.git-credentials)(?=$|[\s"']|(?<=[\\/]))/i;

// ferramentas que nunca pedem aprovação
const NO_ASK = /^(read|glob|grep|ls|todowrite|toolsearch|update_plan|exitplanmode|enterplanmode|askuserquestion|agent|task|sendmessage|bashoutput|notebookread|skill)$/i;
function needsApproval(a) {
  const n = a.lastTool.name, cat = a.lastTool.cat, mode = a.permMode || 'default';
  // auto: o classificador aprova sozinho; pedidos são raros e comandos longos dariam alarme falso
  if (mode === 'bypassPermissions' || mode === 'dontAsk' || mode === 'auto') return false;
  if (NO_ASK.test(n) || cat === 'read' || cat === 'plan' || cat === 'agent') return false;
  if (mode === 'acceptEdits' && cat === 'write') return false;
  return true;
}

class Alerts extends EventEmitter {
  constructor(getSettings) {
    super();
    this.settings = getSettings;
    this.st = new Map(); // id -> estado
  }

  // devolve true se alguma marcação de alerta (agent.alert) mudou
  check(agents, now = Date.now()) {
    const cfg = this.settings();
    const stuckMs = Math.max(1, Number(cfg.stuckMinutes) || 5) * 60000;
    let changed = false;
    const seen = new Set();
    for (const a of agents) {
      seen.add(a.id);
      let s = this.st.get(a.id);
      if (!s) {
        s = { status: a.status, turnStart: a.status === 'busy' ? (a.statusSince || now) : 0, tools0: a.tools, edited0: a.edited,
          act: a.lastActivity, actAt: now, stuckSent: false, waitSent: a.status, errKey: null, alert: null, ended: a.ended };
        this.st.set(a.id, s);
      }
      // --- transições de status
      if (a.ended && !s.ended) {
        s.ended = true;
        if (s.status === 'busy') this.fire(cfg.notifyCrash, 'crash', a, `💥 ${a.name} fechou no meio do trabalho`, a.lastTool ? `Última ação: ${a.lastTool.name} ${a.lastTool.detail}` : 'A sessão encerrou enquanto trabalhava.');
      }
      if (!a.ended && a.status !== s.status) {
        if (a.status === 'busy') { s.turnStart = now; s.tools0 = a.tools; s.edited0 = a.edited; s.stuckSent = false; }
        if (s.status === 'busy' && a.status === 'idle') {
          const n = Math.max(0, a.tools - (s.tools0 || 0)), ed = Math.max(0, (a.edited || 0) - (s.edited0 || 0));
          const dur = s.turnStart ? mins(now - s.turnStart) : '';
          const stats = [n ? `${n} ações` : '', ed ? `${ed} arquivo(s) editado(s)` : '', dur].filter(Boolean).join(' · ');
          this.fire(cfg.notifyDone, 'done', a, `✔ ${a.name} terminou`, (stats ? stats + '\n' : '') + clip(a.lastText || 'Turno concluído.', 200));
        }
        if (!QUIET_STATUSES.has(a.status) && s.waitSent !== a.status) {
          s.waitSent = a.status;
          this.fire(cfg.notifyWaiting, 'waiting', a, `✋ ${a.name} precisa de você`, `Status: ${a.status}` + (a.lastTool ? ` · ${a.lastTool.name} ${a.lastTool.detail}` : ''));
        }
        if (QUIET_STATUSES.has(a.status)) s.waitSent = null;
        s.status = a.status;
      }
      // --- atividade
      if (a.lastActivity !== s.act) { s.act = a.lastActivity; s.actAt = now; s.stuckSent = false; }
      let alert = null;
      // --- provavelmente esperando aprovação: ferramenta que pede permissão, parada, sem atividade desde então
      if (!a.ended && a.status === 'busy' && a.pendingTool && a.lastTool && needsApproval(a) && (a.lastActivity || 0) <= a.lastTool.ts + 1500) {
        const waitMs = now - a.lastTool.ts;
        if (waitMs >= (Number(cfg.permissionSeconds) || 20) * 1000) {
          const txt = `Provavelmente esperando sua aprovação para ${a.lastTool.name}: ${clip(a.lastTool.detail, 70)} (há ${waitMs < 60000 ? Math.round(waitMs / 1000) + ' s' : mins(waitMs)})`;
          alert = { kind: 'permission', text: txt, since: a.lastTool.ts };
          if (s.permSent !== a.lastTool.ts) { s.permSent = a.lastTool.ts; this.fire(cfg.notifyWaiting, 'permission', a, `✋ ${a.name} quer sua aprovação?`, txt); }
        }
      }
      if (!alert && !a.ended && a.status === 'busy') {
        const quietFor = now - Math.max(s.actAt, s.turnStart || 0);
        if (quietFor >= stuckMs) {
          const what = a.pendingTool && a.lastTool
            ? `Parado em ${a.lastTool.name}: ${clip(a.lastTool.detail, 80)} há ${mins(quietFor)}. Pode estar esperando aprovação ou rodando algo demorado.`
            : `Sem nenhuma atividade há ${mins(quietFor)}.`;
          alert = { kind: 'stuck', text: what, since: now - quietFor };
          if (!s.stuckSent) { s.stuckSent = true; this.fire(cfg.notifyStuck, 'stuck', a, `⚠ ${a.name} parece travado`, what); }
        }
      }
      if (!a.ended && !QUIET_STATUSES.has(a.status)) alert = { kind: 'waiting', text: `Esperando você (${a.status})`, since: a.statusSince };
      // --- arquivo sensível (.env, chaves, credenciais): avisa uma vez por arquivo e ação
      if (cfg.notifySensitive !== false) {
        s.sens = s.sens || new Set();
        for (const e of a.log || []) {
          if (e.k !== 'tool' || !e.ts || e.ts < (s.sensFrom || (s.sensFrom = now - 60000))) continue;
          const target = e.file || e.cmd || e.detail || '';
          const hit = SENSITIVE.exec(target);
          if (!hit) continue;
          const key = e.ts + '|' + target;
          if (s.sens.has(key)) continue;
          s.sens.add(key);
          const verb = e.cat === 'write' ? 'alterou' : e.cat === 'read' ? 'leu' : 'mexeu em';
          this.fire(true, 'sensitive', a, `🔐 ${a.name} ${verb} um arquivo sensível`, `${e.name}: ${clip(target, 140)}`);
        }
      }
      // --- erros seguidos
      const log = (a.log || []).filter(e => e.k === 'tool' && e.st !== 'run');
      let streak = 0; for (let i = log.length - 1; i >= 0 && log[i].st === 'err'; i--) streak++;
      if (streak >= 3) {
        const key = log[log.length - streak].ts;
        if (!alert) alert = { kind: 'errors', text: `${streak} falhas seguidas`, since: key };
        if (s.errKey !== key) {
          s.errKey = key;
          const last = log[log.length - 1];
          this.fire(cfg.notifyErrors, 'errors', a, `☠ ${a.name}: ${streak} erros seguidos`, `${last.name} ${last.file || last.detail || ''}\n${clip(last.res, 160)}`);
        }
      }
      const prevKey = s.alert ? s.alert.kind + s.alert.text : '';
      const newKey = alert ? alert.kind + alert.text : '';
      if (prevKey !== newKey) changed = true;
      s.alert = alert;
      a.alert = alert;
    }
    for (const id of this.st.keys()) if (!seen.has(id)) this.st.delete(id);
    return changed;
  }

  // avisos de limite do plano (75% e 90% por janela)
  checkUsage(u) {
    if (!u) return;
    const cfg = this.settings();
    const m = (u.official && u.official.meter) || { warning: 75, critical: 90 };
    const sent = this.limSent || (this.limSent = {});
    for (const [key, label] of [['five', 'de 5 horas'], ['seven', 'semanal']]) {
      const w = u[key]; if (!w || w.pct == null) continue;
      const lvl = w.pct >= m.critical ? m.critical : w.pct >= m.warning ? m.warning : 0;
      const k = key + Math.round(w.end / 60000);
      if (lvl && (sent[k] || 0) < lvl) {
        sent[k] = lvl;
        const when = new Date(w.end).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
        this.emit('alert', { kind: 'limit', id: null, name: 'Limite ' + label, title: `📊 Limite ${label} em ${Math.round(w.pct)}%`, body: `Renova ${when}.${w.official ? '' : ' (estimativa)'}`, ts: Date.now(), notify: cfg.notifyLimit !== false });
      }
    }
  }

  fire(enabled, kind, a, title, body) {
    this.emit('alert', { kind, id: a.id, name: a.name, project: a.project, title, body, ts: Date.now(), notify: enabled !== false });
  }
}

module.exports = { Alerts };
