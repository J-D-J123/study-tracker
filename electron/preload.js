const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  db: (action, args = {}) => ipcRenderer.invoke('db', action, args),
  signInKey: action => ipcRenderer.invoke('signin-key', action),
  fontSettings: (action, fontId) => ipcRenderer.invoke('font-settings', action, fontId),
  studyBackup: (action, password) => ipcRenderer.invoke('study-backup', action, password)
});
