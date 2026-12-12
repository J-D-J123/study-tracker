const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');

const pending = new Map();
let python;
let nextId = 1;

function failAll(message) {
  for (const { reject } of pending.values()) reject(new Error(message));
  pending.clear();
  python = null;
}

function startPython() {
  const command = process.platform === 'win32' ? 'python' : 'python3';

  python = spawn(command, ['-u', path.join(__dirname, 'backend', 'db.py')], {
    env: { ...process.env, PYTHONIOENCODING: 'utf-8' }
  });

  readline.createInterface({ input: python.stdout }).on('line', (line) => {
    const reply = JSON.parse(line);
    const request = pending.get(reply.id);
    if (!request) return;
    pending.delete(reply.id);
    reply.ok ? request.resolve(reply.data) : request.reject(new Error(reply.error));
  });

  // Python errors show up in the terminal where you ran the app
  python.stderr.on('data', (data) => console.error(`[python] ${data}`));
  python.on('error', (err) => failAll(`Could not start Python: ${err.message}`));
  python.on('exit', () => failAll('Python backend stopped.'));
}

ipcMain.handle('db', (_event, action, args) => new Promise((resolve, reject) => {
  if (!python) return reject(new Error('Python backend is not running.'));
  const id = nextId++;
  pending.set(id, { resolve, reject });
  python.stdin.write(JSON.stringify({ id, action, args }) + '\n');
}));

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 750,
    icon: path.join(__dirname, 'icons/hourglass-tile-dark.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  win.removeMenu();
  // Loads your HTML file inside src/html/
  win.loadFile(path.join(__dirname, 'src/html/index.html'));
}

app.whenReady().then(() => {
  startPython();
  createWindow();
});

app.on('will-quit', () => python && python.kill());

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});