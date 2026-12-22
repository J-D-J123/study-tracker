// ==========================================
// DOM ELEMENTS
// ==========================================

const byId = id => document.getElementById(id);

const elements = {
  loginPopup: byId('login-popup'),
  openLoginBtn: byId('open-login-btn'),
  closeLoginBtn: byId('close-login-btn'),
  showSignupLink: byId('show-signup-link'),
  signupForm: byId('popup-signup-form'),
  loginForm: byId('popup-login-form'),
  dashboard: byId('tracker-dashboard'),
  subjectSelect: byId('study-subject'),
  addCourseBtn: byId('add-course-btn'),
  timerDisplay: byId('timer-display'),
  startStopBtn: byId('start-stop-btn'),
  taskInput: byId('task-desc-input')
};

const COURSE_PALETTE = ['#2d6a4f', '#b56576', '#d4a373', '#457b9d', '#8a5a44', '#6d597a'];
const DAYS_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

// ==========================================
// APPLICATION STATE
// ==========================================

let currentUser = null;     // row from USERS
let courses = [];           // rows from CATEGORY
let currentSessions = [];   // last 7 days from ENTRY
let activeEntryId = null;   // the session being timed
let stopwatchInterval = null;
let bankedMs = 0;           // time counted before the last pause
let runningSince = null;    // null while paused

// Pause button, hidden until a session is running
const pauseBtn = document.createElement('button');
pauseBtn.type = 'button';
pauseBtn.className = 'btn-add-course';
setPauseIcon(false);
pauseBtn.style.display = 'none';
elements.startStopBtn.before(pauseBtn);

// ==========================================
// DATABASE HELPER
// ==========================================

async function db(action, args) {
  try {
    if (window.demoStore && action !== 'login' && action !== 'signup') {
      return await window.demoStore.db(action, args);
    }
    return await window.api.db(action, args);
  } catch (error) {
    alert(error.message.replace(/^Error invoking remote method 'db': (Error: )?/, ''));
    throw error;
  }
}

async function loadData() {
  courses = await db('list_courses');
  const rows = await db('get_sessions', { user_id: currentUser.UserID });

  // oldest first, the order the dashboard expects
  currentSessions = rows.reverse().map(row => {
    const start = new Date(row.StartTime.replace(' ', 'T'));
    return {
      entryId: row.EntryID,
      subject: row.Course,
      task: row.Goal && row.Task === `${row.Course} Study` ? row.Course : row.Task,
      goal: row.Goal,
      minutes: row.Seconds / 60,
      day: DAYS_ORDER[(start.getDay() + 6) % 7]
    };
  });
}

// ==========================================
// UTILITY FUNCTIONS
// ==========================================

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML.replace(/"/g, '&quot;');
}

const pad = value => String(value).padStart(2, '0');

function formatStopwatch(seconds) {
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map(pad)
    .join(':');
}

const formatHoursMins = minutes => formatStopwatch(Math.round(minutes * 60));

const sumMinutes = sessions => sessions.reduce((total, s) => total + s.minutes, 0);

function getCourseColorMap() {
  return Object.fromEntries(
    courses.map((c, index) => [
      c.Name,
      c.Color || COURSE_PALETTE[index % COURSE_PALETTE.length]
    ])
  );
}

function getCourseTotals() {
  return currentSessions.reduce((totals, s) => {
    totals[s.subject] = (totals[s.subject] || 0) + s.minutes;
    return totals;
  }, {});
}

// ==========================================
// DASHBOARD
// ==========================================

function renderCourseSelector(colors) {
  const select = elements.subjectSelect;
  const previous = select.value;

  select.innerHTML = '';
  courses.forEach(c => select.add(new Option(c.Name, c.Name)));
  if (colors[previous]) select.value = previous;

  select.onchange = () => updateCourseBorder(colors);
  updateCourseBorder(colors);
}

function updateCourseBorder(colors) {
  const color = colors[elements.subjectSelect.value] || COURSE_PALETTE[0];
  Object.assign(elements.subjectSelect.style, {
    border: `2px solid ${color}`,
    color
  });
}

function renderSummary(totals) {
  const totalMinutes = sumMinutes(currentSessions);

  byId('summary-total-time').textContent = formatHoursMins(totalMinutes);
  byId('summary-top-course').textContent =
    Object.entries(totals).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
  byId('summary-session-count').textContent = currentSessions.length;

  return totalMinutes;
}

function renderWeeklyChart(colors, animate) {
  const days = DAYS_ORDER.map(day => ({
    day,
    sessions: currentSessions.filter(s => s.day === day)
  }));
  const max = Math.max(...days.map(d => sumMinutes(d.sessions)), 60);

  byId('weekly-bars').innerHTML = days.map(({ day, sessions }) => {
    const courseMinutes = new Map();
    sessions.forEach(({ subject, minutes }) => {
      courseMinutes.set(subject, (courseMinutes.get(subject) || 0) + minutes);
    });
    const segments = Object.keys(colors).filter(subject => courseMinutes.get(subject) > 0).map(subject => {
      const minutes = courseMinutes.get(subject);
      const height = (minutes / max) * 155;
      return `
        <div class="bar-segment" data-target-height="${height}px"
          style="height: ${animate ? 0 : height}px; background: ${colors[subject]};"
          title="${escapeHtml(`${subject}: ${formatHoursMins(minutes)}`)}"></div>`;
    }).join('');

    return `
      <div class="day-col">
        <span class="bar-total-label">${formatHoursMins(sumMinutes(sessions))}</span>
        <div class="bar-stack">${segments}</div>
        <span class="day-label">${day}</span>
      </div>`;
  }).join('');
}

function renderCourseBreakdown(totals, totalMinutes, colors, animate) {
  byId('course-breakdown-list').innerHTML = Object.entries(totals)
    .sort((a, b) => b[1] - a[1])
    .map(([course, minutes]) => {
      const percent = ((minutes / totalMinutes) * 100).toFixed(1);
      return `
        <div class="breakdown-row">
          <div class="course-tag">
            <span class="course-dot" style="background: ${colors[course]}"></span>
            <span>${escapeHtml(course)}</span>
          </div>
          <span style="font-family: monospace">${formatHoursMins(minutes)}</span>
          <div class="progress-track">
            <div class="progress-fill" data-target-width="${percent}%"
              style="width: ${animate ? 0 : percent}%; background: ${colors[course]};"></div>
          </div>
          <span style="text-align: right; color: #666">${percent}%</span>
        </div>`;
    }).join('');
}

function renderRecentSessions(colors) {
  byId('recent-sessions-list').innerHTML = [...currentSessions]
    .reverse()
    .slice(0, 5)
    .map(s => `
      <li><button type="button" class="activity-item activity-details-button" data-entry-id="${s.entryId}" aria-label="View details for ${escapeHtml(s.task)}">
        <div>
          <div class="activity-title">${escapeHtml(s.task)}${s.goal ? ` <span class="goal-tag">${escapeHtml(s.goal)}</span>` : ""}</div>
          <div class="activity-course">
            <span class="course-dot" style="background: ${colors[s.subject]}"></span>
            <span>${escapeHtml(s.subject)} &bull; ${s.day}</span>
          </div>
        </div>
        <span class="activity-duration">${formatHoursMins(s.minutes)}</span>
      </button></li>`)
    .join('');
}

function animateDashboardBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll('.bar-segment').forEach((bar, i) => {
      bar.style.transitionDelay = `${i * 40}ms`;
      bar.style.height = bar.dataset.targetHeight;
    });
    document.querySelectorAll('.progress-fill').forEach((fill, i) => {
      fill.style.transitionDelay = `${i * 60}ms`;
      fill.style.width = fill.dataset.targetWidth;
    });
  });
}

function renderDashboard(animate = true) {
  const colors = getCourseColorMap();
  const totals = getCourseTotals();

  renderCourseSelector(colors);
  const totalMinutes = renderSummary(totals);
  renderWeeklyChart(colors, animate);
  renderCourseBreakdown(totals, totalMinutes, colors, animate);
  renderRecentSessions(colors);

  elements.dashboard.style.display = 'block';

  if (animate) animateDashboardBars();
}

// ==========================================
// STOPWATCH
// ==========================================

async function restoreActiveSession() {
  const active = await db('get_active_session', { user_id: currentUser.UserID });
  clearInterval(stopwatchInterval);
  activeEntryId = active?.EntryID ?? null;
  runningSince = null;
  bankedMs = Math.max(0, Number(active?.Seconds || 0)) * 1000;
  elements.timerDisplay.textContent = formatStopwatch(Math.floor(bankedMs / 1000));
  elements.startStopBtn.textContent = active ? 'STOP' : 'START';
  elements.startStopBtn.classList.toggle('is-running', !!active);
  pauseBtn.style.display = active ? '' : 'none';
  if (active) {
    elements.subjectSelect.value = active.Course;
    updateCourseBorder(getCourseColorMap());
    elements.taskInput.value = active.Task;
    setPauseIcon(!!active.Paused);
    if (!active.Paused) runClock();
  }
}

function runClock() {
  clearInterval(stopwatchInterval);
  runningSince = Date.now();
  stopwatchInterval = setInterval(() => {
    const ms = bankedMs + Date.now() - runningSince;
    elements.timerDisplay.textContent = formatStopwatch(Math.floor(ms / 1000));
  }, 250);
}

pauseBtn.addEventListener('click', async () => {
  pauseBtn.disabled = true;
  const args = { user_id: currentUser.UserID, entry_id: activeEntryId };
  try {
    if (runningSince !== null) {
      await db('pause_session', args);
      clearInterval(stopwatchInterval);
      bankedMs += Date.now() - runningSince;
      runningSince = null;
      setPauseIcon(true);
    } else {
      await db('resume_session', args);
      runClock();
      setPauseIcon(false);
    }
  } finally {
    pauseBtn.disabled = false;
  }
});

async function startSession() {
  const course = courses.find(c => c.Name === elements.subjectSelect.value);
  if (!course) {
    alert('Add a course first.');
    return;
  }

  activeEntryId = await db('start_session', {
    user_id: currentUser.UserID,
    category_id: course.CategoryID,
    task: elements.taskInput.value.trim() || `${course.Name} Study`
  });

  await restoreActiveSession();
}

async function stopSession() {
  await db('stop_session', {
    user_id: currentUser.UserID,
    entry_id: activeEntryId,
    task: elements.taskInput.value
  });

  clearInterval(stopwatchInterval);
  activeEntryId = null;
  runningSince = null;
  pauseBtn.style.display = 'none';

  elements.startStopBtn.textContent = 'START';
  elements.startStopBtn.classList.remove('is-running');
  elements.timerDisplay.textContent = '00:00:00';
  elements.taskInput.value = '';
}

elements.startStopBtn.addEventListener('click', async () => {
  elements.startStopBtn.disabled = true;   // blocks double clicks
  try {
    if (activeEntryId) {
      await stopSession();
      await loadData();
      renderDashboard(true);
    } else {
      await startSession();
    }
  } finally {
    elements.startStopBtn.disabled = false;
  }
});

// ==========================================
// ADD NEW COURSE
// Electron has no prompt(), so show a text box instead
// ==========================================

elements.addCourseBtn.addEventListener('click', () => {
  const openBox = byId('new-course-input');
  if (openBox) {
    openBox.remove();
    return;
  }

  const input = document.createElement('input');
  input.id = 'new-course-input';
  input.placeholder = 'Course name, then Enter';
  input.maxLength = 50;
  elements.addCourseBtn.before(input);
  input.focus();

  input.addEventListener('keydown', async event => {
    if (event.key === 'Escape') input.remove();
    const name = input.value.trim();
    if (event.key !== 'Enter' || !name) return;

    input.remove();
    await db('add_course', { name });
    await loadData();
    renderDashboard(false);

    elements.subjectSelect.value = name;
    elements.subjectSelect.onchange();
  });
});

// ==========================================
// LOGIN AND SIGNUP
// ==========================================

async function showStudyDashboard(user, demo = false) {
  // Only finish temporary demo work; saved timers survive account changes.
  if (window.demoStore && activeEntryId) await stopSession();
  clearInterval(stopwatchInterval);

  if (!demo) {
    window.demoStore = null;
    document.querySelector('.demo-banner')?.remove();
    document.title = 'Hour Glass';
  }
  currentUser = user;
  await window.userFonts.restore(demo);
  elements.openLoginBtn.textContent = demo ? 'Log In' : user.Fname;
  byId('nav-course-controls').hidden = false;
  elements.loginPopup.style.display = 'none';

  await loadData();
  renderDashboard(true);
  await restoreActiveSession();
}

elements.openLoginBtn.addEventListener('click', event => {
  event.preventDefault();
  elements.loginPopup.style.display = 'flex';
});

elements.closeLoginBtn.addEventListener('click', () => {
  elements.loginPopup.style.display = 'none';
});

elements.loginPopup.addEventListener('click', event => {
  if (event.target === elements.loginPopup) {
    elements.loginPopup.style.display = 'none';
  }
});

elements.showSignupLink.addEventListener('click', event => {
  event.preventDefault();

  const isHidden = elements.signupForm.style.display === 'none';
  elements.signupForm.style.display = isHidden ? 'flex' : 'none';
  elements.showSignupLink.textContent = isHidden ? 'Hide registration' : 'Create an account';
});

elements.loginForm.addEventListener('submit', async event => {
  event.preventDefault();

  const user = await db('login', { email: byId('popup-email').value.trim() });
  await showStudyDashboard(user);
  await window.afterSignIn?.();
});

elements.signupForm.addEventListener('submit', async event => {
  event.preventDefault();

  const user = await db('signup', {
    fname: byId('signup-fname').value,
    lname: byId('signup-lname').value,
    email: byId('signup-email').value,
    birthdate: byId('signup-bday').value,
    phones: byId('signup-phones').value
  });
  await showStudyDashboard(user);
  await window.afterSignIn?.();
});
function setPauseIcon(paused) {
  const shape = paused
    ? '<path d="M8 5v14l11-7z"/>'
    : '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>';
  pauseBtn.innerHTML =
    `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">${shape}</svg>`;
  pauseBtn.id = 'pause-btn';
  pauseBtn.title = paused ? 'Resume' : 'Pause';
  pauseBtn.setAttribute('aria-label', pauseBtn.title);
}
