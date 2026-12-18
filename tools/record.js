'use strict';
// Grava os prints e GIFs do README com a equipe de demonstração (tools/demo.js).
// Uso: npx electron tools/record.js <pasta-temporária>   (precisa do ffmpeg no PATH)
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const tmp = path.resolve(process.argv[process.argv.length - 1]), home = path.join(tmp, 'home'), data = path.join(tmp, 'data');
const out = path.join(__dirname, '..', 'docs', 'img');
fs.rmSync(home, { recursive: true, force: true }); fs.rmSync(data, { recursive: true, force: true });
for (const d of [home, data, out]) fs.mkdirSync(d, { recursive: true });
process.env.USERPROFILE = home; process.env.HOME = home;
const { app, BrowserWindow } = require('electron');
app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.setPath('userData', data);
const off = Object.fromEntries(['notifyDone', 'notifyWaiting', 'notifyStuck', 'notifyErrors', 'notifyCrash', 'notifyLimit', 'notifyMedal', 'notifySensitive', 'autoUpdate', 'overlayOnMinimize', 'sound'].map(k => [k, false]));
fs.writeFileSync(path.join(data, 'state.json'), JSON.stringify({ introDone: true, lastVersion: app.getVersion(), winBounds: { x: 40, y: 40, width: 1280, height: 860 },
  workspaces: [{ id: 'ws-dev', name: 'Trabalho', agents: ['demo0000-0000-4000-8000-000000000000', 'demo0001-0000-4000-8000-000000000000'], match: '' }, { id: 'ws-b', name: 'Pessoal', agents: ['demo0002-0000-4000-8000-000000000000'], match: '' }], layouts: {}, settings: off, ui: { favs: ['demo0000-0000-4000-8000-000000000000'], tags: { 'demo0000-0000-4000-8000-000000000000': ['feature'], 'demo0001-0000-4000-8000-000000000000': ['refactor'] } } }));
require('./demo').start(home);
require('../main.js');

const wait = ms => new Promise(r => setTimeout(r, ms));
app.whenReady().then(async () => {
  const res = {};
  try {
    await wait(7000);
    const wins = BrowserWindow.getAllWindows(), find = n => wins.find(w => w.webContents.getURL().endsWith(n));
    const win = find('index.html'), ov = find('overlay.html');
    const js = c => win.webContents.executeJavaScript(c);
    const shot = async (n, w = win) => fs.writeFileSync(path.join(out, n + '.png'), (await w.webContents.capturePage()).toPNG());
    const gif = async (n, secs, w = win, during) => {
      const d = path.join(tmp, n); fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true });
      const fps = 8, total = secs * fps, t0 = Date.now(); if (during) during();
      for (let i = 0; i < total; i++) { const img = await w.webContents.capturePage(); fs.writeFileSync(path.join(d, String(i).padStart(4, '0') + '.png'), img.toPNG()); await wait(Math.max(0, t0 + (i + 1) * 1000 / fps - Date.now())); }
      const real = total / ((Date.now() - t0) / 1000);
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', real.toFixed(2), '-i', path.join(d, '%04d.png'), '-filter_complex', 'split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', path.join(out, n + '.gif')]);
      res[n] = real.toFixed(1) + ' fps, ' + (fs.statSync(path.join(out, n + '.gif')).size / 1e6).toFixed(1) + ' MB';
    };
    await js(`document.getElementById('btn-tile').click()`); await wait(1500);
    await gif('visao-geral', 8);
    await js(`document.querySelector('.pane[data-id^="demo0000"] .b-sq').click()`); await wait(1500);
    await gif('esquadrao', 10, win, () => setTimeout(() => js(`document.querySelector('.sq-card').click()`), 6000));
    await shot('subagente');
    await js(`document.getElementById('sq-close').click(); document.getElementById('limits').click()`); await wait(800); await shot('limites');
    await js(`document.getElementById('limits').click(); document.getElementById('btn-medals').click()`); await wait(800); await shot('conquistas');
    await js(`document.getElementById('btn-medals').click(); document.querySelector('.pane[data-id^="demo0002"] .b-rp').click()`); await wait(4000); await shot('replay');
    await js(`document.getElementById('rp-close').click()`);
    ov.showInactive(); await wait(1500); await gif('widget', 5, ov);
    res.errors = await js(`window.__err || 0`);
  } catch (e) { res.error = String(e.stack || e); }
  fs.writeFileSync(path.join(tmp, 'record.json'), JSON.stringify(res, null, 1));
  app.exit(0);
});
