"""Versioned personal study backups. All writes use db.py's transaction."""
import json
import re
from datetime import date, datetime, timezone

FORMAT = 'hourglass-study-backup'


def rows(cur, sql, args=()):
    cur.execute(sql, args)
    return cur.fetchall()


def export_study_backup(cur, user_id):
    if rows(cur, 'SELECT EntryID FROM ENTRY WHERE UserID = %s AND EndTime IS NULL', (user_id,)):
        raise ValueError('Stop your running study timer before exporting or importing a backup.')
    goals = rows(cur, 'SELECT GoalID, CategoryID, Name, TargetMinutes, StartDate, EndDate FROM GOAL WHERE UserID = %s ORDER BY GoalID', (user_id,))
    sessions = rows(cur, '''SELECT e.EntryID, a.CategoryID, a.Name AS Task, a.Description,
        e.GoalID, e.Notes, e.StartTime, e.EndTime FROM ENTRY e
        JOIN ACTIVITY a ON a.ActivityID = e.ActivityID WHERE e.UserID = %s ORDER BY e.EntryID''', (user_id,))
    courses = rows(cur, '''SELECT CategoryID, Name, Color FROM CATEGORY WHERE CategoryID IN
        (SELECT CategoryID FROM GOAL WHERE UserID = %s UNION
         SELECT a.CategoryID FROM ACTIVITY a JOIN ENTRY e ON e.ActivityID = a.ActivityID WHERE e.UserID = %s)
        ORDER BY CategoryID''', (user_id, user_id))
    breaks = rows(cur, '''SELECT b.EntryID, b.StartTime, b.EndTime FROM BREAK b
        JOIN ENTRY e ON e.EntryID = b.EntryID WHERE e.UserID = %s ORDER BY b.StartTime, b.BreakID''', (user_id,))
    topics = rows(cur, '''SELECT t.EntryID, p.Label FROM TOPICTAG t JOIN TOPIC p ON p.TopicID = t.TopicID
        JOIN ENTRY e ON e.EntryID = t.EntryID WHERE e.UserID = %s ORDER BY p.Label''', (user_id,))
    if max(len(courses), len(goals), len(sessions)) > 10000 or len(breaks) > 100000:
        raise ValueError('This backup exceeds the limit of 10,000 courses, goals, or sessions, or 100,000 breaks.')
    by_id = {s['EntryID']: s for s in sessions}
    for s in sessions:
        s['Breaks'], s['Topics'] = [], []
    for b in breaks:
        by_id[b['EntryID']]['Breaks'].append({k: b[k] for k in ('StartTime', 'EndTime')})
    for t in topics:
        by_id[t['EntryID']]['Topics'].append(t['Label'])
    return json.loads(json.dumps({'format': FORMAT, 'version': 1,
        'exported_at': datetime.now(timezone.utc).isoformat(),
        'courses': courses, 'goals': goals, 'sessions': sessions}, default=str))


def validate_backup(backup):
    def fail():
        raise ValueError('Invalid Hour Glass study backup. Choose a file exported from Profile.')
    def text(value, limit, nullable=False):
        if nullable and value is None:
            return
        if not isinstance(value, str) or len(value) > limit or '\x00' in value:
            fail()
    def number(value):
        if type(value) is not int or not 0 < value <= 2147483647:
            fail()
    def timestamp(value, day=False):
        if not isinstance(value, str):
            fail()
        try:
            result = date.fromisoformat(value) if day else datetime.fromisoformat(value)
        except ValueError:
            fail()
        if not 1000 <= result.year <= 9999 or (not day and result.tzinfo is not None):
            fail()
        return result
    if not isinstance(backup, dict) or backup.get('format') != FORMAT or type(backup.get('version')) is not int or backup['version'] != 1:
        fail()
    maps = {}
    for table, key in [('courses', 'CategoryID'), ('goals', 'GoalID'), ('sessions', 'EntryID')]:
        records = backup.get(table)
        if not isinstance(records, list) or len(records) > 10000:
            fail()
        maps[table] = {}
        for record in records:
            if not isinstance(record, dict):
                fail()
            number(record.get(key))
            if record[key] in maps[table]:
                fail()
            maps[table][record[key]] = record
    try:
        for c in backup['courses']:
            text(c['Name'], 50)
            if not c['Name'].strip(): fail()
            if c['Color'] is not None and (not isinstance(c['Color'], str) or not re.fullmatch(r'#[0-9a-fA-F]{6}', c['Color'])): fail()
        for g in backup['goals']:
            number(g['CategoryID'])
            if g['CategoryID'] not in maps['courses']: fail()
            text(g['Name'], 50, True)
            number(g['TargetMinutes'])
            start = timestamp(g['StartDate'], True)
            if g['EndDate'] is not None and timestamp(g['EndDate'], True) < start: fail()
        total_breaks = 0
        for s in backup['sessions']:
            number(s['CategoryID'])
            if s['CategoryID'] not in maps['courses']: fail()
            text(s['Task'], 100)
            text(s['Description'], 255, True)
            text(s['Notes'], 255, True)
            if s['GoalID'] is not None:
                number(s['GoalID'])
                goal = maps['goals'].get(s['GoalID'])
                if not goal or goal['CategoryID'] != s['CategoryID']: fail()
            start, end = timestamp(s['StartTime']), timestamp(s['EndTime'])
            if end <= start: fail()
            if not isinstance(s['Breaks'], list) or not isinstance(s['Topics'], list) or len(s['Topics']) > 100: fail()
            total_breaks += len(s['Breaks'])
            if total_breaks > 100000: fail()
            previous = start
            for b in s['Breaks']:
                a, z = timestamp(b['StartTime']), timestamp(b['EndTime'])
                if a < previous or z <= a or z > end: fail()
                previous = z
            for label in s['Topics']:
                text(label, 50)
                if not label.strip(): fail()
            if len(set(s['Topics'])) != len(s['Topics']): fail()
    except (KeyError, TypeError):
        fail()
    return maps


def signature(value):
    return json.dumps(value, sort_keys=True, default=str)


def identities(backup):
    courses = {c['CategoryID']: [c['Name'], c['Color']] for c in backup['courses']}
    goals = {g['GoalID']: [courses[g['CategoryID']], g['Name'], g['TargetMinutes'], g['StartDate'], g['EndDate']] for g in backup['goals']}
    sessions = {s['EntryID']: [courses[s['CategoryID']], s['Task'], s['Description'], s['Notes'],
        str(datetime.fromisoformat(s['StartTime'])), str(datetime.fromisoformat(s['EndTime'])),
        goals.get(s['GoalID']), [[str(datetime.fromisoformat(b['StartTime'])), str(datetime.fromisoformat(b['EndTime']))] for b in s['Breaks']], sorted(s['Topics'])]
        for s in backup['sessions']}
    return courses, goals, sessions


def preview_study_backup(cur, user_id, backup):
    validate_backup(backup)
    existing = export_study_backup(cur, user_id)
    old = set(map(signature, identities(existing)[2].values()))
    new = set(map(signature, identities(backup)[2].values()))
    return {'sessions': len(backup['sessions']), 'new_sessions': len(new - old),
            'skipped_sessions': len(backup['sessions']) - len(new - old),
            'goals': len(backup['goals']), 'courses': len(backup['courses'])}


def import_study_backup(cur, user_id, backup):
    validate_backup(backup)
    # Lock this account while importing; db.py commits or rolls back the whole request.
    if not rows(cur, 'SELECT UserID FROM USERS WHERE UserID = %s FOR UPDATE', (user_id,)):
        raise ValueError('Signed-in account not found.')
    existing = export_study_backup(cur, user_id)
    _, old_goals, old_sessions = identities(existing)
    _, incoming_goals, incoming_sessions = identities(backup)
    seen = set(map(signature, old_sessions.values()))
    goal_keys = {signature(value): key for key, value in old_goals.items()}
    course_map, goal_map = {}, {}
    added = 0
    for c in backup['courses']:
        found = rows(cur, 'SELECT CategoryID, Name, Color FROM CATEGORY WHERE Name = %s ORDER BY CategoryID', (c['Name'],))
        match = next((r for r in found if r['Name'] == c['Name'] and r['Color'] == c['Color']), None)
        if match:
            course_map[c['CategoryID']] = match['CategoryID']
        else:
            cur.execute('INSERT INTO CATEGORY (Name, Color) VALUES (%s, %s)', (c['Name'], c['Color']))
            course_map[c['CategoryID']] = cur.lastrowid
    for g in backup['goals']:
        key = signature(incoming_goals[g['GoalID']])
        if key not in goal_keys:
            cur.execute('''INSERT INTO GOAL (UserID, CategoryID, Name, TargetMinutes, StartDate, EndDate)
                VALUES (%s, %s, %s, %s, %s, %s)''', (user_id, course_map[g['CategoryID']], g['Name'], g['TargetMinutes'], g['StartDate'], g['EndDate']))
            goal_keys[key] = cur.lastrowid
        goal_map[g['GoalID']] = goal_keys[key]
    for s in backup['sessions']:
        key = signature(incoming_sessions[s['EntryID']])
        if key in seen: continue
        cur.execute('INSERT INTO ACTIVITY (Name, Description, CategoryID) VALUES (%s, %s, %s)',
                    (s['Task'], s['Description'], course_map[s['CategoryID']]))
        activity_id = cur.lastrowid
        cur.execute('''INSERT INTO ENTRY (UserID, ActivityID, GoalID, Notes, StartTime, EndTime)
            VALUES (%s, %s, %s, %s, %s, %s)''', (user_id, activity_id, goal_map.get(s['GoalID']), s['Notes'], s['StartTime'], s['EndTime']))
        entry_id = cur.lastrowid
        for i, b in enumerate(s['Breaks'], 1):
            cur.execute('INSERT INTO BREAK (EntryID, BreakID, StartTime, EndTime) VALUES (%s, %s, %s, %s)',
                        (entry_id, i, b['StartTime'], b['EndTime']))
        for label in s['Topics']:
            found = rows(cur, 'SELECT TopicID FROM TOPIC WHERE Label = %s', (label,))
            if found: topic_id = found[0]['TopicID']
            else:
                cur.execute('INSERT INTO TOPIC (Label) VALUES (%s)', (label,))
                topic_id = cur.lastrowid
            cur.execute('INSERT INTO TOPICTAG (EntryID, TopicID) VALUES (%s, %s)', (entry_id, topic_id))
        seen.add(key)
        added += 1
    return {'imported': added, 'skipped': len(backup['sessions']) - added}


ACTIONS = {f.__name__: f for f in (export_study_backup, preview_study_backup, import_study_backup)}
