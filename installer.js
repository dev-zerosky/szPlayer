const path = require('node:path')
const { createWindowsInstaller } = require('electron-winstaller')

const appDirectory = path.join(__dirname, 'dist', 'win-unpacked')
require('node:fs').copyFileSync(
  path.join(__dirname, 'node_modules', 'electron', 'dist', 'LICENSE'),
  path.join(appDirectory, 'LICENSE')
)

createWindowsInstaller({
  appDirectory,
  setupIcon: path.join(__dirname, 'assets', 'zerosky.ico'),
  iconUrl: 'https://raw.githubusercontent.com/dev-zerosky/szPlayer/main/assets/zerosky.ico',
  additionalFiles: [{ src: 'LICENSES.chromium.html', target: 'lib\\net45' }],
  outputDirectory: path.join(__dirname, 'dist', 'squirrel', require('./package.json').version),
  noDelta: true,
  exe: 'szPlayer.exe',
  setupExe: 'szPlayerSetup.exe',
  noMsi: true
}).catch(error => {
  console.error(error)
  process.exitCode = 1
})
