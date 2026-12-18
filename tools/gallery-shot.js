const { app, BrowserWindow } = require('electron'); const path = require('path'); const fs = require('fs');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ width: 1310, height: 640, show: false, webPreferences: { offscreen: false } });
  w.webContents.on('console-message', (e, l, m) => console.log('console:', m));
  await w.loadFile(path.join(__dirname, 'gallery.html'));
  for (let i = 0; i < 50 && w.getTitle() !== 'ok'; i++) await new Promise(r => setTimeout(r, 100));
  fs.writeFileSync(process.argv[process.argv.length - 1], (await w.webContents.capturePage()).toPNG()); app.quit();
});
