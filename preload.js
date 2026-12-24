const { contextBridge, ipcRenderer, webUtils } = require('electron')

// Only the video itself can start a window drag.
let drag
let suppressClick = false
function isVideoSurface(event) {
  return event.target instanceof HTMLVideoElement
}
window.addEventListener('pointerdown', event => {
  suppressClick = false
  if (!event.isTrusted || event.button !== 0 || !event.isPrimary || document.fullscreenElement) return
  if (!isVideoSurface(event)) return
  const video = event.target
  drag = { id: event.pointerId, x: event.screenX, y: event.screenY, video }
  if (process.platform !== 'win32') ipcRenderer.send('video-drag', 'start')
}, true)

window.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id || !event.isTrusted) return
  if (!(event.buttons & 1)) return endDrag()
  const dx = Math.round(event.screenX - drag.x)
  const dy = Math.round(event.screenY - drag.y)
  if (!suppressClick) {
    if (Math.hypot(dx, dy) < 5) return
    suppressClick = true
    if (process.platform === 'win32') {
      drag = null
      ipcRenderer.send('video-drag', 'caption')
      return
    }
    drag.video.setPointerCapture(drag.id)
  }
  ipcRenderer.send('video-drag', 'move', dx, dy)
}, true)

function endDrag() {
  if (!drag) return
  drag = null
  if (process.platform !== 'win32') ipcRenderer.send('video-drag', 'end')
}

for (const type of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
  window.addEventListener(type, endDrag, type !== 'blur')
}
window.addEventListener('click', event => {
  if (!event.detail) return
  if (!suppressClick) {
    if (process.platform === 'win32' && event.isTrusted && isVideoSurface(event) &&
        ipcRenderer.sendSync('video-activation-click')) event.preventDefault()
    return
  }
  suppressClick = false
  event.preventDefault()
  event.stopImmediatePropagation()
}, true)

contextBridge.exposeInMainWorld('player', {
  displayAwake: active => ipcRenderer.send('display-awake', active),
  recordVideo: url => ipcRenderer.send('record-video', url),
  recentVideos: () => ipcRenderer.invoke('recent-videos'),
  openRecent: index => ipcRenderer.send('open-recent', index),
  saveFrame: (bytes, name, timestamp) => ipcRenderer.invoke('save-frame', bytes, name, timestamp),
  mediaInfo: url => ipcRenderer.invoke('media-info', url),
  openWith: url => ipcRenderer.invoke('open-with', url),
  position: (url, seconds, closing) => ipcRenderer.sendSync('position', url, seconds, closing),
  findSubtitle: url => ipcRenderer.invoke('subtitle', 'auto', url),
  chooseSubtitle: () => ipcRenderer.invoke('subtitle', 'choose'),
  dropSubtitle: file => ipcRenderer.invoke('subtitle', 'drop', webUtils.getPathForFile(file)),
  loadSettings: legacyMode => ipcRenderer.sendSync('settings-init', legacyMode),
  saveSettings: values => ipcRenderer.send('settings-update', values),
  showTrackMenu: () => ipcRenderer.invoke('track-menu'),
  chooseVideo: () => ipcRenderer.send('choose-video'),
  onTitle: callback => ipcRenderer.on('window-title', (_, title) => callback(title)),
  minimize: () => ipcRenderer.send('window-action', 'minimize'),
  toggleMaximize: () => ipcRenderer.send('window-action', 'toggle-maximize'),
  onMaximized: callback => ipcRenderer.on('maximized', (_, maximized) => callback(maximized)),
  closeWindow: () => ipcRenderer.send('window-action', 'close'),
  openKoFi: () => ipcRenderer.invoke('open-ko-fi'),
  licenses: () => ipcRenderer.invoke('license-notices'),
  chromiumNotices: () => ipcRenderer.invoke('chromium-notices'),
  onWindowMode: callback => ipcRenderer.on('window-mode', (_, enabled) => callback(enabled)),
  resizePlayer: (width, height) => ipcRenderer.send('resize-player', width, height),
  playlist: (name, mode, url) => ipcRenderer.invoke('playlist-files', name, mode, url),
  sortPlaylist: (...args) => ipcRenderer.invoke('playlist-sort', ...args),
  playlistDrop: (files, replace = false) => ipcRenderer.invoke('playlist-drop',
    files.map(file => webUtils.getPathForFile(file)), replace),
  windows: process.platform === 'win32',
  drop: file => {
    const path = webUtils.getPathForFile(file)
    if (path) ipcRenderer.send('dropped-video', path)
    return Boolean(path)
  },
  onCommand: callback => ipcRenderer.on('player-command', (_, name) => callback(name)),
  formats: () => ipcRenderer.invoke('video-formats'),
  openDefaultApps: () => ipcRenderer.send('open-default-apps'),
  onOpen: callback => ipcRenderer.on('open-video', (_, video) => callback(video))
})
