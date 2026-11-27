const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('companion', {
  onConfig: (cb) => ipcRenderer.on('config', (_e, cfg) => cb(cfg)),
  onReminder: (cb) => ipcRenderer.on('reminder', (_e, r) => cb(r)),
  respond: (type, action) => ipcRenderer.send('reminder-response', { type, action }),
  setClickThrough: (ignore) => ipcRenderer.send('set-clickthrough', ignore),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
  listModels: () => ipcRenderer.invoke('list-models'),
  readModels: () => ipcRenderer.invoke('read-models'),
  listVideoPacks: () => ipcRenderer.invoke('list-video-packs'),
  readVideoClip: (id, role) => ipcRenderer.invoke('read-video-clip', id, role),
});
