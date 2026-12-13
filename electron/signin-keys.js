const fs = require('fs/promises');
const path = require('path');
const { randomBytes, createHash } = require('crypto');

// Keys are registered and revoked on this device. No database schema or writes
// are needed: a validated key uses the application's existing email login.
function createKeyManager({ safeStorage, dialog, configPath, db, platform = process.platform }) {
  const digest = token => createHash('sha256').update(token).digest('hex');
  async function config() {
    try { return JSON.parse(await fs.readFile(configPath, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT' || error instanceof SyntaxError) return {}; throw error; }
  }
  async function remember(value) {
    await fs.mkdir(path.dirname(configPath), { recursive: true });
    const temp = `${configPath}.${randomBytes(8).toString('hex')}.tmp`;
    try {
      await fs.writeFile(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
      await fs.rename(temp, configPath);
    } finally { await fs.unlink(temp).catch(() => {}); }
  }
  async function encryptionAvailable() {
    const available = safeStorage.isAsyncEncryptionAvailable
      ? await safeStorage.isAsyncEncryptionAvailable() : safeStorage.isEncryptionAvailable();
    // Fail closed on Linux's hardcoded-password fallback.
    if (!available || (platform === 'linux'
      && !['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(safeStorage.getSelectedStorageBackend()))) {
      throw new Error('Secure key storage is unavailable. Unlock your system keyring and try again. Normal sign-in is still available.');
    }
  }
  async function encrypt(text) {
    await encryptionAvailable();
    return safeStorage.encryptStringAsync ? safeStorage.encryptStringAsync(text) : safeStorage.encryptString(text);
  }
  async function readKey(filePath) {
    await encryptionAvailable();
    let handle;
    try {
      handle = await fs.open(filePath, 'r');
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size < 1 || stat.size > 16384) throw new Error('Invalid key file.');
      const data = await handle.readFile();
      const plaintext = safeStorage.decryptStringAsync
        ? (await safeStorage.decryptStringAsync(data)).result : safeStorage.decryptString(data);
      const key = JSON.parse(plaintext);
      if (key.version !== 1 || !/^[0-9a-f]{64}$/.test(key.token)
        || typeof key.email !== 'string' || !key.email || key.email.length > 50) throw new Error('Invalid key file.');
      return key;
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ENODEV') {
        throw new Error('Your sign-in key is not available. Connect your drive and choose the key, or sign in normally.');
      }
      throw new Error('This key cannot be opened. Use the original computer and system account, or sign in normally.');
    } finally { if (handle) await handle.close(); }
  }
  async function authenticate(filePath, saved) {
    const key = await readKey(filePath);
    const registration = saved.keys?.[digest(key.token)];
    if (!registration || !Number.isFinite(registration.expiresAt) || registration.expiresAt <= Date.now()) {
      throw new Error('This key has expired or been revoked on this device. Sign in normally to save a new key.');
    }
    const user = await db('login', { email: key.email });
    if (user.UserID !== registration.userId) throw new Error('This key no longer matches an account.');
    return user;
  }
  return {
    async create(user) {
      if (!user?.UserID || typeof user.Email !== 'string') throw new Error('Please sign in first.');
      await encryptionAvailable();
      const result = await dialog.showSaveDialog({ title: 'Save your sign-in key', defaultPath: 'hourglass-signin.hgkey',
        filters: [{ name: 'Hour Glass sign-in key', extensions: ['hgkey'] }] });
      if (result.canceled || !result.filePath) return { canceled: true };
      const token = randomBytes(32).toString('hex');
      const encrypted = await encrypt(JSON.stringify({ version: 1, token, email: user.Email }));
      const saved = await config();
      // Discard expired registrations without touching existing key files.
      const keys = Object.fromEntries(Object.entries(saved.keys || {}).filter(([, key]) => key.expiresAt > Date.now()));
      keys[digest(token)] = { userId: user.UserID, expiresAt: Date.now() + 90 * 86400000 };
      let written = false;
      try {
        await fs.writeFile(result.filePath, encrypted, { mode: 0o600, flag: 'wx' });
        written = true;
        await remember({ keys, path: result.filePath, enabled: true });
      } catch (error) {
        if (written) await fs.unlink(result.filePath).catch(() => {});
        if (error.code === 'EEXIST') throw new Error('A file already exists there. Choose a new filename for your key.');
        throw new Error('Could not save the key. Check that your drive is connected and writable.');
      }
      return { saved: true };
    },
    async restore() {
      const saved = await config();
      if (!saved.enabled || typeof saved.path !== 'string') return { user: null };
      try { return { user: await authenticate(saved.path, saved) }; }
      catch (error) { return { user: null, message: error.message }; }
    },
    async choose() {
      const result = await dialog.showOpenDialog({ title: 'Choose your sign-in key', properties: ['openFile'],
        filters: [{ name: 'Hour Glass sign-in key', extensions: ['hgkey'] }] });
      if (result.canceled || !result.filePaths.length) return { canceled: true };
      const filePath = result.filePaths[0], saved = await config();
      const user = await authenticate(filePath, saved);
      await remember({ ...saved, path: filePath, enabled: true });
      return { user };
    },
    async logout() { await remember({ ...await config(), enabled: false }); },
    async revoke(user) {
      const saved = await config();
      const keys = Object.fromEntries(Object.entries(saved.keys || {}).filter(([, key]) => key.userId !== user.UserID));
      await remember({ keys, enabled: false });
      return { revoked: true };
    }
  };
}
module.exports = { createKeyManager };
