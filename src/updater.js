'use strict';
// Atualização automática pelos Releases do GitHub (electron-updater).
// Instalado (setup): procura, baixa sozinho, avisa e reinstala em silêncio, reabrindo o app no fim.
// Portátil e zip: só avisam que há versão nova e abre a página de download.
const { app, shell } = require('electron');
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const REPO = { owner: 'Victor-cmda', repo: 'agent-arcade' };
const RELEASES_URL = `https://github.com/${REPO.owner}/${REPO.repo}/releases/latest`;

// Só quem usou o instalador se atualiza sozinho: o portátil e o zip (inclusive pelo Scoop) não têm o desinstalador ao lado.
function isPortable() {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return true;
  return app.isPackaged && !fs.existsSync(path.join(path.dirname(process.execPath), 'Uninstall Agent Arcade.exe'));
}

class Updater extends EventEmitter {
  constructor(settings) {
    super();
    this.settings = settings;
    this.state = { status: 'idle', version: app.getVersion(), portable: isPortable(), enabled: app.isPackaged };
    this.au = null;
  }

  start() {
    if (!app.isPackaged) { this.set({ status: 'dev' }); return; }
    try { this.au = require('electron-updater').autoUpdater; } catch (e) { this.set({ status: 'error', error: 'electron-updater ausente' }); return; }
    const au = this.au;
    au.autoDownload = !this.state.portable;
    au.autoInstallOnAppQuit = true;
    au.allowPrerelease = false;
    au.logger = null;
    au.on('checking-for-update', () => this.set({ status: 'checking' }));
    au.on('update-not-available', () => this.set({ status: 'latest', checkedAt: Date.now() }));
    au.on('update-available', info => {
      this.set({ status: this.state.portable ? 'available' : 'downloading', next: info.version, notes: notesOf(info), progress: 0 });
      this.emit('available', info.version, this.state.portable);
    });
    au.on('download-progress', p => this.set({ status: 'downloading', progress: Math.round(p.percent || 0) }));
    au.on('update-downloaded', info => {
      this.set({ status: 'ready', next: info.version, notes: notesOf(info) });
      this.emit('ready', info.version);
    });
    au.on('error', e => this.set({ status: 'error', error: String(e && e.message || e).split('\n')[0].slice(0, 200) }));
    setTimeout(() => this.check(), 15000);
    this.timer = setInterval(() => this.check(), 4 * 3600 * 1000);
  }

  check() {
    if (!this.au) return;
    if (this.settings().autoUpdate === false) return;
    if (['downloading', 'ready'].includes(this.state.status)) return;
    this.au.checkForUpdates().catch(e => this.set({ status: 'error', error: String(e && e.message || e).split('\n')[0].slice(0, 200) }));
  }

  // instala em silêncio e reabre o app quando terminar
  install() {
    if (this.state.portable) { shell.openExternal(RELEASES_URL); return; }
    if (this.state.status !== 'ready' || !this.au) return;
    this.emit('installing');
    setImmediate(() => this.au.quitAndInstall(true, true));
  }

  set(p) { Object.assign(this.state, p); this.emit('state', this.state); }
}

function notesOf(info) {
  const n = info && info.releaseNotes;
  if (!n) return '';
  const txt = Array.isArray(n) ? n.map(x => x.note || '').join('\n') : String(n);
  return txt.replace(/<[^>]+>/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
}

module.exports = { Updater, RELEASES_URL, REPO };
