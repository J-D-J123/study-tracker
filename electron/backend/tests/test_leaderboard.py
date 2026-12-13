import sqlite3
import sys
import unittest
from datetime import datetime
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pages import leaderboard


class Cursor:
    def __init__(self, db):
        self.cursor = db.cursor()

    def execute(self, sql):
        sql = sql.replace('CURDATE() - INTERVAL 6 DAY', "'2026-12-06'")
        sql = sql.replace('CURDATE() - INTERVAL 13 DAY', "'2026-11-29'")
        sql = sql.replace('CURDATE() + INTERVAL 1 DAY', "'2026-12-13'")
        sql = sql.replace('LEFT(u.Lname, 1)', 'substr(u.Lname, 1, 1)')
        sql = sql.replace('TIMESTAMPDIFF(SECOND,', "TIMESTAMPDIFF('SECOND',")
        self.cursor.execute(sql)

    def fetchall(self):
        return [dict(row) for row in self.cursor.fetchall()]


class LeaderboardTests(unittest.TestCase):
    def test_period_boundaries_breaks_empty_users_and_sorting(self):
        db = sqlite3.connect(':memory:')
        self.addCleanup(db.close)
        db.row_factory = sqlite3.Row
        db.create_function('TIMESTAMPDIFF', 3, lambda unit, start, end:
                           None if not start or not end else int(
                               (datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds()))
        db.executescript('''
            CREATE TABLE USERS (UserID INTEGER, Fname TEXT, Lname TEXT);
            CREATE TABLE ENTRY (EntryID INTEGER, UserID INTEGER, StartTime TEXT, EndTime TEXT);
            CREATE TABLE BREAK (EntryID INTEGER, StartTime TEXT, EndTime TEXT);
            INSERT INTO USERS VALUES (1, 'Alex', 'A'), (2, 'Jordan', 'B'), (3, 'Sam', 'C');
            INSERT INTO ENTRY VALUES
              (1, 1, '2026-12-06 00:00:00', '2026-12-06 02:00:00'),
              (2, 1, '2026-11-29 00:00:00', '2026-11-29 01:00:00'),
              (3, 1, '2026-12-05 23:00:00', '2026-12-06 00:00:00'),
              (4, 1, '2026-11-28 23:00:00', '2026-11-29 00:00:00'),
              (5, 1, '2026-12-13 00:00:00', '2026-12-13 01:00:00'),
              (6, 1, '2026-12-12 12:00:00', NULL),
              (7, 2, '2026-12-12 12:00:00', '2026-12-12 15:00:00');
            INSERT INTO BREAK VALUES (1, '2026-12-06 00:30:00', '2026-12-06 01:00:00');
        ''')
        rows = leaderboard(Cursor(db))
        self.assertEqual([r['UserID'] for r in rows], [2, 1, 3])
        self.assertEqual(rows[1]['Seconds'], 5400)
        self.assertEqual(rows[1]['PreviousSeconds'], 7200)
        self.assertEqual(rows[2]['Seconds'], 0)
        self.assertEqual(rows[2]['PreviousSeconds'], 0)


if __name__ == '__main__':
    unittest.main()
