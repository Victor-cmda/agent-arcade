# Gera os pacotes de uma versão: instalador (setup), portátil, zip, latest.yml e blockmap.
# Uso:  npm run release            -> só gera em dist\release-<versão>
#       npm run release:publish    -> gera e publica um Release no GitHub (precisa do gh logado)
# O build roda numa pasta de caminho curto porque o NSIS falha com caminhos longos.
param([switch]$Publish)
$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content "$src\package.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$ver = $pkg.version
$short = Join-Path $env:TEMP "aa-build-$PID"
if (Test-Path $short) { Remove-Item -Recurse -Force $short }
robocopy $src $short /E /XD "$src\dist" "$src\.git" /NFL /NDL /NJH /NJS /NP | Out-Null
Push-Location $short
try {
  node tools/make-icon.js
  npx electron-builder --win nsis portable zip --x64 --publish never
  if ($LASTEXITCODE -ne 0) { throw "electron-builder falhou" }
} finally { Pop-Location }
$out = Join-Path $src "dist\release-$ver"
New-Item -ItemType Directory -Force $out | Out-Null
$files = @("AgentArcade-Setup-$ver.exe", "AgentArcade-Setup-$ver.exe.blockmap", "AgentArcade-$ver-portable.exe", "AgentArcade-$ver-win-x64.zip", "latest.yml")
foreach ($f in $files) { Copy-Item (Join-Path $short "dist\$f") $out -Force }
Remove-Item -Recurse -Force $short
# notas desta versão (do CHANGELOG.md)
$md = Get-Content "$src\CHANGELOG.md" -Raw -Encoding UTF8
$m = [regex]::Match($md, "(?ms)^## $([regex]::Escape($ver))\s*\r?\n(.*?)(?=^## |\z)")
$notes = if ($m.Success) { $m.Groups[1].Value.Trim() } else { "Agent Arcade $ver" }
Set-Content -Path "$out\NOTES.md" -Value $notes -Encoding utf8
Write-Host "Pacotes da $ver em $out"
Get-ChildItem $out | ForEach-Object { "{0,-45} {1,8:N1} MB" -f $_.Name, ($_.Length / 1MB) }
if ($Publish) {
  $repo = "$($pkg.build.publish[0].owner)/$($pkg.build.publish[0].repo)"
  gh release create "v$ver" (Get-ChildItem $out -Exclude NOTES.md).FullName --repo $repo --title "Agent Arcade $ver" --notes-file "$out\NOTES.md"
  if ($LASTEXITCODE -ne 0) { throw "gh release create falhou" }
}
