const fs = require('fs/promises');
const path = require('path');
const { pathToFileURL } = require('url');
const { createHash, randomBytes } = require('crypto');

const DEFAULT = 'default';
const BUILTINS = [
  { id: DEFAULT, label: 'Default (Arial)', family: 'Arial, Helvetica, sans-serif' },
  { id: 'system', label: 'System sans-serif', family: 'system-ui, sans-serif' },
  { id: 'serif', label: 'Serif', family: 'Georgia, "Times New Roman", serif' },
  { id: 'monospace', label: 'Monospace', family: 'ui-monospace, monospace' }
];

function createFontPreferences({ fontsDirectory, preferencesDirectory, getIdentity }) {
  async function catalog() {
    let files;
    try { files = await fs.readdir(fontsDirectory, { withFileTypes: true }); }
    catch (error) { if (error.code === 'ENOENT') return [...BUILTINS]; throw error; }
    return [...BUILTINS, ...files.filter(file => file.isFile() && /\.(ttf|otf|woff2?)$/i.test(file.name))
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(file => ({ id: `file:${file.name}`, label: file.name,
        url: pathToFileURL(path.join(fontsDirectory, file.name)).href }))];
  }
  function preferencePath() {
    const identity = getIdentity();
    if (!identity) throw new Error('Sign in to save your font preference.');
    const key = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
    return path.join(preferencesDirectory, `${key}.json`);
  }
  return async (action, fontId) => {
    const file = preferencePath();
    const fonts = await catalog();
    if (action === 'get') {
      let selected = DEFAULT;
      try {
        const saved = JSON.parse(await fs.readFile(file, 'utf8'));
        if (saved && typeof saved.font === 'string') selected = saved.font;
      } catch (error) {
        if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
      }
      const missing = !fonts.some(font => font.id === selected);
      return { fonts, selected: missing ? DEFAULT : selected, missing };
    }
    if (action !== 'save') throw new Error('Unknown font settings action.');
    if (typeof fontId !== 'string' || !fonts.some(font => font.id === fontId)) {
      throw new Error('That font is no longer available. Reopen Profile and choose another font.');
    }
    await fs.mkdir(preferencesDirectory, { recursive: true });
    const temporary = `${file}.${randomBytes(8).toString('hex')}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify({ font: fontId }) + '\n', { flag: 'wx', mode: 0o600 });
      await fs.rename(temporary, file);
    } finally { await fs.unlink(temporary).catch(() => {}); }
    return { selected: fontId };
  };
}
module.exports = { createFontPreferences };
