(() => {
  const fallback = 'Arial, Helvetica, sans-serif';
  let version = 0;
  let restoreVersion = 0;
  let nextFont = 0;
  const families = new Map();

  function loadFamily(font) {
    if (!font.url) return Promise.resolve(font.family);
    if (!families.has(font.url)) {
      const family = `HourGlassPreview${++nextFont}`;
      const loading = new FontFace(family, `url(${JSON.stringify(font.url)})`).load()
        .then(face => {
          document.fonts.add(face);
          return `"${family}", ${fallback}`;
        }).catch(error => {
          families.delete(font.url);
          throw error;
        });
      families.set(font.url, loading);
    }
    return families.get(font.url);
  }

  async function apply(font) {
    const request = ++version;
    const family = await loadFamily(font);
    if (request !== version) return;
    document.documentElement.style.setProperty('--app-font', family);
    document.documentElement.style.setProperty('--timer-font', font.id === 'default' ? 'monospace' : family);
  }

  window.userFonts = {
    async restore(demo = false) {
      const request = ++restoreVersion;
      // Reset immediately so switching accounts never inherits the previous font.
      await apply({ id: 'default', family: fallback });
      if (demo) return;
      try {
        const result = await window.api.fontSettings('get');
        if (request !== restoreVersion) return;
        await apply(result.fonts.find(font => font.id === result.selected));
      } catch { /* A missing or invalid local font uses the default. */ }
    },
    async mount(container) {
      container.innerHTML = `<h3>Font</h3>
        <p>Browse samples, choose a font to preview, then save it to use throughout the app.</p>
        <fieldset disabled>
          <label>Find a font <input type="search" placeholder="Search font names" aria-label="Find a font"></label>
          <div class="font-gallery" aria-label="Available fonts"></div>
          <div class="font-pagination">
            <button type="button" data-previous aria-label="Previous font samples">Previous</button>
            <span data-page></span>
            <button type="button" data-next aria-label="Next font samples">Next</button>
          </div>
          <section class="font-preview-panel" aria-label="Selected font preview">
            <strong data-selected></strong>
            <p class="font-preview-large" data-preview>The quick brown fox jumps over the lazy dog.</p>
            <p class="font-preview-small" data-preview>Dashboard · Courses · History · 0123456789 · 00:15:30</p>
          </section>
          <button type="button" data-save disabled>Save font</button>
        </fieldset>
        <p role="status" aria-live="polite">Loading fonts…</p>`;
      const fieldset = container.querySelector('fieldset');
      const search = container.querySelector('input');
      const gallery = container.querySelector('.font-gallery');
      const previous = container.querySelector('[data-previous]');
      const next = container.querySelector('[data-next]');
      const save = container.querySelector('[data-save]');
      const status = container.querySelector('[role="status"]');
      const previewName = container.querySelector('[data-selected]');
      const samples = container.querySelectorAll('[data-preview]');
      const pageSize = 6;
      let page = 0, previewVersion = 0;
      try {
        const result = await window.api.fontSettings('get');
        if (!container.isConnected) return;
        let selected = result.selected;
        const markSelection = () => gallery.querySelectorAll('[data-font-id]').forEach(button => {
          button.setAttribute('aria-pressed', String(button.dataset.fontId === selected));
        });
        async function selectFont(font) {
          const request = ++previewVersion;
          selected = font.id;
          save.disabled = true;
          markSelection();
          previewName.textContent = font.label;
          samples.forEach(sample => { sample.style.visibility = 'hidden'; });
          status.textContent = 'Loading preview…';
          try {
            const family = await loadFamily(font);
            if (request !== previewVersion || !container.isConnected) return;
            samples.forEach(sample => {
              sample.style.fontFamily = family;
              sample.style.visibility = '';
            });
            save.disabled = false;
            status.textContent = font.id === result.selected ? 'This is your saved font.'
              : 'Preview only. Click Save font to apply this choice.';
          } catch {
            if (request !== previewVersion || !container.isConnected) return;
            status.textContent = 'This font could not be loaded. Choose another sample.';
          }
        }
        function renderGallery() {
          const matching = result.fonts.filter(font => font.label.toLowerCase().includes(search.value.toLowerCase().trim()));
          const totalPages = Math.max(1, Math.ceil(matching.length / pageSize));
          page = Math.min(page, totalPages - 1);
          gallery.replaceChildren();
          previous.disabled = page === 0;
          next.disabled = page >= totalPages - 1;
          container.querySelector('[data-page]').textContent = matching.length
            ? `${page * pageSize + 1}–${Math.min((page + 1) * pageSize, matching.length)} of ${matching.length}`
            : 'No matching fonts';
          for (const font of matching.slice(page * pageSize, (page + 1) * pageSize)) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'font-option';
            button.dataset.fontId = font.id;
            button.setAttribute('aria-label', `Preview ${font.label}`);
            button.disabled = true;
            const label = document.createElement('span');
            label.className = 'font-option-name';
            label.textContent = font.label;
            const sample = document.createElement('span');
            sample.className = 'font-option-sample';
            sample.textContent = 'Loading sample…';
            button.append(label, sample);
            gallery.append(button);
            button.onclick = () => selectFont(font);
            loadFamily(font).then(family => {
              if (!button.isConnected) return;
              sample.style.fontFamily = family;
              sample.textContent = 'Hour Glass · Aa Bb 0123';
              button.disabled = false;
            }).catch(() => {
              if (button.isConnected) sample.textContent = 'Font unavailable';
            });
          }
          markSelection();
        }
        search.oninput = () => { page = 0; renderGallery(); };
        previous.onclick = () => { page--; renderGallery(); };
        next.onclick = () => { page++; renderGallery(); };
        save.onclick = async () => {
          fieldset.disabled = true;
          status.textContent = 'Saving font…';
          const font = result.fonts.find(item => item.id === selected);
          try {
            await apply(font);
            await window.api.fontSettings('save', font.id);
            result.selected = font.id;
            status.textContent = 'Font saved.';
          } catch {
            await window.userFonts.restore();
            status.textContent = 'Could not save this font. Your saved app font has been restored.';
          } finally { fieldset.disabled = false; }
        };
        fieldset.disabled = false;
        renderGallery();
        await selectFont(result.fonts.find(font => font.id === selected));
        if (result.missing) status.textContent = 'Your saved font is missing. Browse the samples and save a replacement.';
      } catch {
        status.textContent = 'Font settings are unavailable. Sign in and reopen Profile to try again.';
      }
    }
  };
})();
