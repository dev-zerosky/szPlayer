const { app, BrowserWindow, ipcMain, shell, Menu, dialog, screen, powerSaveBlocker } = require('electron')
const { createSettings, restoreBounds, stableBounds } = require('./settings')
const path = require('node:path')
const { readFile, writeFile } = require('node:fs/promises')
const { pathToFileURL } = require('node:url')
const associations = require('./associations')
const playlist = require('./playlist')
const subtitles = require('./subtitles')
const { probe } = require('./media-info')
const openWith = require('./open-with')
const locales = require('./locales.json')
const { version, productName } = require('./package.json')
const players = new Map()
let settings

async function readNotices(credits) {
  const runtime = path.dirname(process.execPath)
  if (credits) return readFile(path.join(runtime, 'LICENSES.chromium.html'), 'utf8')
  const tool = name => app.isPackaged
    ? path.join(process.resourcesPath, 'licenses', name + '.txt')
    : path.join(__dirname, 'node_modules', name, 'LICENSE')
  const files = [
    [productName + ' ' + version, path.join(__dirname, 'LICENSE')],
    ['Electron ' + process.versions.electron, path.join(runtime, 'LICENSE')],
    ['electron-builder', tool('electron-builder')],
    ['MediaInfo.js', path.join(__dirname, 'node_modules', 'mediainfo.js', 'LICENSE.txt'), 'BSD-2-Clause'],
    ['Koffi', app.isPackaged ? tool('koffi') : path.join(__dirname, 'node_modules', 'koffi', 'LICENSE.txt')]
  ]
  return Promise.all(files.map(async ([name, file, license = 'MIT']) => ({
    name, license, text: await readFile(file, 'utf8').catch(() => null)
  })))
}

function launch(file) {
  const target = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0]
  const open = target && players.get(target.webContents)
  if (!open || settings.multipleWindows) createWindow(file)
  else open(file)
}

async function chooseVideo(window, t, openVideo) {
  const result = await dialog.showOpenDialog(window, {
    title: t.openVideo, properties: ['openFile'],
    filters: [
      { name: t.videos, extensions: associations.formats.map(ext => ext.slice(1)) },
      { name: t.all, extensions: ['*'] }
    ]
  })
  if (!result.canceled && !window.isDestroyed()) openVideo(result.filePaths[0])
}

function trackActivationClick(window) {
  if (process.platform !== 'win32') return
  // WM_ACTIVATE reports WA_CLICKACTIVE for mouse activation.
  let pending = false
  let activationClick = false
  // A draggable caption consumes non-client clicks before they reach the page.
  for (const message of [0x00a1, 0x00a4, 0x00a7]) {
    window.hookWindowMessage(message, () => { pending = false })
  }
  window.hookWindowMessage(0x0006, data => {
    pending = false
    if (data.readUInt16LE(0) !== 2) return
    // Title bar and frame clicks never reach the web contents.
    const { x, y } = screen.getCursorScreenPoint()
    const area = window.getContentBounds()
    pending = x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height
  })
  window.on('blur', () => {
    pending = false
    activationClick = false
  })
  window.webContents.on('before-mouse-event', (_, mouse) => {
    if (mouse.type === 'mouseDown') {
      activationClick = pending && mouse.button === 'left'
      pending = false
    }
  })
  window.webContents.ipc.on('video-activation-click', event => {
    event.returnValue = activationClick
    activationClick = false
  })
}

// Hand the gesture to the same Windows move loop used by a caption drag.
function createCaptionDrag() {
  const user32 = require('koffi').load('user32.dll')
  const keyState = user32.func('int16_t __stdcall GetAsyncKeyState(int key)')
  const cursorPos = user32.func('int __stdcall GetCursorPos(void *point)')
  const releaseCapture = user32.func('int __stdcall ReleaseCapture()')
  const postMessage = user32.func('int __stdcall PostMessageW(uintptr_t hwnd, uint32_t msg, uintptr_t wParam, intptr_t lParam)')
  const WM_SYSCOMMAND = 0x0112
  const SC_MOVE = 0xf010
  const HTCAPTION = 2
  return window => {
    const point = Buffer.alloc(8)
    if (!window.isFocused() || !(keyState(1) & 0x8000) || !cursorPos(point)) return
    const handle = window.getNativeWindowHandle()
    const hwnd = handle.length === 8 ? handle.readBigUInt64LE() : handle.readUInt32LE()
    const coords = (point.readInt32LE(4) << 16) | (point.readInt32LE(0) & 0xffff)
    releaseCapture()
    postMessage(hwnd, WM_SYSCOMMAND, SC_MOVE | HTCAPTION, coords)
  }
}
const captionDrag = process.platform === 'win32' ? createCaptionDrag() : null

function createWindow(pendingVideo) {
  const initial = restoreBounds(settings.bounds, screen)
  if (players.size && !settings.bounds?.maximized) {
    const area = screen.getDisplayMatching(initial).workArea
    for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
      const next = initial[axis] + 28
      initial[axis] = next + initial[size] <= area[axis] + area[size] ? next : area[axis]
    }
  }
  const titleWithVersion = title => `${title || productName} v${version}`
  const window = new BrowserWindow({
    frame: false,
    title: titleWithVersion(productName),
    icon: path.join(__dirname, 'assets', 'zerosky.ico'),
    ...initial,
    show: false,
    backgroundColor: '#101216',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  trackActivationClick(window)
  window.setAlwaysOnTop(settings.pinned)
  const knownVideos = new Map()
  let readyToOpen = false
  let videoFolder
  const droppedFolders = new Map()

  function openVideo(file) {
    if (!readyToOpen || window.isDestroyed()) {
      if (file) pendingVideo = file
      return
    }
    if (file) {
      knownVideos.clear()
      knownVideos.set(pathToFileURL(file).href, file)
      droppedFolders.clear()
      videoFolder = path.dirname(file)
      window.webContents.send('open-video', {
        name: path.basename(file), url: pathToFileURL(file).href
      })
    }
    if (window.isMinimized()) window.restore()
    window.focus()
  }

  const contents = window.webContents
  let savingFrame = false
  contents.ipc.handle('save-frame', async (event, bytes, name, timestamp) => {
    if (event.senderFrame !== contents.mainFrame || savingFrame ||
        !(bytes instanceof Uint8Array) || bytes.byteLength > 160 * 1024 * 1024 ||
        !Buffer.from(bytes.subarray(0, 8)).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ||
        typeof name !== 'string' || !/^\d{1,12}$/.test(String(timestamp))) return 'captureError'
    savingFrame = true
    try {
      const stem = path.parse(name).name.replace(/[^\p{L}\p{N} _.-]/gu, '_').slice(0, 80) || productName
      const result = await dialog.showSaveDialog(window, {
        title: locales[settings.language].capture,
        defaultPath: stem + '-' + timestamp + '.png',
        filters: [{ name: 'PNG', extensions: ['png'] }]
      })
      if (result.canceled) return null
      if (path.extname(result.filePath).toLowerCase() !== '.png') return 'captureError'
      await writeFile(result.filePath, bytes)
      return 'captureSaved'
    } catch {
      return 'captureError'
    } finally {
      savingFrame = false
    }
  })
  let blocker
  function releaseDisplay() {
    if (blocker !== undefined) powerSaveBlocker.stop(blocker)
    blocker = undefined
  }
  window.once('closed', releaseDisplay)
  contents.on('render-process-gone', releaseDisplay)
  contents.on('did-start-loading', releaseDisplay)
  contents.ipc.on('display-awake', (event, active) => {
    if (event.senderFrame !== contents.mainFrame) return
    if (active !== true) releaseDisplay()
    else if (blocker === undefined) blocker = powerSaveBlocker.start('prevent-display-sleep')
  })
  contents.ipc.on('record-video', (event, url) => {
    if (event.senderFrame === contents.mainFrame) settings.record(knownVideos.get(url))
  })
  const recentChoices = new Map()
  contents.ipc.handle('recent-videos', event => {
    if (event.senderFrame !== contents.mainFrame) return []
    recentChoices.clear()
    return settings.recent.filter(file => associations.extension(file)).map((file, index) => {
      recentChoices.set(index, file)
      return path.basename(file)
    })
  })
  contents.ipc.on('open-recent', (event, index) => {
    const file = recentChoices.get(index)
    if (event.senderFrame === contents.mainFrame && file && settings.recent.includes(file)) openVideo(file)
  })
  let inspection, choosingPlayer = false
  window.once('closed', () => inspection?.abort())
  contents.ipc.handle('media-info', async (event, url) => {
    const file = knownVideos.get(url)
    if (event.senderFrame !== contents.mainFrame || !file || !associations.extension(file)) return {}
    inspection?.abort()
    inspection = new AbortController()
    const details = await probe(file, inspection.signal).catch(() => ({}))
    return { ...details, external: !details.issue && knownVideos.get(url) === file }
  })
  contents.ipc.handle('open-with', async (event, url) => {
    if (event.senderFrame !== contents.mainFrame || choosingPlayer || !knownVideos.has(url)) return false
    choosingPlayer = true
    try {
      return await openWith(window, knownVideos.get(url), dialog, locales[settings.language])
    } catch {
      return false
    } finally {
      choosingPlayer = false
    }
  })
  contents.ipc.handle('subtitle', async (event, action, value) => {
    if (event.senderFrame !== contents.mainFrame) return null
    try {
      if (action === 'auto') {
        const file = knownVideos.get(value)
        return file ? await subtitles.find(file) : null
      }
      if (action === 'choose') {
        const result = await dialog.showOpenDialog(window, {
          properties: ['openFile'], filters: [{ name: locales[settings.language].subtitle, extensions: subtitles.formats }]
        })
        if (result.canceled) return null
        value = result.filePaths[0]
      } else if (action !== 'drop') return null
      return await subtitles.load(value)
    } catch {
      return { error: true }
    }
  })
  contents.ipc.on('position', (event, url, seconds, closing) => {
    let position = 0
    if (event.senderFrame === contents.mainFrame && typeof url === 'string' && url.startsWith('file:')) {
      if (seconds === undefined) position = settings.position(url)
      else {
        settings.remember(url, seconds)
        if (closing) settings.flush()
      }
    }
    event.returnValue = position
  })
  contents.ipc.handle('open-ko-fi', async event => {
    if (event.senderFrame !== contents.mainFrame) return false
    try {
      await shell.openExternal('https://ko-fi.com/devzerosky/?hidefeed=true&widget=true&embed=true&preview=true')
      return true
    } catch {
      return false
    }
  })
  contents.ipc.handle('license-notices', event => {
    if (event.senderFrame === contents.mainFrame) return readNotices(false)
  })
  contents.ipc.handle('chromium-notices', event => {
    if (event.senderFrame === contents.mainFrame) return readNotices(true)
  })
  players.set(contents, openVideo)
  window.once('closed', () => players.delete(contents))

  window.webContents.ipc.handle('playlist-drop', (event, files, replace) => {
    if (event.senderFrame !== window.webContents.mainFrame || !Array.isArray(files)) return []
    const videos = files.filter(file => typeof file === 'string' && path.isAbsolute(file) && associations.extension(file))
    if (replace === true && videos.length) {
      knownVideos.clear()
      droppedFolders.clear()
      videoFolder = path.dirname(videos[0])
    }
    return videos.map(file => {
        const url = pathToFileURL(file).href
        knownVideos.set(url, file)
        droppedFolders.set(url, path.dirname(file))
        return { name: path.basename(file), url }
      })
  })
  contents.ipc.handle('playlist-sort', async (event, urls, key, descending, currentUrl) => {
    if (event.senderFrame !== contents.mainFrame || !playlist.sortModes.includes(key) ||
        !Array.isArray(urls) || urls.length > knownVideos.size || !urls.every(url => knownVideos.has(url))) return []
    const byFile = new Map(urls.map(url => [knownVideos.get(url), url]))
    const folder = path.dirname(knownVideos.get(currentUrl) || byFile.keys().next().value || '.')
    const sorted = await playlist.sortVideos([...byFile.keys()], key, descending === true, folder)
    return sorted.map(file => byFile.get(file))
  })
  window.webContents.ipc.handle('playlist-files', async (event, name, mode, url) => {
    if (event.senderFrame !== window.webContents.mainFrame ||
        typeof name !== 'string' || path.basename(name) !== name || !associations.extension(name)) return []
    if (droppedFolders.has(url)) videoFolder = droppedFolders.get(url)
    if (!videoFolder) return []
    const folder = videoFolder
    const items = await playlist.listVideos(folder, name, mode)
    if (folder === videoFolder) {
      for (const item of items) knownVideos.set(item.url, path.join(folder, item.name))
    }
    return items
  })

  window.webContents.ipc.on('settings-init', (event, legacyMode) => {
    event.returnValue = { ...settings.initialize(legacyMode), language: settings.language, locales,
      title: window.getTitle(), maximized: window.isMaximized() }
  })
  window.webContents.ipc.on('settings-update', (event, values) => {
    if (event.senderFrame !== window.webContents.mainFrame) return
    const previous = settings.multipleWindows
    settings.update(values)
    if (typeof values?.pinned === 'boolean') window.setAlwaysOnTop(values.pinned)
    if (values?.clearPositions === true) {
      settings.clearPositions()
      settings.flush()
    }
    if (previous !== settings.multipleWindows) {
      for (const target of players.keys()) {
        if (!target.isDestroyed()) target.send('window-mode', settings.multipleWindows)
      }
    }
  })

  // Windows can round the window frame differently at fractional display scales.
  if (settings.bounds) window.setBounds(initial)
  if (settings.bounds?.maximized === true) window.maximize()
  window.show()
  const opened = window.getNormalBounds()
  function rememberWindow() {
    if (window.isMinimized() || window.isFullScreen()) return
    const bounds = stableBounds(window.getNormalBounds(), opened, initial)
    settings.setBounds({ ...bounds, maximized: window.isMaximized() })
  }
  for (const event of ['resize', 'move', 'maximize', 'unmaximize', 'leave-full-screen']) {
    window.on(event, rememberWindow)
  }
  rememberWindow()
  window.on('close', () => {
    rememberWindow()
    settings.flush()
  })

  window.on('page-title-updated', (event, title) => {
    event.preventDefault()
    window.setTitle(titleWithVersion(title))
    contents.send('window-title', window.getTitle())
  })
  window.on('maximize', () => contents.send('maximized', true))
  window.on('unmaximize', () => contents.send('maximized', false))
  contents.ipc.on('window-action', (event, action) => {
    if (event.senderFrame !== contents.mainFrame) return
    if (action === 'minimize') window.minimize()
    if (action === 'toggle-maximize') {
      if (window.isMaximized()) window.unmaximize()
      else window.maximize()
    }
    if (action === 'close') window.close()
  })
  window.webContents.on('before-input-event', (event, input) => {
    if (input.shift || input.alt) return
    const shortcut = input.control || input.meta
    const command = shortcut ? { KeyO: 'open', KeyW: 'close', KeyL: 'loop', KeyP: 'playlist' }[input.code]
      : { PageUp: 'previous', PageDown: 'next', F1: 'help' }[input.code]
    if (!command) return
    event.preventDefault()
    if (input.type === 'keyDown' && !input.isAutoRepeat) window.webContents.send('player-command', command)
  })

  window.webContents.ipc.on('dropped-video', (event, file) => {
    if (event.senderFrame === window.webContents.mainFrame && typeof file === 'string' && path.isAbsolute(file)) {
      openVideo(file)
    }
  })

  window.webContents.ipc.handle('track-menu', event => {
    if (event.senderFrame !== window.webContents.mainFrame) return false
    return new Promise(resolve => {
      Menu.buildFromTemplate([{
        label: locales[settings.language].remove, accelerator: 'Delete', click: () => resolve(true)
      }]).popup({ window, callback: () => resolve(false) })
    })
  })

  window.webContents.ipc.on('choose-video', event => {
    if (event.senderFrame === window.webContents.mainFrame) chooseVideo(window, locales[settings.language], openVideo)
  })

  window.webContents.ipc.on('resize-player', (event, width, height) => {
    if (event.senderFrame !== window.webContents.mainFrame) return
    if (width === undefined && height === undefined) return window.maximize()
    if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 65535)) return
    if (window.isMaximized()) window.unmaximize()
    const bounds = window.getBounds()
    const content = window.getContentBounds()
    const area = screen.getDisplayMatching(bounds).workArea
    // Preserve the requested video size even if the frame extends beyond the display.
    width += bounds.width - content.width
    height += bounds.height - content.height
    window.setBounds({
      width, height,
      x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
      y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height))
    })
  })

  let origin
  window.webContents.ipc.on('video-drag', (event, action, dx, dy) => {
    if (event.senderFrame !== window.webContents.mainFrame) return
    if (captionDrag) {
      if (action === 'caption' && !window.isFullScreen()) captionDrag(window)
      return
    }
    if (action === 'end' || window.isMaximized() || window.isFullScreen()) {
      origin = null
    } else if (action === 'start') {
      origin = window.getBounds()
    } else if (action === 'move' && origin && Number.isInteger(dx) && Number.isInteger(dy)) {
      window.setPosition(origin.x + dx, origin.y + dy)
    }
  })
  window.webContents.once('did-finish-load', () => {
    readyToOpen = true
    const file = pendingVideo
    pendingVideo = undefined
    if (file) openVideo(file)
  })
  window.loadFile(path.join(__dirname, 'index.html'))
}

async function start() {
  if (!app.requestSingleInstanceLock()) return app.quit()
  const pending = []
  app.on('second-instance', (_, args) => {
    const file = associations.videoArgument(args.slice(1))
    if (settings) launch(file)
    else pending.push(file)
  })
  await app.whenReady()
  const userData = app.getPath('userData')
  const legacyDirectory = app.isPackaged && userData === path.join(app.getPath('appData'), productName)
    ? path.join(app.getPath('appData'), 'szPlayer') : undefined
  settings = createSettings(userData, app.getPreferredSystemLanguages()[0] || app.getLocale(), legacyDirectory)
  ipcMain.handle('video-formats', () => associations.formats)
  if (process.platform === 'win32') {
    ipcMain.on('open-default-apps', event => {
      if (players.has(event.sender) && event.senderFrame === event.sender.mainFrame) {
        shell.openExternal('ms-settings:defaultapps').catch(error => console.warn(error.message))
      }
    })
  }
  if (!app.isPackaged && process.argv.includes('--dev')) {
    require('./dev-watch')()
  }
  createWindow(associations.videoArgument(process.argv.slice(1)))
  for (const file of pending) launch(file)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

start()

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
