const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const associations = require('./associations')
const onPlayback = associations.playbackHandler(require('electron'))
let pendingVideo
let player
let readyToOpen = false

function openVideo(file) {
  if (!readyToOpen || !player || player.isDestroyed()) {
    if (file) pendingVideo = file
    return
  }
  if (file) player.webContents.send('open-video', {
    name: path.basename(file), url: pathToFileURL(file).href
  })
  if (player.isMinimized()) player.restore()
  player.focus()
}

function createWindow() {
  const window = new BrowserWindow({
    icon: path.join(__dirname, 'assets', 'zerosky.ico'),
    width: 960,
    height: 600,
    backgroundColor: '#101216',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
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
  if (app.isPackaged && process.platform === 'win32' &&
      require('node:fs').existsSync(path.resolve(path.dirname(process.execPath), '..', 'Update.exe'))) {
    require('./updates')(require('electron').autoUpdater, process.argv)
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
