(() => {
  const dialog = document.createElement('dialog');
  dialog.className = 'session-details-dialog';
  dialog.setAttribute('aria-labelledby', 'session-details-title');
  dialog.innerHTML = '<button type="button" class="session-details-close" aria-label="Close activity details">×</button><h2 id="session-details-title">Activity details</h2><div class="session-details-content" aria-live="polite"></div>';
  document.body.append(dialog);
  const content = dialog.querySelector('.session-details-content');
  dialog.querySelector('button').onclick = () => dialog.close();
  dialog.addEventListener('click', event => {
    const bounds = dialog.getBoundingClientRect();
    if (event.target === dialog && (event.clientX < bounds.left || event.clientX > bounds.right
      || event.clientY < bounds.top || event.clientY > bounds.bottom)) dialog.close();
  });
  let request = 0;
  dialog.addEventListener('close', () => { request++; });
  const date = value => escapeHtml(new Date(value.replace(' ', 'T')).toLocaleString());
  document.getElementById('recent-sessions-list').addEventListener('click', async event => {
    const button = event.target.closest('[data-entry-id]');
    if (!button) return;
    const currentRequest = ++request;
    content.textContent = 'Loading activity…';
    dialog.showModal();
    try {
      const session = await db('session_details', { user_id: currentUser.UserID, entry_id: Number(button.dataset.entryId) });
      if (currentRequest !== request || !dialog.open) return;
      content.innerHTML = `
        <h3>${escapeHtml(session.Task)}</h3><p>${escapeHtml(session.Course)}</p>
        <dl class="session-details-summary">
          <dt>Started</dt><dd>${date(session.StartTime)}</dd>
          <dt>Finished</dt><dd>${date(session.EndTime)}</dd>
          <dt>Total elapsed</dt><dd>${formatStopwatch(session.ElapsedSeconds)}</dd>
          <dt>Study time</dt><dd>${formatStopwatch(session.Seconds)}</dd>
          <dt>Time paused</dt><dd>${formatStopwatch(session.BreakSeconds)}</dd>
          <dt>Breaks taken</dt><dd>${session.Breaks.length}</dd>
        </dl>
        <h3>Breaks</h3>
        ${session.Breaks.length ? `<ol class="session-break-list">${session.Breaks.map(b => `
          <li><strong>${formatStopwatch(b.Seconds)}</strong><br>
          ${date(b.StartTime)} – ${date(b.EndTime || session.EndTime)}</li>`).join('')}</ol>`
          : '<p>No breaks were recorded for this session.</p>'}`;
    } catch {
      if (currentRequest === request) content.textContent = 'Could not load this activity. Close this window and try again.';
    }
  });
})();
