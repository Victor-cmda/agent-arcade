'use strict';
// Atualiza bucket/agent-arcade.json (Scoop) com o zip da versão atual. Uso: node tools/scoop.js <zip>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { version, homepage } = { homepage: 'https://victor-cmda.github.io/agent-arcade/', ...require('../package.json') };
const url = v => `https://github.com/Victor-cmda/agent-arcade/releases/download/v${v}/AgentArcade-${v}-win-x64.zip`;
const m = {
  version, description: 'Seus agentes do Claude Code viram heróis de pixel art, ao vivo', homepage, license: 'MIT',
  architecture: { '64bit': { url: url(version), hash: crypto.createHash('sha256').update(fs.readFileSync(process.argv[2])).digest('hex') } },
  shortcuts: [['Agent Arcade.exe', 'Agent Arcade']],
  checkver: { github: 'https://github.com/Victor-cmda/agent-arcade' },
  autoupdate: { architecture: { '64bit': { url: url('$version') } } },
};
fs.mkdirSync(path.join(__dirname, '..', 'bucket'), { recursive: true });
fs.writeFileSync(path.join(__dirname, '..', 'bucket', 'agent-arcade.json'), JSON.stringify(m, null, 4) + '\n');
