// Embute ícone e informações de versão no .exe depois do empacotamento.
// (substitui o passo de assinatura do electron-builder, que exige ferramentas extras no Windows)
const path = require('path');
const { rcedit } = require('rcedit');

exports.default = async function (context) {
  if (context.electronPlatformName !== 'win32') return;
  const info = context.packager.appInfo;
  const exe = path.join(context.appOutDir, info.productFilename + '.exe');
  await rcedit(exe, {
    icon: path.join(__dirname, '..', 'build', 'icon.ico'),
    'version-string': {
      ProductName: info.productName, FileDescription: info.productName,
      CompanyName: 'Agent Arcade', LegalCopyright: '', OriginalFilename: info.productFilename + '.exe',
    },
    'file-version': info.version, 'product-version': info.version,
  });
  console.log('  • ícone embutido em', path.basename(exe));
};
