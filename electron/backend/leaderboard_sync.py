"""MySQL consent and durable sync requests; no Supabase secrets in the app."""
import uuid


def schema_ready(cur):
    cur.execute("""SELECT COUNT(*) AS Ready FROM information_schema.TABLES
                   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'LEADERBOARD_SYNC'""")
    return bool(cur.fetchone()['Ready'])


def get_leaderboard_status(cur, user_id):
    if not schema_ready(cur):
        return {'Available': False, 'Enabled': False, 'Pending': False,
                'Message': 'Apply migrations/002_leaderboard_sync.sql to finish setup.'}
    cur.execute("""SELECT u.LeaderboardOptIn AS Enabled, s.PublicID,
                          COALESCE(s.Revision <> s.SyncedRevision, 0) AS Pending,
                          s.LastSyncedAt, s.LastError
                   FROM USERS u LEFT JOIN LEADERBOARD_SYNC s ON s.UserID = u.UserID
                   WHERE u.UserID = %s""", (user_id,))
    row = cur.fetchone()
    if row is None:
        raise ValueError('Signed-in account not found.')
    row['Available'] = True
    row['Enabled'] = bool(row['Enabled'])
    row['Pending'] = bool(row['Pending'])
    return row


def queue_sync(cur, user_id):
    cur.execute("""INSERT INTO LEADERBOARD_SYNC (UserID, PublicID)
                   VALUES (%s, %s)
                   ON DUPLICATE KEY UPDATE Revision = Revision + 1, LastError = NULL""",
                (user_id, str(uuid.uuid4())))


def set_participation(cur, user_id, enabled):
    if not schema_ready(cur):
        raise ValueError('Apply migrations/002_leaderboard_sync.sql to finish setup.')
    cur.execute('SELECT UserID FROM USERS WHERE UserID = %s FOR UPDATE', (user_id,))
    if not cur.fetchone():
        raise ValueError('Signed-in account not found.')
    cur.execute('UPDATE USERS SET LeaderboardOptIn = %s WHERE UserID = %s',
                (enabled, user_id))
    queue_sync(cur, user_id)
    return get_leaderboard_status(cur, user_id)


def enable_leaderboard(cur, user_id):
    return set_participation(cur, user_id, True)


def disable_leaderboard(cur, user_id):
    return set_participation(cur, user_id, False)


def sync_leaderboard(cur, user_id):
    if not schema_ready(cur):
        raise ValueError('Apply migrations/002_leaderboard_sync.sql to finish setup.')
    queue_sync(cur, user_id)
    return get_leaderboard_status(cur, user_id)


def queue_after_action(cur, action, args, result):
    """Called inside the same transaction as the study change, before commit."""
    if action not in ('stop_session', 'delete_session', 'update_session_end',
                      'update_profile', 'delete_course', 'import_study_backup'):
        return
    if action == 'stop_session' and not result:
        return
    if not schema_ready(cur):
        return
    if action == 'delete_course':
        # Courses are shared in the existing schema, so this may affect many users.
        cur.execute('UPDATE LEADERBOARD_SYNC SET Revision = Revision + 1, LastError = NULL')
    else:
        cur.execute('''UPDATE LEADERBOARD_SYNC SET Revision = Revision + 1, LastError = NULL
                       WHERE UserID = %s''', (args['user_id'],))


ACTIONS = {f.__name__: f for f in (
    get_leaderboard_status, enable_leaderboard, disable_leaderboard, sync_leaderboard)}
