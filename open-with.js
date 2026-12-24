const path = require('node:path')
const fs = require('node:fs/promises')
const { spawn } = require('node:child_process')
const { extension } = require('./associations')

let showPicker
function windowsPicker(window, file) {
  if (!showPicker) {
    const koffi = require('koffi')
    const info = koffi.struct({ file: 'str16', type: 'str16', flags: 'uint32_t' })
    showPicker = koffi.load('shell32.dll').func('__stdcall', 'SHOpenWithDialog', 'int32_t',
      ['uintptr_t', koffi.pointer(info)])
  }
  const handle = window.getNativeWindowHandle()
  const hwnd = handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()
  // OAIF_EXEC | OAIF_HIDE_REGISTRATION. Ask the user instead of launching the default app.
  const result = showPicker(hwnd, { file, type: null, flags: 0x24 })
  return result >= 0 || (result >>> 0) === 0x800704c7
}

async function openWith(window, file, dialog, t) {
  if (!file || !path.isAbsolute(file) || !extension(file)) return false
  if (!(await fs.stat(file)).isFile() || window.isDestroyed()) return false
  if (process.platform === 'win32') return windowsPicker(window, file)
  const mac = process.platform === 'darwin'
  const result = await dialog.showOpenDialog(window, {
    title: t.externalPlayer, defaultPath: mac ? '/Applications' : '/usr/bin',
    properties: ['openFile'], ...(mac && { filters: [{ name: t.externalPlayer, extensions: ['app'] }] })
  })
  if (result.canceled) return true
  const player = result.filePaths[0]
  if (!player || player === process.execPath || /^sz(?:video)?player(\.app)?$/i.test(path.basename(player))) return false
  return new Promise(resolve => {
    const child = spawn(mac ? '/usr/bin/open' : player, mac ? ['-a', player, file] : [file],
      { detached: true, stdio: 'ignore', shell: false })
    child.once('error', () => resolve(false))
    child.once('spawn', () => { child.unref(); resolve(true) })
  })
}

module.exports = openWith
