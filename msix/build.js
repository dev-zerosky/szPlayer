const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const manifest = require('./manifest')
const prepareArm64 = require('./arm64')
const pkg = require('../package.json')

process.chdir(path.resolve(__dirname, '..'))
const preview = process.argv.includes('--test')
const sample = { name: 'Local.szPlayer.Test', publisher: 'CN=szPlayer Test',
  publisherDisplayName: 'Local Test', displayName: pkg.productName + ' Test' }
if (!preview && !fs.existsSync('msix/identity.json')) {
  throw Error('Missing Partner Center identity: copy msix/identity.example.json to msix/identity.json and fill all fields.')
}
const identity = preview ? sample : JSON.parse(fs.readFileSync('msix/identity.json', 'utf8').replace(/^\uFEFF/, ''))
if (!preview && (identity.name === sample.name || identity.publisher === sample.publisher)) throw Error('Test identity is not for submission')
const version = pkg.version + '.0'
const architectures = ['x64', 'arm64']
const manifests = new Map(architectures.map(arch => [arch, manifest(identity, version, arch)]))
if (process.platform !== 'win32' || process.arch !== 'x64') throw Error('Use Windows x64 with x64 Node.js')
const output = 'dist/msix/' + (preview ? 'test' : 'store')
const base = pkg.productName + '-' + version + (preview ? '-TEST' : '')
const run = (exe, args, env = process.env) => execFileSync(exe, args, { stdio: 'inherit', windowsHide: true, env })
const powershell = path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
const tools = '.runtime/sdk-26100.9457'
const makeappx = path.resolve(tools, 'bin/10.0.26100.0/x64/makeappx.exe')
if (!fs.existsSync(makeappx)) {
  const url = 'https://api.nuget.org/v3-flatcontainer/microsoft.windows.sdk.buildtools/10.0.26100.9457/microsoft.windows.sdk.buildtools.10.0.26100.9457.nupkg'
  fs.mkdirSync('.runtime', { recursive: true })
  run(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    "Invoke-WebRequest -UseBasicParsing '" + url + "' -OutFile '" + tools + ".zip'"])
  const hash = createHash('sha256').update(fs.readFileSync(tools + '.zip')).digest('hex')
  if (hash !== '4c2e0d85f3490e7f7c065c35b4c47fe913b1bc9627e9711ae349b2cdc7edc791') throw Error('SDK checksum mismatch')
  run(powershell, ['-NoProfile', '-NonInteractive', '-Command',
    "Expand-Archive -LiteralPath '" + tools + ".zip' -DestinationPath '" + tools + "' -Force"])
}
function checkMachine(file, arch) {
  const fd = fs.openSync(file, 'r')
  try {
    const header = Buffer.alloc(64)
    fs.readSync(fd, header, 0, 64, 0)
    if (header.readUInt16LE(0) !== 0x5a4d) throw Error('Missing DOS header: ' + file)
    const pe = Buffer.alloc(6)
    fs.readSync(fd, pe, 0, 6, header.readUInt32LE(60))
    if (pe.readUInt32LE(0) !== 0x4550 || pe.readUInt16LE(4) !== (arch === 'arm64' ? 0xaa64 : 0x8664)) {
      throw Error('Expected ' + arch + ' binary: ' + file)
    }
  } finally {
    fs.closeSync(fd)
  }
}

async function buildBundle() {
  const armProject = path.resolve('.runtime/msix-arm64')
  await prepareArm64(armProject)
  fs.mkdirSync(output, { recursive: true })
  // Only this build's two packages may enter the bundle.
  const members = fs.mkdtempSync(path.resolve('.runtime/bundle-'))
  for (const arch of architectures) {
    const project = arch === 'arm64' ? armProject : process.cwd()
    const stage = path.join(project, 'dist', arch === 'x64' ? 'win-unpacked' : 'win-arm64-unpacked')
    run(process.execPath, ['node_modules/electron-builder/cli.js', '--projectDir', project,
      '--win', '--dir', '--' + arch, '--publish', 'never'])
    const native = path.join(stage, 'resources/app.asar.unpacked/node_modules/@koromix',
      'koffi-win32-' + arch, 'win32_' + arch, 'koffi.node')
    for (const file of [native, path.join(stage, pkg.productName + '.exe'), path.join(stage, 'ffmpeg.dll')]) {
      checkMachine(file, arch)
    }
    const assets = path.join(stage, 'Assets')
    fs.mkdirSync(assets, { recursive: true })
    fs.copyFileSync(path.join(stage, 'LICENSE.electron.txt'), path.join(stage, 'LICENSE'))
    fs.writeFileSync(path.join(stage, 'AppxManifest.xml'), manifests.get(arch))
    run(powershell, ['-NoProfile', '-NonInteractive', '-Command', fs.readFileSync('msix/assets.ps1', 'utf8')],
      { ...process.env, MSIX_ASSETS: assets })
    run(makeappx, ['pack', '/o', '/d', stage, '/p', path.join(members, base + '-' + arch + '.msix')])
  }
  const file = path.join(output, base + '-x64-arm64.msixbundle')
  run(makeappx, ['bundle', '/o', '/bv', version, '/d', members, '/p', file])
  console.log(preview ? 'TEST ONLY - unsigned:' : 'Store submission - unsigned:', file)
}

buildBundle().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
