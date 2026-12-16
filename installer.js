const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { version, name, productName, author, dependencies } = require('./package.json')

const appDirectory = path.join(__dirname, 'dist', 'win-unpacked')
fs.copyFileSync('node_modules/electron/dist/LICENSE', path.join(appDirectory, 'LICENSE'))
const notes = path.join('dist', 'release-notes.md')
fs.writeFileSync(notes, productName + ' ' + version + ' for Windows x64')
const dll = '.runtime/vpk/tools/net10.0/any/vpk.dll'
const local = fs.existsSync(dll)
const cli = local ? '.runtime/dotnet/dotnet.exe' : 'vpk'
const prefix = local ? [dll] : []
const build = execFileSync(cli, [...prefix, '--help'], { encoding: 'utf8' })
if (!build.includes(dependencies.velopack)) throw new Error('Install vpk ' + dependencies.velopack)
// Leave channel unset so Squirrel.Windows clients also get RELEASES.
execFileSync(cli, [...prefix, 'pack', '--packId', name, '--packVersion', version,
  '--runtime', 'win-x64', '--packTitle', productName, '--packAuthors', author, '--packDir', appDirectory,
  '--mainExe', productName + '.exe', '--icon', 'assets/zerosky.ico',
  '--outputDir', path.join('dist', 'velopack', version), '--delta', 'None',
  '--releaseNotes', notes, '--skip-updates', '--noPortable', '--yes'], { stdio: 'inherit' })
