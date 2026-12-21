(function () {
  'use strict';
  const S = window.Sprites;
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const ALL = 'all';
  let store = null;
  let agents = [];
  let byId = new Map();
  let cur = ALL;
  let focused = null;
  let zTop = 10;
  const panes = new Map();       // agentId -> {el, scene, cache}
  const minis = new Set();       // canvases pequenos animados (roster/dock/janelas)

  // ---------------- utilidades ----------------
  const fmtK = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(n || 0);
  function fmtDur(ms) {
    const s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h}h${String(m).padStart(2, '0')}` : m ? `${m}m` : `${s}s`;
  }
  function statusInfo(a) {
    if (a.ended) return ['CONCLUÍDO', 'st-ended'];
    if (a.alert) return [{ stuck: 'TRAVADO?', waiting: 'ESPERANDO VOCÊ', errors: 'ERROS', permission: 'APROVAR?' }[a.alert.kind] || 'ATENÇÃO', 'st-alert'];
    if (a.status === 'busy') return ['TRABALHANDO', 'st-busy'];
    if (a.status === 'idle') return ['OCIOSO', 'st-idle'];
    return [String(a.status || '?').toUpperCase(), 'st-other'];
  }
  function level(a) {
    const xp = (a.tools || 0) * 10 + Math.floor((a.outTokens || 0) / 200);
    const lv = Math.floor(Math.sqrt(xp / 40)) + 1;
    const lo = (lv - 1) * (lv - 1) * 40, hi = lv * lv * 40;
    return { xp, lv, pct: Math.min(100, ((xp - lo) / (hi - lo)) * 100) };
  }
  function actionHtml(a) {
    if (a.ended) return '🏆 Sessão encerrada';
    if (a.status === 'busy') {
      if (a.pendingTool && a.lastTool) {
        const ev = (a.log || []).filter(e => e.k === 'tool').pop();
        const diff = ev && (ev.add || ev.del) ? ` <span class="add">+${ev.add || 0}</span> <span class="del">−${ev.del || 0}</span>` : '';
        const file = ev && ev.file ? ` <b class="fl">${esc(ev.file)}</b>` : '';
        return `<span class="tn">⚔ ${esc(a.lastTool.name)}</span>${file}${diff} ${ev && ev.file === a.lastTool.detail ? '' : esc(a.lastTool.detail)}`;
      }
      return '💭 pensando…';
    }
    if (a.status === 'idle') return '💤 ' + (a.statusSince ? `<b class="idl">ocioso há ${fmtDur(Date.now() - a.statusSince)}</b> · ` : '') + esc(a.lastText || 'aguardando seu próximo comando');
    return '❗ ' + esc(a.status) + (a.lastTool ? ` — ${esc(a.lastTool.name)} ${esc(a.lastTool.detail)}` : '');
  }

  function miniCanvas(agentId, size) {
    const cv = el('canvas'); cv.width = 16; cv.height = 16;
    cv._id = agentId;
    drawMini(cv, 0);
    minis.add(cv);
    return cv;
  }
  function drawMini(cv, f) {
    const lk = S.look(cv._id);
    const c = cv.getContext('2d');
    c.clearRect(0, 0, 16, 16);
    const a = byId.get(cv._id);
    const fr = a && a.status === 'busy' ? f : 0;
    c.drawImage(S.creature(lk.creature, lk.hue, fr, false), 0, 0);
  }

  // ---------------- áreas de trabalho ----------------
  function wsList() { return [{ id: ALL, name: 'TODOS' }].concat(store.workspaces); }
  function wsGet(id) { return store.workspaces.find(w => w.id === id); }
  // ---------------- favoritos e etiquetas ----------------
  const TAGS = [
    { id: 'bug', label: 'BUG', col: '#e8435a' }, { id: 'feature', label: 'FEATURE', col: '#5bd16b' },
    { id: 'refactor', label: 'REFATORAÇÃO', col: '#b07aff' }, { id: 'test', label: 'TESTES', col: '#4aa3ff' },
    { id: 'docs', label: 'DOCS', col: '#ffd23f' }, { id: 'urgent', label: 'URGENTE', col: '#ff9a3c' },
  ];
  const tagChips = a => (a.tags || []).map(t => { const d = TAGS.find(x => x.id === t); return d ? `<span class="tg" style="background:${d.col}">${d.label.normalize('NFD').replace(/[\u0300-\u036f]/g, '')}</span>` : ''; }).join('');
  function ordered(list) {
    const f = store.ui.tagFilter;
    let l = list;
    if (f === 'fav') l = l.filter(a => a.fav); else if (f) l = l.filter(a => (a.tags || []).includes(f));
    return l.slice().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0));
  }
  function toggleFav(id) {
    const favs = store.ui.favs = store.ui.favs || [];
    const i = favs.indexOf(id); if (i >= 0) favs.splice(i, 1); else favs.push(id);
    const a = byId.get(id); if (a) a.fav = i < 0;
    save(); renderAll();
  }
  function toggleTag(id, t) {
    const tags = store.ui.tags = store.ui.tags || {};
    const l = tags[id] = tags[id] || [];
    const i = l.indexOf(t); if (i >= 0) l.splice(i, 1); else l.push(t);
    if (!l.length) delete tags[id];
    const a = byId.get(id); if (a) a.tags = (tags[id] || []).slice();
    save(); renderAll();
  }
  function renderTagFilter() {
    const sel = $('#tag-filter'); if (!sel) return;
    const v = store.ui.tagFilter || '';
    sel.innerHTML = `<option value="">TODOS</option><option value="fav">★ FAVORITOS</option>` + TAGS.map(t => `<option value="${t.id}">${t.label}</option>`).join('');
    sel.value = v;
  }

  function agentsIn(wsId) {
    if (wsId === ALL) return ordered(agents);
    const ws = wsGet(wsId); if (!ws) return [];
    const m = (ws.match || '').trim().toLowerCase();
    return ordered(agents.filter(a => ws.agents.includes(a.id) || (m && (a.cwd + ' ' + a.name).toLowerCase().includes(m))));
  }
  function save() { window.arcade.setStore({ workspaces: store.workspaces, layouts: store.layouts, ui: store.ui }); }
  function moveAgent(id, toWs) {
    for (const w of store.workspaces) w.agents = w.agents.filter(x => x !== id);
    if (toWs !== ALL) { const w = wsGet(toWs); if (w) w.agents.push(id); }
    save(); renderAll();
    const a = byId.get(id);
    toast('MOVIDO', `${a ? a.name : 'Agente'} → ${toWs === ALL ? 'TODOS' : wsGet(toWs).name}`);
  }
  function newWorkspace() {
    const id = 'ws-' + Date.now().toString(36);
    store.workspaces.push({ id, name: 'Área ' + (store.workspaces.length + 1), agents: [], match: '' });
    save(); cur = id; renderAll(); startRename(id);
  }
  function deleteWorkspace(id) {
    store.workspaces = store.workspaces.filter(w => w.id !== id);
    delete store.layouts[id];
    if (cur === id) cur = ALL;
    save(); renderAll();
  }
  function startRename(id) {
    const tab = document.querySelector(`.tab[data-ws="${id}"]`); if (!tab) return;
    const ws = wsGet(id);
    const inp = el('input'); inp.value = ws.name;
    tab.innerHTML = ''; tab.appendChild(inp); inp.focus(); inp.select();
    const done = () => { ws.name = inp.value.trim() || ws.name; save(); renderTabs(); };
    inp.addEventListener('blur', done);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); if (e.key === 'Escape') { inp.value = ws.name; inp.blur(); } });
  }
  function editRule(id) {
    const ws = wsGet(id);
    openSettings(ws);
  }

  // ---------------- render: abas ----------------
  function renderTabs() {
    const bar = $('#tabs'); bar.innerHTML = '';
    wsList().forEach((ws, i) => {
      const list = agentsIn(ws.id);
      const busy = list.some(a => a.status === 'busy' && !a.ended);
      const t = el('div', 'tab' + (ws.id === cur ? ' active' : ''));
      t.dataset.ws = ws.id;
      t.title = (i < 9 ? `Ctrl+${i + 1}` : '') + (ws.match ? ` · regra: "${ws.match}"` : '');
      t.innerHTML = `${ws.id === ALL ? '★ ' : ''}${esc(ws.name)} <span class="n">${list.length}</span>${busy ? '<span class="dot"></span>' : ''}`;
      t.onclick = () => { cur = ws.id; renderAll(); };
      if (ws.id !== ALL) {
        t.ondblclick = () => startRename(ws.id);
        t.oncontextmenu = e => { e.preventDefault(); showMenu(e.clientX, e.clientY, [
          { head: ws.name },
          { label: '✎ Renomear', fn: () => startRename(ws.id) },
          { label: '⚙ Regra automática…', fn: () => editRule(ws.id) },
          { sep: 1 },
          { label: '✕ Excluir área', fn: () => deleteWorkspace(ws.id) },
        ]); };
      }
      t.addEventListener('dragover', e => { e.preventDefault(); t.classList.add('drop'); });
      t.addEventListener('dragleave', () => t.classList.remove('drop'));
      t.addEventListener('drop', e => { e.preventDefault(); t.classList.remove('drop'); const id = e.dataTransfer.getData('text/agent'); if (id) moveAgent(id, ws.id); });
      bar.appendChild(t);
    });
    const add = el('div', 'tab add', '+ NOVA AREA'); add.onclick = newWorkspace; bar.appendChild(add);
  }

  // ---------------- render: roster ----------------
  // Lista lateral: arrasto feito com ponteiro (não HTML5 DnD) e atualização no lugar,
  // para que uma mudança de status não destrua o item no meio do arrasto.
  let dragging = null;
  function wsNameOf(id) { const w = store.workspaces.find(w => w.agents.includes(id)); return w ? w.name : ''; }
  function renderRoster() {
    if (dragging) return;
    const list = $('#roster-list');
    $('#roster-count').textContent = `(${agents.filter(a => !a.ended).length})`;
    const shown = ordered(agents);
    const sig = shown.map(a => a.id + (a.ended ? 1 : 0)).join('|');
    if (list._sig !== sig) {
      list._sig = sig; list.innerHTML = '';
      if (!shown.length && agents.length) list.innerHTML = '<div class="r-none">Nenhum agente com este filtro.</div>';
      for (const a of shown) {
        const it = el('div', 'r-item');
        it.dataset.id = a.id;
        it.appendChild(miniCanvas(a.id));
        it.appendChild(el('div', 't', `<div class="nm"></div><div class="tgs"></div><div class="sub"><span class="status"></span> <span class="pj"></span></div>`));
        it.addEventListener('pointerdown', e => startAgentDrag(e, a.id, it));
        it.oncontextmenu = e => { e.preventDefault(); agentMenu(e.clientX, e.clientY, byId.get(a.id)); };
        list.appendChild(it);
      }
    }
    for (const it of list.children) {
      const a = byId.get(it.dataset.id); if (!a) continue;
      const [stl, stc] = statusInfo(a);
      it.classList.toggle('ended', !!a.ended);
      $('.nm', it).textContent = (a.fav ? '★ ' : '') + a.name;
      const tg = tagChips(a); const tgEl = $('.tgs', it); if (tgEl._h !== tg) { tgEl._h = tg; tgEl.innerHTML = tg; }
      const s = $('.status', it); s.textContent = stl; s.className = 'status mini ' + stc;
      const wn = wsNameOf(a.id);
      const us = usageBy.get(a.id);
      $('.pj', it).textContent = a.project + (wn ? ' · ' + wn : '') + (us && us.cost >= 0.01 ? ' · ' + (us.est ? '≈ ' : '') + usd(us.cost) : '');
      it.title = `${a.name}\n${a.cwd}\nArraste até uma aba para mover de área · botão direito para opções`;
    }
  }

  // arrasto por ponteiro: de um item da lista ou da barra de uma janela até uma aba
  function tabAt(x, y) { const t = document.elementFromPoint(x, y); return t && t.closest('.tab[data-ws]'); }
  function startAgentDrag(e, id, srcEl) {
    if (e.button !== 0) return;
    const sx = e.clientX, sy = e.clientY;
    let ghost = null, over = null;
    const mv = ev => {
      if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
      if (!ghost) {
        dragging = id; document.body.classList.add('dragging-agent');
        ghost = el('div', 'drag-ghost', esc((byId.get(id) || {}).name || ''));
        document.body.appendChild(ghost);
      }
      ghost.style.left = ev.clientX + 12 + 'px'; ghost.style.top = ev.clientY + 8 + 'px';
      const t = tabAt(ev.clientX, ev.clientY);
      if (t !== over) { over && over.classList.remove('drop'); over = t; over && over.classList.add('drop'); }
    };
    const up = ev => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (!ghost) { focusAgent(id); return; }
      ghost.remove(); dragging = null; document.body.classList.remove('dragging-agent');
      over && over.classList.remove('drop');
      if (over) moveAgent(id, over.dataset.ws); else renderRoster();
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }

  function agentMenu(x, y, a) {
    const items = [{ head: a.name }];
    items.push({ label: a.fav ? '★ Tirar dos favoritos' : '☆ Favoritar (fica no topo)', fn: () => toggleFav(a.id) });
    items.push({ head: 'ETIQUETAS' });
    for (const t of TAGS) items.push({ label: ((a.tags || []).includes(t.id) ? '☑ ' : '☐ ') + t.label, fn: () => toggleTag(a.id, t.id) });
    items.push({ head: 'MOVER PARA' });
    for (const ws of wsList()) items.push({ label: (ws.id === ALL ? '★ ' : '→ ') + ws.name, fn: () => moveAgent(a.id, ws.id) });
    items.push({ label: '+ Nova área com este agente', fn: () => { newWorkspace(); const w = store.workspaces[store.workspaces.length - 1]; w.agents.push(a.id); save(); renderAll(); } });
    items.push({ sep: 1 });
    const L = layoutFor(cur, a.id);
    if (agentsIn(cur).includes(a)) items.push({ label: L.min ? '▢ Restaurar janela' : '▁ Minimizar janela', fn: () => { L.min = !L.min; L.max = false; save(); renderDesk(); } });
    if (cur !== ALL && agentsIn(cur).includes(a)) items.push({ label: '✕ Remover desta área', fn: () => { const w = wsGet(cur); w.agents = w.agents.filter(x => x !== a.id); save(); renderAll(); } });
    items.push({ label: '✦ Esquadrão (subagentes ao vivo)', fn: () => openSquad(a.id) });
    items.push({ label: '⏯ Replay da sessão', fn: () => openReplay(a.id) });
    items.push({ label: '📁 Abrir pasta do projeto', fn: () => window.arcade.openPath(a.cwd) });
    showMenu(x, y, items);
  }

  // ---------------- janelas (panes) ----------------
  function layoutFor(wsId, id) {
    store.layouts[wsId] = store.layouts[wsId] || {};
    return store.layouts[wsId][id] || (store.layouts[wsId][id] = { x: -1, y: -1, w: 0.4, h: 0.45, min: false, max: false });
  }

  function tile(wsId, force) {
    const desk = $('#desk');
    const W = desk.clientWidth, H = desk.clientHeight;
    const list = agentsIn(wsId).map(a => layoutFor(wsId, a.id)).filter(L => !L.min && (force || true));
    const n = list.length; if (!n) return;
    const cols = Math.ceil(Math.sqrt(n * (W / H) / 1.5)) || 1;
    const rows = Math.ceil(n / cols);
    const g = 12;
    const cw = (W - g * (cols + 1)) / cols, ch = (H - g * (rows + 1)) / rows;
    list.forEach((L, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      L.x = (g + c * (cw + g)) / W; L.y = (g + r * (ch + g)) / H; L.w = cw / W; L.h = ch / H; L.max = false;
    });
    save();
  }

  function createPane(a) {
    const p = el('div', 'pane');
    p.dataset.id = a.id;
    p.innerHTML = `
      <div class="pane-bar"><span class="spr"></span><button class="b-fav" title="Favoritar (fica sempre no topo)">☆</button><span class="title"></span><span class="badge"></span><span class="status"></span>
        <button class="b-sq" title="Esquadrão: ver todos os subagentes ao vivo">✦</button><button class="b-rp" title="Replay da sessão, passo a passo">⏯</button><button class="b-mv" title="Mover para outra área">⇄</button><button class="b-min" title="Minimizar">▁</button><button class="b-max" title="Maximizar">▢</button><button class="x b-rm" title="Remover desta área">✕</button></div>
      <div class="pane-body"><canvas></canvas><div class="hud"><span class="lv"></span><span class="tgs"></span><span class="sc"></span></div><div class="where"></div></div>
      <div class="pane-info">
        <div class="alertbar hidden"></div>
        <div class="act"></div>
        <div class="bars"><span>XP</span><div class="bar xp"><i></i></div><span class="ctxl">CTX</span><div class="bar ctx"><i></i></div></div>
        <div class="stats"></div>
      </div>
      <div class="ptabs"><span data-t="log" class="on">LOG</span><span data-t="files">ARQUIVOS</span><span data-t="chat">CONVERSA</span><span data-t="subs">SUBAGENTES</span></div>
      <div class="feed"></div>
      <div class="resize"></div>`;
    $('.spr', p).appendChild(miniCanvas(a.id));
    const scene = new window.Scene($('.pane-body canvas', p), a);
    const rec = { el: p, scene, cache: {}, tab: (store.ui.paneTab && store.ui.paneTab[a.id]) || 'log' };
    panes.set(a.id, rec);
    p.querySelectorAll('.ptabs span').forEach(s => {
      s.classList.toggle('on', s.dataset.t === rec.tab);
      s.onclick = () => {
        rec.tab = s.dataset.t; store.ui.paneTab = store.ui.paneTab || {}; store.ui.paneTab[a.id] = rec.tab; save();
        p.querySelectorAll('.ptabs span').forEach(x => x.classList.toggle('on', x === s));
        rec.cache.feed = null; renderFeed(rec, byId.get(a.id));
      };
    });
    $('.feed', p).addEventListener('click', e => {
      const q = e.target.closest('[data-squad]'); if (q) return openSquad(a.id, q.dataset.squad);
      const f = e.target.closest('[data-path]'); if (f) window.arcade.openPath(f.dataset.path);
    });
    $('.b-sq', p).onclick = e => { e.stopPropagation(); openSquad(a.id); };
    $('.b-rp', p).onclick = e => { e.stopPropagation(); openReplay(a.id); };
    $('.b-fav', p).onclick = e => { e.stopPropagation(); toggleFav(a.id); };
    $('.b-mv', p).onclick = e => { e.stopPropagation(); const r = e.target.getBoundingClientRect(); agentMenu(r.left, r.bottom, byId.get(a.id)); };

    const bar = $('.pane-bar', p);
    p.addEventListener('pointerdown', () => setFocus(a.id), true);
    $('.b-min', p).onclick = e => { e.stopPropagation(); const L = layoutFor(cur, a.id); L.min = true; L.max = false; save(); renderDesk(); };
    $('.b-max', p).onclick = e => { e.stopPropagation(); toggleMax(a.id); };
    $('.b-rm', p).onclick = e => {
      e.stopPropagation();
      if (cur === ALL) { const L = layoutFor(cur, a.id); L.min = true; save(); renderDesk(); return; }
      const w = wsGet(cur); w.agents = w.agents.filter(x => x !== a.id); save(); renderAll();
    };
    bar.ondblclick = e => { if (e.target.tagName !== 'BUTTON') toggleMax(a.id); };
    bar.oncontextmenu = e => { e.preventDefault(); agentMenu(e.clientX, e.clientY, byId.get(a.id)); };
    dragBehavior(bar, p, a.id, 'move');
    dragBehavior($('.resize', p), p, a.id, 'resize');
    new ResizeObserver(() => { const b = $('.pane-body', p); scene.resize(b.clientWidth, b.clientHeight); scene.draw(); }).observe($('.pane-body', p));
    return rec;
  }

  // ---------------- detalhes: log / arquivos / conversa / subagentes ----------------
  const iconURLs = {};
  function iconURL(cat) {
    if (!iconURLs[cat]) { const c = S.icon(cat); const b = document.createElement('canvas'); b.width = 7; b.height = 7; b.getContext('2d').drawImage(c, 0, 0); iconURLs[cat] = b.toDataURL(); }
    return iconURLs[cat];
  }
  const hhmm = ts => { if (!ts) return ''; const d = new Date(ts); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') + ':' + String(d.getSeconds()).padStart(2, '0'); };
  const fmtMs = ms => !ms ? '' : ms < 1000 ? ms + 'ms' : ms < 60000 ? (ms / 1000).toFixed(1) + 's' : fmtDur(ms);
  function relPath(p, cwd) {
    const n = String(p).replace(/\\/g, '/'), c = String(cwd || '').replace(/\\/g, '/');
    return c && n.toLowerCase().startsWith(c.toLowerCase() + '/') ? n.slice(c.length + 1) : n;
  }

  function logHtml(log, who = 'Você') {
    let html = '';
    for (let i = log.length - 1; i >= 0; i--) {
      const e = log[i];
      if (e.k === 'tool') {
        const st = e.st === 'err' ? '<span class="er">✗</span>' : e.st === 'ok' ? '<span class="okk">✓</span>' : '<span class="run">●</span>';
        const diff = e.add || e.del ? ` <span class="add">+${e.add || 0}</span> <span class="del">−${e.del || 0}</span>` : '';
        const tgt = e.file ? `<b class="fl">${esc(e.file)}</b>` : '';
        const det = e.file && e.detail === e.file ? '' : esc(e.detail);
        html += `<div class="ev ${e.st}" title="${esc(e.cmd || e.detail)}"><span class="tm">${hhmm(e.ts)}</span><img src="${iconURL(e.cat)}">` +
          `<div class="evb"><div class="evh">${st} <span class="tn">${esc(e.name)}</span> ${tgt}${diff} <span class="ds">${det}</span><span class="du">${fmtMs(e.dur)}</span></div>` +
          (e.res ? `<div class="evr">↳ ${esc(e.res)}</div>` : e.st === 'run' ? `<div class="evr run">↳ executando…</div>` : '') + `</div></div>`;
      } else if (e.k === 'say') html += `<div class="ev say"><span class="tm">${hhmm(e.ts)}</span><span class="ic">💬</span><div class="evb">${esc(e.text)}</div></div>`;
      else if (e.k === 'prompt') html += `<div class="ev prm"><span class="tm">${hhmm(e.ts)}</span><span class="ic">▸</span><div class="evb"><b>${who}:</b> ${esc(e.text)}</div></div>`;
    }
    return html;
  }

  function renderFeed(rec, a) {
    if (!a) return;
    const box = $('.feed', rec.el);
    const log = a.log || [], files = a.files || [], chat = a.chat || [];
    const lastL = log[log.length - 1];
    const key = rec.tab + '|' + log.length + '|' + (lastL ? lastL.ts + lastL.st + (lastL.res || '').length : '') + '|' + files.length + (files[0] ? files[0].ts + files[0].n : '') + '|' + chat.length + (chat.length ? chat[chat.length - 1].ts : '') + '|' + JSON.stringify(a.minions || []);
    if (rec.cache.feed === key) return;
    rec.cache.feed = key;
    // contadores nas abas
    const tabs = rec.el.querySelectorAll('.ptabs span');
    tabs[0].textContent = `LOG ${log.filter(e => e.k === 'tool').length}`;
    tabs[1].textContent = `ARQUIVOS ${files.length}`;
    tabs[3].textContent = `SUBAGENTES ${(a.minions || []).length}`;
    let html = '';
    if (rec.tab === 'log') {
      html = logHtml(log);
      if (!html) html = '<div class="none">Nenhuma ação registrada ainda.</div>';
    } else if (rec.tab === 'files') {
      const ed = files.filter(f => f.op !== 'read'), rd = files.filter(f => f.op === 'read');
      const row = f => `<div class="fr" data-path="${esc(f.path)}" title="${esc(f.path)} — clique para abrir"><span class="op op-${f.op}">${f.op === 'write' ? 'NOVO' : f.op === 'edit' ? 'EDIT' : 'LEU'}</span>` +
        `<span class="fn">${esc(f.name)}</span><span class="fp">${esc(relPath(f.path, a.cwd).replace(/[^/]*$/, ''))}</span>` +
        (f.add || f.del ? `<span class="add">+${f.add}</span><span class="del">−${f.del}</span>` : '') + `<span class="fx">${f.n}×</span><span class="tm">${hhmm(f.ts)}</span></div>`;
      if (ed.length) html += `<div class="grp">EDITADOS / CRIADOS (${ed.length})</div>` + ed.map(row).join('');
      if (rd.length) html += `<div class="grp">LIDOS (${rd.length})</div>` + rd.map(row).join('');
      if (!html) html = '<div class="none">Nenhum arquivo tocado ainda.</div>';
    } else if (rec.tab === 'chat') {
      for (const m of chat) html += `<div class="msg ${m.k}"><div class="who">${m.k === 'prompt' ? 'VOCÊ' : 'CLAUDE'} <span class="tm">${hhmm(m.ts)}</span></div>${esc(m.text)}</div>`;
      if (!html) html = '<div class="none">Sem mensagens ainda.</div>';
    } else if (rec.tab === 'subs') {
      html = '<div class="sq-open" data-squad="">✦ VER ESQUADRÃO AO VIVO</div>';
      for (const m of a.minions || []) html += `<div class="ev lk" data-squad="${esc(m.id)}" title="Clique para entrar neste subagente"><img src="${iconURL(m.cat || 'magic')}"><div class="evb"><div class="evh"><span class="tn">${esc(m.name)}</span></div><div class="evr">${m.tool ? esc(m.tool + (m.detail ? ' · ' + m.detail : '')) : 'pensando…'} · ${m.tools} ações</div></div></div>`;
      if (!(a.minions || []).length) html += '<div class="none">Nenhum subagente ativo agora. Abra o esquadrão para ver os que já terminaram.</div>';
    }
    const atBottom = box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
    box.innerHTML = html;
    if (rec.tab === 'chat' && atBottom) box.scrollTop = box.scrollHeight;
  }

  function toggleMax(id) {
    const L = layoutFor(cur, id); L.max = !L.max; L.min = false; save(); applyLayout(id);
  }

  function dragBehavior(handle, p, id, mode) {
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.tagName === 'BUTTON') return;
      const L = layoutFor(cur, id);
      if (L.max && mode === 'move') return;
      e.preventDefault(); handle.setPointerCapture(e.pointerId);
      const desk = $('#desk'); const W = desk.clientWidth, H = desk.clientHeight;
      const sx = e.clientX, sy = e.clientY;
      const ox = p.offsetLeft, oy = p.offsetTop, ow = p.offsetWidth, oh = p.offsetHeight;
      const snap = v => Math.round(v / 8) * 8;
      let over = null;
      const mv = ev => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (mode === 'move') {
          // soltar a janela sobre uma aba move o agente para aquela área
          const t = tabAt(ev.clientX, ev.clientY);
          if (t !== over) { over && over.classList.remove('drop'); over = t; over && over.classList.add('drop'); }
          p.style.left = Math.max(-ow + 80, Math.min(W - 80, snap(ox + dx))) + 'px';
          p.style.top = Math.max(0, Math.min(H - 30, snap(oy + dy))) + 'px';
        } else {
          p.style.width = Math.max(240, snap(ow + dx)) + 'px';
          p.style.height = Math.max(180, snap(oh + dy)) + 'px';
        }
      };
      const up = () => {
        handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up);
        if (over) { over.classList.remove('drop'); applyLayout(id); if (over.dataset.ws !== cur) moveAgent(id, over.dataset.ws); return; }
        L.x = p.offsetLeft / W; L.y = p.offsetTop / H; L.w = p.offsetWidth / W; L.h = p.offsetHeight / H;
        save();
      };
      handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up);
    });
  }

  function applyLayout(id) {
    const rec = panes.get(id); if (!rec) return;
    const L = layoutFor(cur, id);
    const p = rec.el;
    p.classList.toggle('hidden', !!L.min);
    p.classList.toggle('maxed', !!L.max && !L.min);
    if (!L.max) {
      const desk = $('#desk'); const W = desk.clientWidth, H = desk.clientHeight;
      p.style.left = Math.round(L.x * W) + 'px'; p.style.top = Math.round(L.y * H) + 'px';
      p.style.width = Math.round(L.w * W) + 'px'; p.style.height = Math.round(L.h * H) + 'px';
    } else { p.style.left = p.style.top = p.style.width = p.style.height = ''; }
    $('.b-max', p).textContent = L.max ? '❐' : '▢';
    $('.b-rm', p).title = cur === ALL ? 'Minimizar' : 'Remover desta área';
  }

  function setFocus(id) {
    if (focused === id) return;
    focused = id;
    for (const [pid, r] of panes) r.el.classList.toggle('focus', pid === id);
    const r = panes.get(id); if (r) r.el.style.zIndex = ++zTop;
  }

  function focusAgent(id) {
    let list = agentsIn(cur);
    if (!list.some(a => a.id === id)) { cur = ALL; renderAll(); }
    const L = layoutFor(cur, id);
    if (L.min) { L.min = false; save(); renderDesk(); }
    setFocus(id);
    const r = panes.get(id); if (r) { r.el.classList.remove('flash'); void r.el.offsetWidth; r.el.classList.add('flash'); }
  }

  function updatePaneInfo(rec, a) {
    const p = rec.el, c = rec.cache;
    const set = (key, sel, val, prop = 'innerHTML') => { if (c[key] !== val) { c[key] = val; $(sel, p)[prop] = val; } };
    const [stl, stc] = statusInfo(a);
    set('title', '.title', a.name + '  ·  ' + a.project, 'textContent');
    set('badge', '.badge', a.entry === 'app' ? 'APP' : 'CLI', 'textContent');
    set('fav', '.b-fav', a.fav ? '★' : '☆', 'textContent');
    if (c.favc !== !!a.fav) { c.favc = !!a.fav; $('.b-fav', p).classList.toggle('on', !!a.fav); }
    set('tgs', '.tgs', tagChips(a));
    if (c.entry !== a.entry) { c.entry = a.entry; $('.badge', p).className = 'badge ' + a.entry; }
    set('st', '.status', stl, 'textContent');
    if (c.stc !== stc) { c.stc = stc; $('.status', p).className = 'status ' + stc; }
    set('act', '.act', actionHtml(a));
    const al = a.alert && !a.ended ? a.alert : null;
    const alHtml = al ? ({ stuck: '⚠ ', waiting: '✋ ', errors: '☠ ', permission: '❓ ' }[al.kind] || '⚠ ') + esc(al.text) + (al.kind === 'permission' ? ' — <b>vá até o terminal / app do Claude para aprovar</b>' : '') : '';
    if (c.al !== alHtml) { c.al = alHtml; const b = $('.alertbar', p); b.innerHTML = alHtml; b.classList.toggle('hidden', !al); b.classList.toggle('ask', !!al && al.kind === 'permission'); p.classList.toggle('alerting', !!al); }
    const cat = rec.scene.goalCat();
    const where = a.ended ? 'BAU DO TESOURO' : a.status === 'idle' ? 'DESCANSANDO' : a.status === 'busy' && !a.pendingTool ? 'PENSANDO' : (window.STATION_NAMES[cat] || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
    set('where', '.where', where, 'textContent');
    renderFeed(rec, a);
    const lv = level(a);
    set('lv', '.lv', `LV ${lv.lv}  ${S.CREATURES[rec.scene.creature].label.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase()}`, 'textContent');
    set('sc', '.sc', `★ ${lv.xp}`, 'textContent');
    const xpw = lv.pct.toFixed(0) + '%';
    if (c.xpw !== xpw) { c.xpw = xpw; $('.bar.xp i', p).style.width = xpw; }
    const max = a.ctx > 200000 ? 1000000 : 200000;
    const cw = Math.min(100, (a.ctx / max) * 100).toFixed(0) + '%';
    if (c.cw !== cw) { c.cw = cw; const i = $('.bar.ctx i', p); i.style.width = cw; i.style.background = a.ctx / max > 0.8 ? 'var(--red)' : ''; }
    set('ctxl', '.ctxl', 'CTX ' + fmtK(a.ctx), 'textContent');
    set('stats', '.stats', `${modelHtml(a)}⚔ <b>${a.tools}</b> ações · ☠ <b>${a.errors}</b> · ⏱ <b>${fmtDur(Date.now() - a.startedAt)}</b>` +
      (a.minions && a.minions.length ? ` · ✦ <b>${a.minions.length}</b> subagente(s)` : '') + ` · PID ${a.pid}` + costHtml(a.id));
    p.title = a.cwd;
  }

  function renderDesk() {
    const list = agentsIn(cur);
    const ids = new Set(list.map(a => a.id));
    // remove panes que saíram
    for (const [id, r] of panes) if (!ids.has(id)) { r.el.remove(); panes.delete(id); }
    const desk = $('#desk');
    let needTile = false;
    for (const a of list) {
      let rec = panes.get(a.id);
      if (!rec) { rec = createPane(a); desk.appendChild(rec.el); }
      const L = layoutFor(cur, a.id);
      if (L.x < 0) needTile = true;
      rec.scene.update(a);
      updatePaneInfo(rec, a);
    }
    if (needTile) tile(cur);
    for (const a of list) applyLayout(a.id);
    renderDock(list);
    // estado vazio
    const empty = $('#empty');
    const visible = list.filter(a => !layoutFor(cur, a.id).min).length;
    const others = agents.filter(a => !a.ended && !list.includes(a));
    const ekey = !list.length ? cur + '|empty|' + others.map(a => a.id + a.name).join(',') : !visible ? 'min' : 'none';
    if (empty._key !== ekey) {
      empty._key = ekey;
      if (!list.length) {
        empty.classList.remove('hidden');
        let h = `<canvas width="16" height="16" id="empty-spr"></canvas>`;
        if (cur === ALL) h += `<h2>NENHUM AGENTE EM JOGO</h2><div>Inicie um agente aqui ou pelo Claude Code (terminal ou app):<br>o herói aparece em tempo real.</div><div class="ebtns"><button class="go" data-act="launch">▶ INICIAR NOVO AGENTE</button></div>`;
        else {
          h += `<h2>ÁREA "${esc(wsGet(cur).name.toUpperCase())}" VAZIA</h2><div>Coloque agentes que já estão rodando ou inicie um novo direto nesta área.</div><div class="ebtns"><button class="go" data-act="launch">▶ INICIAR NOVO AGENTE AQUI</button></div>`;
          if (others.length) h += `<div class="pick"><div class="grp">AGENTES RODANDO — CLIQUE PARA TRAZER</div>` + others.map(a => `<div class="pk" data-add="${esc(a.id)}"><b>+</b> ${esc(a.name)} <span>${esc(a.project)}${wsNameOf(a.id) ? ' · em ' + esc(wsNameOf(a.id)) : ''}</span></div>`).join('') + `</div>`;
          h += `<div class="hint">Dica: arraste um item da PARTY (à esquerda) ou a barra de uma janela até esta aba.</div>`;
        }
        empty.innerHTML = h;
        const cv = $('#empty-spr'); cv._id = 'empty-' + cur; drawMini(cv, 0); minis.add(cv);
      } else if (!visible) {
        empty.classList.remove('hidden');
        empty.innerHTML = `<h2>TODAS AS JANELAS MINIMIZADAS</h2><div>Clique num herói no dock abaixo para restaurar.</div>`;
      } else empty.classList.add('hidden');
    }
  }

  function renderDock(list) {
    const d = $('#dock-items'); d.innerHTML = '';
    for (const a of list) {
      const L = layoutFor(cur, a.id);
      const it = el('div', 'dock-item');
      it.appendChild(miniCanvas(a.id));
      const [, stc] = statusInfo(a);
      const sd = el('span', 'sd ' + stc);
      it.appendChild(sd);
      it.appendChild(el('span', '', esc(a.name)));
      it.style.opacity = L.min ? '1' : '.55';
      it.title = L.min ? 'Restaurar' : 'Minimizar';
      it.onclick = () => { L.min = !L.min; L.max = false; save(); renderDesk(); if (!L.min) setFocus(a.id); };
      it.oncontextmenu = e => { e.preventDefault(); agentMenu(e.clientX, e.clientY, a); };
      d.appendChild(it);
    }
  }

  function renderScore() {
    const live = agents.filter(a => !a.ended);
    const busy = live.filter(a => a.status === 'busy').length;
    const idle = live.filter(a => a.status === 'idle').length;
    const other = live.length - busy - idle;
    const xp = live.reduce((s, a) => s + level(a).xp, 0);
    const subs = live.reduce((s, a) => s + (a.minions ? a.minions.length : 0), 0);
    $('#scoreboard').innerHTML =
      `<span>PARTY <b>${live.length}</b></span><span class="busy">▶ <b>${busy}</b></span><span class="idle">Z <b>${idle}</b></span>` +
      (other ? `<span>! <b>${other}</b></span>` : '') + (subs ? `<span>✦ <b>${subs}</b></span>` : '') + `<span class="xp">★ <b>${xp}</b></span>`;
  }

  function renderAll() {
    agents.forEach(a => byId.set(a.id, a));
    renderTabs(); renderRoster(); renderDesk(); renderScore();
  }

  // ---------------- menus / opções ----------------
  function showMenu(x, y, items) {
    const m = $('#menu'); m.innerHTML = '';
    for (const it of items) {
      const d = el('div', 'mi' + (it.sep ? ' sep' : '') + (it.head ? ' head' : ''));
      if (it.head) d.textContent = it.head.toUpperCase();
      else if (!it.sep) { d.textContent = it.label; d.onclick = () => { hideMenu(); it.fn(); }; }
      m.appendChild(d);
    }
    m.classList.remove('hidden');
    const r = m.getBoundingClientRect();
    m.style.left = Math.min(x, innerWidth - r.width - 8) + 'px';
    m.style.top = Math.min(y, innerHeight - r.height - 8) + 'px';
  }
  function hideMenu() { $('#menu').classList.add('hidden'); }

  function openSettings(ws) {
    const s = $('#settings');
    const st = store.settings;
    const chk = (k, label) => `<label><input type="checkbox" data-k="${k}" ${st[k] ? 'checked' : ''}> ${label}</label>`;
    let html = `<h3>OPÇÕES</h3>` +
      chk('overlayOnMinimize', 'Mostrar widget flutuante ao minimizar') +
      '<h3 style="margin-top:14px">NOTIFICAÇÕES</h3>' +
      chk('notifyDone', 'Quando um agente terminar') +
      chk('notifyWaiting', 'Quando um agente precisar de você') +
      chk('notifyStuck', 'Quando parecer travado') +
      `<label class="sub">…sem atividade por <input type="number" id="opt-stuck" min="1" max="120" value="${st.stuckMinutes || 5}"> min</label>` +
      chk('notifyErrors', 'Quando errar 3+ vezes seguidas') +
      chk('notifyCrash', 'Quando fechar no meio do trabalho') +
      chk('notifyLimit', 'Quando um limite do plano passar de 75% / 90%') +
      chk('notifyMedal', 'Quando desbloquear uma conquista') +
      chk('notifySensitive', 'Quando mexer em arquivo sensível (.env, chaves…)') +
      `<label class="sub">"Aprovar?" aparece após <input type="number" id="opt-perm" min="5" max="600" value="${st.permissionSeconds || 20}"> s parado</label>` +
      '<button id="opt-test" style="margin:4px 0 8px">🔔 TESTAR NOTIFICAÇÃO</button>' +
      '<h3 style="margin-top:10px">GERAL</h3>' +
      chk('sound', 'Efeitos sonoros 8-bit') +
      chk('closeToTray', 'Fechar (✕) manda para a bandeja') +
      chk('overlayCompact', 'Widget compacto (só os bichinhos)') +
      chk('autoUpdate', 'Atualizar automaticamente') +
      '<div class="opt-btns"><button id="opt-upd">⬆ PROCURAR ATUALIZAÇÃO</button><button id="opt-notes">📜 NOVIDADES</button><button id="opt-intro">❔ TUTORIAL</button></div>' +
      '<div class="opt-note">🔒 Telemetria zero: o Agent Arcade só lê arquivos do Claude Code no seu PC. Nada é enviado para lugar nenhum; a única conexão é a busca de atualizações no GitHub (dá para desligar acima).</div>' +
      `<label><input type="checkbox" id="opt-roster" ${store.ui.rosterHidden ? '' : 'checked'}> Mostrar painel PARTY</label>`;
    const w = ws || wsGet(cur);
    if (w) html += `<div class="ws-rule">Regra automática da área <b>${esc(w.name)}</b>: agentes cujo nome ou pasta contém este texto entram sozinhos.<input type="text" id="opt-rule" placeholder="ex.: meu-projeto" value="${esc(w.match || '')}"></div>`;
    s.innerHTML = html;
    s.classList.remove('hidden');
    s.querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { st[i.dataset.k] = i.checked; window.arcade.setSetting(i.dataset.k, i.checked); });
    $('#opt-stuck').onchange = e => { const v = Math.max(1, Math.min(120, +e.target.value || 5)); st.stuckMinutes = v; window.arcade.setSetting('stuckMinutes', v); };
    $('#opt-test').onclick = () => window.arcade.testNotify();
    $('#opt-upd').onclick = () => { window.arcade.updateCheck(); toast('ATUALIZAÇÃO', 'Procurando versão nova no GitHub…'); };
    $('#opt-notes').onclick = async () => { const n = await window.arcade.getNotes(); s.classList.add('hidden'); showNotes(n.version, n.notes); };
    $('#opt-intro').onclick = () => { s.classList.add('hidden'); showIntro(); };
    $('#opt-perm').onchange = e => { const v = Math.max(5, Math.min(600, +e.target.value || 20)); st.permissionSeconds = v; window.arcade.setSetting('permissionSeconds', v); };
    $('#opt-roster').onchange = e => { store.ui.rosterHidden = !e.target.checked; $('#roster').classList.toggle('collapsed', store.ui.rosterHidden); save(); };
    const rule = $('#opt-rule');
    if (rule) { rule.oninput = () => { w.match = rule.value; save(); renderAll(); }; if (ws) rule.focus(); }
  }

  function toast(title, body, kind, id) {
    const t = el('div', 'toast' + (kind ? ' k-' + kind : ''), `<b>${esc(title)}</b>${esc(body).replace(/\n/g, '<br>')}`);
    if (id) { t.style.pointerEvents = 'auto'; t.style.cursor = 'pointer'; t.onclick = () => { focusAgent(id); t.remove(); }; }
    $('#toast-area').appendChild(t);
    setTimeout(() => t.remove(), kind && kind !== 'done' ? 9000 : 4500);
  }

  // ---------------- central de notificações (sino) ----------------
  let alertLog = [], unread = 0;
  const KIND_LABEL = { sensitive: 'ARQUIVO SENSÍVEL', update: 'ATUALIZAÇÃO', permission: 'APROVAR?', limit: 'LIMITE', medal: 'CONQUISTA', done: 'TERMINOU', waiting: 'PRECISA DE VOCÊ', stuck: 'TRAVADO?', errors: 'ERROS', crash: 'FECHOU', test: 'TESTE' };
  function renderBell() {
    const n = $('#bell-n'); n.textContent = unread; n.classList.toggle('hidden', !unread);
    const b = $('#bell'); if (b.classList.contains('hidden')) return;
    b.innerHTML = '<h3>NOTIFICAÇÕES</h3>' + (alertLog.length ? alertLog.slice().reverse().map((al, i) => `<div class="bi k-${al.kind}" data-id="${esc(al.id || '')}"><div class="bh"><span class="bk">${KIND_LABEL[al.kind] || al.kind}</span> ${esc(al.name || '')} <span class="tm">${hhmm(al.ts)}</span></div><div class="bb">${esc(al.body).replace(/\n/g, '<br>')}</div></div>`).join('') : '<div class="none">Nada por aqui ainda.</div>');
  }
  function onAlert(al, fresh) {
    alertLog.push(al); if (alertLog.length > 50) alertLog.shift();
    if (fresh) {
      unread++;
      if (al.notify) { toast(al.title, al.body, al.kind, al.id); blip(al.kind === 'done' ? 'done' : al.kind === 'medal' ? 'medal' : al.kind === 'test' ? 'tool' : al.kind === 'permission' ? 'ask' : 'err'); }
      if (al.kind === 'medal' && !$('#medals').classList.contains('hidden')) renderMedals();
      const r = al.id && panes.get(al.id); if (r) { r.el.classList.remove('flash'); void r.el.offsetWidth; r.el.classList.add('flash'); }
    }
    renderBell();
  }

  // ---------------- som 8-bit (opcional) ----------------
  let actx = null, lastBlip = 0;
  function blip(kind) {
    if (!store.settings.sound) return;
    const now = performance.now();
    if (kind === 'tool' && now - lastBlip < 250) return;
    lastBlip = now;
    actx = actx || new AudioContext();
    const notes = kind === 'done' ? [523, 659, 784, 1047] : kind === 'medal' ? [784, 784, 784, 1047, 0, 932, 1047, 1319] : kind === 'ask' ? [880, 0, 880, 1175] : kind === 'err' ? [220, 165] : [988, 1319];
    notes.forEach((f, i) => {
      if (!f) return;
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(0.04, actx.currentTime + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + i * 0.07 + 0.09);
      o.connect(g).connect(actx.destination);
      o.start(actx.currentTime + i * 0.07); o.stop(actx.currentTime + i * 0.07 + 0.1);
    });
  }

  // ---------------- loop de animação ----------------
  let last = performance.now(), acc = 0, miniT = 0, miniF = 0;
  const STEP = 1 / 15; // lógica a 15 fps: suficiente para pixel-art e barato
  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden) { last = now; return; }
    let dt = Math.min(0.25, (now - last) / 1000); last = now;
    acc += dt;
    if (acc < STEP) return;
    const d = acc; acc = 0;
    for (const [id, r] of panes) {
      if (r.el.classList.contains('hidden')) continue;
      r.scene.step(d);
      r.scene.draw();
    }
    stepSquad(d);
    if (RP.scene) { stepReplay(d); RP.scene.step(d); RP.scene.draw(); }
    miniT += d;
    if (miniT > 0.35) { miniT = 0; miniF ^= 1; for (const cv of minis) { if (!cv.isConnected) minis.delete(cv); else drawMini(cv, miniF); } }
  }

  // ---------------- iniciar novo agente / adicionar existente ----------------
  function openLaunch(wsId) {
    const dlg = $('#launch');
    const sel = $('#l-ws');
    sel.innerHTML = wsList().map(w => `<option value="${esc(w.id)}">${esc(w.id === ALL ? 'Nenhuma (só TODOS)' : w.name)}</option>`).join('');
    sel.value = wsId || cur;
    const dirs = [...new Set([...(store.recentDirs || []), ...agents.map(a => a.cwd)].filter(Boolean))];
    $('#l-dirs').innerHTML = dirs.map(d => `<option value="${esc(d)}">`).join('');
    const ws = wsGet(sel.value);
    const guess = ws && ws.match ? dirs.find(d => d.toLowerCase().includes(ws.match.toLowerCase())) : null;
    $('#l-dir').value = guess || (store.recentDirs && store.recentDirs[0]) || dirs[0] || '';
    $('#l-prompt').value = '';
    dlg.classList.remove('hidden');
    $('#l-prompt').focus();
  }
  async function doLaunch() {
    const cwd = $('#l-dir').value.trim();
    const prompt = $('#l-prompt').value.trim();
    const ws = $('#l-ws').value;
    if (!cwd) { $('#l-dir').focus(); return; }
    const r = await window.arcade.launch({ cwd, prompt, ws, perm: $('#l-perm').value });
    if (!r.ok) { toast('ERRO AO INICIAR', r.error || 'falhou'); return; }
    store.recentDirs = [cwd, ...(store.recentDirs || []).filter(d => d.toLowerCase() !== cwd.toLowerCase())].slice(0, 12);
    window.arcade.setStore({ recentDirs: store.recentDirs });
    $('#launch').classList.add('hidden');
    toast('AGENTE INICIADO', 'Um terminal abriu com o Claude Code. O herói entra na área em instantes.');
    if (ws !== ALL) { cur = ws; renderAll(); }
  }
  function addPicker(x, y) {
    const others = agents.filter(a => !a.ended && !agentsIn(cur).includes(a));
    const items = [{ head: 'TRAZER PARA ' + (cur === ALL ? 'TODOS' : wsGet(cur).name) }];
    if (cur === ALL) items.push({ label: 'Escolha uma área (aba) primeiro', fn: () => {} });
    else if (!others.length) items.push({ label: 'Todos os agentes já estão aqui', fn: () => {} });
    else for (const a of others) items.push({ label: '+ ' + a.name + '  (' + a.project + ')', fn: () => moveAgent(a.id, cur) });
    items.push({ sep: 1 }, { label: '▶ Iniciar novo agente…', fn: () => openLaunch(cur) });
    showMenu(x, y, items);
  }

  // ---------------- limites do plano e custo ----------------
  let usage = null, usageBy = new Map();
  const usdE = (v, est) => est ? `<span title="Preço estimado: este modelo ainda não está na tabela do app">≈ ${usd(v)}</span>` : usd(v);
  // modelo na cor do estandarte + nível de esforço
  function modelHtml(a) {
    const m = S.model(a.model), e = S.effort(a.effort);
    return (m ? `<b style="color:${m.color}">⚑ ${esc(m.name)}</b>` : a.model ? esc(shortModel(a.model)) : '') + (e ? ` <b>${e.label}</b>` : '') + (m || a.model || e ? ' · ' : '');
  }
  const usd = v => v == null ? '—' : v >= 100 ? 'US$ ' + v.toFixed(0) : v >= 10 ? 'US$ ' + v.toFixed(1) : 'US$ ' + v.toFixed(2);
  const pctS = v => v == null ? '—' : v < 0.1 && v > 0 ? '<0,1%' : v.toFixed(v < 10 ? 1 : 0).replace('.', ',') + '%';
  function untilS(t) {
    const ms = t - Date.now(); if (ms <= 0) return 'agora';
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    return h >= 24 ? Math.floor(h / 24) + 'd ' + (h % 24) + 'h' : h ? h + 'h' + String(m).padStart(2, '0') : m + ' min';
  }
  const whenS = t => new Date(t).toLocaleString('pt-BR', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  const lvlCls = p => p >= 90 ? 'crit' : p >= 75 ? 'warn' : '';
  // previsão: no ritmo médio desta janela, quanto vai dar até a renovação e quando estoura
  function forecast(w) {
    if (!w || w.pct == null) return null;
    const now = Date.now(), el = Math.max(60000, now - w.start), len = w.end - w.start;
    if (w.pct < 0.5 || el < 10 * 60000) return null;
    const proj = w.pct * len / el;
    const hit = w.pct >= 100 ? now : proj > 100 ? w.start + el * 100 / w.pct : 0;
    return { proj, hit };
  }
  function costHtml(id) {
    const s = usageBy.get(id); if (!s) return '';
    return ` · <span class="coin">🪙 <b>${usdE(s.cost, s.est)}</b></span>` + (s.p5 != null ? ` · 5h <b>${pctS(s.p5)}</b>` : '') + (s.p7 != null ? ` · sem <b>${pctS(s.p7)}</b>` : '');
  }
  function renderLimits() {
    const box = $('#limits');
    if (!usage || (!usage.five && !usage.seven)) { box.innerHTML = usage ? `<span class="lm">🪙 <b>${usd(usage.today && usage.today.c)}</b> hoje</span>` : ''; return; }
    const m = (lbl, w) => {
      if (!w) return '';
      const p = w.pct == null ? 0 : w.pct;
      return `<span class="lm"><span class="ll">${lbl}</span><span class="lb"><i class="${lvlCls(p)}" style="width:${Math.min(100, p)}%"></i></span><b>${w.pct == null ? '—' : Math.round(p) + '%'}</b></span>`;
    };
    box.innerHTML = m('5H', usage.five) + m('SEMANA', usage.seven) + `<span class="lm">🪙 <b>${usd(usage.today && usage.today.c)}</b> hoje</span>`;
    if (!$('#usage').classList.contains('hidden')) renderUsage();
  }
  function renderUsage() {
    const u = usage, box = $('#usage');
    if (!u) { box.innerHTML = '<h3>LIMITES DO PLANO</h3><div class="none">Calculando…</div>'; return; }
    const o = u.official;
    const meter = (title, w, offW) => {
      if (!w) return '';
      const p = w.pct, f = forecast(w);
      let fc = '';
      if (f) fc = f.hit ? `<div class="fc crit">⚠ Neste ritmo o limite acaba por volta de <b>${whenS(f.hit)}</b> (renova ${whenS(w.end)})</div>`
        : `<div class="fc">📈 Neste ritmo: ~<b>${Math.round(f.proj)}%</b> quando renovar</div>`;
      return `<div class="um"><div class="uh"><b>${title}</b><span class="up ${lvlCls(p || 0)}">${p == null ? '—' : pctS(p)}</span></div>` +
        `<div class="ub"><i class="${lvlCls(p || 0)}" style="width:${Math.min(100, p || 0)}%"></i></div>` +
        `<div class="ud">Renova em <b>${untilS(w.end)}</b> (${whenS(w.end)}) · gasto na janela: ${usd(w.cost)}${w.empty ? ' · janela ainda não começou' : ''}</div>` +
        `<div class="ud dim">${w.official && offW ? `Oficial: ${pctS(offW.pct)} às ${hhmm(o.fetchedAt).slice(0, 5)}` + (Math.abs((p || 0) - offW.pct) >= 0.1 ? ' + estimativa do que veio depois' : '') : 'Estimativa local (o Claude Code ainda não atualizou esta janela)'}</div>${fc}</div>`;
    };
    let html = '<h3>📊 LIMITES DO PLANO <button id="u-report" title="Salvar um relatório HTML do dia">📄 EXPORTAR RELATÓRIO</button></h3>';
    html += meter('SESSÃO (5 HORAS)', u.five, o && o.five) + meter('SEMANAL (TODOS OS MODELOS)', u.seven, o && o.seven);
    if (o && o.scoped && o.scoped.length) html += '<div class="ud">' + o.scoped.map(s => `Semanal só ${esc(s.name || 'modelo')}: <b>${pctS(s.pct)}</b>`).join(' · ') + '</div>';
    if (o && o.breakdown && o.breakdown.length) {
      html += '<div class="grp">DE ONDE VEIO O USO SEMANAL</div><div class="bd">' + o.breakdown.filter(b => b.pct > 0 || b.key === 'claude_code').map(b => `<span><b>${esc(b.name)}</b> ${b.pct}%</span>`).join('') + '</div>';
    }
    // custo por dia
    const days = u.days || [], mx = Math.max(1, ...days.map(d => d.c));
    html += `<div class="grp">CUSTO EQUIVALENTE EM API — HOJE ${usd(u.today && u.today.c)}</div><div class="days">` + days.map(d => {
      const dt = new Date(d.day), lbl = dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '').slice(0, 3).toUpperCase();
      return `<div class="dc" title="${dt.toLocaleDateString('pt-BR')}: ${usd(d.c)} · ${fmtK(d.t)} tokens"><span class="dv">${d.c >= 1 ? Math.round(d.c) : d.c.toFixed(1)}</span><i style="height:${Math.max(2, d.c / mx * 54)}px"></i><span class="dl">${lbl}</span></div>`;
    }).join('') + '</div>';
    // sessões
    const ss = (u.sessions || []).filter(s => s.c7 > 0 || s.c5 > 0 || byId.has(s.sid)).sort((a, b) => (b.c5 - a.c5) || (b.c7 - a.c7)).slice(0, 25);
    html += '<div class="grp">QUANTO CADA SESSÃO GASTOU DOS LIMITES</div><table class="ut"><tr><th>SESSÃO</th><th>CUSTO</th><th>5H</th><th>SEMANA</th><th></th></tr>' +
      ss.map(s => {
        const a = byId.get(s.sid), name = a ? a.name : (s.title || s.sid.slice(0, 8));
        const proj = (s.cwd || '').split(/[\\/]/).pop();
        return `<tr data-sid="${esc(s.sid)}" class="${a && !a.ended ? 'live' : ''}"><td><span class="nm">${a && !a.ended ? '● ' : ''}${esc(name)}</span><span class="pj">${esc(proj)}</span></td><td>${usdE(s.c7 || s.cost, s.est)}</td>` +
          `<td><span class="mini"><i style="width:${Math.min(100, (s.p5 || 0) / Math.max(1, u.five && u.five.pct || 1) * 100)}%"></i></span>${pctS(s.p5)}</td><td>${pctS(s.p7)}</td><td><button data-rps="${esc(s.sid)}" title="Replay">⏯</button></td></tr>`;
      }).join('') + '</table>';
    const est = [...new Set(ss.map(s => s.est).filter(Boolean))];
    if (est.length) html += `<div class="note">≈ Preço estimado para ${est.map(m => esc((S.model(m) || { name: m }).name)).join(', ')}: modelo mais novo que a tabela do app.</div>`;
    html += '<div class="note">Os percentuais oficiais vêm do próprio Claude Code (atualizados quando ele consulta o servidor). O custo de cada sessão é calculado pelos tokens do histórico com a tabela de preços da API; a fatia de cada sessão no limite é uma estimativa proporcional a esse consumo.</div>';
    box.innerHTML = html;
  }

  // ---------------- conquistas ----------------
  async function renderMedals() {
    const list = await window.arcade.getMedals();
    const got = list.filter(m => m.ts).length;
    $('#medals').innerHTML = `<h3>🏅 CONQUISTAS ${got}/${list.length}</h3><div class="mg">` + list.map(m =>
      `<div class="md ${m.ts ? 'on' : ''}" title="${m.ts ? 'Desbloqueada em ' + new Date(m.ts).toLocaleString('pt-BR') : 'Bloqueada'}"><span class="mi">${m.ts ? m.icon : '🔒'}</span><b>${esc(m.name)}</b><span>${esc(m.desc)}</span></div>`).join('') + '</div>';
  }

  // ---------------- replay da sessão ----------------
  const RP = { ev: [], all: [], i: 0, playing: false, acc: 0, scene: null, id: null, tools: 0, errs: 0 };
  async function openReplay(id) {
    const a = byId.get(id);
    const dlg = $('#replay'); dlg.classList.remove('hidden');
    $('.rt', dlg).textContent = '⏯ REPLAY — carregando…';
    $('.rlist', dlg).innerHTML = ''; $('.rcard', dlg).innerHTML = '';
    const r = await window.arcade.getReplay(id);
    if (!r || !r.ok) { $('.rt', dlg).textContent = '⏯ REPLAY — ' + ((r && r.error) || 'falhou'); return; }
    RP.id = id; RP.all = r.log; RP.name = a ? a.name : (r.title || id.slice(0, 8));
    const us = usageBy.get(id);
    $('.rt', dlg).textContent = `⏯ REPLAY — ${RP.name}  ·  ${r.log.filter(e => e.k === 'tool').length} ações · ${r.errors} erros` + (us ? ' · ' + (us.est ? '≈ ' : '') + usd(us.cost) : '');
    const fake = { id, cwd: a ? a.cwd : '', status: 'idle', tools: 0, errors: 0, minions: [], log: [] };
    RP.scene = new window.Scene($('.rstage canvas', dlg), fake);
    const st = $('.rstage', dlg);
    RP.scene.resize(st.clientWidth, st.clientHeight);
    filterReplay();
    seek(0); playReplay(true);
  }
  function filterReplay() {
    const only = $('#rp-onlytools').checked;
    const cur = RP.ev[RP.i];
    RP.ev = only ? RP.all.filter(e => e.k === 'tool') : RP.all;
    const box = $('#replay .rlist');
    box.innerHTML = RP.ev.map((e, i) => `<div class="rl k-${e.k} ${e.st || ''}" data-i="${i}"><span class="tm">${hhmm(e.ts)}</span>${e.k === 'tool' ? `<img src="${iconURL(e.cat)}"><b>${esc(e.name)}</b> ${esc(e.file || e.detail || '')}` : e.k === 'prompt' ? '▸ <b>Você:</b> ' + esc(e.text) : '💬 ' + esc(e.text)}</div>`).join('');
    drawTimeline();
    const ni = cur ? Math.max(0, RP.ev.indexOf(cur)) : 0;
    seek(ni >= 0 ? ni : 0);
  }
  function drawTimeline() {
    const cv = $('#replay .rtl canvas'), w = cv.parentElement.clientWidth || 600;
    cv.width = w; cv.height = 18; const c = cv.getContext('2d');
    c.fillStyle = '#0b0814'; c.fillRect(0, 0, w, 18);
    const col = { write: '#5bd16b', shell: '#ffd23f', read: '#c8c8d8', web: '#4aa3ff', agent: '#b07aff', plan: '#ff7eb6', magic: '#9af0a8' };
    const n = RP.ev.length || 1;
    RP.ev.forEach((e, i) => {
      const x = Math.floor(i / n * w), bw = Math.max(1, Math.ceil(w / n));
      c.fillStyle = e.k === 'prompt' ? '#ff9a3c' : e.k === 'say' ? '#6a5a9a' : e.st === 'err' ? '#e8435a' : col[e.cat] || '#888';
      c.fillRect(x, e.k === 'prompt' ? 0 : 3, bw, e.k === 'prompt' ? 18 : 12);
    });
  }
  function seek(i) {
    if (!RP.ev.length) return;
    RP.i = Math.max(0, Math.min(RP.ev.length - 1, i));
    const e = RP.ev[RP.i], dlg = $('#replay');
    // reconstrói o estado do herói neste ponto
    let tools = 0, errs = 0;
    for (let k = 0; k <= RP.i; k++) { const x = RP.ev[k]; if (x.k === 'tool') { tools++; if (x.st === 'err') errs++; } }
    const last = RP.i === RP.ev.length - 1;
    const fake = { id: RP.id, cwd: '', tools, errors: errs, minions: [], log: [],
      status: last && e.k !== 'tool' ? 'idle' : 'busy', pendingTool: e.k === 'tool',
      lastTool: e.k === 'tool' ? { name: e.name, cat: e.cat, detail: e.detail, ts: RP.i + 1 } : null };
    if (e.k !== 'tool') { for (let k = RP.i; k >= 0; k--) if (RP.ev[k].k === 'tool') { fake.lastTool = { name: RP.ev[k].name, cat: RP.ev[k].cat, detail: RP.ev[k].detail, ts: k + 1 }; break; } }
    RP.scene.update(fake);
    $('.rclock', dlg).textContent = new Date(e.ts).toLocaleString('pt-BR');
    let card = '';
    if (e.k === 'tool') {
      const st = e.st === 'err' ? '<span class="er">✗ ERRO</span>' : e.st === 'ok' ? '<span class="okk">✓ OK</span>' : '<span class="run">● sem resultado</span>';
      card = `<div class="ch"><img src="${iconURL(e.cat)}"> <span class="tn">${esc(e.name)}</span> ${st} <span class="du">${fmtMs(e.dur)}</span> <span class="wh">${esc(window.STATION_NAMES[e.cat] || '')}</span></div>` +
        (e.file ? `<div><b class="fl">${esc(e.file)}</b>${e.add || e.del ? ` <span class="add">+${e.add || 0}</span> <span class="del">−${e.del || 0}</span>` : ''}</div>` : '') +
        (e.detail && e.detail !== e.file ? `<div class="cd">${esc(e.cmd || e.detail)}</div>` : '') + (e.res ? `<div class="evr">↳ ${esc(e.res)}</div>` : '');
    } else if (e.k === 'prompt') card = `<div class="ch">▸ <b>VOCÊ PEDIU</b></div><div class="cp">${esc(e.text)}</div>`;
    else card = `<div class="ch">💬 <b>CLAUDE DISSE</b></div><div class="cp">${esc(e.text)}</div>`;
    $('.rcard', dlg).innerHTML = card;
    $('.rpos', dlg).textContent = `PASSO ${RP.i + 1}/${RP.ev.length} · ⚔ ${tools} · ☠ ${errs}`;
    const tl = $('.rtl', dlg); $('.rcur', dlg).style.left = ((RP.i + 0.5) / RP.ev.length * tl.clientWidth) + 'px';
    const list = $('.rlist', dlg), on = list.querySelector('.rl.on'); if (on) on.classList.remove('on');
    const it = list.children[RP.i]; if (it) { it.classList.add('on'); const lr = list.getBoundingClientRect(), ir = it.getBoundingClientRect(); if (ir.top < lr.top || ir.bottom > lr.bottom) it.scrollIntoView({ block: 'center' }); }
  }
  function playReplay(on) {
    RP.playing = on == null ? !RP.playing : on;
    if (RP.playing && RP.i >= RP.ev.length - 1) seek(0);
    $('#replay [data-rp=play]').textContent = RP.playing ? '⏸ PAUSA' : '▶ PLAY';
  }
  function stepReplay(d) {
    if (!RP.playing || $('#replay').classList.contains('hidden')) return;
    RP.acc += d * (+$('#rp-speed').value || 1);
    if (RP.acc >= 1.1) { RP.acc = 0; if (RP.i >= RP.ev.length - 1) playReplay(false); else { seek(RP.i + 1); blip('tool'); } }
  }
  function closeReplay() { $('#replay').classList.add('hidden'); RP.playing = false; RP.scene = null; }

  // ---------------- esquadrão: todos os subagentes de um herói, ao vivo ----------------
  const SQ = { id: null, sel: null, list: [], cards: new Map(), one: null, timer: 0, busy: false, loaded: false };
  const shortModel = m => String(m || '').replace(/^claude-/, '').replace(/-\d{8}$/, '');
  const usd4 = v => !v ? '' : v < 0.01 ? '< US$ 0.01' : usd(v);
  const SUB_ST = { run: ['TRABALHANDO', 'st-busy'], done: ['CONCLUÍDO', 'st-ended'], stop: ['PAROU', 'st-alert'] };
  const subFake = s => ({ id: s.id, status: s.state === 'run' ? 'busy' : 'idle', ended: s.state === 'done', pendingTool: s.pendingTool, lastTool: s.lastTool, tools: s.tools, errors: s.errors, minions: [], log: [], model: s.model, effort: s.effort });
  function subNow(s) {
    if (s.state === 'done') return '📜 ' + esc(s.result || 'Terminou.');
    if (s.state === 'stop') return 'Sem sinal há mais de 10 min.';
    if (s.pendingTool && s.lastTool) return `<span class="run">●</span> <b>${esc(s.lastTool.name)}</b> ${esc(s.lastTool.detail)}`;
    return s.lastText ? '💬 ' + esc(s.lastText) : 'Pensando…';
  }
  function subStats(s) {
    const c = usd4(s.cost);
    return `${modelHtml(s)}⚔ <b>${s.tools}</b> · ☠ <b>${s.errors}</b> · ⏱ <b>${fmtDur((s.end || Date.now()) - s.start)}</b>` + (c ? ` · <b>${s.est ? '≈ ' : ''}${esc(c)}</b>` : '');
  }
  function openSquad(id, sel) {
    closeSquad();
    SQ.id = id; SQ.sel = sel || null; SQ.loaded = false;
    $('#squad').classList.remove('hidden');
    renderSquad(); pollSquad();
    SQ.timer = setInterval(pollSquad, 500);
  }
  function closeSquad() {
    clearInterval(SQ.timer); SQ.id = null; SQ.sel = null; SQ.list = []; SQ.one = null;
    for (const c of SQ.cards.values()) c.el.remove();
    SQ.cards.clear(); $('#squad').classList.add('hidden');
  }
  async function pollSquad() {
    if (SQ.busy || document.hidden) return;
    SQ.busy = true;
    const id = SQ.id;
    try { const l = await window.arcade.getSquad(id); if (SQ.id === id) { SQ.list = l; SQ.loaded = true; renderSquad(); } } finally { SQ.busy = false; }
  }
  function selectSub(id) { SQ.sel = id; SQ.one = null; renderSquad(); }
  function setHtml(node, html) { if (node._h !== html) { node._h = html; node.innerHTML = html; } }
  function renderSquad() {
    if (!SQ.id) return;
    const dlg = $('#squad'), a = byId.get(SQ.id);
    const run = SQ.list.filter(s => s.state === 'run').length;
    setHtml($('.rt', dlg), `✦ ESQUADRÃO DE ${esc((a ? a.name : '?').toUpperCase())} · <i>${run} EM AÇÃO</i> · ${SQ.list.length - run} JÁ TERMINARAM`);
    const one = SQ.sel && SQ.list.find(s => s.id === SQ.sel);
    $('#sq-back').classList.toggle('hidden', !SQ.sel);
    $('.sq-tog', dlg).classList.toggle('hidden', !!SQ.sel);
    $('.sq-grid', dlg).classList.toggle('hidden', !!SQ.sel);
    $('.sq-one', dlg).classList.toggle('hidden', !SQ.sel);
    if (SQ.sel) { if (one) renderSub(one); return; }
    const list = $('#sq-done').checked ? SQ.list : SQ.list.filter(s => s.state === 'run');
    const ids = new Set(list.map(s => s.id));
    for (const [id, c] of SQ.cards) if (!ids.has(id)) { c.el.remove(); SQ.cards.delete(id); }
    const grid = $('.sq-grid', dlg);
    const none = $('.sq-none', dlg);
    none.classList.toggle('hidden', list.length > 0);
    setHtml(none, !SQ.loaded ? 'Reunindo o esquadrão…' : SQ.list.length ? 'Ninguém em ação agora. Marque "mostrar concluídos" para ver quem já terminou.' : 'Este herói ainda não chamou nenhum subagente.<br>Quando chamar, cada um aparece aqui no próprio cenário, ao vivo.');
    list.forEach((s, i) => {
      let c = SQ.cards.get(s.id);
      if (!c) {
        const e = el('div', 'sq-card', '<div class="sq-bar"><b></b><span class="status"></span></div><div class="sq-scene"><canvas></canvas></div><div class="sq-now"></div><div class="sq-log"></div><div class="sq-st"></div>');
        e.dataset.sub = s.id; e.title = 'Clique para entrar neste subagente';
        grid.appendChild(e);
        c = { el: e, scene: new window.Scene($('canvas', e), subFake(s)) };
        SQ.cards.set(s.id, c);
      }
      if (c.el.style.order !== String(i)) c.el.style.order = i;
      c.el.className = 'sq-card s-' + s.state;
      const b = $('.sq-scene', c.el); c.scene.resize(b.clientWidth, b.clientHeight); c.scene.update(subFake(s));
      setHtml($('.sq-bar b', c.el), esc(s.name));
      const [tx, cls] = SUB_ST[s.state], st = $('.status', c.el); st.textContent = tx; st.className = 'status ' + cls;
      setHtml($('.sq-now', c.el), subNow(s));
      setHtml($('.sq-log', c.el), s.log.filter(e => e.k === 'tool').slice(-4).reverse().map(e => `<div class="${e.st}"><img src="${iconURL(e.cat)}"> <b>${esc(e.name)}</b> ${esc(e.file || e.detail)}</div>`).join(''));
      setHtml($('.sq-st', c.el), subStats(s));
    });
  }
  function renderSub(s) {
    const box = $('#squad .sq-one'), sc = $('.sq-big', box);
    if (!SQ.one) { sc.innerHTML = '<canvas></canvas>'; SQ.one = new window.Scene($('canvas', sc), subFake(s)); }
    SQ.one.resize(sc.clientWidth, sc.clientHeight); SQ.one.update(subFake(s));
    const [tx, cls] = SUB_ST[s.state];
    setHtml($('.sq-head', box), `<b>${esc(s.name)}</b><span class="status ${cls}">${tx}</span><div class="sq-st">${subStats(s)}${s.type ? ' · ' + esc(s.type) : ''}</div>`);
    const files = s.files.map(f => `<span class="sq-f" data-path="${esc(f.path)}" title="${esc(f.path)} — clique para abrir">${f.op === 'read' ? '' : '✎ '}${esc(f.name)}</span>`).join('');
    setHtml($('.sq-info', box), `<h4>MISSÃO</h4><div>${esc(s.task || 'Sem texto da tarefa.')}</div>` + (s.state === 'run' ? `<h4>AGORA</h4><div>${subNow(s)}</div>` : `<h4>RESULTADO</h4><div>${esc(s.result || '—')}</div>`) + (files ? `<h4>ARQUIVOS</h4><div>${files}</div>` : ''));
    setHtml($('.sq-feed', box), logHtml(s.log, 'Missão') || '<div class="none">Nenhuma ação registrada ainda.</div>');
  }
  function stepSquad(d) {
    if (!SQ.id) return;
    if (SQ.sel) { if (SQ.one) { SQ.one.step(d); SQ.one.draw(); } return; }
    const g = $('#squad .sq-grid').getBoundingClientRect();
    for (const c of SQ.cards.values()) {
      const r = c.el.getBoundingClientRect();
      if (r.bottom < g.top || r.top > g.bottom) continue; // fora da tela: não gasta CPU
      c.scene.step(d); c.scene.draw();
    }
  }

  // ---------------- atualização ----------------
  let updCount = null;
  function renderUpdate(u) {
    const b = $('#upd'); if (!u) return;
    clearInterval(updCount);
    let html = '';
    if (u.status === 'downloading') html = `⬆ Baixando a versão <b>${esc(u.next)}</b>… ${u.progress || 0}%<span class="pb"><i style="width:${u.progress || 0}%"></i></span>`;
    else if (u.status === 'available' && u.portable) html = `⬆ Versão <b>${esc(u.next)}</b> disponível. <button data-u="get" class="go">BAIXAR</button>`;
    else if (u.status === 'ready' && !u.postponed) {
      let n = 20; html = `⬆ Versão <b>${esc(u.next)}</b> pronta. Atualizando em <b class="cd">${n}</b> s e reabrindo… <button data-u="now" class="go">ATUALIZAR AGORA</button><button data-u="later">DEPOIS</button><button data-u="notes">NOVIDADES</button>`;
      updCount = setInterval(() => { n = Math.max(0, n - 1); const cd = $('#upd .cd'); if (cd) cd.textContent = n; }, 1000);
    } else if (u.status === 'ready') html = `⬆ Versão <b>${esc(u.next)}</b> será instalada quando você sair do app. <button data-u="now" class="go">ATUALIZAR AGORA</button>`;
    b.innerHTML = html ? '<span class="utx">' + html.replace(/<button/, '</span><button') : ''; b.classList.toggle('hidden', !html); b._u = u;
  }
  function showNotes(version, notes, title) {
    const md = String(notes || 'Sem notas para esta versão.');
    const html = esc(md).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').split('\n').map(l => l.startsWith('- ') ? `<li>${l.slice(2)}</li>` : l ? `<p>${l}</p>` : '').join('');
    $('#notes .sc-body').innerHTML = `<h2>${esc(title || 'NOVIDADES')}</h2><div class="ver">VERSÃO ${esc(version)}</div><ul>${html}</ul><button id="n-ok" class="go">OK, VAMOS LÁ!</button>`;
    $('#notes').classList.remove('hidden');
    $('#n-ok').onclick = () => $('#notes').classList.add('hidden');
    blip('medal');
  }

  // ---------------- primeira execução guiada ----------------
  const INTRO = [
    'Olá, aventureiro! Eu sou o guardião do <b>Agent Arcade</b>. Aqui cada agente do Claude Code (terminal ou app) vira um herói trabalhando na sua própria oficina.',
    'À esquerda fica a <b>PARTY</b>: todos os agentes rodando agora. Clique com o botão direito para favoritar ★, colocar etiquetas ou ver o replay.',
    'As <b>abas</b> no topo são áreas de trabalho. Arraste um herói até uma aba para organizá-lo. Cada janela pode ser movida, redimensionada, maximizada ou minimizada.',
    'Cada herói vai até a estação da ferramenta que está usando: estante = lendo, mesa = editando, terminal = comandos. Uma placa <b>?</b> laranja quer dizer que ele espera sua aprovação.',
    'No topo ficam os <b>limites do plano</b> (5 horas e semanal) e o custo de hoje. Clique ali para ver quanto cada sessão gastou e a previsão de quando o limite acaba.',
    'Minimizou? Aparece um <b>widget</b> pequeno, sempre visível. O ícone também fica na bandeja do Windows, perto do relógio. Tudo roda só no seu PC: <b>nenhum dado sai daqui</b>.',
  ];
  let introI = 0;
  function showIntro() {
    introI = 0; $('#intro').classList.remove('hidden'); renderIntro();
  }
  function renderIntro() {
    $('#intro .itx').innerHTML = INTRO[introI];
    $('#intro .istep').textContent = `${introI + 1}/${INTRO.length}`;
    $('#i-next').textContent = introI === INTRO.length - 1 ? 'COMEÇAR!' : 'PRÓXIMO ▶';
    const cv = $('#intro canvas'), c = cv.getContext('2d'); c.clearRect(0, 0, 16, 16); c.drawImage(S.creature('wizard', 280, introI & 1, false), 0, 0);
  }
  function endIntro() { $('#intro').classList.add('hidden'); window.arcade.introDone(); }

  // ---------------- relatório ----------------
  async function exportReport() {
    const u = usage || {}, now = new Date();
    const medals = await window.arcade.getMedals();
    const live = agents.filter(a => !a.ended);
    const row = (...c) => '<tr>' + c.map(x => `<td>${x}</td>`).join('') + '</tr>';
    const ss = (u.sessions || []).filter(s => s.today && s.today.c > 0).sort((a, b) => b.today.c - a.today.c);
    const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Agent Arcade — relatório ${now.toLocaleDateString('pt-BR')}</title>
<style>body{font:15px/1.45 system-ui,Segoe UI,sans-serif;background:#120e1c;color:#f4ecdc;max-width:980px;margin:30px auto;padding:0 20px}h1{color:#ffd23f}h2{color:#ffd23f;border-bottom:2px solid #3e3366;padding-bottom:4px;margin-top:30px}table{border-collapse:collapse;width:100%}td,th{padding:5px 8px;border-bottom:1px solid #3e3366;text-align:left;vertical-align:top}th{color:#a99cc9;font-weight:600}.k{display:inline-block;background:#231b3d;padding:10px 16px;margin:0 8px 8px 0}.k b{display:block;font-size:22px;color:#ffd23f}.dim{color:#a99cc9}</style></head><body>
<h1>👾 Agent Arcade — relatório do dia</h1><p class="dim">Gerado em ${now.toLocaleString('pt-BR')}</p>
<div><span class="k">Limite 5h<b>${u.five && u.five.pct != null ? Math.round(u.five.pct) + '%' : '—'}</b></span><span class="k">Limite semanal<b>${u.seven && u.seven.pct != null ? Math.round(u.seven.pct) + '%' : '—'}</b></span><span class="k">Custo hoje (equiv. API)<b>${usd(u.today && u.today.c)}</b></span><span class="k">Tokens hoje<b>${fmtK(u.today && u.today.t)}</b></span><span class="k">Agentes ativos<b>${live.length}</b></span></div>
<h2>Sessões que gastaram hoje</h2><table><tr><th>Sessão</th><th>Projeto</th><th>Custo hoje</th><th>% 5h</th><th>% semana</th></tr>${ss.map(s => { const a = byId.get(s.sid); return row(esc(a ? a.name : s.title || s.sid.slice(0, 8)), esc((s.cwd || '').split(/[\\/]/).pop()), usd(s.today.c), pctS(s.p5), pctS(s.p7)); }).join('') || row('Nada hoje.')}</table>
<h2>Agentes agora</h2><table><tr><th>Agente</th><th>Status</th><th>Ações</th><th>Erros</th><th>Arquivos editados</th><th>Última ação</th></tr>${agents.map(a => row(esc((a.fav ? '★ ' : '') + a.name) + '<br><span class="dim">' + esc(a.cwd) + '</span>', statusInfo(a)[0], a.tools, a.errors, (a.files || []).filter(f => f.op !== 'read').map(f => esc(f.name)).slice(0, 8).join(', ') || '—', a.lastTool ? esc(a.lastTool.name + ' ' + a.lastTool.detail) : '—')).join('')}</table>
<h2>Custo dos últimos 7 dias</h2><table><tr>${(u.days || []).map(d => `<th>${new Date(d.day).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit' })}</th>`).join('')}</tr><tr>${(u.days || []).map(d => `<td>${usd(d.c)}</td>`).join('')}</tr></table>
<h2>Conquistas (${medals.filter(m => m.ts).length}/${medals.length})</h2><p>${medals.filter(m => m.ts).map(m => m.icon + ' ' + esc(m.name)).join(' · ') || '—'}</p>
<p class="dim">Custo = equivalente em preço de API, calculado localmente a partir dos históricos do Claude Code. Nenhum dado sai do seu computador.</p></body></html>`;
    const r = await window.arcade.exportReport(html);
    if (r && r.ok) toast('RELATÓRIO SALVO', r.path);
  }

  // ---------------- inicialização ----------------
  async function init() {
    store = await window.arcade.getStore();
    store.ui = store.ui || {};
    store.layouts = store.layouts || {};
    if (store.ui.rosterHidden) $('#roster').classList.add('collapsed');
    if (store.ui.cur && (store.ui.cur === ALL || wsGet(store.ui.cur))) cur = store.ui.cur;
    const bs = $('#brand-sprite'); bs._id = 'brand'; drawMini(bs, 0);
    agents = await window.arcade.getAgents();
    renderAll();

    window.arcade.onAgents(list => {
      const prevTools = new Map(agents.map(a => [a.id, a.tools]));
      const prevErr = new Map(agents.map(a => [a.id, a.errors]));
      agents = list; byId = new Map(list.map(a => [a.id, a]));
      if (list.some(a => prevTools.has(a.id) && a.tools > prevTools.get(a.id))) blip('tool');
      if (list.some(a => prevErr.has(a.id) && a.errors > prevErr.get(a.id))) blip('err');
      // só re-renderiza listas quando a composição muda; senão, atualiza in-place
      const sig = list.map(a => a.id + a.status + (a.ended ? 1 : 0) + a.name).join('|');
      if (sig !== init.sig) { init.sig = sig; renderTabs(); }
      renderRoster();
      renderDesk(); renderScore();
    });
    (await window.arcade.getAlerts()).forEach(al => onAlert(al, false));
    window.arcade.onAlert(al => onAlert(al, true));
    $('#btn-bell').onclick = e => { e.stopPropagation(); const b = $('#bell'); b.classList.toggle('hidden'); unread = 0; renderBell(); };
    $('#bell').addEventListener('click', e => { const it = e.target.closest('.bi'); if (it && it.dataset.id && byId.has(it.dataset.id)) { focusAgent(it.dataset.id); $('#bell').classList.add('hidden'); } });
    window.arcade.onSettings(s => { store.settings = s; });
    // filtro por favoritos / etiqueta
    renderTagFilter();
    $('#tag-filter').onchange = e => { store.ui.tagFilter = e.target.value; save(); renderAll(); };
    $('#tag-filter').addEventListener('pointerdown', e => e.stopPropagation());
    // atualização
    renderUpdate(await window.arcade.getUpdate());
    window.arcade.onUpdate(renderUpdate);
    $('#upd').addEventListener('click', async e => {
      const b = e.target.closest('[data-u]'); if (!b) return;
      const k = b.dataset.u;
      if (k === 'now' || k === 'get') window.arcade.updateInstall();
      else if (k === 'later') window.arcade.updatePostpone();
      else if (k === 'notes') { const u = $('#upd')._u; showNotes(u.next, u.notes || 'As notas aparecem depois de atualizar.'); }
    });
    // primeira execução / novidades depois de atualizar
    const intro = await window.arcade.getIntro();
    if (intro.firstRun && !window.__noIntro) setTimeout(showIntro, 800);
    else if (intro.updatedFrom) setTimeout(() => showNotes(intro.version, intro.notes, 'ATUALIZADO! ' + intro.updatedFrom + ' → ' + intro.version), 800);
    $('#i-next').onclick = () => { if (introI >= INTRO.length - 1) endIntro(); else { introI++; renderIntro(); } };
    $('#i-skip').onclick = endIntro;
    $('#usage').addEventListener('click', e => { if (e.target.closest('#u-report')) exportReport(); });
    const setUsage = u => { if (!u) return; usage = u; usageBy = new Map((u.sessions || []).map(x => [x.sid, x])); renderLimits(); renderScore(); };
    setUsage(await window.arcade.getUsage());
    window.arcade.onUsage(setUsage);
    setInterval(renderLimits, 30000);
    $('#limits').onclick = e => { e.stopPropagation(); const b = $('#usage'); b.classList.toggle('hidden'); if (!b.classList.contains('hidden')) renderUsage(); };
    $('#usage').addEventListener('click', e => {
      const rp = e.target.closest('[data-rps]'); if (rp) { $('#usage').classList.add('hidden'); return openReplay(rp.dataset.rps); }
      const tr = e.target.closest('tr[data-sid]'); if (tr && byId.has(tr.dataset.sid) && !byId.get(tr.dataset.sid).ended) { $('#usage').classList.add('hidden'); focusAgent(tr.dataset.sid); }
    });
    $('#btn-medals').onclick = e => { e.stopPropagation(); const b = $('#medals'); b.classList.toggle('hidden'); if (!b.classList.contains('hidden')) renderMedals(); };
    $('#rp-close').onclick = closeReplay;
    $('#sq-close').onclick = closeSquad;
    $('#sq-back').onclick = () => selectSub(null);
    $('#sq-done').onchange = renderSquad;
    $('#squad .sq-grid').addEventListener('click', e => { const c = e.target.closest('[data-sub]'); if (c) selectSub(c.dataset.sub); });
    $('#squad .sq-one').addEventListener('click', e => { const f = e.target.closest('[data-path]'); if (f) window.arcade.openPath(f.dataset.path); });
    document.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => {
      const k = b.dataset.rp;
      if (k === 'play') return playReplay();
      playReplay(false);
      seek(k === 'first' ? 0 : k === 'last' ? RP.ev.length - 1 : RP.i + (k === 'next' ? 1 : -1));
    });
    $('#rp-onlytools').onchange = filterReplay;
    $('#replay .rlist').addEventListener('click', e => { const it = e.target.closest('[data-i]'); if (it) { playReplay(false); seek(+it.dataset.i); } });
    const tlSeek = e => { const r = $('#replay .rtl').getBoundingClientRect(); playReplay(false); seek(Math.floor((e.clientX - r.left) / r.width * RP.ev.length)); };
    $('#replay .rtl').addEventListener('pointerdown', e => { tlSeek(e); const mv = ev => tlSeek(ev); addEventListener('pointermove', mv); addEventListener('pointerup', () => removeEventListener('pointermove', mv), { once: true }); });
    window.arcade.onFocusAgent(id => focusAgent(id));

    document.querySelectorAll('[data-win]').forEach(b => b.onclick = () => window.arcade.win(b.dataset.win));
    window.arcade.onWinMax(m => { $('[data-win="max"]').textContent = m ? '❐' : '▢'; });
    $('#btn-launch').onclick = () => openLaunch(cur);
    $('#btn-add').onclick = e => { const r = e.target.getBoundingClientRect(); addPicker(r.left, r.top - 10); };
    $('#l-cancel').onclick = () => $('#launch').classList.add('hidden');
    $('#l-go').onclick = doLaunch;
    $('#l-browse').onclick = async () => { const d = await window.arcade.pickDir($('#l-dir').value); if (d) $('#l-dir').value = d; };
    $('#l-prompt').addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) doLaunch(); });
    $('#empty').addEventListener('click', e => {
      const b = e.target.closest('[data-act="launch"]'); if (b) return openLaunch(cur);
      const pk = e.target.closest('[data-add]'); if (pk) moveAgent(pk.dataset.add, cur);
    });
    window.arcade.onLaunched(({ id, ws }) => {
      if (ws && ws !== ALL && wsGet(ws)) { for (const w of store.workspaces) w.agents = w.agents.filter(x => x !== id); wsGet(ws).agents.push(id); save(); renderAll(); }
      focusAgent(id);
    });
    $('#btn-tile').onclick = () => { for (const a of agentsIn(cur)) { const L = layoutFor(cur, a.id); L.min = false; } tile(cur, true); renderDesk(); };
    $('#btn-settings').onclick = e => { e.stopPropagation(); const s = $('#settings'); if (s.classList.contains('hidden')) openSettings(); else s.classList.add('hidden'); };
    document.addEventListener('pointerdown', e => {
      if (!e.target.closest('#menu')) hideMenu();
      if (!e.target.closest('#bell') && !e.target.closest('#btn-bell')) $('#bell').classList.add('hidden');
      if (!e.target.closest('#usage') && !e.target.closest('#limits')) $('#usage').classList.add('hidden');
      if (!e.target.closest('#medals') && !e.target.closest('#btn-medals')) $('#medals').classList.add('hidden');
      if (!e.target.closest('#settings') && !e.target.closest('#btn-settings') && !e.target.closest('.tab')) $('#settings').classList.add('hidden');
    });
    document.addEventListener('keydown', e => {
      if (e.ctrlKey && /^[1-9]$/.test(e.key)) { const ws = wsList()[+e.key - 1]; if (ws) { cur = ws.id; renderAll(); } }
      if (SQ.id && e.key === 'Escape' && $('#replay').classList.contains('hidden')) { if (SQ.sel) selectSub(null); else closeSquad(); return; }
      if (!$('#replay').classList.contains('hidden')) {
        if (e.key === ' ') { e.preventDefault(); playReplay(); return; }
        if (e.key === 'ArrowRight') { playReplay(false); seek(RP.i + 1); return; }
        if (e.key === 'ArrowLeft') { playReplay(false); seek(RP.i - 1); return; }
        if (e.key === 'Escape') { closeReplay(); return; }
      }
      if (e.key === 'Escape') { hideMenu(); $('#usage').classList.add('hidden'); $('#medals').classList.add('hidden'); $('#settings').classList.add('hidden'); $('#launch').classList.add('hidden'); }
    });
    // relayout ao redimensionar a janela
    let rt; new ResizeObserver(() => { clearTimeout(rt); rt = setTimeout(() => agentsIn(cur).forEach(a => applyLayout(a.id)), 30); }).observe($('#desk'));
    // lembra a área atual
    setInterval(() => { if (store.ui.cur !== cur) { store.ui.cur = cur; save(); } }, 2000);
    // atualiza cronômetros
    setInterval(() => { for (const a of agentsIn(cur)) { const r = panes.get(a.id); if (r) updatePaneInfo(r, a); } }, 1000);
    requestAnimationFrame(loop);
  }
  init();
})();
