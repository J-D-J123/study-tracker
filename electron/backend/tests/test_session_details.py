"""Read-only session details: totals, missing sessions, and ownership."""
import sqlite3
import sys
import unittest
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pages import session_details


class Cursor:
    def __init__(self, db):
        self.cursor = db.cursor()

    def execute(self, sql, args=()):
        self.cursor.execute(sql.replace('%s', '?'), args)

    def convert(self, row):
        if row is None:
            return None
        return {key: datetime.fromisoformat(value) if key in ('StartTime', 'EndTime') and value else value
                for key, value in dict(row).items()}

    def fetchone(self):
        return self.convert(self.cursor.fetchone())

    def fetchall(self):
        return [self.convert(row) for row in self.cursor.fetchall()]


class SessionDetailsTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.row_factory = sqlite3.Row
        self.addCleanup(self.db.close)
        self.db.executescript('''
            CREATE TABLE CATEGORY (CategoryID INTEGER, Name TEXT);
            CREATE TABLE ACTIVITY (ActivityID INTEGER, CategoryID INTEGER, Name TEXT);
            CREATE TABLE ENTRY (EntryID INTEGER, UserID INTEGER, ActivityID INTEGER, StartTime TEXT, EndTime TEXT);
            CREATE TABLE BREAK (BreakID INTEGER, EntryID INTEGER, StartTime TEXT, EndTime TEXT);
            INSERT INTO CATEGORY VALUES (1, 'Calculus');
            INSERT INTO ACTIVITY VALUES (1, 1, 'Practice integrals');
            INSERT INTO ENTRY VALUES (1, 7, 1, '2026-12-11 23:30:00', '2026-12-12 00:30:00');
            INSERT INTO BREAK VALUES (1, 1, '2026-12-11 23:45:00', '2026-12-11 23:50:00'),
                                     (2, 1, '2026-12-12 00:00:00', '2026-12-12 00:10:00');
        ''')
        self.cur = Cursor(self.db)

    def test_totals_across_midnight(self):
        result = session_details(self.cur, 7, 1)
        self.assertEqual((result['ElapsedSeconds'], result['Seconds'], result['BreakSeconds']), (3600, 2700, 900))
        self.assertEqual([b['Seconds'] for b in result['Breaks']], [300, 600])

    def test_no_breaks(self):
        self.db.execute('DELETE FROM BREAK')
        result = session_details(self.cur, 7, 1)
        self.assertEqual(result['Seconds'], 3600)
        self.assertEqual(result['BreakSeconds'], 0)
        self.assertEqual(result['Breaks'], [])

    def test_wrong_owner_and_missing_session(self):
        for user, entry in [(8, 1), (7, 99)]:
            with self.assertRaisesRegex(ValueError, 'not found'):
                session_details(self.cur, user, entry)

    def test_running_session_is_not_returned(self):
        self.db.execute('UPDATE ENTRY SET EndTime = NULL')
        with self.assertRaisesRegex(ValueError, 'not found'):
            session_details(self.cur, 7, 1)
