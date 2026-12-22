const { randomBytes, scrypt, createCipheriv, createDecipheriv } = require('crypto');
const { promisify } = require('util');
const derive = promisify(scrypt);
// v1: magic/version (5), random salt (16), random nonce (12), GCM tag (16), ciphertext.
// Fixed KDF parameters keep untrusted files from requesting excessive work.
const MAGIC = Buffer.from([0x48, 0x47, 0x42, 0x4b, 1]);
const HEADER_SIZE = 49;
const MAX_PLAINTEXT = 25 * 1024 * 1024;
const MAX_FILE = MAX_PLAINTEXT + HEADER_SIZE;
const KDF = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function validatePassword(password, creating = false) {
  if (typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 1024) {
    throw new Error('Enter a backup password of at most 1,024 UTF-8 bytes.');
  }
  if (creating && password.length < 12) throw new Error('Choose a backup password with at least 12 characters.');
}

async function encryptBackup(data, password) {
  validatePassword(password, true);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
  if (plaintext.length > MAX_PLAINTEXT) throw new Error('This backup exceeds the 25 MB size limit.');
  const salt = randomBytes(16), nonce = randomBytes(12);
  const header = Buffer.concat([MAGIC, salt, nonce]);
  const key = await derive(password, salt, 32, KDF);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, nonce, { authTagLength: 16 });
    cipher.setAAD(header);
    const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([header, cipher.getAuthTag(), ciphertext]);
  } finally { key.fill(0); plaintext.fill(0); }
}

async function decryptBackup(bytes, password) {
  validatePassword(password);
  if (!Buffer.isBuffer(bytes) || bytes.length <= HEADER_SIZE || bytes.length > MAX_FILE
      || !bytes.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error('Choose an encrypted Hour Glass backup (.hgbackup). Plain JSON and SQL files are not supported.');
  }
  const key = await derive(password, bytes.subarray(5, 21), 32, KDF);
  let plaintext, chunk;
  try {
    const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(21, 33), { authTagLength: 16 });
    decipher.setAAD(bytes.subarray(0, 33));
    decipher.setAuthTag(bytes.subarray(33, HEADER_SIZE));
    // Do not parse or return anything before authentication succeeds.
    chunk = decipher.update(bytes.subarray(HEADER_SIZE));
    plaintext = Buffer.concat([chunk, decipher.final()]);
    return JSON.parse(plaintext.toString('utf8'));
  } catch {
    throw new Error('Could not unlock this backup. The password is incorrect or the file is damaged.');
  } finally { key.fill(0); chunk?.fill(0); plaintext?.fill(0); }
}
module.exports = { encryptBackup, decryptBackup, validatePassword, MAX_FILE };
