(function () {
  const S = window.Sprites;
  const MAX = 7;
  let agents = [], frame = 0;
  const list = document.getElementById('list');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const rows = new Map();
  let compact = false;
  const dur = ms => { const m = Math.floor(ms / 60000); return m < 1 ? 'menos de 1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0'); };

  function act(a) {
    if (a.ended) return 'GAME CLEAR — encerrado';
    if (a.alert) return ({ stuck: '⚠ ', waiting: '✋ ', errors: '☠ ', permission: '❓ ' }[a.alert.kind] || '⚠ ') + a.alert.text;
    if (a.status === 'busy') return a.pendingTool && a.lastTool ? `⚔ ${a.lastTool.name} ${a.lastTool.detail}` : '💭 pensando…';
    if (a.status === 'idle') return '💤 ocioso' + (a.statusSince ? ' há ' + dur(Date.now() - a.statusSince) : '');
    return '❗ ' + a.status;
  }
  const cls = a => a.ended ? 'ended' : a.alert && a.alert.kind === 'permission' ? 'ask' : a.alert ? 'alert' : a.status === 'busy' ? 'busy' : a.status === 'idle' ? 'idle' : 'other';

  const flag = a => { const m = S.model(a.model); return m ? `<span style="color:${m.color}">⚑</span> ` : ''; };
  const about = a => { const m = S.model(a.model), e = S.effort(a.effort); return (m ? '\n' + m.name : '') + (e ? ' · esforço ' + e.label : ''); };

  function render() {
    // quem está "falando" (trabalhando) vem primeiro, igual widget de chamada
    const order = { ask: -2, alert: -1, busy: 0, other: 1, idle: 2, ended: 3 };
    const sorted = agents.slice().sort((a, b) => order[cls(a)] - order[cls(b)] || (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || b.lastActivity - a.lastActivity);
    const busy = agents.filter(a => !a.ended && a.status === 'busy').length;
    document.getElementById('cnt').innerHTML = `<b>▶${busy}</b> / ${agents.filter(a => !a.ended).length}`;
    list.innerHTML = '';
    if (!sorted.length) list.innerHTML = '<div class="none">Nenhum agente rodando</div>';
    list.classList.toggle('compact', compact);
    if (compact) {
      for (const a of sorted.slice(0, 24)) {
        const r = document.createElement('div'); r.className = 'cell ' + cls(a);
        const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16; cv._a = a; r.appendChild(cv);
        if (cls(a) === 'ask') r.appendChild(Object.assign(document.createElement('span'), { className: 'q', textContent: '?' }));
        r.appendChild(Object.assign(document.createElement('span'), { className: 's ' + cls(a) }));
        r.title = `${a.fav ? '★ ' : ''}${a.name}\n${act(a)}${about(a)}`;
        r.onclick = () => window.arcade.overlayOpen(a.id);
        list.appendChild(r);
      }
    } else for (const a of sorted.slice(0, MAX)) {
      const r = document.createElement('div'); r.className = 'row';
      const cv = document.createElement('canvas'); cv.width = 16; cv.height = 16; cv._a = a;
      r.appendChild(cv);
      const t = document.createElement('div'); t.className = 't';
      t.innerHTML = `<div class="n">${flag(a)}${a.fav ? '<span class="fv">★</span> ' : ''}${esc(a.name)}</div><div class="a">${esc(act(a))}</div>`;
      r.appendChild(t);
      const s = document.createElement('span'); s.className = 's ' + cls(a); r.appendChild(s);
      r.title = `${a.name}\n${a.cwd}\n${a.entry === 'app' ? 'App desktop' : 'CLI'} · ${a.tools} ações${about(a)}`;
      r.onclick = () => window.arcade.overlayOpen(a.id);
      if (flashIds.has(a.id)) r.classList.add('flash');
      if (a.alert && !a.ended) r.classList.add(cls(a) === 'ask' ? 'ask' : 'alert');
      if (cls(a) === 'ask') r.insertBefore(Object.assign(document.createElement('span'), { className: 'q', textContent: '?' }), s);
      list.appendChild(r);
    }
    if (!compact && sorted.length > MAX) list.insertAdjacentHTML('beforeend', `<div class="more">+${sorted.length - MAX} AGENTE(S)…</div>`);
    document.getElementById('box').classList.toggle('ask', agents.some(a => !a.ended && a.alert && a.alert.kind === 'permission'));
    renderLim();
    draw();
    window.arcade.overlayResize(document.getElementById('box').offsetHeight + 14);
  }
  function draw() {
    for (const cv of list.querySelectorAll('canvas')) {
      const a = cv._a, lk = S.look(a.id), c = cv.getContext('2d');
      c.clearRect(0, 0, 16, 16);
      c.drawImage(S.creature(lk.creature, lk.hue, a.status === 'busy' ? frame : 0, false), 0, 0);
    }
  }
  let usage = null;
  function renderLim() {
    const el = document.getElementById('lim');
    if (!usage || (!usage.five && !usage.seven)) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const m = (lbl, w) => {
      if (!w || w.pct == null) return '';
      const p = Math.round(w.pct), c = p >= 90 ? 'c' : p >= 75 ? 'w' : '';
      return `<span class="m">${lbl}<span class="b"><i class="${c}" style="width:${Math.min(100, p)}%"></i></span><span class="v">${p}%</span></span>`;
    };
    el.innerHTML = m('5H', usage.five) + m('SEM', usage.seven) + (usage.today ? `<span class="usd">US$ ${usage.today.c.toFixed(0)}</span>` : '');
    el.title = 'Limites do plano (5 horas e semanal). $ = custo equivalente em API hoje.';
  }
  window.arcade.onUsage(u => { usage = u; render(); });
  window.arcade.getUsage().then(u => { usage = u; render(); });
  const flashIds = new Set();
  window.arcade.onAgents(l => { agents = l; render(); });
  window.arcade.onTransition(t => { if (t.from === 'busy') { flashIds.add(t.id); setTimeout(() => flashIds.delete(t.id), 2000); } });
  window.arcade.getAgents().then(l => { agents = l; render(); });
  document.getElementById('close').onclick = () => window.arcade.overlayClose();
  document.getElementById('cmp').onclick = () => window.arcade.setSetting('overlayCompact', !compact);
  const applyS = s => { if (s && compact !== !!s.overlayCompact) { compact = !!s.overlayCompact; render(); } };
  window.arcade.onSettings(applyS);
  window.arcade.getStore().then(st => applyS(st.settings));
  document.getElementById('open').onclick = () => window.arcade.overlayOpen(null);
  setInterval(() => { if (document.hidden) return; frame ^= 1; draw(); }, 350);
})();
