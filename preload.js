const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('player', {
  formats: () => ipcRenderer.invoke('video-formats'),
  openDefaultApps: () => ipcRenderer.send('open-default-apps'),
  playing: name => ipcRenderer.send('video-playing', name),
  onOpen: callback => ipcRenderer.on('open-video', (_, video) => callback(video))
})
