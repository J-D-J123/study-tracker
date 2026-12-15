const test = require('node:test');
const assert = require('node:assert/strict');
const { createDemoStore } = require('../src/js/demo');

test('demo starts, pauses, resumes, and stops a new session', async () => {
  const store = createDemoStore();
  const before = await store.db('history');
  const id = await store.db('start_session', { category_id: 1, task: 'Practice problems' });
  assert(!before.some(row => row.EntryID === id));
  assert.equal((await store.db('history')).length, before.length);
  await store.db('pause_session', { entry_id: id });
  await store.db('resume_session', { entry_id: id });
  await store.db('stop_session', { entry_id: id });
  const details = await store.db('session_details', { entry_id: id });
  assert.equal(details.Task, 'Practice problems');
  assert.equal(details.Breaks.length, 1);
  assert.equal(details.Seconds + details.BreakSeconds, details.ElapsedSeconds);
  assert.equal((await store.db('history')).length, before.length + 1);
});

test('stopping a paused demo session closes its break', async () => {
  const store = createDemoStore();
  const id = await store.db('start_session', { category_id: 2, task: 'Calculus' });
  await store.db('pause_session', { entry_id: id });
  await store.db('stop_session', { entry_id: id });
  const details = await store.db('session_details', { entry_id: id });
  assert.equal(details.Breaks.length, 1);
  assert(details.Breaks[0].EndTime);
});
