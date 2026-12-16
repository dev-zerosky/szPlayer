const path = require('node:path')
const { promisify } = require('node:util')
const execFile = promisify(require('node:child_process').execFile)
// Extensions are candidates for opening, not guarantees about the codecs inside.
const formats = [
  '.mp4', '.m4v', '.mp4v', '.mpg4', '.f4v', '.mov', '.qt', '.mqv',
  '.3gp', '.3gpp', '.3g2', '.3gp2', '.3gpp2',
  '.webm', '.mkv', '.mk3d', '.ogv', '.ogg', '.ogm', '.ogx',
  '.avi', '.divx', '.mpeg', '.mpg', '.mpe', '.m1v', '.m2v', '.m2p',
  '.ts', '.mts', '.m2ts', '.m2t', '.vob', '.wmv', '.asf', '.flv'
]
const settingsUrl = 'ms-settings:defaultapps?registeredAppUser=szPlayer'
const progId = 'szPlayer.Video'
const software = 'HKCU\\Software'
const classes = software + '\\Classes'
const capabilities = 'Software\\szPlayer\\Capabilities'
const registered = software + '\\RegisteredApplications'
const reg = (...args) => execFile(path.join(process.env.SystemRoot, 'System32', 'reg.exe'), args,
  { windowsHide: true, timeout: 5000 })

function extension(name) {
  const ext = path.extname(name).toLowerCase()
  return formats.includes(ext) ? ext : null
}

function videoArgument(args) {
  const drive = /^[a-z]:[\\/]/i
  const share = /^\\\\(?!\.{1,2}\\)[^\\/:*?"<>|]+\\[^\\/:*?"<>|]+\\.+/
  return args.find(arg => (drive.test(arg) || share.test(arg)) && extension(arg))
}

async function register(exe, write = reg) {
  const add = (key, name, value) => write('add', key, ...(name ? ['/v', name] : ['/ve']), '/d', value, '/f')
  const key = classes + '\\' + progId
  await add(key, null, 'szPlayer Video')
  await add(key + '\\DefaultIcon', null, '"' + exe + '",0')
  await add(key + '\\shell\\open\\command', null, '"' + exe + '" -- "%1"')
  const caps = 'HKCU\\' + capabilities
  await add(caps, 'ApplicationName', 'szPlayer')
  await add(caps, 'ApplicationDescription', 'szPlayer video player')
  for (let i = 0; i < formats.length; i += 4) {
    await Promise.all(formats.slice(i, i + 4).map(ext => add(caps + '\\FileAssociations', ext, progId)))
  }
  await add(registered, 'szPlayer', capabilities)
}

async function ensureRegistered(exe) {
  const command = classes + '\\' + progId + '\\shell\\open\\command'
  const result = await reg('query', command, '/ve').catch(() => null)
  if (!result?.stdout.trim().endsWith('"' + exe + '" -- "%1"')) await register(exe)
}

// Velopack exits immediately when its uninstall callback returns.
function unregisterSync() {
  const reg = (...args) => require('node:child_process').spawnSync(
    path.join(process.env.SystemRoot, 'System32', 'reg.exe'), args,
    { windowsHide: true, timeout: 2000 })

  reg('delete', registered, '/v', 'szPlayer', '/f')
  reg('delete', 'HKCU\\' + capabilities, '/f')
  reg('delete', classes + '\\' + progId, '/f')
}

async function isDefault(ext, query = reg) {
  if (!formats.includes(ext)) return undefined
  const key = software + '\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\' + ext
  const choices = [
    [key + '\\UserChoiceLatest\\ProgId', '/v', 'ProgId'],
    [key + '\\UserChoice', '/v', 'ProgId'],
    ['HKCR\\' + ext, '/ve']
  ]
  for (const args of choices) {
    try {
      const { stdout } = await query('query', ...args)
      const value = stdout.match(/\bREG_SZ[ \t]+([^\r\n]+)/i)?.[1].trim()
      if (!value) return undefined
      return /^(?:szPlayer\.Video|Applications\\szPlayer\.exe)$/i.test(value)
    } catch (error) {
      // reg.exe returns 1 for a missing key. Don't prompt on execution failures.
      if (error.code !== 1) return undefined
    }
  }
  return undefined
}

function playbackHandler({ dialog, shell }, check = isDefault) {
  const checked = new Set()
  let busy = false
  return async (window, ext) => {
    if (busy || !formats.includes(ext) || checked.has(ext)) return
    busy = true
    try {
      if ((await check(ext)) !== false || window.isDestroyed()) return
      checked.add(ext)
      const { response } = await dialog.showMessageBox(window, {
        type: 'question', buttons: ['기본 앱 설정 열기', '나중에'], cancelId: 1, defaultId: 1,
        message: ext + ' 파일을 szPlayer로 열까요?',
        detail: 'Windows 설정에서 ' + ext + ' 및 함께 연결할 동영상 형식의 기본 앱을 szPlayer로 선택하세요.'
      })
      if (response === 0) await shell.openExternal(settingsUrl)
    } catch (error) {
      console.warn('Default app settings:', error.message)
    } finally {
      busy = false
    }
  }
}

module.exports = { formats, settingsUrl, extension, videoArgument, register, ensureRegistered, unregisterSync, isDefault, playbackHandler }
