const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('player', {
  playing: name => ipcRenderer.send('video-playing', name),
  onOpen: callback => ipcRenderer.on('open-video', (_, video) => callback(video))
})
