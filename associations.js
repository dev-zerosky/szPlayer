const path = require('node:path')
const { promisify } = require('node:util')
const execFile = promisify(require('node:child_process').execFile)
const formats = new Set('.mp4 .m4v .webm .mkv .mov .avi .ogv .mpeg .mpg .m2ts .wmv .flv .3gp'.split(' '))
const progId = 'szPlayer.Video'
const software = 'HKCU\\Software'
const classes = software + '\\Classes'
const capabilities = 'Software\\szPlayer\\Capabilities'
const registered = software + '\\RegisteredApplications'
const reg = (...args) => execFile(path.join(process.env.SystemRoot, 'System32', 'reg.exe'), args,
  { windowsHide: true, timeout: 5000 })

function extension(name) {
  const ext = path.extname(name).toLowerCase()
  return formats.has(ext) ? ext : null
}

function videoArgument(args) {
  return args.find(arg => /^[a-z]:[\\/]/i.test(arg) && extension(arg))
}

async function register(exe) {
  const add = (key, name, value) => reg('add', key, ...(name ? ['/v', name] : ['/ve']), '/d', value, '/f')
  const key = classes + '\\' + progId
  await add(key, null, 'szPlayer Video')
  await add(key + '\\DefaultIcon', null, '"' + exe + '",0')
  await add(key + '\\shell\\open\\command', null, '"' + exe + '" -- "%1"')
  const caps = 'HKCU\\' + capabilities
  await add(caps, 'ApplicationName', 'szPlayer')
  await add(caps, 'ApplicationDescription', 'szPlayer video player')
  for (const ext of formats) await add(caps + '\\FileAssociations', ext, progId)
  await add(registered, 'szPlayer', capabilities)
}

async function unregister() {
  await Promise.allSettled([
    reg('delete', registered, '/v', 'szPlayer', '/f'),
    reg('delete', 'HKCU\\' + capabilities, '/f'),
    reg('delete', classes + '\\' + progId, '/f')
  ])
}

async function isDefault(ext) {
  const key = software + '\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\' + ext
  for (const args of [[key + '\\UserChoice', '/v', 'ProgId'], ['HKCR\\' + ext, '/ve']]) {
    try {
      const { stdout } = await reg('query', ...args)
      return /REG_SZ\s+(?:szPlayer\.Video|Applications\\szPlayer\.exe)\s*$/i.test(stdout)
    } catch {
      // Windows may have no explicit per-user choice.
    }
  }
  return false
}

function playbackHandler({ dialog, shell }, check = isDefault) {
  const checked = new Set()
  let busy = false
  return async (window, ext) => {
    if (busy || !formats.has(ext) || checked.has(ext)) return
    busy = true
    try {
      if (await check(ext) || window.isDestroyed()) return
      checked.add(ext)
      const { response } = await dialog.showMessageBox(window, {
        type: 'question', buttons: ['기본 앱 설정 열기', '나중에'], cancelId: 1, defaultId: 1,
        message: ext + ' 파일을 szPlayer로 열까요?',
        detail: 'Windows 기본 앱 설정에서 ' + ext + ' 항목을 선택하고 szPlayer를 지정하세요.'
      })
      if (response === 0) await shell.openExternal('ms-settings:defaultapps?registeredAppUser=szPlayer')
    } catch (error) {
      console.warn('Default app settings:', error.message)
    } finally {
      busy = false
    }
  }
}

module.exports = { extension, videoArgument, register, unregister, playbackHandler }
