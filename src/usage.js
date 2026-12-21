'use strict';
// Limites do plano (5 horas e semanal) + custo por sessão.
// Dado oficial: cache que o próprio Claude Code grava em ~/.claude.json (cachedUsageUtilization).
// Entre uma atualização e outra do cache, estima pelo consumo local de tokens, calibrado
// pelo último dado oficial (% do limite por dólar-equivalente gasto localmente).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { Worker } = require('worker_threads');
const { EventEmitter } = require('events');

const H5 = 5 * 3600 * 1000, D7 = 7 * 86400 * 1000;

class Usage extends EventEmitter {
  constructor(store, save, home = os.homedir()) {
    super();
    this.store = store; this.save = save;
    this.cfgFile = path.join(home, '.claude.json');
    this.projectsDir = path.join(home, '.claude', 'projects');
    this.cacheMtime = 0; this.official = null;
    this.firstAfterAsk = {}; this.firstAfter = {};
    this.state = null; this.reqId = 0;
  }

  start() {
    this.worker = new Worker(path.join(__dirname, 'usage-worker.js'));
    this.worker.postMessage({ type: 'init', projectsDir: this.projectsDir });
    this.worker.on('message', m => { if (m.type === 'result') this.onResult(m.data); else if (m.type === 'error') this.emit('error', m.error); });
    this.worker.on('error', e => this.emit('error', String(e)));
    this.tick();
    this.timer = setInterval(() => this.tick(), 30000);
  }
  stop() { clearInterval(this.timer); this.worker && this.worker.terminate(); }

  readOfficial() {
    try {
      const st = fs.statSync(this.cfgFile);
      if (st.mtimeMs === this.cacheMtime) return;
      this.cacheMtime = st.mtimeMs;
      const j = JSON.parse(fs.readFileSync(this.cfgFile, 'utf8'));
      const c = j.cachedUsageUtilization;
      if (!c || !c.utilization) return;
      const u = c.utilization;
      const num = x => (x == null ? null : Number(x));
      const lim = k => u[k] ? { pct: num(u[k].utilization_precise != null ? u[k].utilization_precise : u[k].utilization), resetsAt: Date.parse(u[k].resets_at) || 0 } : null;
      const rows = (u.seven_day_breakdown && u.seven_day_breakdown.rows) || [];
      this.official = {
        fetchedAt: c.fetchedAtMs || st.mtimeMs,
        five: lim('five_hour'), seven: lim('seven_day'),
        breakdown: rows.map(r => ({ key: r.key, name: r.display_name, pct: r.percent_of_limit, share: r.percent })),
        scoped: (u.limits || []).filter(l => l.kind === 'weekly_scoped').map(l => ({ name: l.scope && l.scope.model && l.scope.model.display_name, pct: l.percent_precise != null ? l.percent_precise : l.percent, resetsAt: Date.parse(l.resets_at) || 0 })),
        meter: u.meter || { warning: 75, critical: 90 },
      };
    } catch { /* arquivo em uso ou sem cache: mantém o último */ }
  }

  windows(now) {
    const o = this.official || {};
    const w = {};
    // janela de 5h
    if (o.five && o.five.resetsAt) {
      const R = o.five.resetsAt;
      if (now < R) w.five = { start: R - H5, end: R, official: true };
      else {
        // a janela oficial acabou: a próxima começa na primeira atividade depois do reset (e rola de 5 em 5 h)
        this.roll5From = R;
        const s = this.roll5 && this.roll5 + H5 > now ? this.roll5 : 0;
        w.five = s ? { start: s, end: s + H5, official: false } : { start: now, end: now + H5, official: false, empty: true };
      }
      w.cal5 = [R - H5, Math.min(o.fetchedAt, R)];
    }
    // janela semanal (renova sempre no mesmo dia/hora)
    if (o.seven && o.seven.resetsAt) {
      let R = o.seven.resetsAt;
      const official = now < R;
      while (R <= now) R += D7;
      w.seven = { start: R - D7, end: R, official };
      w.cal7 = [o.seven.resetsAt - D7, Math.min(o.fetchedAt, o.seven.resetsAt)];
    }
    return w;
  }

  tick() {
    this.readOfficial();
    const now = Date.now();
    const w = this.windows(now);
    const ranges = {};
    if (w.five) ranges.w5 = [w.five.start, Math.min(now + 1, w.five.end)];
    if (w.seven) ranges.w7 = [w.seven.start, Math.min(now + 1, w.seven.end)];
    if (w.cal5) ranges.cal5 = w.cal5;
    if (w.cal7) ranges.cal7 = w.cal7;
    const f = this.official && this.official.fetchedAt;
    if (f) ranges.since = [f, now + 1];
    this.pendingWin = w;
    this.worker.postMessage({ type: 'scan', id: ++this.reqId, ranges, roll5From: this.roll5From || 0 });
  }

  onResult(d) {
    // se a janela de 5h mudou de início, recalcula já com a janela certa
    if (d.roll5 !== (this.roll5 || 0)) { this.roll5 = d.roll5; if (this.roll5From) return this.tick(); }
    const o = this.official, w = this.pendingWin || {}, T = d.totals;
    const cal = this.store.usageCal || (this.store.usageCal = {});
    let est5 = null, est7 = null, k5 = cal.k5 || null, k7 = cal.k7 || null;
    if (o && o.five && T.cal5 && T.cal5.c > 0.5) k5 = cal.k5 = o.five.pct / T.cal5.c;
    // semanal: usa a parte do Claude Code no limite (o resto é chat/cowork, que não fica no PC)
    const code = o && o.breakdown.find(b => b.key === 'claude_code');
    if (o && o.seven && T.cal7 && T.cal7.c > 1) k7 = cal.k7 = (code ? code.pct : o.seven.pct) / T.cal7.c;
    this.save();
    if (o && o.five && w.five) {
      if (w.five.official) est5 = o.five.pct + (k5 && T.since ? k5 * Math.min(T.since.c, T.w5 ? T.w5.c : 0) : 0);
      else est5 = k5 && T.w5 ? k5 * T.w5.c : null;
    }
    if (o && o.seven && w.seven) {
      if (w.seven.official) est7 = o.seven.pct + (k7 && T.since ? k7 * T.since.c : 0);
      else est7 = k7 && T.w7 ? k7 * T.w7.c : null;
    }
    const sessions = d.sessions.map(s => ({
      sid: s.sid, title: s.title, cwd: s.cwd, model: s.model, file: s.file, last: s.last, first: s.first,
      cost: s.cost, est: s.est, tokens: s.tokens, today: s.win.today || { c: 0, t: 0 },
      c5: s.win.w5 ? s.win.w5.c : 0, c7: s.win.w7 ? s.win.w7.c : 0,
      p5: k5 && s.win.w5 ? k5 * s.win.w5.c : null, p7: k7 && s.win.w7 ? k7 * s.win.w7.c : null,
    }));
    const clamp = v => v == null ? null : Math.max(0, Math.min(100, v));
    this.state = {
      at: d.at,
      official: o ? { fetchedAt: o.fetchedAt, five: o.five, seven: o.seven, breakdown: o.breakdown, scoped: o.scoped, meter: o.meter } : null,
      five: w.five ? { pct: clamp(est5), start: w.five.start, end: w.five.end, official: w.five.official, empty: !!w.five.empty, cost: T.w5 ? T.w5.c : 0 } : null,
      seven: w.seven ? { pct: clamp(est7), start: w.seven.start, end: w.seven.end, official: w.seven.official, cost: T.w7 ? T.w7.c : 0 } : null,
      calibrated: !!(k5 || k7),
      today: T.today, days: d.days, sessions,
    };
    this.emit('update', this.state);
  }
}

module.exports = { Usage };
