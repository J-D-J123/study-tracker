const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  db: (action, args = {}) => ipcRenderer.invoke('db', action, args)
});
