import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Run only after building the final signed portable package and its ZIP.
const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version;
const base = `https://github.com/xallor-agent/linggo/releases/download/v${version}`;
const zip = path.resolve(process.argv[2] || `dist/linggo-windows-x64-${version}.zip`);
const sha = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const zipHash = sha(zip);
let installer = fs.readFileSync('dist/install-linggo.ps1', 'utf8');
if (installer.includes('__PUBLIC_KEY_XML__')) throw Error('Generate a signed installer first');
installer = installer.replace(/^  \[string\]\$Source = .*?,\r?$/m, "  [string]$Source = '',");
installer = installer.replace("$ErrorActionPreference = 'Stop'", `$ErrorActionPreference = 'Stop'
if (-not $Source -and -not $ReleaseZip) {
  $ReleaseZip = Join-Path ([IO.Path]::GetTempPath()) ('linggo-${version}-' + [Guid]::NewGuid().ToString('N') + '.zip')
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  Write-Output 'Downloading verified Linggo runtime...'
  Invoke-WebRequest -UseBasicParsing -Uri '${base}/${path.basename(zip)}' -OutFile $ReleaseZip
  $ZipSha256 = '${zipHash}'
}`);
fs.writeFileSync('dist/install-linggo.ps1', installer);
const installerHash = sha('dist/install-linggo.ps1');
const command = `& { $p=Join-Path $env:TEMP 'linggo-install-${version}.ps1'; Invoke-WebRequest -UseBasicParsing '${base}/install-linggo.ps1' -OutFile $p; if ((Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() -ne '${installerHash}') { throw 'Linggo installer verification failed' }; & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $p }`;
fs.writeFileSync('apps/extension/local/release.js', `// Generated from the verified release artifacts; regenerate when rebuilding.\nexport const RELEASE_URL = ${JSON.stringify(`https://github.com/xallor-agent/linggo/releases/tag/v${version}`)};\nexport const WINDOWS_INSTALL_COMMAND = ${JSON.stringify(command)};\n`);
fs.writeFileSync('dist/SHA256SUMS.txt', `${zipHash}  ${path.basename(zip)}\n${installerHash}  install-linggo.ps1\n`);
console.log(JSON.stringify({ version, zipHash, installerHash, extensionCommand: 'apps/extension/local/release.js' }));
