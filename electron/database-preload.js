const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('databaseSetup', {
  details: () => ipcRenderer.invoke('database-setup-details'),
  connect: values => ipcRenderer.invoke('database-setup-connect', values)
});
