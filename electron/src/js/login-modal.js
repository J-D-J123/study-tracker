
// ==========================================
// DOM ELEMENTS
// ==========================================

const elements = {
  loginPopup: document.getElementById('login-popup'),
  openLoginBtn: document.getElementById('open-login-btn'),
  closeLoginBtn: document.getElementById('close-login-btn'),
  showSignupLink: document.getElementById('show-signup-link'),
  signupForm: document.getElementById('popup-signup-form'),
  loginForm: document.getElementById('popup-login-form'),
  heroHeader: document.querySelector('.header'),
  dashboard: document.getElementById('tracker-dashboard'),
  subjectSelect: document.getElementById('study-subject'),
  timerDisplay: document.getElementById('timer-display'),
  startStopBtn: document.getElementById('start-stop-btn'),
  taskInput: document.getElementById('task-desc-input')
};

// ==========================================
// CONSTANTS
// ==========================================

const COURSE_PALETTE = [
  '#2d6a4f',
  '#b56576',
  '#d4a373',
  '#457b9d',
  '#8a5a44',
  '#6d597a'
];

const DAYS_ORDER = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const DEFAULT_RECENT_STUDIES = [
  { subject: 'Database Systems', task: 'ER Diagrams & SQL', minutes: 135, day: 'Mon' },
  { subject: 'Software Engineering', task: 'Sprint Planning', minutes: 90, day: 'Mon' },
  { subject: 'Database Systems', task: 'Normalization Lab', minutes: 120, day: 'Tue' },
  { subject: 'Algorithms', task: 'Dynamic Programming', minutes: 150, day: 'Tue' },
  { subject: 'Software Engineering', task: 'Electron UI Build', minutes: 110, day: 'Wed' },
  { subject: 'Algorithms', task: 'Graph Traversal', minutes: 65, day: 'Thu' }
];

// ==========================================
// APPLICATION STATE
// ==========================================

let currentUserKey = null;
let currentDisplayName = '';
let currentSessions = [];
let customCourses = [];

let stopwatchInterval = null;
let elapsedSeconds = 0;

// ==========================================
// UTILITY FUNCTIONS
// ==========================================

function formatStopwatch(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return [hours, minutes, remainingSeconds]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

function formatHoursMins(minutes) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  return [
    String(hours).padStart(2, '0'),
    String(remainingMinutes).padStart(2, '0'),
    '00'
  ].join(':');
}

function getTodayShortName() {
  const day = new Date().getDay();
  return DAYS_ORDER[(day + 6) % 7];
}

function getCourseColorMap() {
  const courses = [
    ...new Set([
      ...currentSessions.map(session => session.subject),
      ...customCourses
    ])
  ];

  return Object.fromEntries(
    courses.map((course, index) => [
      course,
      COURSE_PALETTE[index % COURSE_PALETTE.length]
    ])
  );
}

function getCourseTotals() {
  return currentSessions.reduce((totals, session) => {
    totals[session.subject] =
      (totals[session.subject] || 0) + session.minutes;

    return totals;
  }, {});
}

function saveSessions() {
  if (!currentUserKey) return;

  localStorage.setItem(
    `studies_${currentUserKey}`,
    JSON.stringify(currentSessions)
  );
}

// ==========================================
// DASHBOARD: COURSE SELECTOR
// ==========================================



function renderCourseSelector(courseColors) {
  const select = elements.subjectSelect;
  const previousSelection = select.value;

  const courses = Object.keys(courseColors);

  select.innerHTML = '';

  courses.forEach(course => {
    const option = document.createElement('option');

    option.value = course;
    option.textContent = course;

    select.appendChild(option);
  });

  if (courses.includes(previousSelection)) {
    select.value = previousSelection;
  }

  updateCourseBorder(courseColors);

  select.onchange = () => {
    updateCourseBorder(courseColors);
  };
}

function updateCourseBorder(courseColors) {
  const selectedCourse = elements.subjectSelect.value;

  const courseColor =
    courseColors[selectedCourse] || COURSE_PALETTE[0];

  elements.subjectSelect.style.borderColor = courseColor;
  elements.subjectSelect.style.color = courseColor;
  elements.subjectSelect.style.borderWidth = '2px';
  elements.subjectSelect.style.borderStyle = 'solid';
}



// ==========================================
// DASHBOARD: SUMMARY
// ==========================================

function renderSummary(courseTotals) {
  const totalMinutes = currentSessions.reduce(
    (total, session) => total + session.minutes,
    0
  );

  const topCourse = Object.entries(courseTotals)
    .sort((a, b) => b[1] - a[1])[0]?.[0] || '—';

  // Update welcome heading only if it exists
  const welcomeUser = document.getElementById('welcome-user');

  if (welcomeUser) {
    welcomeUser.textContent = `${currentDisplayName}'s Dashboard`;
  }

  document.getElementById('summary-total-time').textContent =
    formatHoursMins(totalMinutes);

  document.getElementById('summary-top-course').textContent =
    topCourse;

  document.getElementById('summary-session-count').textContent =
    currentSessions.length;

  return totalMinutes;
}

// ==========================================
// DASHBOARD: WEEKLY CHART
// ==========================================

function renderWeeklyChart(courseColors, animate = true) {
  const container = document.getElementById('weekly-bars');

  const dailyTotals = DAYS_ORDER.map(day => ({
    day,
    sessions: currentSessions.filter(session => session.day === day)
  }));

  const maxMinutes = Math.max(
    ...dailyTotals.map(({ sessions }) =>
      sessions.reduce((total, session) => total + session.minutes, 0)
    ),
    60
  );

  container.innerHTML = dailyTotals.map(({ day, sessions }) => {
    const dayTotal = sessions.reduce(
      (total, session) => total + session.minutes,
      0
    );

    const segments = sessions.map(session => {
      const height = Math.max(
        4,
        Math.round((session.minutes / maxMinutes) * 155)
      );

      return `
        <div
          class="bar-segment"
          data-target-height="${height}px"
          style="
            height: ${animate ? '0px' : `${height}px`};
            background: ${courseColors[session.subject]};
          "
          title="${session.subject} (${session.task}): ${session.minutes}m"
        ></div>
      `;
    }).join('');

    return `
      <div class="day-col">
        <span class="bar-total-label">${formatHoursMins(dayTotal)}</span>
        <div class="bar-stack">${segments}</div>
        <span class="day-label">${day}</span>
      </div>
    `;
  }).join('');
}

// ==========================================
// DASHBOARD: COURSE BREAKDOWN
// ==========================================

function renderCourseBreakdown(courseTotals, totalMinutes, courseColors, animate = true) {
  const container = document.getElementById('course-breakdown-list');

  container.innerHTML = Object.entries(courseTotals)
    .sort((a, b) => b[1] - a[1])
    .map(([course, minutes]) => {
      const percentage = totalMinutes
        ? ((minutes / totalMinutes) * 100).toFixed(1)
        : '0.0';

      return `
        <div class="breakdown-row">
          <div class="course-tag">
            <span
              class="course-dot"
              style="background: ${courseColors[course]}"
            ></span>
            <span>${course}</span>
          </div>

          <span style="font-family: monospace">
            ${formatHoursMins(minutes)}
          </span>

          <div class="progress-track">
            <div
              class="progress-fill"
              data-target-width="${percentage}%"
              style="
                width: ${animate ? '0%' : `${percentage}%`};
                background: ${courseColors[course]};
              "
            ></div>
          </div>

          <span style="text-align: right; color: #666">
            ${percentage}%
          </span>
        </div>
      `;
    })
    .join('');
}

// ==========================================
// DASHBOARD: RECENT ACTIVITIES
// ==========================================

function renderRecentSessions(courseColors) {
  const container = document.getElementById('recent-sessions-list');

  container.innerHTML = [...currentSessions]
    .reverse()
    .map(session => `
      <li class="activity-item">
        <div>
          <div class="activity-title">
            ${session.task || session.subject}
          </div>

          <div class="activity-course">
            <span
              class="course-dot"
              style="background: ${courseColors[session.subject]}"
            ></span>

            <span>${session.subject} &bull; ${session.day}</span>
          </div>
        </div>

        <span class="activity-duration">
          ${formatHoursMins(session.minutes)}
        </span>
      </li>
    `)
    .join('');
}

// ==========================================
// DASHBOARD: ANIMATIONS
// ==========================================

function animateDashboardBars() {
  requestAnimationFrame(() => {
    document.querySelectorAll('.bar-segment').forEach((bar, index) => {
      bar.style.transitionDelay = `${index * 40}ms`;
      bar.style.height = bar.dataset.targetHeight;
    });

    document.querySelectorAll('.progress-fill').forEach((fill, index) => {
      fill.style.transitionDelay = `${index * 60}ms`;
      fill.style.width = fill.dataset.targetWidth;
    });
  });
}

// ==========================================
// MAIN DASHBOARD RENDERER
// ==========================================

function renderDashboard(animate = true) {
  const courseColors = getCourseColorMap();
  const courseTotals = getCourseTotals();

  renderCourseSelector(courseColors);

  const totalMinutes = renderSummary(courseTotals);

  renderWeeklyChart(courseColors, animate);

  renderCourseBreakdown(
    courseTotals,
    totalMinutes,
    courseColors,
    animate
  );

  renderRecentSessions(courseColors);

  elements.heroHeader.style.display = 'none';
  elements.dashboard.style.display = 'block';

  if (animate) {
    animateDashboardBars();
  }
}

// ==========================================
// STOPWATCH
// ==========================================

function resetStopwatch() {
  clearInterval(stopwatchInterval);

  stopwatchInterval = null;
  elapsedSeconds = 0;

  elements.startStopBtn.textContent = 'START';
  elements.startStopBtn.classList.remove('is-running');
  elements.timerDisplay.textContent = '00:00:00';
}

function startStopwatch() {
  stopwatchInterval = setInterval(() => {
    elapsedSeconds++;
    elements.timerDisplay.textContent =
      formatStopwatch(elapsedSeconds);
  }, 1000);

  elements.startStopBtn.textContent = 'STOP';
  elements.startStopBtn.classList.add('is-running');
}

function logStudySession() {
  const subject = elements.subjectSelect.value;
  const task = elements.taskInput.value.trim();

  const minutes = Math.max(
    1,
    Math.round(elapsedSeconds / 60)
  );

  currentSessions.push({
    subject,
    task: task || `${subject} Study`,
    minutes,
    day: getTodayShortName()
  });

  saveSessions();
  resetStopwatch();
  elements.taskInput.value = '';

  renderDashboard(true);
}

elements.startStopBtn.addEventListener('click', () => {
  if (!stopwatchInterval) {
    startStopwatch();
  } else {
    clearInterval(stopwatchInterval);
    stopwatchInterval = null;

    logStudySession();
  }
});

// ==========================================
// ADD NEW COURSE
// ==========================================

document.getElementById('add-course-btn').addEventListener('click', () => {
  const course = prompt('Enter new course or class name:')?.trim();

  if (!course) return;

  if (!customCourses.includes(course)) {
    customCourses.push(course);
  }

  renderDashboard(false);

  elements.subjectSelect.value = course;
  elements.subjectSelect.dispatchEvent(new Event('change'));
});

// ==========================================
// USER LOGIN / LOGOUT
// ==========================================

function showStudyDashboard(userKey, displayName) {
  currentUserKey = userKey;
  currentDisplayName = displayName;

  resetStopwatch();

  const savedSessions = JSON.parse(
    localStorage.getItem(`studies_${userKey}`) || 'null'
  );

  currentSessions = Array.isArray(savedSessions) && savedSessions.length
    ? savedSessions
    : [...DEFAULT_RECENT_STUDIES];

  renderDashboard(true);
}

// ==========================================
// LOGIN MODAL
// ==========================================

function openLoginModal(event) {
  event.preventDefault();
  elements.loginPopup.style.display = 'flex';
}

function closeLoginModal() {
  elements.loginPopup.style.display = 'none';
}

elements.openLoginBtn.addEventListener('click', openLoginModal);

elements.closeLoginBtn?.addEventListener('click', closeLoginModal);

elements.loginPopup.addEventListener('click', event => {
  if (event.target === elements.loginPopup) {
    closeLoginModal();
  }
});

// ==========================================
// SIGNUP FORM TOGGLE
// ==========================================

elements.showSignupLink.addEventListener('click', event => {
  event.preventDefault();

  const isHidden = elements.signupForm.style.display === 'none';

  elements.signupForm.style.display = isHidden ? 'flex' : 'none';

  elements.showSignupLink.textContent = isHidden
    ? 'Hide registration'
    : 'Create an account';
});

// ==========================================
// LOGIN FORM SUBMISSION
// ==========================================

elements.loginForm.addEventListener('submit', event => {
  event.preventDefault();

  const email = document.getElementById('popup-email').value.trim();

  if (!email) return;

  const username = email.split('@')[0];
  elements.openLoginBtn.textContent = username;

  closeLoginModal();

  showStudyDashboard(email, email.split('@')[0]);
});

// ==========================================
// SIGNUP FORM SUBMISSION
// ==========================================

elements.signupForm.addEventListener('submit', event => {
  event.preventDefault();

  const firstName = document.getElementById('signup-fname').value.trim();
  const email = document.getElementById('signup-email').value.trim();

  if (!firstName || !email) return;

  elements.openLoginBtn.textContent = firstName;

  closeLoginModal();

  showStudyDashboard(email, firstName);
});
