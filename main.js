const { app, BrowserWindow, ipcMain, shell, Menu, dialog, screen } = require('electron')
const { createSettings, restoreBounds, stableBounds } = require('./settings')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const associations = require('./associations')
const playlist = require('./playlist')
const locales = require('./locales.json')
const onPlayback = associations.playbackHandler(require('electron'))
let pendingVideo
let player
let readyToOpen = false
let videoFolder
const droppedFolders = new Map()

function openVideo(file) {
  if (!readyToOpen || !player || player.isDestroyed()) {
    if (file) pendingVideo = file
    return
  }
  if (file) {
    droppedFolders.clear()
    videoFolder = path.dirname(file)
    player.webContents.send('open-video', {
      name: path.basename(file), url: pathToFileURL(file).href
    })
  }
  if (player.isMinimized()) player.restore()
  player.focus()
}

async function chooseVideo(window, t) {
  const result = await dialog.showOpenDialog(window, {
    title: t.openVideo, properties: ['openFile'],
    filters: [
      { name: t.videos, extensions: associations.formats.map(ext => ext.slice(1)) },
      { name: t.all, extensions: ['*'] }
    ]
  })
  if (!result.canceled && !window.isDestroyed()) openVideo(result.filePaths[0])
}

function createWindow() {
  const settings = createSettings(app.getPath('userData'), app.getPreferredSystemLanguages()[0] || app.getLocale())
  const initial = restoreBounds(settings.bounds, screen)
  const titleWithVersion = title => `${title || 'szPlayer'} v${app.getVersion()}`
  const window = new BrowserWindow({
    title: titleWithVersion('szPlayer'),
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

  window.webContents.ipc.on('settings-init', (event, legacyMode) => {
    event.returnValue = { ...settings.initialize(legacyMode), language: settings.language, locales }
  })
  window.webContents.ipc.on('settings-update', (event, values) => {
    if (event.senderFrame === window.webContents.mainFrame) settings.update(values)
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
  })
  window.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'Tab' && !input.alt && !input.control && !input.meta) event.preventDefault()
    if (input.shift || input.alt) return
    const shortcut = input.control || input.meta
    const command = shortcut ? { KeyO: 'open', KeyW: 'close', KeyL: 'loop', KeyP: 'playlist' }[input.code]
      : { Space: 'play-pause', PageUp: 'previous', PageDown: 'next' }[input.code]
    if (!command) return
    event.preventDefault()
    if (input.type === 'keyDown' && !input.isAutoRepeat) execute(command)
  })

  function execute(command) {
    if (command === 'open') return chooseVideo(window, locales[settings.language])
    window.webContents.send('player-command', command)
  }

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
    if (event.senderFrame === window.webContents.mainFrame) execute('open')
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
    if (action === 'end' || window.isMaximized() || window.isFullScreen()) {
      origin = null
    } else if (action === 'start') {
      origin = window.getPosition()
    } else if (action === 'move' && origin && Number.isInteger(dx) && Number.isInteger(dy)) {
      window.setPosition(origin[0] + dx, origin[1] + dy)
    }
  })
  player = window
  readyToOpen = false
  window.webContents.once('did-finish-load', () => {
    readyToOpen = true
    const file = pendingVideo
    pendingVideo = undefined
    if (file) openVideo(file)
  })
  window.loadFile(path.join(__dirname, 'index.html'))
}

async function start() {
  if (app.isPackaged && process.platform === 'win32') {
    const event = process.argv[1]
    if (event === '--squirrel-obsolete') return app.quit()
    if (['--squirrel-install', '--squirrel-updated', '--squirrel-uninstall'].includes(event)) {
      try {
        if (event === '--squirrel-uninstall') await associations.unregister()
        else await associations.register(process.execPath)
      } catch (error) {
        console.warn('File association registration:', error.message)
      }
      const update = path.resolve(path.dirname(process.execPath), '..', 'Update.exe')
      const action = event === '--squirrel-uninstall' ? '--removeShortcut' : '--createShortcut'
      require('node:child_process').execFile(update, [action, path.basename(process.execPath)], error => {
        if (error) console.error(error)
        app.quit()
      })
      return
    }
    if (!app.requestSingleInstanceLock()) return app.quit()
    pendingVideo = associations.videoArgument(process.argv.slice(1))
    app.on('second-instance', (_, args) => openVideo(associations.videoArgument(args.slice(1))))
  }
  await app.whenReady()
  ipcMain.handle('video-formats', () => associations.formats)
  ipcMain.handle('playlist-drop', (event, files) => {
    if (event.senderFrame !== player?.webContents.mainFrame || !Array.isArray(files)) return []
    return files.filter(file => typeof file === 'string' && path.isAbsolute(file) && associations.extension(file))
      .map(file => {
        const url = pathToFileURL(file).href
        droppedFolders.set(url, path.dirname(file))
        return { name: path.basename(file), url }
      })
  })
  ipcMain.handle('playlist-files', (event, name, mode, url) => {
    if (event.senderFrame !== player?.webContents.mainFrame ||
        typeof name !== 'string' || path.basename(name) !== name || !associations.extension(name)) return []
    if (droppedFolders.has(url)) videoFolder = droppedFolders.get(url)
    if (!videoFolder) return []
    return playlist.listVideos(videoFolder, name, mode)
  })
  if (app.isPackaged && process.platform === 'win32' &&
      require('node:fs').existsSync(path.resolve(path.dirname(process.execPath), '..', 'Update.exe'))) {
    require('./updates')(require('electron').autoUpdater, process.argv)
    ipcMain.on('open-default-apps', event => {
      if (event.sender !== player?.webContents) return
      shell.openExternal(associations.settingsUrl).catch(error => console.warn(error.message))
    })
    ipcMain.on('video-playing', (event, name) => {
      if (event.sender !== player?.webContents || typeof name !== 'string') return
      onPlayback(player, associations.extension(name))
    })
  }
  if (!app.isPackaged && process.argv.includes('--dev')) {
    require('./dev-watch')()
  }
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
}

start()

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
