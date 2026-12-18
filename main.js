'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, screen, Notification, shell, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { Monitor, Transcript } = require('./src/monitor');
const { Usage } = require('./src/usage');
const { Achievements } = require('./src/achievements');
const { Updater } = require('./src/updater');
const { Alerts } = require('./src/alerts');
const Sprites = require('./renderer/sprites');

// Desempenho: sem aceleração inútil de fundo, sem cache de disco HTTP
app.commandLine.appendSwitch('disable-http-cache');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,HardwareMediaKeyHandling,MediaSessionService');
// Em desenvolvimento usa outra identidade: senão o Windows troca o nome e o ícone do app instalado pelos do Electron
app.setAppUserModelId(app.isPackaged && !process.env.ARCADE_SHOT ? 'local.agentarcade' : 'local.agentarcade.dev');
// Canvases pequenos a 15 fps: render por software economiza ~120 MB (ARCADE_GPU=1 reativa a GPU)
if (process.env.ARCADE_GPU !== '1') app.disableHardwareAcceleration();

// autoteste usa dados próprios (não toca nas áreas salvas do usuário)
if (process.env.ARCADE_SHOT) app.setPath('userData', path.join(process.env.ARCADE_SHOT, 'userdata-test'));
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

let win = null, overlay = null, tray = null;
let quitting = false;
let agents = [];
const monitor = new Monitor();

// ---------------- estado persistido ----------------
const storeFile = () => path.join(app.getPath('userData'), 'state.json');
let store = {
  workspaces: [{ id: 'ws-dev', name: 'Desenvolvimento', agents: [], match: '' }],
  layouts: {},
  settings: { overlayOnMinimize: true, notifyDone: true, notifyWaiting: true, notifyStuck: true, stuckMinutes: 5, notifyErrors: true, notifyCrash: true, notifyLimit: true, notifyMedal: true, permissionSeconds: 20, notifySensitive: true, overlayCompact: false, autoUpdate: true, sound: false, closeToTray: true },
  overlayBounds: null,
  winBounds: null,
};
function loadStore() {
  try { store = Object.assign(store, JSON.parse(fs.readFileSync(storeFile(), 'utf8'))); } catch {}
  if (store.settings && store.settings.notify === false && store.settings.notifyDone === undefined) store.settings.notifyDone = false; // migração 1.1 -> 1.2
  store.settings = Object.assign({ overlayOnMinimize: true, notifyDone: true, notifyWaiting: true, notifyStuck: true, stuckMinutes: 5, notifyErrors: true, notifyCrash: true, notifyLimit: true, notifyMedal: true, permissionSeconds: 20, notifySensitive: true, overlayCompact: false, autoUpdate: true, sound: false, closeToTray: true }, store.settings);
  delete store.settings.notify;
}
let saveT = null;
function saveStore() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try { fs.mkdirSync(path.dirname(storeFile()), { recursive: true }); fs.writeFileSync(storeFile(), JSON.stringify(store, null, 1)); } catch {}
  }, 300);
}

// ---------------- ícone da bandeja (gerado em pixel-art) ----------------
function trayImage(state) {
  const pal = Sprites.paletteFor(state === 'busy' ? 130 : state === 'alert' ? 40 : 220);
  const r = Sprites.raster(Sprites.CREATURES.slime.rows, pal);
  const sizes = [[16, 1], [32, 2]];
  const img = nativeImage.createEmpty();
  for (const [size, k] of sizes) {
    const buf = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const sx = Math.floor(x / k), sy = Math.floor(y / k);
      const so = (sy * 16 + sx) * 4, o = (y * size + x) * 4;
      // BGRA
      buf[o] = r.data[so + 2]; buf[o + 1] = r.data[so + 1]; buf[o + 2] = r.data[so]; buf[o + 3] = r.data[so + 3];
    }
    // pontinho de status no canto
    const dot = state === 'busy' ? [91, 209, 107] : state === 'alert' ? [255, 210, 63] : [140, 140, 160];
    const d = 5 * k, x0 = size - d, y0 = 0;
    for (let y = y0; y < y0 + d; y++) for (let x = x0; x < x0 + d; x++) {
      const o = (y * size + x) * 4;
      const edge = x === x0 || y === y0 + d - 1 || x === size - 1 || y === y0;
      const c = edge ? [26, 20, 38] : dot;
      buf[o] = c[2]; buf[o + 1] = c[1]; buf[o + 2] = c[0]; buf[o + 3] = 255;
    }
    img.addRepresentation({ scaleFactor: k, width: size, height: size, buffer: buf });
  }
  return img;
}
const trayCache = {};
function updateTray() {
  if (!tray) return;
  const live = agents.filter(a => !a.ended);
  const busy = live.filter(a => a.status === 'busy').length;
  const other = live.filter(a => a.status !== 'busy' && a.status !== 'idle').length;
  const alerts = live.filter(a => a.alert).length;
  const state = alerts || other ? 'alert' : busy ? 'busy' : 'idle';
  if (tray._state !== state) { tray.setImage(trayCache[state] || (trayCache[state] = trayImage(state))); tray._state = state; }
  tray.setToolTip(`Agent Arcade — ${live.length} agente(s)\n▶ ${busy} trabalhando · 💤 ${live.length - busy - other} ocioso(s)` + (other ? ` · ! ${other} outro(s)` : '') + (alerts ? `\n⚠ ${alerts} precisa(m) de atenção` : '') + limitsLine());
}
function limitsLine() {
  const u = usageState; if (!u) return '';
  const f = w => w && w.pct != null ? Math.round(w.pct) + '%' : '—';
  return `\n📊 Limite 5h ${f(u.five)} · semana ${f(u.seven)}`;
}
function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Abrir Agent Arcade', click: showMain },
    { label: overlay && overlay.isVisible() ? 'Ocultar widget' : 'Mostrar widget', click: () => { toggleOverlay(); } },
    { type: 'separator' },
    { label: 'Widget ao minimizar', type: 'checkbox', checked: store.settings.overlayOnMinimize, click: m => setSetting('overlayOnMinimize', m.checked) },
    { label: 'Notificações', submenu: [
      { label: 'Quando um agente terminar', type: 'checkbox', checked: store.settings.notifyDone, click: m => setSetting('notifyDone', m.checked) },
      { label: 'Quando precisar de você', type: 'checkbox', checked: store.settings.notifyWaiting, click: m => setSetting('notifyWaiting', m.checked) },
      { label: `Quando parecer travado (${store.settings.stuckMinutes} min sem atividade)`, type: 'checkbox', checked: store.settings.notifyStuck, click: m => setSetting('notifyStuck', m.checked) },
      { label: 'Quando errar 3+ vezes seguidas', type: 'checkbox', checked: store.settings.notifyErrors, click: m => setSetting('notifyErrors', m.checked) },
      { label: 'Quando fechar no meio do trabalho', type: 'checkbox', checked: store.settings.notifyCrash, click: m => setSetting('notifyCrash', m.checked) },
      { label: 'Limite do plano em 75% / 90%', type: 'checkbox', checked: store.settings.notifyLimit, click: m => setSetting('notifyLimit', m.checked) },
      { label: 'Conquistas desbloqueadas', type: 'checkbox', checked: store.settings.notifyMedal, click: m => setSetting('notifyMedal', m.checked) },
      { type: 'separator' },
      { label: 'Enviar notificação de teste', click: () => alerts.emit('alert', { kind: 'test', id: null, name: 'Agent Arcade', title: '🔔 Teste de notificação', body: 'Se você está vendo isto, as notificações funcionam.', ts: Date.now(), notify: true }) },
    ] },
    { label: `Procurar atualizações (v${app.getVersion()})`, click: () => updater.check() },
    { label: 'Atualizar automaticamente', type: 'checkbox', checked: store.settings.autoUpdate !== false, click: m => setSetting('autoUpdate', m.checked) },
    { label: 'Iniciar com o Windows', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: m => app.setLoginItemSettings({ openAtLogin: m.checked }) },
    { type: 'separator' },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]);
}
function setSetting(k, v) {
  store.settings[k] = v; saveStore();
  if (tray) tray.setContextMenu(buildTrayMenu());
  broadcast('settings', store.settings);
}

// ---------------- janelas ----------------
function broadcast(ch, data) {
  for (const w of [win, overlay]) if (w && !w.isDestroyed()) w.webContents.send(ch, data);
}

const WEBPREFS = {
  preload: path.join(__dirname, 'preload.js'),
  contextIsolation: true, nodeIntegration: false, sandbox: true,
  spellcheck: false, backgroundThrottling: true, enableWebSQL: false,
};

function createMain() {
  const b = store.winBounds || { width: 1280, height: 800 };
  win = new BrowserWindow({
    ...b, minWidth: 720, minHeight: 480, frame: false, backgroundColor: '#120e1c', show: false,
    title: 'Agent Arcade', icon: path.join(__dirname, 'build', 'icon.ico'), webPreferences: WEBPREFS,
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.once('ready-to-show', () => { if (store.winMax) win.maximize(); win.show(); });
  const saveB = () => { if (!win.isMaximized() && !win.isMinimized()) { store.winBounds = win.getBounds(); } store.winMax = win.isMaximized(); saveStore(); };
  win.on('resize', saveB); win.on('move', saveB);
  win.on('maximize', () => broadcast('win:max', true));
  win.on('unmaximize', () => broadcast('win:max', false));
  win.on('minimize', () => { if (store.settings.overlayOnMinimize) showOverlay(); });
  win.on('hide', () => { if (store.settings.overlayOnMinimize) showOverlay(); });
  win.on('restore', () => hideOverlay());
  win.on('show', () => { if (!win.isMinimized()) hideOverlay(); });
  win.on('close', e => {
    if (!quitting && store.settings.closeToTray) { e.preventDefault(); win.hide(); }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

function createOverlay() {
  const wa = screen.getPrimaryDisplay().workArea;
  const b = store.overlayBounds || { x: wa.x + wa.width - 316, y: wa.y + wa.height - 260 };
  overlay = new BrowserWindow({
    x: b.x, y: b.y, width: 300, height: 120, frame: false, transparent: true, resizable: false,
    alwaysOnTop: true, skipTaskbar: true, show: false, hasShadow: false, focusable: true,
    maximizable: false, minimizable: false, fullscreenable: false, webPreferences: WEBPREFS,
  });
  overlay.setAlwaysOnTop(true, 'screen-saver');
  overlay.setVisibleOnAllWorkspaces(true);
  overlay.loadFile(path.join(__dirname, 'renderer', 'overlay.html'));
  overlay.on('moved', () => { const [x, y] = overlay.getPosition(); store.overlayBounds = { x, y }; saveStore(); });
}
function showOverlay() {
  if (!overlay || overlay.isDestroyed()) createOverlay();
  // garante que o widget continua dentro de alguma tela
  const [x, y] = overlay.getPosition();
  const d = screen.getDisplayNearestPoint({ x, y }).workArea;
  const [w, h] = overlay.getSize();
  overlay.setPosition(Math.min(Math.max(x, d.x), d.x + d.width - w), Math.min(Math.max(y, d.y), d.y + d.height - h));
  overlay.showInactive();
  overlay.webContents.send('agents', agents);
  tray && tray.setContextMenu(buildTrayMenu());
}
function hideOverlay() { if (overlay && !overlay.isDestroyed()) overlay.hide(); tray && tray.setContextMenu(buildTrayMenu()); }
function toggleOverlay() { overlay && overlay.isVisible() ? hideOverlay() : showOverlay(); }

function showMain(focusId) {
  if (!win) createMain();
  if (win.isMinimized()) win.restore();
  win.show(); win.focus();
  if (typeof focusId === 'string') win.webContents.send('focus-agent', focusId);
}

// ---------------- IPC ----------------
ipcMain.handle('store:get', () => store);
ipcMain.handle('agents:get', () => agents);
ipcMain.on('store:set', (_e, patch) => { const favChanged = patch.ui && JSON.stringify([patch.ui.favs, patch.ui.tags]) !== JSON.stringify([store.ui && store.ui.favs, store.ui && store.ui.tags]); Object.assign(store, patch); saveStore(); if (favChanged && agents.length) publish(agents); });
ipcMain.handle('report:save', async (_e, html) => {
  const d = new Date(), name = 'agent-arcade-relatorio-' + d.toISOString().slice(0, 10) + '.html';
  const r = await dialog.showSaveDialog(win, { title: 'Salvar relatório', defaultPath: path.join(app.getPath('documents'), name), filters: [{ name: 'Página HTML', extensions: ['html'] }] });
  if (r.canceled || !r.filePath) return { ok: false };
  fs.writeFileSync(r.filePath, html, 'utf8'); shell.openPath(r.filePath);
  return { ok: true, path: r.filePath };
});
ipcMain.on('settings:set', (_e, k, v) => setSetting(k, v));
ipcMain.on('win', (e, cmd) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (cmd === 'min') w.minimize();
  else if (cmd === 'max') w.isMaximized() ? w.unmaximize() : w.maximize();
  else if (cmd === 'close') w.close();
  else if (cmd === 'tray') w.hide();
});
ipcMain.on('overlay:resize', (_e, h) => {
  if (!overlay) return;
  const [x, y] = overlay.getPosition();
  const [, oh] = overlay.getSize();
  h = Math.max(60, Math.min(520, Math.round(h)));
  if (h === oh) return;
  // se o widget está "ancorado" embaixo, cresce para cima
  const d = screen.getDisplayNearestPoint({ x, y }).workArea;
  const bottomAnchored = y + oh >= d.y + d.height - 40;
  overlay.setBounds({ x, y: bottomAnchored ? y + oh - h : y, width: 300, height: h });
});
ipcMain.on('overlay:close', () => hideOverlay());
ipcMain.on('overlay:open', (_e, id) => showMain(id));
ipcMain.on('open-path', (_e, p) => { if (p && fs.existsSync(p)) shell.openPath(p); });

// ---------------- iniciar agentes ----------------
function findExe(names) {
  const dirs = (process.env.PATH || '').split(path.delimiter).concat(['C:\\Program Files\\PowerShell\\7']);
  for (const n of names) for (const d of dirs) { try { const p = path.join(d, n); if (fs.existsSync(p)) return p; } catch {} }
  return null;
}
const normDir = d => path.resolve(String(d)).replace(/[\\/]+$/, '').toLowerCase();
let pendingLaunches = [];
const knownIds = new Set();
ipcMain.handle('pick-dir', async (_e, start) => {
  const r = await dialog.showOpenDialog(win, { title: 'Pasta do projeto', defaultPath: start && fs.existsSync(start) ? start : undefined, properties: ['openDirectory'] });
  return r.canceled ? null : r.filePaths[0];
});
ipcMain.handle('agent:launch', async (_e, o) => {
  try {
    const cwd = String(o.cwd || '').trim();
    if (!cwd || !fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) return { ok: false, error: 'Pasta não encontrada: ' + cwd };
    const pwsh = findExe(['pwsh.exe']);
    const shellExe = pwsh || 'powershell.exe';
    const q = s => "'" + String(s).replace(/'/g, "''") + "'";
    const claude = process.env.ARCADE_CLAUDE || findExe(['claude.exe', 'claude.cmd']);
    if (!claude) return { ok: false, error: 'Claude Code (comando claude) não encontrado no PATH.' };
    let cmd = '$host.UI.RawUI.WindowTitle = ' + q('Agent Arcade · ' + path.basename(cwd)) + '; & ' + q(claude) + (process.env.ARCADE_CLAUDE_PRE ? ' ' + q(process.env.ARCADE_CLAUDE_PRE) : '');
    if (o.perm) cmd += ' --permission-mode ' + q(o.perm);
    if (o.prompt) {
      // o prompt vai por arquivo: evita qualquer problema de escape na linha de comando
      const dir = path.join(app.getPath('userData'), 'launch');
      fs.mkdirSync(dir, { recursive: true });
      for (const f of fs.readdirSync(dir)) { try { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > 86400000) fs.unlinkSync(p); } catch {} }
      const file = path.join(dir, 'prompt-' + Date.now() + '.txt');
      const text = pwsh ? o.prompt : o.prompt.replace(/"/g, '\\"'); // PowerShell 5.1 perde aspas ao chamar .exe
      fs.writeFileSync(file, text, 'utf8');
      cmd += ' (Get-Content -Raw -Encoding UTF8 -LiteralPath ' + q(file) + ')';
    }
    // 'start' cria uma janela de terminal nova (spawn detached não funciona de forma confiável no Windows 11);
    // o comando vai em base64 (-EncodedCommand) para nenhuma aspa/&/| do prompt ser interpretada pelo cmd
    const enc = Buffer.from(cmd, 'utf16le').toString('base64');
    const noExit = process.env.ARCADE_LAUNCH_NOEXIT === '0' ? '' : '-NoExit ';
    const line = '/d /s /c "start "Agent Arcade" /D "' + cwd + '" "' + shellExe + '" -NoLogo ' + noExit + '-EncodedCommand ' + enc + '"';
    const child = spawn(process.env.ComSpec || 'cmd.exe', [line], { windowsVerbatimArguments: true, stdio: 'ignore', windowsHide: true });
    child.on('error', () => {});
    pendingLaunches.push({ cwd: normDir(cwd), ts: Date.now(), ws: o.ws });
    return { ok: true };
  } catch (e) { return { ok: false, error: e.message }; }
});
function matchLaunches(list) {
  const now = Date.now();
  pendingLaunches = pendingLaunches.filter(p => now - p.ts < 180000);
  for (const a of list) {
    if (knownIds.has(a.id)) continue;
    knownIds.add(a.id);
    const i = pendingLaunches.findIndex(p => p.cwd === normDir(a.cwd || '.') && a.startedAt >= p.ts - 5000);
    if (i >= 0) { const p = pendingLaunches.splice(i, 1)[0]; win && win.webContents.send('launched', { id: a.id, ws: p.ws }); }
  }
}

// ---------------- monitor ----------------
const alerts = new Alerts(() => store.settings);
let usage = null, usageState = null, medals = null;
function startUsage() {
  medals = new Achievements(store, saveStore);
  medals.on('medal', md => alerts.emit('alert', { kind: 'medal', id: null, name: 'Conquista', title: `🏅 Conquista: ${md.name}`, body: md.desc + (md.extra ? ' — ' + md.extra : ''), ts: Date.now(), notify: store.settings.notifyMedal !== false, medal: md.id }));
  usage = new Usage(store, saveStore);
  usage.on('update', u => { usageState = u; broadcast('usage', u); alerts.checkUsage(u); medals.checkUsage(u); updateTray(); });
  usage.on('error', e => console.error('[usage]', e));
  usage.start();
}
// ---------------- atualização automática + novidades ----------------
const updater = new Updater(() => store.settings);
let updTimer = null;
updater.on('state', s => broadcast('update', s));
updater.on('available', (v, portable) => alerts.emit('alert', { kind: 'update', id: null, name: 'Atualização',
  title: `⬆ Chegou a versão ${v}`, body: portable ? 'Clique para baixar a nova versão (só a versão instalada se atualiza sozinha).' : 'Baixando em segundo plano…', ts: Date.now(), notify: true }));
updater.on('ready', v => {
  alerts.emit('alert', { kind: 'update', id: null, name: 'Atualização', title: `⬆ Versão ${v} pronta`, body: 'Instalando em 20 s e reabrindo o Agent Arcade. Clique no aviso dentro do app para adiar.', ts: Date.now(), notify: true });
  clearTimeout(updTimer);
  updTimer = setTimeout(() => updater.install(), 20000);
});
updater.on('installing', () => { quitting = true; });
ipcMain.handle('update:get', () => updater.state);
ipcMain.on('update:install', () => { clearTimeout(updTimer); updater.install(); });
ipcMain.on('update:postpone', () => { clearTimeout(updTimer); updater.set({ postponed: true }); });
ipcMain.on('update:check', () => updater.check());
function changelog(version) {
  try {
    const md = fs.readFileSync(path.join(__dirname, 'CHANGELOG.md'), 'utf8');
    const parts = md.split(/^## /m).slice(1);
    const sec = parts.find(p => p.startsWith(version + '\n') || p.startsWith(version + ' '));
    return sec ? sec.slice(sec.indexOf('\n') + 1).trim() : '';
  } catch { return ''; }
}
ipcMain.handle('notes:get', (_e, v) => ({ version: v || app.getVersion(), notes: changelog(v || app.getVersion()) }));
ipcMain.handle('intro:get', () => {
  const v = app.getVersion(), prev = store.lastVersion;
  const r = { firstRun: !prev && !store.introDone, updatedFrom: prev && prev !== v ? prev : null, version: v, notes: prev && prev !== v ? changelog(v) : '' };
  store.lastVersion = v; saveStore();
  return r;
});
ipcMain.on('intro:done', () => { store.introDone = true; saveStore(); });

ipcMain.handle('usage:get', () => usageState);
ipcMain.handle('medals:get', () => medals ? medals.list() : []);
ipcMain.handle('replay:get', async (_e, id) => {
  let file = monitor.transcripts.get(id) && monitor.transcripts.get(id).file;
  if (!file && usageState) { const s = usageState.sessions.find(x => x.sid === id); file = s && s.file; }
  if (!file) return { ok: false, error: 'Histórico não encontrado.' };
  const tr = new Transcript(file); tr.logMax = 4000; tr.offset = 0;
  try { await tr.poll(); } catch (e) { return { ok: false, error: String(e) }; }
  const s = tr.s;
  return { ok: true, id, title: s.title, model: s.model, tools: s.tools, errors: s.errors, log: s.log, files: tr.filesList(60) };
});
ipcMain.handle('squad:get', async (_e, id) => { try { return await monitor.squad(id); } catch { return []; } });
const alertLog = [];
const ICON = path.join(__dirname, 'build', 'icon.png');
function publish(list) {
  const ui = store.ui || {}, favs = ui.favs || [], tags = ui.tags || {};
  for (const a of list) { a.fav = favs.includes(a.id); a.tags = tags[a.id] || []; }
  agents = list;
  broadcast('agents', list);
  updateTray();
}
monitor.on('update', list => {
  matchLaunches(list);
  alerts.check(list);
  if (medals) medals.check(list);
  publish(list);
});
// travado depende do tempo, não de mudanças nos arquivos: reavalia a cada 10 s
setInterval(() => { if (agents.length && alerts.check(agents)) publish(agents); }, 10000);
alerts.on('alert', al => {
  alertLog.push(al); if (alertLog.length > 50) alertLog.shift();
  broadcast('alert', al);
  if (!al.notify || process.env.ARCADE_SHOT) return; // o autoteste não mostra avisos do Windows
  const focused = win && win.isVisible() && !win.isMinimized() && win.isFocused();
  if (focused && al.kind !== 'test') return; // com o app em foco, o aviso aparece dentro dele
  if (!Notification.isSupported()) return;
  const n = new Notification({ title: al.title, body: al.body, icon: ICON, silent: !store.settings.sound,
    urgency: ['done', 'medal', 'update'].includes(al.kind) ? 'normal' : 'critical', timeoutType: ['done', 'medal', 'update'].includes(al.kind) ? 'default' : 'never' });
  n.on('click', () => showMain(al.id || undefined));
  n.show();
});
monitor.on('transition', t => broadcast('transition', t));
ipcMain.handle('alerts:get', () => alertLog);
ipcMain.on('alerts:test', () => alerts.emit('alert', { kind: 'test', id: null, name: 'Agent Arcade', title: '🔔 Teste de notificação', body: 'Se você está vendo isto, as notificações do Windows funcionam.', ts: Date.now(), notify: true }));

app.on('second-instance', () => showMain());
app.whenReady().then(() => {
  loadStore();
  tray = new Tray(trayImage('idle'));
  tray.setToolTip('Agent Arcade');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', () => { if (win && win.isVisible() && !win.isMinimized() && win.isFocused()) win.minimize(); else showMain(); });
  createMain();
  createOverlay();
  monitor.start();
  startUsage();
  if (!process.env.ARCADE_SHOT) updater.start();
  // autoteste: ARCADE_SHOT=<pasta> exercita a interface com mouse real, salva capturas e fecha
  if (process.env.ARCADE_SHOT) runSelfTest(process.env.ARCADE_SHOT);
});
app.on('before-quit', () => { quitting = true; monitor.stop(); if (usage) usage.stop(); });
app.on('window-all-closed', () => { /* continua vivo na bandeja */ });

async function runSelfTest(dir) {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async (name, w = win) => fs.writeFileSync(path.join(dir, name), (await w.webContents.capturePage()).toPNG());
  const js = code => win.webContents.executeJavaScript(code);
  const mouse = (type, x, y) => win.webContents.sendInputEvent({ type, x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  const res = {};
  try {
    await wait(5000);
    await shot('0-intro.png');
    res.intro = await js(`!document.getElementById('intro').classList.contains('hidden')`);
    await js(`document.getElementById('i-skip').click()`); await wait(300);
    await shot('1-todos.png');
    if (agents[0]) {
      const A = agents[0], B = agents[1] || A;
      A.alert = { kind: 'stuck', text: 'Parado em Bash: npm test há 7 min. Pode estar esperando aprovação ou rodando algo demorado.' };
      if (B !== A) B.alert = { kind: 'permission', text: 'Provavelmente esperando sua aprovação para Bash: git push origin main (há 40 s)', since: Date.now() };
      publish(agents);
      alerts.emit('alert', { kind: 'done', id: B.id, name: B.name, title: '✔ ' + B.name + ' terminou', body: '12 ações · 3 arquivo(s) editado(s) · 4 min\nPronto, testes passando.', ts: Date.now(), notify: true });
      alerts.emit('alert', { kind: 'stuck', id: A.id, name: A.name, title: '⚠ ' + A.name + ' parece travado', body: A.alert.text, ts: Date.now(), notify: true });
      await wait(700); await shot('9-alertas.png');
      await js(`document.getElementById('btn-bell').click()`); await wait(400); await shot('10-sino.png');
      await js(`document.getElementById('btn-bell').click()`);
    }
    // arrasta o 1º item da PARTY até a aba Desenvolvimento
    const r = await js(`(() => { const a = document.querySelector('.r-item').getBoundingClientRect(); const t = [...document.querySelectorAll('.tab')].find(t => t.dataset.ws === 'ws-dev').getBoundingClientRect(); return { ax: a.x + 40, ay: a.y + 15, tx: t.x + 30, ty: t.y + 12, id: document.querySelector('.r-item').dataset.id }; })()`);
    mouse('mouseDown', r.ax, r.ay);
    for (let k = 1; k <= 12; k++) { mouse('mouseMove', r.ax + (r.tx - r.ax) * k / 12, r.ay + (r.ty - r.ay) * k / 12); await wait(30); }
    await wait(100); await shot('2-arrastando.png');
    mouse('mouseUp', r.tx, r.ty);
    await wait(600);
    res.devCountAfterDrag = await js(`document.querySelector('.tab[data-ws=ws-dev] .n').textContent`);
    // abre a área Desenvolvimento
    await js(`document.querySelector('.tab[data-ws=ws-dev]').click()`); await wait(900);
    await shot('3-area-dev.png');
    res.panesInDev = await js(`document.querySelectorAll('.pane').length`);
    // traz mais um agente pela lista do estado vazio? (área não está vazia) -> usa o botão + ADICIONAR
    await js(`document.getElementById('btn-add').click()`); await wait(300);
    await js(`(() => { const it = [...document.querySelectorAll('#menu .mi')].find(m => m.textContent.startsWith('+ ')); it && it.click(); })()`); await wait(700);
    res.panesAfterAdd = await js(`document.querySelectorAll('.pane').length`);
    // aba ARQUIVOS da 1ª janela + maximizar
    await js(`document.querySelector('.pane .ptabs span[data-t=files]').click(); document.querySelector('.pane .b-max').click()`); await wait(900);
    await shot('4-arquivos-max.png');
    await js(`document.querySelector('.pane .ptabs span[data-t=log]').click()`); await wait(500);
    await shot('5-log-max.png');
    await js(`document.querySelector('.pane .b-max').click(); document.getElementById('btn-launch').click()`); await wait(600);
    await shot('6-novo-agente.png');
    await js(`document.getElementById('l-cancel').click(); document.querySelector('.tab[data-ws=all]').click()`); await wait(1200);
    await shot('7-todos-final.png');
    showOverlay(); await wait(1500); await shot('8-overlay.png', overlay);
    // limites, conquistas, replay
    for (let k = 0; k < 40 && !usageState; k++) await wait(500);
    res.usage = usageState ? { five: usageState.five && usageState.five.pct, seven: usageState.seven && usageState.seven.pct, today: usageState.today, sessions: usageState.sessions.length } : null;
    if (agents.length) { const A = agents[0], B = agents[1] || A; A.alert = null; B.alert = { kind: 'permission', text: 'Provavelmente esperando sua aprovação para Bash: git push origin main (há 40 s)', since: Date.now() }; publish(agents); }
    await js(`document.getElementById('limits').click()`); await wait(700); await shot('11-limites.png');
    await js(`document.getElementById('limits').click(); document.getElementById('btn-medals').click()`); await wait(700); await shot('12-medalhas.png');
    await js(`document.getElementById('btn-medals').click()`);
    if (agents[0]) {
      await js(`document.querySelector('.pane .b-rp') ? document.querySelector('.pane .b-rp').click() : 0`); await wait(5000); await shot('13-replay.png');
      res.replay = await js(`document.querySelector('#replay .rpos').textContent`);
      await js(`document.getElementById('rp-close').click()`);
    }
    const heavy = agents.find(a => !a.ended && a.id.startsWith(process.env.ARCADE_SQUAD || '-'));
    if (heavy) {
      await js(`document.querySelector('.pane[data-id="${heavy.id}"] .b-sq').click()`);
      await wait(2500); await shot('21-esquadrao.png');
      res.squad = await js(`[...document.querySelectorAll('.sq-card')].map(c => c.className.replace('sq-card ', '') + ' | ' + c.querySelector('.sq-bar b').textContent + ' | ' + c.querySelector('.sq-st').textContent)`);
      await js(`document.querySelector('.sq-card') && document.querySelector('.sq-card').click()`); await wait(1200); await shot('22-subagente.png');
      res.subFeed = await js(`document.querySelectorAll('.sq-feed .ev').length`);
      await js(`document.getElementById('sq-back').click()`); await wait(300);
      res.squadBack = await js(`!document.querySelector('.sq-grid').classList.contains('hidden')`);
      await js(`document.getElementById('sq-close').click()`);
    }
    await wait(800); await shot('14-aprovar.png'); await shot('15-overlay-aprovar.png', overlay);
    // favoritos + etiquetas
    if (agents[1]) {
      const id = agents[1].id;
      store.ui = store.ui || {}; store.ui.favs = [id]; store.ui.tags = { [id]: ['bug', 'urgent'] }; publish(agents);
      await js(`(() => { const s = window.__store; return 1; })()`);
      await wait(1200); await shot('16-favoritos.png');
      res.favFirst = await js(`document.querySelector('.r-item .nm').textContent`);
    }
    await js(`document.getElementById('btn-settings').click(); document.getElementById('opt-notes').click()`); await wait(900); await shot('17-novidades.png');
    await js(`document.getElementById('n-ok').click()`);
    setSetting('overlayCompact', true); await wait(800); await shot('18-widget-compacto.png', overlay); setSetting('overlayCompact', false);
    broadcast('update', { status: 'ready', next: '1.4.1', notes: '- Teste de nota', version: app.getVersion() }); await wait(600); await shot('19-atualizacao.png');
    broadcast('update', { status: 'latest' });
    alerts.emit('alert', { kind: 'sensitive', id: agents[0] && agents[0].id, name: 'x', title: '🔐 Teste alterou um arquivo sensível', body: 'Edit: C:\\proj\\.env', ts: Date.now(), notify: true });
    await wait(600); await shot('20-sensivel.png');
    if (process.env.ARCADE_CLAUDE) {
      res.launch = await js(`window.arcade.launch({ cwd: ${JSON.stringify(dir)}, prompt: 'Teste "aspas" e \\'simples\\' ação ção\\nsegunda linha $env:PATH \\\`crase\\\` & | ; < >', ws: 'all', perm: 'acceptEdits' })`);
      await wait(6000);
    }
  } catch (e) { res.error = String(e && e.stack || e); }
  fs.writeFileSync(path.join(dir, 'result.json'), JSON.stringify(res, null, 1));
  quitting = true; app.quit();
}
