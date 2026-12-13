"""Calculate MySQL totals and deliver queued updates to the HTTPS publishing relay.

The Supabase write key lives only on the server. This sender runs with the app.
"""
import argparse
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from pages import SECONDS
from relay_client import settings, publish


def week_bounds(now):
    monday = (now - timedelta(days=now.weekday())).replace(
        hour=0, minute=0, second=0, microsecond=0)
    # Existing MySQL DATETIME values are wall-clock times, not UTC timestamps.
    zone = ZoneInfo(os.getenv('HOURGLASS_STUDY_TIMEZONE', 'America/Chicago'))
    return (monday.date(), monday.astimezone(zone).replace(tzinfo=None),
            (monday + timedelta(days=7)).astimezone(zone).replace(tzinfo=None))


def study_totals(cur, user_id, week_start, week_end):
    cur.execute(f'''SELECT CAST(COALESCE(SUM(GREATEST(0, {SECONDS})), 0) AS SIGNED) AS Total
                    FROM ENTRY e WHERE e.UserID = %s AND e.EndTime IS NOT NULL''', (user_id,))
    total = int(cur.fetchone()['Total'])
    # Clip both sessions and breaks at the week boundaries, counting completed work only.
    cur.execute('''SELECT CAST(COALESCE(SUM(GREATEST(0,
        TIMESTAMPDIFF(SECOND, GREATEST(e.StartTime, %s), LEAST(e.EndTime, %s))
        - COALESCE((SELECT SUM(GREATEST(0, TIMESTAMPDIFF(SECOND,
            GREATEST(b.StartTime, e.StartTime, %s), LEAST(b.EndTime, e.EndTime, %s))))
            FROM BREAK b WHERE b.EntryID = e.EntryID), 0))), 0) AS SIGNED) AS Weekly
        FROM ENTRY e WHERE e.UserID = %s AND e.EndTime IS NOT NULL
          AND e.StartTime < %s AND e.EndTime > %s''',
                (week_start, week_end, week_start, week_end, user_id, week_end, week_start))
    return total, int(cur.fetchone()['Weekly'])


def sync_user(connection, user_id, url, key, now=None):
    now = now or datetime.now(timezone.utc)
    week, start, end = week_bounds(now)
    cur = connection.cursor(dictionary=True)
    try:
        # Consent and queue are locked in the same order as the app. This prevents
        # an old in-flight upsert from overwriting a confirmed opt-out deletion.
        cur.execute('SELECT Fname, Lname, LeaderboardOptIn FROM USERS WHERE UserID = %s FOR UPDATE',
                    (user_id,))
        user = cur.fetchone()
        cur.execute('SELECT * FROM LEADERBOARD_SYNC WHERE UserID = %s FOR UPDATE', (user_id,))
        state = cur.fetchone()
        if not user or not state:
            connection.rollback()
            return False
        payload = {'revision': state['Revision'], 'sharing_enabled': False, 'week_start': week.isoformat()}
        if user['LeaderboardOptIn']:
            total, weekly = study_totals(cur, user_id, start, end)
            _, previous_start, previous_end = week_bounds(now - timedelta(days=7))
            _, previous_weekly = study_totals(cur, user_id, previous_start, previous_end)
            payload = {'revision': state['Revision'], 'week_start': week.isoformat(),
                       'display_name': f"{user['Fname']} {user['Lname'][:1]}.",
                       'total_seconds': total, 'weekly_seconds': weekly,
                       'previous_weekly_seconds': previous_weekly,
                       'sharing_enabled': True}
        publish(url, key, state['PublicID'], payload)
        cur.execute('''UPDATE LEADERBOARD_SYNC SET SyncedRevision = Revision,
                       SyncedOptIn = %s, WeekStart = %s, LastSyncedAt = %s, LastError = NULL
                       WHERE UserID = %s''',
                    (bool(user['LeaderboardOptIn']), week, now.replace(tzinfo=None), user_id))
        connection.commit()
        return True
    except Exception:
        connection.rollback()
        cur.execute('''UPDATE LEADERBOARD_SYNC SET LastError = %s WHERE UserID = %s''',
                    ('Sync failed. Your study history is saved; the worker will retry.', user_id))
        connection.commit()
        return False
    finally:
        cur.close()


def run_once(connection, url, key):
    week = week_bounds(datetime.now(timezone.utc))[0]
    cur = connection.cursor(dictionary=True)
    try:
        cur.execute('''SELECT s.UserID FROM LEADERBOARD_SYNC s JOIN USERS u ON u.UserID = s.UserID
                       WHERE s.Revision <> s.SyncedRevision OR s.LastError IS NOT NULL
                          OR (u.LeaderboardOptIn = TRUE AND
                              (s.WeekStart IS NULL OR s.WeekStart <> %s))
                       ORDER BY u.LeaderboardOptIn, s.UserID''', (week,))
        ids = [row['UserID'] for row in cur.fetchall()]
        connection.commit()
    finally:
        cur.close()
    succeeded = sum(sync_user(connection, user_id, url, key) for user_id in ids)
    return succeeded, len(ids) - succeeded


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--once', action='store_true')
    args = parser.parse_args()
    url, key = settings()
    from db import connect
    print('leaderbaord sender started; checking saved sync requests every 5 seconds.', flush=True)
    while True:
        try:
            succeeded, failed = run_once(connect(), url, key)
            if succeeded or failed:
                print(f'Synced: {succeeded}; waiting for retry: {failed}', flush=True)
            if args.once:
                if failed:
                    raise SystemExit(1)
                return
        except Exception:
            print('Worker cannot sync. Check MySQL access, migration 002 and relay configuration.',
                  file=sys.stderr, flush=True)
            if args.once:
                raise SystemExit(1)
        time.sleep(5)


if __name__ == '__main__':
    try:
        main()
    except KeyboardInterrupt:
        pass
    except ValueError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
