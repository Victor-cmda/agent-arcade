'use strict';
// Monitor de agentes do Claude Code (CLI e app desktop).
// Fonte de verdade "quem está vivo":  ~/.claude/sessions/<pid>.json  (status em tempo real)
// Fonte de detalhes:                  ~/.claude/projects/<cwd-codificado>/<sessionId>.jsonl (lido de forma incremental)
// Subagentes:                         ~/.claude/projects/<...>/<sessionId>/subagents/*.jsonl

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { EventEmitter } = require('events');
const { Subagents } = require('./subagents');
const { costOf, isKnown } = require('./pricing');

const BOOT_TAIL = 48 * 1024 * 1024; // na 1ª vez lê até 48 MB do fim (histórico completo na prática)
const CHUNK = 4 * 1024 * 1024;
const ENDED_KEEP_MS = 90 * 1000;   // agente encerrado continua visível por 90 s ("GAME CLEAR")
const POLL_MS = 1000;

function toolCategory(name) {
  const n = (name || '').toLowerCase();
  if (/^(read|glob|grep|ls|notebookread)$/.test(n) || /read_|get_page|find|search_files|list_/.test(n)) return 'read';
  if (/^(edit|write|multiedit|notebookedit)$/.test(n) || /edit|write|update|create|publish/.test(n)) return 'write';
  if (/^(bash|powershell|monitor|killshell|bashoutput)$/.test(n) || /terminal|shell/.test(n)) return 'shell';
  if (/web|browser|navigate|fetch|chrome|computer/.test(n)) return 'web';
  if (/^(agent|task|workflow|sendmessage)$/.test(n) || /session|agent/.test(n)) return 'agent';
  if (/plan|todo|exitplan|askuser/.test(n)) return 'plan';
  return 'magic';
}

function shortName(name) {
  if (!name) return '';
  // mcp__server__tool -> tool
  const m = /^mcp__.+?__(.+)$/.exec(name);
  return m ? m[1] : name;
}

function clip(s, n) {
  if (!s) return '';
  s = String(s).replace(/<pasted_content[^>]*>[\s\S]*?(<\/pasted_content>|$)/g, '[texto colado] ').replace(/<\/?[a-z_-]+[^>]*>/gi, '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

function toolDetail(input) {
  if (!input || typeof input !== 'object') return '';
  if (input.description) return clip(input.description, 90);
  if (input.file_path) return path.basename(String(input.file_path));
  if (input.path && input.pattern) return clip(input.pattern, 60);
  if (input.pattern) return clip(input.pattern, 60);
  if (input.command) return clip(input.command, 90);
  if (input.url) return clip(input.url, 80);
  if (input.query) return clip(input.query, 80);
  if (input.prompt) return clip(input.prompt, 90);
  if (input.intro) return clip(input.intro, 90);
  if (input.title) return clip(input.title, 80);
  return '';
}

function pidAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

async function readRange(file, start, end) {
  const len = end - start;
  if (len <= 0) return '';
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.allocUnsafe(len);
    const { bytesRead } = await fh.read(buf, 0, len, start);
    return buf.toString('utf8', 0, bytesRead);
  } finally { await fh.close(); }
}

// ---------------------------------------------------------------------------
// Leitor incremental de um transcript .jsonl
class Transcript {
  constructor(file) {
    this.file = file;
    this.offset = -1;       // -1 = ainda não inicializado
    this.partial = '';
    this.busyRead = false;
    this.s = {
      model: '', lastTool: null, lastText: '', lastPrompt: '', tools: 0, errors: 0,
      ctx: 0, outTokens: 0, lastActivity: 0, pendingTool: false, toolCounts: {}, title: '',
      log: [], chat: [],
    };
    this.files = new Map();   // arquivos tocados nesta sessão
    this.pending = new Map(); // tool_use_id -> evento (para casar com o resultado)
    this.logMax = 60;
  }

  filesList(max = 30) {
    return [...this.files.values()].sort((a, b) => b.ts - a.ts).slice(0, max);
  }

  async poll() {
    if (this.busyRead) return false;
    this.busyRead = true;
    try {
      let st;
      try { st = await fsp.stat(this.file); } catch { return false; }
      let skipFirst = false;
      if (this.offset === -1) {
        this.offset = Math.max(0, st.size - BOOT_TAIL);
        skipFirst = this.offset > 0; // primeira linha provavelmente cortada
      }
      if (st.size < this.offset) { this.offset = 0; this.partial = ''; }
      if (st.size === this.offset) return false;
      // lê em blocos de 4 MB para não criar strings gigantes
      while (this.offset < st.size) {
        const end = Math.min(st.size, this.offset + CHUNK);
        const txt = await readRange(this.file, this.offset, end);
        this.offset = end;
        const lines = (this.partial + txt).split('\n');
        this.partial = lines.pop();
        if (skipFirst) { lines.shift(); skipFirst = false; }
        for (const l of lines) this.line(l);
      }
      return true;
    } finally { this.busyRead = false; }
  }

  push(arr, item, max) { arr.push(item); if (arr.length > max) arr.splice(0, arr.length - max); }

  touchFile(fp, op, ts, add, del) {
    if (!fp) return;
    const key = String(fp).replace(/\\/g, '/').toLowerCase();
    let f = this.files.get(key);
    if (!f) { f = { path: String(fp), name: path.basename(String(fp)), op, n: 0, add: 0, del: 0, ts: 0 }; this.files.set(key, f); }
    // "edit" vence "read" como rótulo principal
    if (op !== 'read' || f.op === 'read') f.op = op;
    f.n++; f.add += add || 0; f.del += del || 0; f.ts = ts;
    if (this.files.size > 200) { const old = [...this.files.entries()].sort((a, b) => a[1].ts - b[1].ts)[0]; this.files.delete(old[0]); }
  }

  onToolUse(c, ts) {
    const s = this.s;
    const name = shortName(c.name);
    const inp = c.input || {};
    if (name === 'SubagentHandback') { // entrega do relatório de um subagente: não é uma ação
      s.handback = clip(inp.message || inp.summary || 'Relatório entregue.', 3000);
      s.pendingTool = false;
      this.push(s.log, { k: 'say', text: '📜 ' + clip(inp.message || 'Relatório entregue.', 400), ts }, this.logMax);
      return;
    }
    s.handback = '';
    const cat = toolCategory(name);
    s.tools++;
    s.toolCounts[name] = (s.toolCounts[name] || 0) + 1;
    s.lastTool = { name, detail: toolDetail(inp), cat, ts };
    s.pendingTool = true;
    const ev = { k: 'tool', name, cat, detail: toolDetail(inp), ts, st: 'run' };
    const fp = inp.file_path || inp.notebook_path;
    const lines = t => (t ? String(t).split('\n').length : 0);
    if (fp) {
      ev.file = path.basename(String(fp));
      if (/^(edit|multiedit)$/i.test(name)) {
        const edits = Array.isArray(inp.edits) ? inp.edits : [inp];
        let add = 0, del = 0;
        for (const e of edits) { add += lines(e.new_string); del += lines(e.old_string); }
        ev.add = add; ev.del = del;
        this.touchFile(fp, 'edit', ts, add, del);
      } else if (/^write$/i.test(name)) {
        ev.add = lines(inp.content);
        this.touchFile(fp, 'write', ts, ev.add, 0);
      } else if (/^notebookedit$/i.test(name)) {
        this.touchFile(fp, 'edit', ts, lines(inp.new_source), 0);
      } else this.touchFile(fp, 'read', ts, 0, 0);
    }
    if (inp.command) ev.cmd = clip(inp.command, 300);
    if (c.id) { this.pending.set(c.id, ev); if (this.pending.size > 200) this.pending.delete(this.pending.keys().next().value); }
    this.push(s.log, ev, this.logMax);
  }

  onToolResult(c, ts, extra) {
    const s = this.s;
    s.pendingTool = false;
    if (c.is_error) s.errors++;
    const ev = c.tool_use_id && this.pending.get(c.tool_use_id);
    if (!ev) return;
    this.pending.delete(c.tool_use_id);
    ev.st = c.is_error ? 'err' : 'ok';
    ev.dur = ts && ev.ts ? ts - ev.ts : 0;
    let txt = '';
    if (typeof c.content === 'string') txt = c.content;
    else if (Array.isArray(c.content)) txt = c.content.filter(x => x.type === 'text').map(x => x.text).join('\n');
    if (ev.cat === 'read' && ev.file && !c.is_error) {
      const n = extra && extra.file && extra.file.numLines;
      ev.res = n ? `${n} linhas lidas` : 'lido';
    } else {
      const first = txt.split('\n').map(x => x.trim()).filter(Boolean);
      ev.res = clip(first.slice(0, 3).join(' ⏎ '), 200);
      if (first.length > 3) ev.res += ` (+${first.length - 3} linhas)`;
    }
  }

  line(l) {
    if (!l || l.length < 20) return;
    if (l.startsWith('{"type":"api-request') || l.startsWith('{"type":"queue')) return;
    // filtro barato antes do JSON.parse: só interessam estes tipos
    const isA = l.includes('"type":"assistant"');
    const isU = !isA && l.includes('"type":"user"');
    const isT = !isA && !isU && (l.includes('"type":"custom-title"') || l.includes('"type":"agent-name"'));
    if (!isA && !isU && !isT) return;
    let d;
    try { d = JSON.parse(l); } catch { return; }
    const s = this.s;
    const ts = d.timestamp ? Date.parse(d.timestamp) : 0;
    if (ts) s.lastActivity = Math.max(s.lastActivity, ts);
    if (ts && !s.firstActivity) s.firstActivity = ts;
    if (d.type === 'custom-title' && d.customTitle) { s.title = d.customTitle; return; }
    if (d.type === 'agent-name' && d.agentName) { if (!s.title) s.title = d.agentName; return; }
    const msg = d.message;
    if (!msg) return;
    if (d.type === 'assistant') {
      if (msg.model && msg.model !== '<synthetic>') s.model = msg.model;
      const eff = d.perTurnEffort || d.effort;
      if (eff) s.effort = String(eff);
      const u = msg.usage;
      if (u) {
        const ctx = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        if (ctx > 0) s.ctx = ctx;
        s.outTokens += u.output_tokens || 0;
        if (this.trackCost) { // a mesma resposta ocupa várias linhas: conta só uma vez
          const c = costOf(msg.model || s.model, u);
          if (c && !isKnown(msg.model || s.model)) s.costEst = true;
          s.cost = (s.cost || 0) + (msg.id && msg.id === this.costId ? Math.max(0, c - this.costLast) : c);
          this.costLast = msg.id === this.costId ? Math.max(c, this.costLast) : c; this.costId = msg.id;
        }
      }
      if (Array.isArray(msg.content)) {
        for (const c of msg.content) {
          if (c.type === 'tool_use') this.onToolUse(c, ts || Date.now());
          else if (c.type === 'text' && c.text && c.text.trim()) {
            s.lastText = clip(c.text, 220);
            s.pendingTool = false;
            this.push(s.chat, { k: 'say', text: clip(c.text, 900), ts }, 16);
            this.push(s.log, { k: 'say', text: clip(c.text, 200), ts }, this.logMax);
          }
        }
      }
    } else if (d.type === 'user') {
      if (d.permissionMode) s.permMode = d.permissionMode;
      const prompt = t => {
        if (d.isMeta || !t || t.startsWith('<')) return;
        s.lastPrompt = clip(t, 200); s.pendingTool = false; s.handback = '';
        if (!s.task) { s.task = clip(t, 1500); s.firstOwn = ts; }
        this.push(s.chat, { k: 'prompt', text: clip(t, 900), ts }, 16);
        this.push(s.log, { k: 'prompt', text: clip(t, 200), ts }, this.logMax);
      };
      if (typeof msg.content === 'string') prompt(msg.content);
      else if (Array.isArray(msg.content)) {
        for (const c of msg.content) {
          if (c.type === 'tool_result') this.onToolResult(c, ts, d.toolUseResult);
          else if (c.type === 'text') prompt(c.text);
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
class Monitor extends EventEmitter {
  constructor(home = os.homedir()) {
    super();
    this.root = path.join(home, '.claude');
    this.sessionsDir = path.join(this.root, 'sessions');
    this.projectsDir = path.join(this.root, 'projects');
    this.sessionFiles = new Map();  // file -> {mtimeMs, data}
    this.transcripts = new Map();   // sessionId -> Transcript
    this.subs = new Map();          // sessionId -> {at, list}
    this.subagents = new Subagents(Transcript);
    this.ended = new Map();         // sessionId -> {agent, at}
    this.prevStatus = new Map();
    this.lastJson = '';
    this.scanning = false;
    this.again = false;
  }

  start() {
    this.kick = this.debounce(() => this.scan(), 60);
    try { this.w1 = fs.watch(this.sessionsDir, () => this.kick()); } catch {}
    try {
      // vigia recursiva (ReadDirectoryChangesW no Windows): reage na hora a novas linhas nos transcripts
      this.w2 = fs.watch(this.projectsDir, { recursive: true }, (ev, f) => {
        if (f && f.endsWith('.jsonl')) this.kick();
      });
    } catch {}
    this.timer = setInterval(() => this.scan(), POLL_MS);
    this.scan();
  }

  stop() { clearInterval(this.timer); this.w1 && this.w1.close(); this.w2 && this.w2.close(); }

  debounce(fn, ms) { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; }

  transcriptPath(sess) {
    const enc = (sess.cwd || '').replace(/[^a-zA-Z0-9]/g, '-');
    const p = path.join(this.projectsDir, enc, sess.sessionId + '.jsonl');
    if (fs.existsSync(p)) return p;
    try {
      for (const d of fs.readdirSync(this.projectsDir)) {
        const q = path.join(this.projectsDir, d, sess.sessionId + '.jsonl');
        if (fs.existsSync(q)) return q;
      }
    } catch {}
    return null;
  }

  async readSessions() {
    let names;
    try { names = await fsp.readdir(this.sessionsDir); } catch { return []; }
    const out = [];
    const seen = new Set();
    for (const n of names) {
      if (!n.endsWith('.json')) continue;
      const f = path.join(this.sessionsDir, n);
      seen.add(f);
      try {
        const st = await fsp.stat(f);
        let c = this.sessionFiles.get(f);
        if (!c || c.mtimeMs !== st.mtimeMs) {
          const data = JSON.parse(await fsp.readFile(f, 'utf8'));
          c = { mtimeMs: st.mtimeMs, data };
          this.sessionFiles.set(f, c);
        }
        if (c.data && c.data.sessionId && pidAlive(c.data.pid)) out.push(c.data);
      } catch {}
    }
    for (const f of this.sessionFiles.keys()) if (!seen.has(f)) this.sessionFiles.delete(f);
    return out;
  }

  subDir(id, tr) { return tr ? path.join(path.dirname(tr.file), id, 'subagents') : null; }

  async readSubagents(sess, tr) {
    const dir = this.subDir(sess.sessionId, tr);
    return dir ? this.subagents.active(dir) : [];
  }

  // todos os subagentes de uma sessão viva, com log e resultado
  async squad(id) {
    const dir = this.subDir(id, this.transcripts.get(id));
    return dir ? this.subagents.squad(dir) : [];
  }

  async scan() {
    if (this.scanning) { this.again = true; return; }
    this.scanning = true;
    try {
      const sessions = await this.readSessions();
      const now = Date.now();
      const live = new Set();
      const agents = [];
      for (const sess of sessions) {
        const id = sess.sessionId;
        live.add(id);
        let tr = this.transcripts.get(id);
        if (!tr) {
          const p = this.transcriptPath(sess);
          if (p) { tr = new Transcript(p); this.transcripts.set(id, tr); }
        }
        if (tr) await tr.poll();
        // subagentes: leitura incremental, barata o bastante para todo ciclo
        const sub = { list: await this.readSubagents(sess, tr) };
        this.subs.set(id, sub);
        const s = tr ? tr.s : {};
        const status = sess.status || 'idle';
        const prev = this.prevStatus.get(id);
        if (prev && prev !== status) this.emit('transition', { id, from: prev, to: status, name: sess.name, lastText: s.lastText });
        this.prevStatus.set(id, status);
        agents.push({
          id,
          pid: sess.pid,
          name: sess.name || s.title || path.basename(sess.cwd || '') || id.slice(0, 8),
          cwd: sess.cwd || '',
          project: path.basename(sess.cwd || '') || '?',
          entry: sess.entrypoint === 'claude-desktop' ? 'app' : 'cli',
          kind: sess.kind || '',
          status,
          statusSince: sess.statusUpdatedAt || sess.updatedAt || now,
          startedAt: sess.startedAt || now,
          model: s.model || '',
          effort: s.effort || '',
          lastTool: s.lastTool || null,
          pendingTool: !!s.pendingTool,
          permMode: s.permMode || '',
          lastText: s.lastText || '',
          lastPrompt: s.lastPrompt || '',
          tools: s.tools || 0,
          errors: s.errors || 0,
          ctx: s.ctx || 0,
          outTokens: s.outTokens || 0,
          lastActivity: s.lastActivity || 0,
          minions: sub.list,
          ended: false,
          log: s.log ? s.log.slice(-40) : [],
          chat: s.chat ? s.chat.slice(-12) : [],
          files: tr ? tr.filesList(25) : [],
          edited: tr ? [...tr.files.values()].filter(f => f.op !== 'read').length : 0,
        });
      }
      // agentes que acabaram de encerrar ficam um tempinho como "GAME CLEAR"
      for (const [id, tr] of this.transcripts) {
        if (live.has(id)) continue;
        if (!this.ended.has(id)) {
          const last = this.lastAgents && this.lastAgents.find(a => a.id === id);
          if (last) this.ended.set(id, { agent: { ...last, ended: true, status: 'ended', minions: [] }, at: now });
          this.subagents.drop(this.subDir(id, tr));
          this.transcripts.delete(id); this.subs.delete(id); this.prevStatus.delete(id);
        }
      }
      for (const [id, e] of this.ended) {
        if (live.has(id) || now - e.at > ENDED_KEEP_MS) { this.ended.delete(id); continue; }
        agents.push(e.agent);
      }
      agents.sort((a, b) => a.startedAt - b.startedAt);
      this.lastAgents = agents.filter(a => !a.ended);
      const json = JSON.stringify(agents);
      if (json !== this.lastJson) {
        this.lastJson = json;
        this.emit('update', agents);
      }
    } catch (e) {
      this.emit('error', e);
    } finally {
      this.scanning = false;
      if (this.again) { this.again = false; setImmediate(() => this.scan()); }
    }
  }

  snapshot() { return this.lastJson ? JSON.parse(this.lastJson) : []; }
}

module.exports = { Monitor, Transcript, toolCategory };
