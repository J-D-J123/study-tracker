const { app, BrowserWindow } = require('electron');
const path = require('path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    icon: path.join(__dirname, 'icons/hourglass-tile-dark.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Loads your HTML file inside src/html/
  win.removeMenu(); 
  win.loadFile(path.join(__dirname, 'src/html/index.html'));
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
