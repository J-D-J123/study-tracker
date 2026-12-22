// Goals, Friends and Profile screens. Load after login-modal.js.
(() => {
  const style = document.createElement('style');
  style.textContent = `
    #page-view { max-width: 720px; margin: 24px auto; padding: 0 20px; }
    .card { background: #fff; border: 2px solid #a3b18a; border-radius: 10px;
      padding: 18px 20px; margin-bottom: 16px; }
    .card h2 { margin: 0 0 12px; }
    .card form { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
    .card label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; }
    .card input, .card select { padding: 8px; border: 1px solid #a3b18a; border-radius: 6px; }
    .card input[type="color"] {
      appearance: none; box-sizing: border-box; width: 64px; padding: 0; border: 0;
      background: transparent; cursor: pointer; overflow: hidden;
    }
    .card form[data-course] input[type="color"],
    .card form[data-course] button { box-sizing: border-box; height: 36px; }
    .card input[type="color"]::-webkit-color-swatch-wrapper { padding: 0; }
    .card input[type="color"]::-webkit-color-swatch { border: 0; border-radius: 6px; }
    .card button { padding: 9px 16px; border: 0; border-radius: 6px;
      background: #588157; color: #fff; cursor: pointer; }
    .card progress { width: 100%; height: 14px; accent-color: #588157; }
    .card table { width: 100%; border-collapse: collapse; }
    .card td { padding: 8px 4px; border-bottom: 1px solid #dad7cd; }
    .card tr.me { font-weight: bold; background: #eef1e8; }`;
  document.head.appendChild(style);

  const view = document.createElement('section');
  view.id = 'page-view';
  view.style.display = 'none';
  elements.dashboard.after(view);

  const goalsLink = document.getElementById('goals-link');
  const friendsLink = document.getElementById('friends-link');
  const time = seconds => formatHoursMins(seconds / 60);
  const mine = () => ({ user_id: currentUser.UserID });
  const formData = form => Object.fromEntries(new FormData(form));

  async function show(render) {
    document.documentElement.classList.toggle('dashboard-home', !render);
    window.scrollTo(0, 0);
    const activeLink = new Map([
      [goalsPage, goalsLink],
      [friendsPage, friendsLink],
      [historyPage, historyLink],
      [coursesPage, coursesLink],
      [profilePage, elements.openLoginBtn],
      [null, document.querySelector('.logo-link')]
    ]).get(render);
    document.querySelectorAll('.navbar a').forEach(link => {
      if (link === activeLink) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    view.style.display = render ? 'block' : 'none';
    elements.dashboard.style.display = render ? 'none' : 'block';
    if (render) await render();
    else renderDashboard(false);
  }

  async function goalsPage() {
    const goals = await db('list_goals', mine());
    const today = new Date().toLocaleDateString('en-CA');   // YYYY-MM-DD

    const list = goals.map(g => {
      const done = g.Seconds / 60;
      return `
        <div class="card">
          <strong>${escapeHtml(g.Name ? `${g.Name} (${g.Course})` : g.Course)}</strong>
          <div>${time(g.Seconds)} of ${formatHoursMins(g.TargetMinutes)}
            ${done >= g.TargetMinutes ? ' ✓ Reached' : ''}</div>
          <progress max="${g.TargetMinutes}" value="${done}"></progress>
          <div>${g.StartDate} to ${g.EndDate || 'no end date'}</div>
          <button data-delete="${g.GoalID}">Delete</button>
        </div>`;
    }).join('');

    const form = courses.length ? `
      <form>
        <label>Goal name (optional) <input name="name" maxlength="50"></label>
        <label>Course <select name="category_id">
          ${courses.map(c => `<option value="${c.CategoryID}">${escapeHtml(c.Name)}</option>`).join('')}
        </select></label>
        <label>Target minutes <input name="minutes" type="number" min="1" required></label>
        <label>Start <input name="start" type="date" value="${today}" required></label>
        <label>End (optional) <input name="end" type="date"></label>
        <button>Add goal</button>
      </form>` : '<p>Add a course on the dashboard first.</p>';

    view.innerHTML = `<div class="card"><h2>Goals</h2>${form}</div>
      ${list || '<p>No goals yet.</p>'}`;

    view.querySelector('form')?.addEventListener('submit', async event => {
      event.preventDefault();
      await db('add_goal', { ...mine(), ...formData(event.target) });
      await goalsPage();
    });
    view.querySelectorAll('[data-delete]').forEach(button => {
      button.addEventListener('click', async () => {
        await db('delete_goal', { ...mine(), goal_id: button.dataset.delete });
        await goalsPage();
      });
    });
  }

  const leaderboardCall = (action, args = {}) => window.demoStore
    ? window.demoStore.db(action, args) : window.api.db(action, args);

  async function mountSharing(container, onSynced = () => {}) {
    container.innerHTML = `<label style="display:flex;flex-direction:row;align-items:center;gap:8px">
      <input type="checkbox" disabled> Share my study time</label>
      <p>Allow other Hour Glass users to see your display name and total study time.</p>
      <p role="status" aria-live="polite">Loading sharing settings…</p>
      <button type="button" disabled>Sync now</button>`;
    const toggle = container.querySelector('input');
    const status = container.querySelector('[role="status"]');
    const retry = container.querySelector('button');
    let busy = false, previousSync;
    function draw(state) {
      toggle.checked = !!state.Enabled;
      toggle.disabled = !state.Available || busy;
      retry.disabled = !state.Available || busy || (!state.Enabled && !state.Pending);
      status.textContent = !state.Available ? state.Message
        : state.LastError ? state.LastError
        : state.Pending ? (state.Enabled
          ? 'Sharing is on. Waiting for the sync worker to publish your study time.'
          : 'Sharing is off. Public profile removal is pending; the worker will retry until it succeeds.')
        : state.Enabled ? 'Your study time is synced.' : 'Sharing is off.';
      if (previousSync !== undefined && previousSync !== state.LastSyncedAt) onSynced();
      previousSync = state.LastSyncedAt;
    }
    async function refresh() {
      if (busy || !container.isConnected) return;
      try { draw(await leaderboardCall('get_leaderboard_status')); }
      catch (error) { status.textContent = error.message; }
    }
    async function save(action) {
      busy = true; toggle.disabled = true; retry.disabled = true;
      try { draw(await leaderboardCall(action)); onSynced(); }
      catch (error) {
        status.textContent = error.message;
        if (action !== 'sync_leaderboard') toggle.checked = !toggle.checked;
      } finally {
        busy = false; toggle.disabled = false; retry.disabled = false;
      }
    }
    toggle.onchange = () => save(toggle.checked ? 'enable_leaderboard' : 'disable_leaderboard');
    retry.onclick = () => save('sync_leaderboard');
    await refresh();
    const timer = setInterval(() => {
      if (!container.isConnected) { clearInterval(timer); return; }
      refresh();
    }, 5000);
  }

  async function friendsPage() {
    view.innerHTML = `<div class="card leaderboard-card">
      <h2 id="leaderboard-title">Leaderboard, this week</h2>
      <div id="leaderboard-results" aria-live="polite"></div>
    </div>`;
    const results = view.querySelector('#leaderboard-results');
    const period = 'weekly';
    let request = 0, lastSynced, checking = false;
    async function refresh(background = false) {
      const version = ++request;
      if (!background) results.innerHTML = '<p class="leaderboard-message" role="status">Loading rankings…</p>';
      try {
        const [rows, state] = await Promise.all([
          leaderboardCall('get_leaderboard', { period }),
          leaderboardCall('get_leaderboard_status')
        ]);
        if (version !== request || !results.isConnected) return;
        lastSynced = state.LastSyncedAt;
        results.innerHTML = rows.length ? `<table aria-labelledby="leaderboard-title">
          <thead class="leaderboard-sr-only"><tr><th scope="col">Rank</th><th scope="col">Name</th>
            <th scope="col">Study time</th><th scope="col">Change from last week</th></tr></thead>
          <tbody>${rows.map((row, i) => {
            const isMe = state.Enabled && row.PublicID === state.PublicID;
            const trend = studyTrend(row.CurrentWeekSeconds, row.PreviousWeekSeconds, 'last week');
            return `<tr class="${isMe ? 'me' : ''}">
              <td>${i + 1}</td>
              <td class="leaderboard-name">${escapeHtml(row.DisplayName)}</td>
              <td class="leaderboard-hours">${formatStopwatch(Math.floor(row.Seconds))}</td>
              <td><span class="study-trend ${trend.direction}" title="${escapeHtml(trend.description)}"><span aria-hidden="true">${trend.symbol}</span> ${trend.label}</span></td>
            </tr>`;
          }).join('')}</tbody></table>`
          : '<p class="leaderboard-message">No shared study time yet. Your next session could start the list.</p>';
      } catch (error) {
        if (version !== request || !results.isConnected) return;
        if (background) return; // Keep the last successful table during a transient failure.
        const message = /Unknown action/.test(error.message || '')
          ? 'Quit Hour Glass completely and reopen it to load this update.'
          : error.message || 'Could not load leaderboard.';
        results.innerHTML = `<p class="leaderboard-message" role="alert">${escapeHtml(message)}</p><button type="button">Retry</button>`;
        results.querySelector('button').onclick = () => refresh();
      }
    }
    await refresh();
    const timer = setInterval(async () => {
      if (!results.isConnected || view.style.display === 'none') { clearInterval(timer); return; }
      if (checking) return;
      checking = true;
      try {
        const state = await leaderboardCall('get_leaderboard_status');
        if (lastSynced !== state.LastSyncedAt) await refresh(true);
      } catch { /* Keep existing rankings while reconnecting. */ }
      finally { checking = false; }
    }, 5000);
  }

  function askBackupPassword(action) {
    const exporting = action === 'export';
    const modal = document.createElement('dialog');
    modal.className = 'card';
    modal.setAttribute('aria-labelledby', 'backup-password-title');
    modal.style.maxWidth = '440px';
    modal.innerHTML = `<h2 id="backup-password-title">${exporting ? 'Protect your backup' : 'Unlock your backup'}</h2>
      <p>${exporting ? 'Choose a separate backup password of at least 12 characters. You will need it to import this file. A forgotten password cannot be recovered.' : 'Enter the password you chose when exporting this backup.'}</p>
      <form style="display:block">
        <label>Backup password <input name="password" type="password" minlength="${exporting ? 12 : 1}" maxlength="1024" autocomplete="${exporting ? 'new-password' : 'off'}" required autofocus></label>
        ${exporting ? '<label style="margin-top:12px">Confirm password <input name="confirm" type="password" autocomplete="new-password" required></label>' : ''}
        <p role="status"></p>
        <button type="button" data-cancel>Cancel</button>
        <button type="submit">${exporting ? 'Choose save location' : 'Choose backup file'}</button>
      </form>`;
    document.body.append(modal);
    return new Promise(resolve => {
      let value = null;
      const form = modal.querySelector('form');
      form.addEventListener('submit', event => {
        event.preventDefault();
        const password = form.elements.namedItem('password').value;
        if (exporting && password !== form.elements.namedItem('confirm').value) {
          modal.querySelector('[role="status"]').textContent = 'The passwords do not match.';
          return;
        }
        value = password;
        modal.close();
      });
      modal.querySelector('[data-cancel]').onclick = () => modal.close();
      modal.addEventListener('close', () => {
        form.reset();
        modal.remove();
        resolve(value);
        value = null;
      }, { once: true });
      modal.showModal();
    });
  }

  async function profilePage() {
    const p = await db('get_profile', mine());
    view.innerHTML = `
      <div class="card">
        <h2>Your profile</h2>
        <p>${escapeHtml(p.Email)}<br>Born ${p.Birthdate} (age ${p.Age})</p>
        <p>${p.Sessions} sessions, ${time(p.Seconds)} studied in total</p>
      </div>
      <div class="card">
        <h2>Settings</h2>
        <form>
          <label>First name <input name="fname" maxlength="20" value="${escapeHtml(p.Fname)}" required></label>
          <label>Last name <input name="lname" maxlength="20" value="${escapeHtml(p.Lname)}" required></label>
          <label>Phone(s) <input name="phones" value="${escapeHtml(p.Phones)}"></label>
          <button>Save</button>
        </form>
        <div id="font-settings"></div>
      </div>
      <div class="card">
        <h2>Study data backup</h2>
        <p>Export your courses used in goals or sessions, goals, sessions, breaks, notes, and topic tags.
          Import a backup to add missing study data to this account. Matching records are skipped.</p>
        <p>Your login, database password, and sharing settings are not included. Files are encrypted with a backup password you choose. Keep that password to restore your data on this or another computer.</p>
        <button type="button" data-backup="export" ${window.demoStore ? 'disabled' : ''}>Export my study data</button>
        <button type="button" data-backup="import" ${window.demoStore ? 'disabled' : ''}>Import study data</button>
        <p id="backup-status" role="status" aria-live="polite">${window.demoStore ? 'Sign in to export or import saved study data.' : 'Stop any running timer before exporting or importing.'}</p>
      </div>
      <div class="card"><h2>Leaderboard sharing</h2><div id="profile-sharing"></div></div>
      <div class="card">
        <button id="back-btn">Back to dashboard</button>
        <button id="logout-btn">Log out</button>
      </div>`;

    view.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault();
      const changes = formData(event.target);
      await db('update_profile', { ...mine(), ...changes });
      currentUser.Fname = changes.fname.trim();
      elements.openLoginBtn.textContent = currentUser.Fname;
      await profilePage();
    });
    if (!window.demoStore) window.userFonts.mount(view.querySelector('#font-settings'));
    const backupButtons = [...view.querySelectorAll('[data-backup]')];
    const backupStatus = view.querySelector('#backup-status');
    backupButtons.forEach(button => button.addEventListener('click', async () => {
      if (window.demoStore) return;
      if (activeEntryId) { backupStatus.textContent = 'Stop your running timer first, then try again.'; return; }
      backupButtons.forEach(b => { b.disabled = true; });
      backupStatus.textContent = 'Opening backup…';
      try {
        let password = await askBackupPassword(button.dataset.backup);
        if (password === null) { backupStatus.textContent = 'Canceled. Your study data is unchanged.'; return; }
        let result;
        try { result = await window.api.studyBackup(button.dataset.backup, password); }
        finally { password = null; }
        if (result.canceled) { backupStatus.textContent = 'Canceled. Your study data is unchanged.'; return; }
        if (button.dataset.backup === 'import') {
          await loadData();
          await profilePage();
          view.querySelector('#backup-status').textContent = `Imported ${result.imported} sessions; skipped ${result.skipped} matching sessions.`;
        } else {
          backupStatus.textContent = `Exported ${result.exported} sessions. Your backup file is ready.`;
        }
      } catch (error) {
        backupStatus.textContent = error.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
      } finally { backupButtons.forEach(b => { b.disabled = false; }); }
    }));
    await mountSharing(view.querySelector('#profile-sharing'));
    view.querySelector('#back-btn').onclick = () => show(null);
    window.mountSignInKeys?.(view.querySelector('#back-btn').closest('.card'));
    view.querySelector('#logout-btn').onclick = async () => {
      if (activeEntryId) await stopSession();   // save a running timer
      if (window.demoStore) { location.href = 'index.html'; return; }
      await window.api.signInKey('logout');
      location.reload();
    };
  }

  const historyLink = document.createElement('a');
  historyLink.href = '#';
  historyLink.textContent = 'History';
  historyLink.style.display = 'none';
  friendsLink.after(historyLink);


const coursesLink = document.createElement('a');
coursesLink.href = '#';
coursesLink.textContent = 'Manage Courses';
coursesLink.style.display = 'none';
historyLink.after(coursesLink);

async function coursesPage() {
  const list = await db('list_courses');

  view.innerHTML = `
    <div class="card">
      <h2>Manage Courses</h2>
      <p>Rename courses, change their colors, or delete them.</p>
    </div>

    ${list.map(c => `
      <div class="card">
        <form data-course="${c.CategoryID}">
          <label>
            Course name
            <input name="name" maxlength="50"
              value="${escapeHtml(c.Name)}" required>
          </label>

          <label>
            Color
            <input
              name="color"
              type="color"
              value="${c.Color && c.Color.trim() ? c.Color.trim() : '#588157'}"
            >
          </label>

          <button type="submit">Save Changes</button>
          <button type="button" data-delete-course="${c.CategoryID}"
            style="background:#a44">Delete Course</button>
        </form>
      </div>
    `).join('')}

    ${list.length ? '' : '<p>No courses found.</p>'}
  `;

  view.querySelectorAll('[data-course]').forEach(form => {
    const colorInput = form.querySelector('input[name="color"]');

    form.addEventListener('submit', async event => {
      event.preventDefault();

      const data = formData(form);
      const categoryId = Number(form.dataset.course);

      try {
        await db('rename_course', {
          category_id: categoryId,
          name: data.name
        });

        await db('update_course_color', {
          category_id: categoryId,
          color: colorInput.value
        });

        await loadData();
        await coursesPage();
      } catch (error) {
        alert(error.message || 'Could not save course changes.');
      }
    });
  });

  view.querySelectorAll('[data-delete-course]').forEach(button => {
    button.addEventListener('click', async () => {
      const confirmed = confirm(
        'Delete this course permanently? Its study sessions and goals will also be deleted.'
      );

      if (!confirmed) return;

      await db('delete_course', {
        category_id: Number(button.dataset.deleteCourse)
      });

      await loadData();
      await coursesPage();
    });
  });

}


  async function historyPage() {
    const rows = await db('history', mine());
    const month = new Date();
    month.setDate(1);
    let selected, page = 0;

    const key = d => d.toLocaleDateString('en-CA');
    const on = day => rows.filter(r => r.StartTime.startsWith(day));
    const total = list => list.reduce((sum, r) => sum + r.Seconds, 0);

    function draw() {
      const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
      const days = Array.from({ length: count }, (_, i) =>
        key(new Date(month.getFullYear(), month.getMonth(), i + 1)));
      const max = Math.max(1, ...days.map(d => total(on(d))));
      if (!days.includes(selected)) {
        selected = [...days].reverse().find(d => on(d).length) || days[0];
        page = 0;
      }
      const sessions = on(selected);
      const pages = Math.max(1, Math.ceil(sessions.length / 3));

      view.innerHTML = `
        <div class="cal-wrap">
          <div class="card">
            <div class="cal-top">
              <button data-month="-1">‹</button>
              <strong>${month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</strong>
              <button data-month="1">›</button>
            </div>
            <div class="cal">
              ${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<small>${d}</small>`).join('')}
              ${'<span></span>'.repeat((month.getDay() + 6) % 7)}
              ${days.map((d, i) => {
                const secs = total(on(d));
                const shade = secs ? 0.25 + 0.75 * (secs / max) : 0;
                return `<button class="cal-day ${d === selected ? 'on' : ''}" data-day="${d}"
                  title="${time(secs)}" style="background: ${secs ? `rgba(88,129,87,${shade})` : '#f4f3ee'};
                  color: ${shade > 0.6 ? '#fff' : '#344e41'}">${i + 1}</button>`;
              }).join('')}
            </div>
          </div>
          <div class="card cal-history">
            <strong>${new Date(selected + 'T12:00').toLocaleDateString('en-US',
              { weekday: 'long', month: 'short', day: 'numeric' })}</strong>
            <div class="cal-total">${time(total(sessions))}</div>
            <div class="cal-session-list">
            ${sessions.slice(page * 3, page * 3 + 3).map(r => `
              <div class="cal-session">
                <div class="cal-head"><input class="cal-name" data-name="${r.EntryID}" maxlength="60" value="${escapeHtml(r.Task)}"><button class="cal-del" data-del="${r.EntryID}">Delete</button></div>
                <small>${escapeHtml([r.Course, r.Goal, time(r.Seconds)].filter(Boolean).join(' · '))}</small>
                <input data-entry="${r.EntryID}" maxlength="255" placeholder="Add a note"
                  value="${escapeHtml(r.Notes || '')}">
                <details class="cal-time-edit">
                  <summary>Edit end time</summary>
                  <form data-session-end="${r.EntryID}">
                    <div class="cal-time-start"><span>Started</span><time>${escapeHtml(new Date(r.StartTime.replace(' ', 'T')).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</time></div>
                    <label>End date and time
                      <input name="end_time" type="datetime-local" step="1" required
                        min="${escapeHtml(r.StartTime.replace(' ', 'T'))}"
                        value="${escapeHtml(r.EndTime.replace(' ', 'T'))}">
                    </label>
                    <div class="cal-time-actions">
                      <button type="button" class="cal-time-cancel">Cancel</button>
                      <button type="submit">Save time</button>
                    </div>
                    <span class="cal-time-error" role="alert"></span>
                  </form>
                </details>
              </div>`).join('') || '<p>Nothing studied.</p>'}
            </div>
            ${pages > 1 ? `<div class="cal-top cal-pagination">
              <button data-page="-1">‹</button><small>${page + 1} / ${pages}</small>
              <button data-page="1">›</button></div>` : ''}
          </div>
        </div>`;

      view.querySelectorAll('[data-session-end]').forEach(form => {
        const cancel = form.querySelector('.cal-time-cancel');
        cancel.addEventListener('click', () => {
          form.reset();
          form.querySelector('[role="alert"]').textContent = '';
          const details = form.closest('details');
          details.open = false;
          details.querySelector('summary').focus();
        });
        form.addEventListener('submit', async event => {
          event.preventDefault();
          const button = form.querySelector('button[type="submit"]');
          const errorText = form.querySelector('[role="alert"]');
          button.disabled = true;
          cancel.disabled = true;
          button.textContent = 'Saving…';
          errorText.textContent = '';
          try {
            await db('update_session_end', {
              ...mine(), entry_id: Number(form.dataset.sessionEnd),
              end_time: formData(form).end_time
            });
            const updated = await db('history', mine());
            rows.splice(0, rows.length, ...updated);
            await loadData();
            draw();
          } catch (error) {
            errorText.textContent = error.message || 'Could not save the end time.';
          } finally {
            button.disabled = false;
            cancel.disabled = false;
            button.textContent = 'Save time';
          }
        });
      });
      view.querySelectorAll('[data-name]').forEach(input => {
        input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
        input.onchange = async () => {
          const task = input.value.trim();
          const row = rows.find(r => String(r.EntryID) === input.dataset.name);
          if (!task) { input.value = row.Task; return; }
          await db('rename_session', { ...mine(), entry_id: row.EntryID, task });
          row.Task = task;
          await loadData();
        };
      });
      view.querySelectorAll('[data-del]').forEach(button => button.onclick = async () => {
        if (button.textContent !== 'Sure?') { button.textContent = 'Sure?'; return; }
        const i = rows.findIndex(r => String(r.EntryID) === button.dataset.del);
        await db('delete_session', { ...mine(), entry_id: rows[i].EntryID });
        rows.splice(i, 1);
        page = 0;
        await loadData();
        draw();
      });
      view.querySelectorAll('[data-month]').forEach(b => b.onclick = () => {
        month.setMonth(month.getMonth() + Number(b.dataset.month));
        draw();
      });
      view.querySelectorAll('[data-day]').forEach(b => b.onclick = () => {
        selected = b.dataset.day;
        page = 0;
        draw();
      });
      view.querySelectorAll('[data-page]').forEach(b => b.onclick = () => {
        page = (page + Number(b.dataset.page) + pages) % pages;
        draw();
      });
      view.querySelectorAll('[data-entry]').forEach(input => {
        input.onkeydown = e => { if (e.key === 'Enter') input.blur(); };
        input.oninput = () => {
          rows.find(r => String(r.EntryID) === input.dataset.entry).Notes = input.value;
        };
        input.onchange = () => db('save_note',
          { ...mine(), entry_id: input.dataset.entry, note: input.value });
      });
    }
    draw();
  }

  // swap the navbar once someone logs in
  const originalShow = window.showStudyDashboard;
  window.showStudyDashboard = async (user, demo = false) => {
    await originalShow(user, demo);
    goalsLink.textContent = 'Goals';
    friendsLink.textContent = 'Leaderboard';
    historyLink.style.display = '';
    coursesLink.style.display = '';
    await show(null);
  };

  // while logged in, these open screens without leaving the page
  function takeOver(link, render) {
    link.addEventListener('click', event => {
      if (!currentUser || (link === elements.openLoginBtn && window.demoStore)) return;
      event.preventDefault();
      event.stopImmediatePropagation();         // don't reopen the login popup
      show(render);
    }, true);
  }
  takeOver(goalsLink, goalsPage);
  takeOver(friendsLink, friendsPage);
  takeOver(historyLink, historyPage);
  takeOver(coursesLink, coursesPage);
  takeOver(elements.openLoginBtn, profilePage);
  takeOver(document.querySelector('.logo-link'), null);
})();

// goal picker: a session counts only toward the goal chosen here
(() => {
  const picker = document.createElement('select');
  picker.id = 'goal-select';
  picker.className = 'tracker-course-select';
  picker.setAttribute('aria-label', 'Goal for this session');
  elements.subjectSelect.after(picker);

  async function fill() {
    if (!currentUser) return;

    const goals = await db('list_goals', {
      user_id: currentUser.UserID
    });

    const today = new Date().toLocaleDateString('en-CA');
    const previous = picker.value;

    picker.innerHTML = '';
    picker.add(new Option('No goal', ''));

    goals
      .filter(g =>
        g.Course === elements.subjectSelect.value &&
        g.StartDate <= today &&
        (!g.EndDate || g.EndDate >= today)
      )
      .forEach(g => {
        picker.add(new Option(
          g.Name || `${g.TargetMinutes} min goal`,
          g.GoalID
        ));
      });

    if ([...picker.options].some(o => o.value === previous)) {
      picker.value = previous;
    }
  }

  // Refresh when the selected course changes.
  const originalBorder = window.updateCourseBorder;

  window.updateCourseBorder = colors => {
    originalBorder(colors);
    fill();
  };

  // Refresh whenever the dashboard is displayed.
  const originalShow = window.showStudyDashboard;

  window.showStudyDashboard = async (user, demo = false) => {
    await originalShow(user, demo);
    await fill();
  };

  // Save the selected goal before stopping the session.
  const originalStop = window.stopSession;

  window.stopSession = async () => {
    if (picker.value && activeEntryId) {
      await db('set_goal', {
        user_id: currentUser.UserID,
        entry_id: activeEntryId,
        goal_id: picker.value
      });
    }

    await originalStop();
  };
})();
