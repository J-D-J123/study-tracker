"""Exercise time corrections against an in-memory database, without user data."""
import sqlite3
import sys
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pages import update_session_end


class Cursor:
    """Adapt MySQL placeholders and clock/locking syntax for SQLite tests."""
    def __init__(self, connection):
        self.cursor = connection.cursor()

    def execute(self, sql, args=()):
        sql = sql.replace('%s', '?').replace('FOR UPDATE', '')
        sql = sql.replace('NOW()', "'2026-12-12 18:00:00'")
        self.cursor.execute(sql, tuple(
            value.isoformat(sep=' ') if isinstance(value, datetime) else value
            for value in args))

    def fetchone(self):
        row = self.cursor.fetchone()
        return None if row is None else {
            'StartTime': datetime.fromisoformat(row[0]),
            'CurrentTime': datetime.fromisoformat(row[1]),
        }


class SessionEndTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.addCleanup(self.db.close)
        self.db.executescript('''
            CREATE TABLE ENTRY (EntryID INTEGER, UserID INTEGER,
                                StartTime TEXT, EndTime TEXT);
            CREATE TABLE BREAK (EntryID INTEGER, StartTime TEXT, EndTime TEXT);
            INSERT INTO ENTRY VALUES
                (1, 7, '2026-12-11 22:00:00', '2026-12-12 05:00:00');
            INSERT INTO BREAK VALUES
                (1, '2026-12-11 23:00:00', '2026-12-11 23:15:00'),
                (1, '2026-12-12 00:30:00', '2026-12-12 01:30:00'),
                (1, '2026-12-12 02:00:00', '2026-12-12 02:30:00');
        ''')
        self.cur = Cursor(self.db)

    def test_shortening_across_midnight_clips_breaks_and_totals(self):
        update_session_end(self.cur, 7, 1, '2026-12-12T01:00:00')
        start, end = self.db.execute('SELECT StartTime, EndTime FROM ENTRY').fetchone()
        breaks = self.db.execute('SELECT StartTime, EndTime FROM BREAK').fetchall()
        self.assertEqual(end, '2026-12-12 01:00:00')
        self.assertEqual(len(breaks), 2)
        seconds = lambda a, b: (datetime.fromisoformat(b) - datetime.fromisoformat(a)).total_seconds()
        self.assertEqual(seconds(start, end) - sum(seconds(a, b) for a, b in breaks), 8100)

    def test_extension_preserves_breaks(self):
        before = self.db.execute('SELECT * FROM BREAK').fetchall()
        update_session_end(self.cur, 7, 1, '2026-12-12T06:00')
        self.assertEqual(self.db.execute('SELECT * FROM BREAK').fetchall(), before)
        self.assertEqual(self.db.execute('SELECT EndTime FROM ENTRY').fetchone()[0],
                         '2026-12-12 06:00:00')

    def test_invalid_times_do_not_change_data(self):
        before = list(self.db.iterdump())
        for end in ('bad', '', None, '2026-12-11T22:00', '2026-12-11T21:00',
                    '2026-12-13T01:00', '2026-12-12T01:00:00+00:00'):
            with self.subTest(end=end), self.assertRaises(ValueError):
                update_session_end(self.cur, 7, 1, end)
            self.assertEqual(list(self.db.iterdump()), before)

    def test_wrong_user_missing_and_running_sessions_are_rejected(self):
        for user, entry in ((8, 1), (7, 99)):
            with self.assertRaisesRegex(ValueError, 'Finished session not found'):
                update_session_end(self.cur, user, entry, '2026-12-12T01:00')
        self.db.execute('UPDATE ENTRY SET EndTime = NULL')
        with self.assertRaisesRegex(ValueError, 'Finished session not found'):
            update_session_end(self.cur, 7, 1, '2026-12-12T01:00')


if __name__ == '__main__':
    unittest.main()
