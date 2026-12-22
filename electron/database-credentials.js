const fs = require('fs/promises');
const path = require('path');
const { randomBytes, createHash } = require('crypto');

function createCredentialStore({ safeStorage, directory, platform = process.platform }) {
  async function available() {
    const enabled = safeStorage.isAsyncEncryptionAvailable
      ? await safeStorage.isAsyncEncryptionAvailable() : safeStorage.isEncryptionAvailable();
    return enabled && (platform !== 'linux' ||
      ['gnome_libsecret', 'kwallet', 'kwallet5', 'kwallet6'].includes(safeStorage.getSelectedStorageBackend()));
  }
  const filename = settings => path.join(directory,
    createHash('sha256').update(JSON.stringify([settings.host, settings.user, settings.database])).digest('hex') + '.enc');
  return {
    available,
    async load(settings) {
      let bytes;
      try { bytes = await fs.readFile(filename(settings)); }
      catch (error) { if (error.code === 'ENOENT') return null; throw error; }
      if (!await available()) throw new Error('Unlock your system keyring to use your saved database password.');
      return safeStorage.decryptStringAsync
        ? (await safeStorage.decryptStringAsync(bytes)).result : safeStorage.decryptString(bytes);
    },
    async save(settings, password) {
      if (!await available()) throw new Error('Secure storage is unavailable. Unlock your system keyring, or connect without remembering the password.');
      const bytes = safeStorage.encryptStringAsync
        ? await safeStorage.encryptStringAsync(password) : safeStorage.encryptString(password);
      await fs.mkdir(directory, { recursive: true, mode: 0o700 });
      const target = filename(settings);
      const temporary = target + '.' + randomBytes(8).toString('hex') + '.tmp';
      try {
        await fs.writeFile(temporary, bytes, { flag: 'wx', mode: 0o600 });
        await fs.rename(temporary, target);
      } finally { await fs.unlink(temporary).catch(() => {}); }
    }
  };
}
module.exports = { createCredentialStore };
