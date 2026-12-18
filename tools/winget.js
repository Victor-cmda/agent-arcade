'use strict';
// Gera os manifestos do winget para a versão atual. Uso: node tools/winget.js <instalador.exe> <pasta-de-saída>
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { version } = require('../package.json');
const [exe, out] = process.argv.slice(2);
const id = 'Victor-cmda.AgentArcade', repo = 'https://github.com/Victor-cmda/agent-arcade', sv = '1.28.0';
const sha = crypto.createHash('sha256').update(fs.readFileSync(exe)).digest('hex').toUpperCase();
const head = t => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${t}.${sv}.schema.json\n\nPackageIdentifier: ${id}\nPackageVersion: ${version}\n`;
const foot = t => `ManifestType: ${t}\nManifestVersion: ${sv}\n`;
const files = {
  [`${id}.yaml`]: head('version') + 'DefaultLocale: pt-BR\n' + foot('version'),
  [`${id}.installer.yaml`]: head('installer') + `InstallerType: nullsoft
Scope: user
UpgradeBehavior: install
ProductCode: 59d12aeb-09e8-5cdd-a9fc-26ed547aff08
Installers:
- Architecture: x64
  InstallerUrl: ${repo}/releases/download/v${version}/AgentArcade-Setup-${version}.exe
  InstallerSha256: ${sha}
  InstallerSwitches:
    Custom: /currentuser
` + foot('installer'),
  [`${id}.locale.pt-BR.yaml`]: head('defaultLocale') + `PackageLocale: pt-BR
Publisher: Victor Somavilla
PublisherUrl: https://github.com/Victor-cmda
PackageName: Agent Arcade
PackageUrl: https://victor-cmda.github.io/agent-arcade/
License: MIT
LicenseUrl: ${repo}/blob/main/LICENSE
ShortDescription: Seus agentes do Claude Code viram heróis de pixel art, ao vivo na sua tela.
Tags:
- claude-code
- monitor
- pixel-art
ReleaseNotesUrl: ${repo}/releases/tag/v${version}
` + foot('defaultLocale'),
};
fs.mkdirSync(out, { recursive: true });
for (const [n, t] of Object.entries(files)) fs.writeFileSync(path.join(out, n), t);
console.log('manifestos em', out, sha);
