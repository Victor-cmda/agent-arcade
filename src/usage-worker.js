'use strict';
// Thread separada: varre os históricos dos últimos dias e soma custo/tokens por sessão,
// em blocos de 5 minutos (para calcular qualquer janela: 5h, semana, hoje...).
const { parentPort } = require('worker_threads');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { costOf, isKnown } = require('./pricing');

const KEEP_MS = 8 * 24 * 3600 * 1000;
const BUCKET = 5 * 60 * 1000;
const CHUNK = 4 * 1024 * 1024;

let projectsDir = '';
const files = new Map();     // caminho -> {offset, partial, sid, ids: Map}
const sessions = new Map();  // sid -> {sid, title, cwd, model, file, mtime, buckets: Map<t,{c,t}>, cost, tokens, first, last}

function sess(sid) {
  let s = sessions.get(sid);
  if (!s) { s = { sid, title: '', cwd: '', model: '', file: '', mtime: 0, buckets: new Map(), cost: 0, tokens: 0, first: 0, last: 0 }; sessions.set(sid, s); }
  return s;
}

function handleLine(f, l) {
  if (l.length < 30) return;
  const s = sess(f.sid);
  if (!s.cwd) { const m = /"cwd":"((?:[^"\\]|\\.)*)"/.exec(l); if (m) try { s.cwd = JSON.parse('"' + m[1] + '"'); } catch {} }
  if (l.includes('"type":"custom-title"') || (!s.title && l.includes('"type":"agent-name"'))) {
    try { const d = JSON.parse(l); s.title = d.customTitle || d.agentName || s.title; } catch {}
    return;
  }
  if (!l.includes('"type":"assistant"') || !l.includes('"usage"')) return;
  let d; try { d = JSON.parse(l); } catch { return; }
  const msg = d.message; if (!msg || !msg.usage) return;
  const ts = Date.parse(d.timestamp || '') || 0;
  if (!ts || Date.now() - ts > KEEP_MS) return;
  const model = msg.model && msg.model !== '<synthetic>' ? msg.model : s.model;
  if (!model) return;
  const u = msg.usage;
  const cost = costOf(model, u);
  const tok = (u.input_tokens || 0) + (u.output_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0);
  // a mesma mensagem aparece em várias linhas (uma por bloco): conta só o maior valor visto
  const id = msg.id || d.requestId || d.uuid;
  const prev = f.ids.get(id);
  let dc = cost, dt = tok;
  if (prev) { dc = Math.max(0, cost - prev.c); dt = Math.max(0, tok - prev.t); if (!dc && !dt) return; }
  f.ids.set(id, { c: Math.max(cost, prev ? prev.c : 0), t: Math.max(tok, prev ? prev.t : 0) });
  if (f.ids.size > 4000) f.ids.delete(f.ids.keys().next().value);
  s.model = model;
  const b = Math.floor(ts / BUCKET) * BUCKET;
  let bk = s.buckets.get(b); if (!bk) { bk = { c: 0, t: 0 }; s.buckets.set(b, bk); }
  bk.c += dc; bk.t += dt;
  if (dc && !isKnown(model)) s.est = model; // preço fora da tabela: custo estimado
  s.cost += dc; s.tokens += dt;
  if (!s.first || ts < s.first) s.first = ts;
  if (ts > s.last) s.last = ts;
}

async function readFile(p, st) {
  let f = files.get(p);
  if (!f) {
    const rel = path.relative(projectsDir, p).split(path.sep);
    // projeto/<sid>.jsonl  ou  projeto/<sid>/subagents/agent-x.jsonl (conta para a sessão-mãe)
    const sid = rel.length >= 3 && rel[2] === 'subagents' ? rel[1] : path.basename(p, '.jsonl');
    f = { offset: 0, partial: '', sid, ids: new Map() };
    files.set(p, f);
    if (rel.length < 3) { const s = sess(sid); s.file = p; }
  }
  const s = sess(f.sid);
  if (st.mtimeMs > s.mtime) s.mtime = st.mtimeMs;
  if (st.size < f.offset) { f.offset = 0; f.partial = ''; }
  if (st.size === f.offset) return;
  const fh = await fsp.open(p, 'r');
  try {
    while (f.offset < st.size) {
      const len = Math.min(CHUNK, st.size - f.offset);
      const buf = Buffer.allocUnsafe(len);
      const { bytesRead } = await fh.read(buf, 0, len, f.offset);
      f.offset += bytesRead;
      const lines = (f.partial + buf.toString('utf8', 0, bytesRead)).split('\n');
      f.partial = lines.pop();
      for (const l of lines) handleLine(f, l);
      if (!bytesRead) break;
    }
  } finally { await fh.close(); }
}

async function walk(dir, out, depth = 0) {
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth < 3) await walk(p, out, depth + 1); }
    else if (e.name.endsWith('.jsonl')) out.push(p);
  }
}

function sumRange(s, a, b) {
  let c = 0, t = 0;
  for (const [k, v] of s.buckets) if (k + BUCKET > a && k < b) { c += v.c; t += v.t; }
  return { c, t };
}

async function scan(opts) {
  const now = Date.now();
  const list = [];
  await walk(projectsDir, list);
  for (const p of list) {
    let st; try { st = await fsp.stat(p); } catch { continue; }
    if (now - st.mtimeMs > KEEP_MS) continue;
    try { await readFile(p, st); } catch {}
  }
  // limpa blocos antigos
  for (const s of sessions.values()) for (const k of s.buckets.keys()) if (now - k > KEEP_MS) s.buckets.delete(k);

  // janelas pedidas pelo processo principal: { key: [inicio, fim] }
  const ranges = opts.ranges || {};
  const dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
  ranges.today = [dayStart.getTime(), now + 1];
  const totals = {};
  for (const k in ranges) totals[k] = { c: 0, t: 0 };
  const out = [];
  for (const s of sessions.values()) {
    if (!s.cost && !s.title) continue;
    const r = { sid: s.sid, title: s.title, cwd: s.cwd, model: s.model, file: s.file, last: s.last || s.mtime, first: s.first, cost: s.cost, est: s.est || '', tokens: s.tokens, win: {} };
    for (const k in ranges) {
      const v = sumRange(s, ranges[k][0], ranges[k][1]);
      r.win[k] = v; totals[k].c += v.c; totals[k].t += v.t;
    }
    out.push(r);
  }
  // por dia (últimos 7)
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const a = dayStart.getTime() - i * 86400000, b = a + 86400000;
    let c = 0, t = 0;
    for (const s of sessions.values()) { const v = sumRange(s, a, b); c += v.c; t += v.t; }
    days.push({ day: a, c, t });
  }
  // primeira atividade depois de cada instante pedido (para descobrir onde começa a nova janela de 5h)
  const firstAfter = {};
  for (const k in (opts.firstAfter || {})) {
    const t0 = opts.firstAfter[k]; let best = 0;
    for (const s of sessions.values()) for (const b of s.buckets.keys()) if (b + BUCKET > t0 && (!best || b < best)) best = Math.max(b, t0);
    firstAfter[k] = best;
  }
  // janela de 5h depois de um reset: começa na 1ª atividade após o reset e vai rolando de 5 em 5 horas
  let roll5 = 0;
  if (opts.roll5From) {
    const H5 = 5 * 3600 * 1000;
    const all = []; for (const s of sessions.values()) for (const b of s.buckets.keys()) all.push(b);
    all.sort((a, b) => a - b);
    const after = t => { for (const b of all) if (b + BUCKET > t) return Math.max(b, t); return 0; };
    let s = after(opts.roll5From);
    while (s && s + H5 <= now) s = after(s + H5);
    roll5 = s;
  }
  out.sort((a, b) => b.last - a.last);
  return { sessions: out, totals, days, firstAfter, roll5, at: now };
}

let busy = false;
parentPort.on('message', async m => {
  if (m.type === 'init') { projectsDir = m.projectsDir; return; }
  if (m.type === 'scan') {
    if (busy) return; busy = true;
    try { parentPort.postMessage({ type: 'result', id: m.id, data: await scan(m) }); }
    catch (e) { parentPort.postMessage({ type: 'error', id: m.id, error: String(e && e.stack || e) }); }
    finally { busy = false; }
  }
});
