const fs = require('fs/promises');
const path = require('path');
const { randomBytes } = require('crypto');
const { encryptBackup, decryptBackup, validatePassword, MAX_FILE } = require('./backup-encryption');

function createStudyBackups({ dialog, db, getUser }) {
  let busy = false;
  return async function backup(action, password) {
    if (!['export', 'import'].includes(action)) throw new Error('Unknown backup action.');
    const user = getUser();
    if (!user) throw new Error('Sign in to back up your study data.');
    validatePassword(password, action === 'export');
    if (busy) throw new Error('Another backup operation is already open.');
    busy = true;
    const sameUser = () => {
      if (getUser()?.UserID !== user.UserID) throw new Error('Your account changed. Please open Profile and try again.');
    };
    try {
      if (action === 'export') {
        const chosen = await dialog.showSaveDialog({ title: 'Export your study data',
          defaultPath: `hourglass-study-${new Date().toISOString().slice(0, 10)}.hgbackup`,
          filters: [{ name: 'Encrypted Hour Glass backup', extensions: ['hgbackup'] }] });
        if (chosen.canceled) return { canceled: true };
        sameUser();
        const data = await db('export_study_backup', { user_id: user.UserID });
        const content = await encryptBackup(data, password);
        sameUser();
        const temporary = path.join(path.dirname(chosen.filePath), `.hourglass-${randomBytes(8).toString('hex')}.tmp`);
        try {
          await fs.writeFile(temporary, content, { mode: 0o600, flag: 'wx' });
          await fs.rename(temporary, chosen.filePath);
        } finally { await fs.unlink(temporary).catch(() => {}); }
        return { exported: data.sessions.length };
      }
      const chosen = await dialog.showOpenDialog({ title: 'Import your study data', properties: ['openFile'],
        filters: [{ name: 'Encrypted Hour Glass backup', extensions: ['hgbackup'] }] });
      if (chosen.canceled || !chosen.filePaths.length) return { canceled: true };
      sameUser();
      let data;
      const handle = await fs.open(chosen.filePaths[0], 'r');
      try {
        const stat = await handle.stat();
        if (!stat.isFile() || stat.size > MAX_FILE) throw new Error('Choose a study backup smaller than 25 MB.');
        const buffer = Buffer.alloc(MAX_FILE + 1);
        let length = 0;
        while (length < buffer.length) {
          const { bytesRead } = await handle.read(buffer, length, buffer.length - length, null);
          if (!bytesRead) break;
          length += bytesRead;
        }
        if (length > MAX_FILE) throw new Error('Choose a study backup smaller than 25 MB.');
        data = await decryptBackup(buffer.subarray(0, length), password);
      } finally { await handle.close(); }
      sameUser();
      const preview = await db('preview_study_backup', { user_id: user.UserID, backup: data });
      const confirm = await dialog.showMessageBox({ type: 'question', title: 'Import study data?',
        message: `Add study data to ${user.Email}?`,
        detail: `${preview.new_sessions} new sessions; ${preview.skipped_sessions} matching sessions skipped.\n`
          + `${preview.courses} courses and ${preview.goals} goals will be checked and added if missing.\n\n`
          + 'Existing study data and profile settings will be kept. This file stays on your computer.',
        buttons: ['Cancel', 'Import'], defaultId: 0, cancelId: 0, noLink: true });
      if (confirm.response !== 1) return { canceled: true };
      sameUser();
      return await db('import_study_backup', { user_id: user.UserID, backup: data });
    } finally { busy = false; }
  };
}
module.exports = { createStudyBackups };
