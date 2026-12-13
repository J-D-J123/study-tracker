const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  db: (action, args = {}) => ipcRenderer.invoke('db', action, args),
  signInKey: action => ipcRenderer.invoke('signin-key', action)
});
