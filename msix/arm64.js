const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { execFileSync } = require('node:child_process')
const { downloadArtifact } = require('@electron/get')
const { extract } = require('@electron-internal/extract-zip')
const pkg = require('../package.json')

// Use an isolated project so the host Electron and Koffi remain usable for development.
async function prepareArm64(project) {
  const version = require('../node_modules/electron/package.json').version
  const checksums = require('../node_modules/electron/checksums.json')
  const zip = await downloadArtifact({
    artifactName: 'electron', version, platform: 'win32', arch: 'arm64',
    checksums, cacheRoot: path.resolve('.runtime/electron-cache')
  })
  const hash = createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
  if (hash !== checksums['electron-v' + version + '-win32-arm64.zip']) throw Error('Electron ARM64 checksum mismatch')
  fs.mkdirSync(project, { recursive: true })
  const copy = file => {
    const dest = path.join(project, file)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(file, dest)
  }
  for (const file of [...pkg.build.files, 'package.json', 'package-lock.json']) copy(file)
  const npm = process.env.npm_execpath || path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
  execFileSync(process.execPath, [npm, 'ci', '--cpu=arm64', '--os=win32', '--omit=dev', '--include=optional',
    '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], { cwd: project, stdio: 'inherit', windowsHide: true })
  const native = 'node_modules/@koromix/koffi-win32-arm64/win32_arm64/koffi.node'
  if (!fs.existsSync(path.join(project, native))) throw Error('Missing ARM64 Koffi binary')
  copy('node_modules/electron-builder/LICENSE')
  const electronDist = path.join(project, 'electron-arm64')
  await extract(zip, { dir: electronDist })
  const build = { ...pkg.build, electronDist, electronVersion: version, npmRebuild: false }
  fs.writeFileSync(path.join(project, 'package.json'), JSON.stringify({ ...pkg, build }))
}

module.exports = prepareArm64
