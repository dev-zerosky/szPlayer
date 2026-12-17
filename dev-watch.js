const { app, BrowserWindow } = require('electron')
const { watch } = require('node:fs')

module.exports = function watchSource() {
  const restartFiles = new Set(['main.js', 'media-info.js', 'open-with.js', 'subtitles.js', 'associations.js', 'playlist.js', 'settings.js', 'locales.json', 'preload.js', 'dev-watch.js', 'package.json'])
  const reloadFiles = new Set(['index.html', 'renderer.js', 'controls.js', 'context-menu.js', 'style.css'])
  let timer
  let restart = false

  const watcher = watch(__dirname, (_, file) => {
    if (!restartFiles.has(file) && !reloadFiles.has(file)) return
    restart ||= restartFiles.has(file)
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (restart) {
        app.relaunch()
        app.quit()
        return
      }
      for (const window of BrowserWindow.getAllWindows()) {
        window.webContents.reloadIgnoringCache()
      }
    }, 300)
  })

  app.once('before-quit', () => {
    clearTimeout(timer)
    watcher.close()
  })
}
