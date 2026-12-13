
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, safeStorage } = require('electron');
const { fileURLToPath } = require('url');
const { createKeyManager } = require('./signin-keys');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const readline = require('readline');

if (!app.isPackaged && process.env.NODE_ENV !== 'production') {
  require('electron-reload')(path.join(__dirname, 'src'), {
    awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 }
  });
}

const pending = new Map();
let python;
let nextId = 1;
let tray;
let quitting = false;
let signedInUser = null;
let keyManager;

const settingsPath = path.join(__dirname, 'settings.json');

function loadSettings() {
  try {
    return {
      closeToTray: JSON.parse(fs.readFileSync(settingsPath, 'utf8')).closeToTray === true
    };
  } catch {
    return { closeToTray: false };
  }
}

const settings = loadSettings();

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

  readline.createInterface({ input: python.stdout }).on('line', line => {
    const reply = JSON.parse(line);
    const request = pending.get(reply.id);
    if (!request) return;
    pending.delete(reply.id);
    reply.ok ? request.resolve(reply.data) : request.reject(new Error(reply.error));
  });

  python.stderr.on('data', data => console.error(`[python] ${data}`));
  python.on('error', err => failAll(`Could not start Python: ${err.message}`));
  python.on('exit', () => failAll('Python backend stopped.'));
}

function databaseRequest(action, args = {}) { return new Promise((resolve, reject) => {
  if (!python) return reject(new Error('Python backend is not running.'));
  const id = nextId++;
  pending.set(id, { resolve, reject });
  python.stdin.write(JSON.stringify({ id, action, args }) + '\n');
}); }

function requireAppSender(event) {
  const url = new URL(event.senderFrame.url);
  if (event.senderFrame !== event.sender.mainFrame || url.protocol !== 'file:'
    || fileURLToPath(url) !== path.join(__dirname, 'src/html/index.html') || url.searchParams.has('demo')) {
    throw new Error('This action is only available in the signed-in application.');
  }
}

const userActions = new Set(['get_sessions', 'start_session', 'pause_session', 'resume_session',
  'stop_session', 'list_goals', 'add_goal', 'delete_goal', 'set_goal', 'get_profile',
  'update_profile', 'history', 'save_note', 'rename_session', 'delete_session', 'update_session_end']);
const sharedActions = new Set(['list_courses', 'add_course', 'rename_course', 'update_course_color',
  'delete_course', 'leaderboard']);
ipcMain.handle('db', async (event, action, args = {}) => {
  requireAppSender(event);
  if (action === 'login' || action === 'signup') {
    const user = await databaseRequest(action, args);
    signedInUser = user;
    return user;
  }
  if (!signedInUser) throw new Error('Please sign in first.');
  if (!userActions.has(action) && !sharedActions.has(action)) throw new Error('Unknown action.');
  return databaseRequest(action, userActions.has(action) ? { ...args, user_id: signedInUser.UserID } : args);
});

// Key tokens stay in the main process; the renderer only receives user details.
let authBusy = false;
ipcMain.handle('signin-key', async (event, action) => {
  requireAppSender(event);
  if (authBusy) throw new Error('A sign-in operation is already in progress.');
  authBusy = true;
  try {
    if (action === 'restore' || action === 'choose') {
      const result = await keyManager[action]();
      if (result.user) signedInUser = result.user;
      return result;
    }
    if (action === 'logout') {
      signedInUser = null;
      await keyManager.logout();
      return {};
    }
    if (!signedInUser) throw new Error('Please sign in first.');
    if (action === 'create' || action === 'revoke') return await keyManager[action](signedInUser);
    throw new Error('Unknown key action.');
  } finally { authBusy = false; }
});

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
  win.loadFile(path.join(__dirname, 'src/html/index.html'));

  win.on('close', event => {
    if (quitting || !settings.closeToTray) return;

    event.preventDefault();
    win.hide();
  });

  return win;
}

app.whenReady().then(() => {
  startPython();
  keyManager = createKeyManager({ safeStorage, dialog,
    configPath: path.join(app.getPath('userData'), 'signin-key.json'), db: databaseRequest });

  const win = createWindow();

  if (settings.closeToTray) {
    const icon = nativeImage
      .createFromPath(path.join(__dirname, 'icons/hourglass-tile-dark.png'))
      .resize({ width: 22, height: 22 });

    tray = new Tray(icon);
    tray.setToolTip('Hour Glass');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Hour Glass', click: () => win.show() },
      { type: 'separator' },
      { label: 'Quit Hour Glass', click: () => app.quit() }
    ]));

    tray.on('double-click', () => win.show());
  }
});

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  if (python) {
    python.kill();
    python = null;
  }
});
