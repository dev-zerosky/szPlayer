const { contextBridge, ipcRenderer, webUtils } = require('electron')

// Keep native video controls and ordinary clicks available.
let drag
let suppressClick = false
window.addEventListener('pointerdown', event => {
  suppressClick = false
  if (!event.isTrusted || event.button !== 0 || !event.isPrimary || document.fullscreenElement) return
  const video = event.target
  if (!(video instanceof HTMLVideoElement)) return
  if (video.controls && video.getBoundingClientRect().bottom - event.clientY < 84) return
  drag = { id: event.pointerId, x: event.screenX, y: event.screenY, video }
  ipcRenderer.send('video-drag', 'start')
}, true)

window.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id || !event.isTrusted) return
  if (!(event.buttons & 1)) return endDrag()
  const dx = Math.round(event.screenX - drag.x)
  const dy = Math.round(event.screenY - drag.y)
  if (!suppressClick) {
    if (Math.hypot(dx, dy) < 5) return
    drag.video.setPointerCapture(drag.id)
    suppressClick = true
  }
  ipcRenderer.send('video-drag', 'move', dx, dy)
}, true)

function endDrag() {
  if (!drag) return
  drag = null
  ipcRenderer.send('video-drag', 'end')
}

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
  window.addEventListener(type, endDrag, type !== 'blur')
}
window.addEventListener('click', event => {
  if (!suppressClick || !event.detail) return
  suppressClick = false
  event.preventDefault()
  event.stopImmediatePropagation()
}, true)

contextBridge.exposeInMainWorld('player', {
  loadSettings: legacyMode => ipcRenderer.sendSync('settings-init', legacyMode),
  saveSettings: values => ipcRenderer.send('settings-update', values),
  showTrackMenu: () => ipcRenderer.invoke('track-menu'),
  chooseVideo: () => ipcRenderer.send('choose-video'),
  onTitle: callback => ipcRenderer.on('window-title', (_, title) => callback(title)),
  minimize: () => ipcRenderer.send('window-action', 'minimize'),
  toggleMaximize: () => ipcRenderer.send('window-action', 'toggle-maximize'),
  onMaximized: callback => ipcRenderer.on('maximized', (_, maximized) => callback(maximized)),
  closeWindow: () => ipcRenderer.send('window-action', 'close'),
  licenses: () => ipcRenderer.invoke('license-notices'),
  chromiumNotices: () => ipcRenderer.invoke('chromium-notices'),
  onWindowMode: callback => ipcRenderer.on('window-mode', (_, enabled) => callback(enabled)),
  resizePlayer: (width, height) => ipcRenderer.send('resize-player', width, height),
  playlist: (name, mode, url) => ipcRenderer.invoke('playlist-files', name, mode, url),
  playlistDrop: files => ipcRenderer.invoke('playlist-drop', files.map(file => webUtils.getPathForFile(file))),
  windows: process.platform === 'win32',
  drop: file => {
    const path = webUtils.getPathForFile(file)
    if (path) ipcRenderer.send('dropped-video', path)
    return Boolean(path)
  },
  onCommand: callback => ipcRenderer.on('player-command', (_, name) => callback(name)),
  formats: () => ipcRenderer.invoke('video-formats'),
  openDefaultApps: () => ipcRenderer.send('open-default-apps'),
  playing: name => ipcRenderer.send('video-playing', name),
  onOpen: callback => ipcRenderer.on('open-video', (_, video) => callback(video))
})
