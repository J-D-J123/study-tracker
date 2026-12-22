
const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, dialog, safeStorage } = require('electron');
const { fileURLToPath } = require('url');
const { createKeyManager } = require('./signin-keys');
const { createCredentialStore } = require('./database-credentials');
const { createStudyBackups } = require('./study-backups');
const { createFontPreferences } = require('./font-preferences');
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
let leaderboardWorker;
let nextId = 1;
let tray;
let quitting = false;
let signedInUser = null;
let keyManager;
let databaseEnvironment = {};
let starting = true;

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

function pythonCommand() {
  const localPython = path.join(__dirname, '.venv',
    ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
  return process.env.HOURGLASS_PYTHON || (fs.existsSync(localPython)
    ? localPython : process.platform === 'win32' ? 'python' : 'python3');
}

function startLeaderboardWorker() {
  // The sender calculates local MySQL totals; only the server holds the Supabase secret.
  if (!fs.existsSync(path.join(__dirname, '.env.relay'))) return;
  let reported = false;
  const failed = () => {
    if (quitting || reported) return;
    reported = true;
    dialog.showErrorBox('leaderbaord sync stopped',
      'Your study history is saved. Check the relay connection and restart Hour Glass to retry syncing.');
  };
  try {
    leaderboardWorker = spawn(pythonCommand(), ['-u', path.join(__dirname, 'backend', 'leaderboard_worker.py')], {
      env: { ...process.env, ...databaseEnvironment, PYTHONIOENCODING: 'utf-8' }, stdio: 'ignore'
    });
    leaderboardWorker.on('error', failed);
    leaderboardWorker.on('close', failed);
  } catch { failed(); }
}

function startPython() {
  const command = pythonCommand();

  return new Promise((resolve, reject) => {
    let ready = false;
    let failed = false;
    let stderr = '';
    let child;
    const timer = setTimeout(() => fail('Python backend did not become ready within 15 seconds.'), 15000);
    function fail(message) {
      if (failed) return;
      failed = true;
      clearTimeout(timer);
      const detail = stderr.trim();
      const error = new Error(detail ? `${message}\n\n${detail}` : message);
      failAll(error.message);
      if (child && child.exitCode === null) child.kill();
      if (!ready) reject(error);
      else if (!quitting) dialog.showErrorBox('Python backend stopped',
        'Please restart Hour Glass to reconnect. Saved sessions are preserved.\n\n' + error.message);
    }

    try {
      child = spawn(command, ['-u', path.join(__dirname, 'backend', 'db.py')], {
        env: { ...process.env, ...databaseEnvironment, PYTHONIOENCODING: 'utf-8' }
      });
      python = child;
      readline.createInterface({ input: child.stdout }).on('line', line => {
        let reply;
        try { reply = JSON.parse(line); }
        catch { fail('Python backend returned an invalid response.'); return; }
        if (!reply || typeof reply !== 'object') {
          fail('Python backend returned an invalid response.');
          return;
        }
        if (reply.ready === true && !failed) {
          ready = true;
          clearTimeout(timer);
          resolve();
          return;
        }
        const request = pending.get(reply.id);
        if (!request) return;
        pending.delete(reply.id);
        reply.ok ? request.resolve(reply.data) : request.reject(new Error(reply.error));
      });
      child.stderr.on('data', data => { stderr = (stderr + data.toString()).slice(-4000); });
      child.stdin.on('error', err => fail(`Python backend connection failed: ${err.message}`));
      child.on('error', err => fail(`Could not start Python: ${err.message}`));
      child.on('close', code => fail(`Python backend stopped (exit code ${code}).`));
    } catch (error) {
      fail(`Could not start Python: ${error.message}`);
    }
  });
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
    || fileURLToPath(url) !== path.join(__dirname, 'src/html/index.html')) {
    throw new Error('This action is only available in the signed-in application.');
  }
}

const userActions = new Set(['get_sessions', 'get_active_session', 'start_session', 'pause_session', 'resume_session',
  'stop_session', 'list_goals', 'add_goal', 'delete_goal', 'set_goal', 'get_profile',
  'update_profile', 'session_details', 'history', 'save_note', 'rename_session', 'delete_session', 'update_session_end',
  'get_leaderboard_status', 'enable_leaderboard', 'disable_leaderboard', 'sync_leaderboard',
  'get_user_rank']);
const sharedActions = new Set(['list_courses', 'add_course', 'rename_course', 'update_course_color',
  'delete_course', 'leaderboard', 'get_leaderboard']);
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

const studyBackups = createStudyBackups({ dialog, db: databaseRequest, getUser: () => signedInUser });
ipcMain.handle('study-backup', async (event, action, password) => {
  requireAppSender(event);
  return studyBackups(action, password);
});

let fontPreferences;
ipcMain.handle('font-settings', async (event, action, fontId) => {
  requireAppSender(event);
  if (!fontPreferences) {
    fontPreferences = createFontPreferences({
      fontsDirectory: path.join(__dirname, 'src/fonts'),
      preferencesDirectory: path.join(app.getPath('userData'), 'font-preferences'),
      getIdentity: () => signedInUser ? [databaseEnvironment.HOURGLASS_DB_HOST,
        databaseEnvironment.HOURGLASS_DB_USER, databaseEnvironment.HOURGLASS_DB_NAME, signedInUser.Email] : null
    });
  }
  return fontPreferences(action, fontId);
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

async function connectDatabase() {
  const legacyPath = path.join(__dirname, 'db-config.json');
  let legacy = {};
  try { legacy = JSON.parse(fs.readFileSync(legacyPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Cannot read db-config.json. Check its JSON formatting.'); }
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) throw new Error('Invalid database configuration.');
  const config = {
    host: process.env.HOURGLASS_DB_HOST ?? legacy.host ?? 'localhost',
    user: process.env.HOURGLASS_DB_USER ?? legacy.user ?? 'hourglass',
    database: process.env.HOURGLASS_DB_NAME ?? 'study_tracker'
  };
  databaseEnvironment = {
    HOURGLASS_DB_HOST: config.host, HOURGLASS_DB_USER: config.user,
    HOURGLASS_DB_NAME: config.database, HOURGLASS_DB_PASSWORD: ''
  };
  const store = createCredentialStore({ safeStorage,
    directory: path.join(app.getPath('userData'), 'database-credentials') });
  let message = '';
  let password = process.env.HOURGLASS_DB_PASSWORD;
  if (password === undefined) {
    try { password = await store.load(config); }
    catch { message = 'Your saved password could not be unlocked. Enter it again to connect.'; }
  }
  // Legacy plaintext passwords are deliberately not loaded into the new flow.
  if (password !== null && password !== undefined) {
    databaseEnvironment.HOURGLASS_DB_PASSWORD = password;
    try { await startPython(); return; }
    catch (error) {
      if (!/No database password|rejected the configured|Access denied/i.test(error.message)) throw error;
      message = 'MySQL did not accept the password. Enter your app database password again.';
    }
  }
  await new Promise((resolve, reject) => {
    let busy = false;
    let completed = false;
    const win = new BrowserWindow({ width: 520, height: 520, resizable: false,
      webPreferences: { preload: path.join(__dirname, 'database-preload.js'),
        contextIsolation: true, nodeIntegration: false, sandbox: true } });
    win.removeMenu();
    const setupPath = path.join(__dirname, 'src/html/database-setup.html');
    const trusted = event => {
      if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame
        || event.senderFrame.url !== require('url').pathToFileURL(setupPath).href) {
        throw new Error('Invalid database setup request.');
      }
    };
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', event => event.preventDefault());
    ipcMain.handle('database-setup-details', async event => {
      trusted(event);
      return { ...config, message, secure: await store.available() };
    });
    ipcMain.handle('database-setup-connect', async (event, values) => {
      trusted(event);
      if (busy) return { error: 'A connection is already in progress.' };
      if (!values || typeof values.password !== 'string' || !values.password || values.password.length > 4096
        || typeof values.remember !== 'boolean') return { error: 'Enter a valid password.' };
      busy = true;
      try {
        databaseEnvironment.HOURGLASS_DB_PASSWORD = values.password;
        await startPython();
        if (values.remember) {
          try {
            await store.save(config, values.password);
            // Remove an old plaintext password only after its replacement is saved.
            if (Object.hasOwn(legacy, 'password')) {
              delete legacy.password;
              fs.writeFileSync(legacyPath, JSON.stringify(legacy, null, 2) + '\n', { mode: 0o600 });
            }
          } catch {
            dialog.showErrorBox('Password storage needs attention',
              'Connected, but encrypted storage or removal of the old plaintext password failed. Check your system keyring and db-config.json.');
          }
        }
        completed = true;
        resolve();
        setImmediate(() => { if (!win.isDestroyed()) win.close(); });
        return { ok: true };
      } catch (error) {
        const auth = /No database password|rejected the configured|Access denied/i.test(error.message);
        return { error: auth ? 'MySQL did not accept that password. Please try again.'
          : 'Could not connect. Check that MySQL is running, the database exists, and Python dependencies are installed.' };
      } finally { busy = false; }
    });
    win.on('closed', () => {
      ipcMain.removeHandler('database-setup-details');
      ipcMain.removeHandler('database-setup-connect');
      if (!completed) { app.quit(); reject(new Error('Database connection canceled.')); }
    });
    win.loadFile(setupPath).catch(reject);
  });
}

app.whenReady().then(async () => {
  try {
    await connectDatabase();
  } catch (error) {
    if (quitting) return;
    dialog.showErrorBox('Unable to start Hour Glass',
      'The Python backend could not connect. Check that Python dependencies are installed, '
      + 'MySQL is running, and your database settings are correct.\n\n' + error.message);
    app.quit();
    return;
  }
  if (quitting || !python) return;
  startLeaderboardWorker();
  keyManager = createKeyManager({ safeStorage, dialog,
    configPath: path.join(app.getPath('userData'), 'signin-key.json'), db: databaseRequest });

  const win = createWindow();
  starting = false;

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
  if (!starting && process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => {
  if (leaderboardWorker) {
    leaderboardWorker.kill();
    leaderboardWorker = null;
  }
  if (python) {
    python.kill();
    python = null;
  }
});
