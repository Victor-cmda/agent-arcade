'use strict';
// Acompanha os subagentes de cada sessão:
//   <projeto>/<sessionId>/subagents/agent-<id>.jsonl      -> o que ele faz (lido de forma incremental)
//   <projeto>/<sessionId>/subagents/agent-<id>.meta.json  -> nome da tarefa, tipo, modelo e "finished"
const fsp = require('fs').promises;
const path = require('path');

const LOAD_MS = 10 * 60 * 1000;    // só abre sozinho arquivos mexidos há pouco; os antigos, só na tela do esquadrão
const QUIET_MS = 45 * 1000;        // sem meta.json: parado há 45 s e sem ferramenta rodando = terminou
const LOST_MS = 10 * 60 * 1000;    // sem nenhum sinal por 10 min = parou
const MAX_SQUAD = 40;

class Subagents {
  constructor(Transcript) { this.Transcript = Transcript; this.dirs = new Map(); } // pasta -> Map(arquivo -> registro)

  async refresh(dir, all) {
    let names;
    try { names = await fsp.readdir(dir); } catch { return []; }
    let recs = this.dirs.get(dir);
    if (!recs) this.dirs.set(dir, recs = new Map());
    const now = Date.now();
    let files = [];
    for (const n of names) {
      if (!n.endsWith('.jsonl')) continue;
      try { const st = await fsp.stat(path.join(dir, n)); files.push({ n, mtime: st.mtimeMs }); } catch {}
    }
    files.sort((a, b) => b.mtime - a.mtime);
    if (all) files = files.slice(0, MAX_SQUAD);
    const out = [];
    for (const { n, mtime } of files) {
      let r = recs.get(n);
      if (!r) {
        if (!all && now - mtime > LOAD_MS) continue;
        const tr = new this.Transcript(path.join(dir, n));
        tr.logMax = 400; tr.trackCost = true;
        r = { id: n.replace(/^agent-|\.jsonl$/g, ''), tr, meta: {}, metaAt: 0, file: path.join(dir, n) };
        recs.set(n, r);
      }
      r.mtime = mtime;
      await r.tr.poll();
      try {
        const mf = path.join(dir, n.replace(/\.jsonl$/, '.meta.json'));
        const ms = (await fsp.stat(mf)).mtimeMs;
        if (ms !== r.metaAt) { r.meta = JSON.parse(await fsp.readFile(mf, 'utf8')); r.metaAt = ms; }
      } catch {}
      r.state = this.stateOf(r, now);
      out.push(r);
    }
    return out;
  }

  // 'run' trabalhando · 'done' terminou · 'stop' parou sem avisar
  stateOf(r, now) {
    const s = r.tr.s, quiet = now - r.mtime;
    if (s.handback) return 'done';
    // "finished" deixa de valer se ele foi retomado e voltou a agir depois
    if (r.meta.finished && s.lastActivity <= r.metaAt + 3000) return 'done';
    if (quiet > LOST_MS) return r.metaAt ? 'stop' : 'done';
    if (!r.metaAt && quiet > QUIET_MS && !s.pendingTool) return 'done';
    return 'run';
  }

  // resumo leve dos que estão trabalhando (vai junto com o herói a cada atualização)
  async active(dir) {
    const list = (await this.refresh(dir, false)).filter(r => r.state === 'run');
    list.sort((a, b) => a.id < b.id ? -1 : 1);
    return list.slice(0, 12).map(r => {
      const s = r.tr.s, t = s.lastTool || {};
      return { id: r.id, name: nameOf(r), tool: t.name || '', detail: t.detail || '', cat: t.cat || 'magic', tools: s.tools };
    });
  }

  // tudo sobre o esquadrão de uma sessão (tela separada)
  async squad(dir) {
    const recs = await this.refresh(dir, true);
    return recs.map(r => {
      const s = r.tr.s;
      const end = r.state === 'run' ? 0 : s.lastActivity || r.mtime;
      const start = s.firstOwn || s.firstActivity || r.mtime;
      return {
        id: r.id, name: nameOf(r), type: r.meta.agentType || '', model: s.model || r.meta.model || '', effort: s.effort || '',
        state: r.state, start, end, tools: s.tools, errors: s.errors, cost: s.cost || 0, est: !!s.costEst, ctx: s.ctx,
        pendingTool: r.state === 'run' && !!s.pendingTool, lastTool: s.lastTool, lastText: s.lastText,
        task: s.task || '', result: s.handback || (r.state !== 'run' ? s.lastText : ''),
        log: s.log.slice(-150), files: r.tr.filesList(30),
      };
    }).sort((a, b) => (a.state === 'run' ? 0 : 1) - (b.state === 'run' ? 0 : 1) || (a.state === 'run' ? a.start - b.start : b.end - a.end));
  }

  drop(dir) { this.dirs.delete(dir); }
}

function nameOf(r) { return r.meta.description || r.meta.name || r.meta.agentType || 'subagente ' + r.id.slice(0, 8); }

module.exports = { Subagents };
