// The real application UI uses this in-memory store in demo mode only.
// No demo action is forwarded to Electron or MySQL.
(function (root) {
  function createDemoStore() {
    const stamp = date => {
      const pad = value => String(value).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    };
    const today = stamp(new Date()).slice(0, 10);
    const user = { UserID: 1, Fname: 'Alex', Lname: 'Student', Email: 'alex@example.com', Birthdate: '2004-06-15', Age: 22, Phones: '' };
    let courses = [
      { CategoryID: 1, Name: 'Computer Science', Color: '#457b9d' },
      { CategoryID: 2, Name: 'Calculus', Color: '#588157' },
      { CategoryID: 3, Name: 'Physics', Color: '#d4a373' }
    ];
    let goals = [{ GoalID: 1, CategoryID: 1, Name: 'Project practice', TargetMinutes: 180, StartDate: today, EndDate: null }];
    let sessions = [];
    for (let daysAgo = 70; daysAgo >= 1; daysAgo--) {
      // A few days off each week, occasional longer gaps, and exam-week bursts.
      if ([0, 3].includes((daysAgo + 1) % 7) || [0, 1].includes((daysAgo + 1) % 19)) continue;
      const examWeek = Math.floor(daysAgo / 7) % 4 === 1;
      const count = examWeek ? 3 : 1 + (daysAgo + 1) % 2;
      for (let slot = 0; slot < count; slot++) {
        const courseId = (daysAgo + slot) % 3 + 1;
        const start = new Date();
        start.setDate(start.getDate() - daysAgo);
        start.setHours(11 + slot * 4, daysAgo * 7 % 60, 0, 0);
        const minutes = 25 + (17 + daysAgo * 13 + slot * 19) % 65 + (examWeek ? 30 : 0);
        const end = new Date(start.getTime() + minutes * 60000);
        const breaks = minutes >= 50 ? [{
          start: stamp(new Date(start.getTime() + 25 * 60000)),
          end: stamp(new Date(start.getTime() + (30 + daysAgo % 6) * 60000))
        }] : [];
        if (minutes >= 95) breaks.push({
          start: stamp(new Date(start.getTime() + 70 * 60000)),
          end: stamp(new Date(start.getTime() + 80 * 60000))
        });
        sessions.push({ EntryID: sessions.length + 1, CategoryID: courseId,
          Task: (examWeek ? ['Database project', 'Exam practice', 'Physics problem set']
            : ['Review lecture notes', 'Practice integrals', 'Chapter review'])[courseId - 1],
          StartTime: stamp(start), EndTime: stamp(end), GoalID: null,
          Notes: examWeek ? 'Exam preparation and project work.' : 'Lecture review and practice problems.', breaks });
      }
    }
    let nextCourse = 4, nextGoal = 2, nextEntry = sessions.length + 1;
    let sharingEnabled = false;
    const getCourse = id => {
      const course = courses.find(c => c.CategoryID === Number(id));
      if (!course) throw new Error('Course not found.');
      return course;
    };
    const getSession = id => {
      const session = sessions.find(s => s.EntryID === Number(id));
      if (!session) throw new Error('Session not found.');
      return session;
    };
    const dateOf = text => new Date(text.replace(' ', 'T'));
    const seconds = session => Math.max(0, Math.floor((dateOf(session.EndTime) - dateOf(session.StartTime)
      - session.breaks.reduce((sum, b) => sum + (dateOf(b.end || session.EndTime) - dateOf(b.start)), 0)) / 1000));
    const finished = () => sessions.filter(s => s.EndTime).sort((a, b) => b.StartTime.localeCompare(a.StartTime));
    const history = () => finished().map(s => ({ ...s, Course: getCourse(s.CategoryID).Name,
      Goal: goals.find(g => g.GoalID === s.GoalID)?.Name || null, Seconds: seconds(s) }));
    const name = value => {
      const text = String(value || '').trim();
      if (!text) throw new Error('Please enter a name.');
      return text;
    };
    const actions = {
      list_courses: () => courses.slice().sort((a, b) => a.Name.localeCompare(b.Name)),
      add_course: args => {
        const value = name(args.name);
        const found = courses.find(c => c.Name === value);
        if (found) return found.CategoryID;
        const id = nextCourse++;
        courses.push({ CategoryID: id, Name: value, Color: args.color || '#588157' });
        return id;
      },
      rename_course: args => { getCourse(args.category_id).Name = name(args.name); },
      update_course_color: args => {
        if (!/^#[0-9a-f]{6}$/i.test(args.color)) throw new Error('Choose a valid color.');
        getCourse(args.category_id).Color = args.color;
      },
      delete_course: args => {
        const id = getCourse(args.category_id).CategoryID;
        courses = courses.filter(c => c.CategoryID !== id);
        sessions = sessions.filter(s => s.CategoryID !== id);
        goals = goals.filter(g => g.CategoryID !== id);
      },
      session_details: args => {
        const session = getSession(args.entry_id);
        if (!session.EndTime) throw new Error('Finished session not found.');
        const breaks = session.breaks.map(b => ({ StartTime: b.start, EndTime: b.end,
          Seconds: Math.max(0, Math.floor((dateOf(b.end || session.EndTime) - dateOf(b.start)) / 1000)) }));
        return { EntryID: session.EntryID, Task: session.Task, Course: getCourse(session.CategoryID).Name,
          StartTime: session.StartTime, EndTime: session.EndTime,
          ElapsedSeconds: Math.floor((dateOf(session.EndTime) - dateOf(session.StartTime)) / 1000),
          BreakSeconds: breaks.reduce((sum, b) => sum + b.Seconds, 0),
          Seconds: seconds(session), Breaks: breaks };
      },
      history,
      get_sessions: () => {
        const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 6);
        return history().filter(s => dateOf(s.StartTime) >= start);
      },
      get_active_session: () => {
        const session = sessions.find(s => !s.EndTime);
        return session ? { ...session, Course: getCourse(session.CategoryID).Name,
          Paused: session.breaks.some(b => !b.end),
          Seconds: seconds({ ...session, EndTime: stamp(new Date()) }) } : null;
      },
      start_session: args => {
        const active = actions.get_active_session();
        if (active) return active.EntryID;
        const id = nextEntry++;
        getCourse(args.category_id);
        sessions.push({ EntryID: id, CategoryID: Number(args.category_id), Task: name(args.task),
          StartTime: stamp(new Date()), EndTime: null, GoalID: null, Notes: '', breaks: [] });
        return id;
      },
      pause_session: args => {
        const session = getSession(args.entry_id);
        if (!session.EndTime && !session.breaks.some(b => !b.end)) session.breaks.push({ start: stamp(new Date()), end: null });
      },
      resume_session: args => {
        getSession(args.entry_id).breaks.forEach(b => { if (!b.end) b.end = stamp(new Date()); });
      },
      stop_session: args => {
        const session = getSession(args.entry_id);
        actions.resume_session(args);
        session.EndTime = stamp(new Date(Math.max(Date.now(), dateOf(session.StartTime).getTime() + 1000)));
        if (args.task?.trim()) session.Task = args.task.trim();
        return true;
      },
      save_note: args => { getSession(args.entry_id).Notes = args.note.trim(); },
      rename_session: args => { getSession(args.entry_id).Task = name(args.task); },
      delete_session: args => { sessions = sessions.filter(s => s.EntryID !== Number(args.entry_id) || !s.EndTime); },
      update_session_end: args => {
        const session = getSession(args.entry_id), end = dateOf(args.end_time);
        if (!session.EndTime || !Number.isFinite(end.getTime())) throw new Error('Enter a valid end date and time.');
        if (end <= dateOf(session.StartTime)) throw new Error('The end time must be after the start time.');
        if (end > new Date()) throw new Error('The end time cannot be in the future.');
        session.EndTime = stamp(end);
        session.breaks = session.breaks.filter(b => dateOf(b.start) < end);
        session.breaks.forEach(b => { if (!b.end || dateOf(b.end) > end) b.end = session.EndTime; });
      },
      list_goals: () => goals.map(g => ({ ...g, Course: getCourse(g.CategoryID).Name,
        Seconds: finished().filter(s => s.GoalID === g.GoalID && s.StartTime.slice(0, 10) >= g.StartDate
          && (!g.EndDate || s.StartTime.slice(0, 10) <= g.EndDate)).reduce((sum, s) => sum + seconds(s), 0) })),
      add_goal: args => {
        getCourse(args.category_id);
        if (!(Number(args.minutes) > 0)) throw new Error('Enter a positive goal duration.');
        if (args.end && args.end < args.start) throw new Error('The end date is before the start date.');
        goals.push({ GoalID: nextGoal++, CategoryID: Number(args.category_id), Name: args.name?.trim() || '',
          TargetMinutes: Number(args.minutes), StartDate: args.start, EndDate: args.end || null });
      },
      delete_goal: args => {
        goals = goals.filter(g => g.GoalID !== Number(args.goal_id));
        sessions.forEach(s => { if (s.GoalID === Number(args.goal_id)) s.GoalID = null; });
      },
      set_goal: args => {
        const session = getSession(args.entry_id);
        const goal = goals.find(g => g.GoalID === Number(args.goal_id) && g.CategoryID === session.CategoryID);
        if (goal) session.GoalID = goal.GoalID;
      },
      get_profile: () => ({ ...user, Sessions: finished().length, Seconds: finished().reduce((sum, s) => sum + seconds(s), 0) }),
      update_profile: args => { user.Fname = name(args.fname); user.Lname = name(args.lname); user.Phones = args.phones.trim(); },
      get_leaderboard_status: () => ({Available: true, Enabled: sharingEnabled,
        Pending: false, PublicID: 'demo-1', LastSyncedAt: null}),
      enable_leaderboard: () => { sharingEnabled = true; return actions.get_leaderboard_status(); },
      disable_leaderboard: () => { sharingEnabled = false; return actions.get_leaderboard_status(); },
      sync_leaderboard: () => actions.get_leaderboard_status(),
      get_user_rank: args => {
        const rows = actions.get_leaderboard(args);
        const index = rows.findIndex(row => row.PublicID === 'demo-1');
        return index < 0 ? null : {Rank: index + 1, Seconds: rows[index].Seconds};
      },
      get_leaderboard: (args = {}) => {
        const now = new Date();
        const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
        let ownSeconds = 0;
        for (const session of finished()) {
          if (args.period !== 'weekly') { ownSeconds += seconds(session); continue; }
          const start = Math.max(dateOf(session.StartTime), monday);
          const end = +dateOf(session.EndTime);
          const breaks = session.breaks.reduce((sum, b) => sum + Math.max(0,
            Math.min(dateOf(b.end || session.EndTime), end) - Math.max(dateOf(b.start), start)), 0);
          ownSeconds += Math.max(0, (end - start - breaks) / 1000);
        }
        const rows = [
          {PublicID: 'demo-2', DisplayName: 'Jordan L.', Seconds: 9000},
          {PublicID: 'demo-3', DisplayName: 'Sam R.', Seconds: 5400}
        ];
        if (sharingEnabled) rows.push({PublicID: 'demo-1', DisplayName: `${user.Fname} ${user.Lname[0]}.`, Seconds: ownSeconds});
        return rows.sort((a, b) => b.Seconds - a.Seconds || a.PublicID.localeCompare(b.PublicID));
      },
      leaderboard: () => [
        { UserID: 1, Fname: user.Fname, Initial: user.Lname[0], Seconds: actions.get_sessions().reduce((sum, s) => sum + s.Seconds, 0), PreviousSeconds: 10800 },
        { UserID: 2, Fname: 'Jordan', Initial: 'L', Seconds: 9000, PreviousSeconds: 12000 },
        { UserID: 3, Fname: 'Sam', Initial: 'R', Seconds: 5400, PreviousSeconds: 5400 }
      ].sort((a, b) => b.Seconds - a.Seconds)
    };
    return { user: { ...user }, async db(action, args = {}) {
      if (!Object.hasOwn(actions, action)) throw new Error('This action is not available in the demo.');
      return JSON.parse(JSON.stringify(actions[action](args) ?? null));
    } };
  }
  if (typeof module !== 'undefined') module.exports = { createDemoStore };
  if (!root.document) return;
  root.demoStore = createDemoStore();
  root.demoReady = new Promise(resolve => root.addEventListener('DOMContentLoaded', async () => {
    document.title = 'Try Hour Glass';
    const banner = document.createElement('div');
    banner.className = 'demo-banner';
    banner.innerHTML = '<span>Demo · Try the app with sample data. Changes reset when you leave.</span><button type="button">Reset demo</button>';
    document.querySelector('.navbar').after(banner);
    banner.querySelector('button').onclick = () => location.reload();
    await root.showStudyDashboard(root.demoStore.user, true);
    resolve();
  }));
})(typeof window === 'undefined' ? globalThis : window);
