"""Goals, profile and leaderboard actions. db.py adds these to its ACTIONS."""

from datetime import datetime

# seconds studied in one ENTRY (alias e), minus its breaks
SECONDS = """(TIMESTAMPDIFF(SECOND, e.StartTime, e.EndTime)
    - COALESCE((SELECT SUM(TIMESTAMPDIFF(SECOND, b.StartTime, b.EndTime))
                FROM BREAK b WHERE b.EntryID = e.EntryID), 0))"""


def add_goal(cur, user_id, category_id, minutes, start, end=None, name=""):
    if end and end < start:
        raise ValueError("The end date is before the start date.")
    cur.execute(
        """INSERT INTO GOAL (UserID, CategoryID, TargetMinutes, StartDate, EndDate, Name)
           VALUES (%s, %s, %s, %s, %s, %s)""",
        (user_id, category_id, int(minutes), start, end or None, name.strip() or None))


def list_goals(cur, user_id):
    cur.execute(
        f"""SELECT g.GoalID, g.Name, c.Name AS Course, g.TargetMinutes, g.StartDate, g.EndDate,
              (SELECT CAST(COALESCE(SUM({SECONDS}), 0) AS SIGNED)
               FROM ENTRY e JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
               WHERE e.UserID = g.UserID AND a.CategoryID = g.CategoryID AND e.GoalID = g.GoalID
                 AND e.EndTime IS NOT NULL AND DATE(e.StartTime) >= g.StartDate
                 AND (g.EndDate IS NULL OR DATE(e.StartTime) <= g.EndDate)) AS Seconds
            FROM GOAL g JOIN CATEGORY c ON c.CategoryID = g.CategoryID
            WHERE g.UserID = %s ORDER BY g.StartDate DESC""",
        (user_id,))
    return cur.fetchall()


def delete_goal(cur, user_id, goal_id):
    cur.execute("DELETE FROM GOAL WHERE GoalID = %s AND UserID = %s",
                (goal_id, user_id))


def get_profile(cur, user_id):
    cur.execute(
        """SELECT Fname, Lname, Email, Birthdate,
                  TIMESTAMPDIFF(YEAR, Birthdate, CURDATE()) AS Age
           FROM USERS WHERE UserID = %s""", (user_id,))
    profile = cur.fetchone()
    cur.execute("SELECT Phone FROM USERPHONE WHERE UserID = %s", (user_id,))
    profile["Phones"] = ", ".join(row["Phone"] for row in cur.fetchall())
    cur.execute(
        f"""SELECT COUNT(*) AS Sessions,
                   CAST(COALESCE(SUM({SECONDS}), 0) AS SIGNED) AS Seconds
            FROM ENTRY e WHERE e.UserID = %s AND e.EndTime IS NOT NULL""",
        (user_id,))
    profile.update(cur.fetchone())
    return profile


def update_profile(cur, user_id, fname, lname, phones=""):
    if not fname.strip() or not lname.strip():
        raise ValueError("First and last name are required.")
    cur.execute("UPDATE USERS SET Fname = %s, Lname = %s WHERE UserID = %s",
                (fname.strip(), lname.strip(), user_id))
    cur.execute("DELETE FROM USERPHONE WHERE UserID = %s", (user_id,))
    for phone in {p.strip() for p in phones.split(",") if p.strip()}:
        cur.execute("INSERT INTO USERPHONE (UserID, Phone) VALUES (%s, %s)",
                    (user_id, phone))


def leaderboard(cur):
    """Compare today plus six days with the preceding seven days (read-only)."""
    cur.execute(
        f"""SELECT u.UserID, u.Fname, LEFT(u.Lname, 1) AS Initial,
                   CAST(COALESCE(SUM(CASE
                       WHEN e.StartTime >= CURDATE() - INTERVAL 6 DAY
                       THEN {SECONDS} ELSE 0 END), 0) AS SIGNED) AS Seconds,
                   CAST(COALESCE(SUM(CASE
                       WHEN e.StartTime < CURDATE() - INTERVAL 6 DAY
                       THEN {SECONDS} ELSE 0 END), 0) AS SIGNED) AS PreviousSeconds
            FROM USERS u
            LEFT JOIN ENTRY e ON e.UserID = u.UserID AND e.EndTime IS NOT NULL
                 AND e.StartTime >= CURDATE() - INTERVAL 13 DAY
                 AND e.StartTime < CURDATE() + INTERVAL 1 DAY
            GROUP BY u.UserID, u.Fname, u.Lname
            ORDER BY Seconds DESC, u.Fname""")
    return cur.fetchall()


ACTIONS = {f.__name__: f for f in (
    add_goal, list_goals, delete_goal, get_profile, update_profile, leaderboard)}

def set_goal(cur, user_id, entry_id, goal_id):
    cur.execute(
        """UPDATE ENTRY e
           JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
           JOIN GOAL g ON g.GoalID = %s AND g.UserID = e.UserID
                AND g.CategoryID = a.CategoryID
           SET e.GoalID = g.GoalID
           WHERE e.EntryID = %s AND e.UserID = %s""",
        (goal_id, entry_id, user_id))


ACTIONS["set_goal"] = set_goal


def history(cur, user_id):
    cur.execute(
        f"""SELECT e.EntryID, e.Notes, e.StartTime, e.EndTime, a.Name AS Task, c.Name AS Course,
                   g.Name AS Goal, CAST({SECONDS} AS SIGNED) AS Seconds
            FROM ENTRY e
            JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
            JOIN CATEGORY c ON c.CategoryID = a.CategoryID
            LEFT JOIN GOAL g ON g.GoalID = e.GoalID
            WHERE e.UserID = %s AND e.EndTime IS NOT NULL
            ORDER BY e.StartTime DESC""",
        (user_id,))
    return cur.fetchall()


def save_note(cur, user_id, entry_id, note):
    cur.execute("UPDATE ENTRY SET Notes = %s WHERE EntryID = %s AND UserID = %s",
                (note.strip() or None, entry_id, user_id))


ACTIONS.update(history=history, save_note=save_note)


def rename_session(cur, user_id, entry_id, task):
    task = task.strip()
    if not task:
        raise ValueError("The name can't be empty.")
    cur.execute(
        """SELECT a.CategoryID FROM ENTRY e
           JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
           WHERE e.EntryID = %s AND e.UserID = %s""",
        (entry_id, user_id))
    category_id = cur.fetchone()["CategoryID"]
    cur.execute("SELECT ActivityID FROM ACTIVITY WHERE Name = %s AND CategoryID = %s",
                (task, category_id))
    found = cur.fetchall()
    if found:
        activity_id = found[0]["ActivityID"]
    else:
        cur.execute("INSERT INTO ACTIVITY (Name, CategoryID) VALUES (%s, %s)",
                    (task, category_id))
        activity_id = cur.lastrowid
    cur.execute("UPDATE ENTRY SET ActivityID = %s WHERE EntryID = %s AND UserID = %s",
                (activity_id, entry_id, user_id))


def delete_session(cur, user_id, entry_id):
    # its breaks and topic tags are removed by ON DELETE CASCADE
    cur.execute("DELETE FROM ENTRY WHERE EntryID = %s AND UserID = %s "
                "AND EndTime IS NOT NULL", (entry_id, user_id))


ACTIONS.update(rename_session=rename_session, delete_session=delete_session)


def update_session_end(cur, user_id, entry_id, end_time):
    try:
        end = datetime.fromisoformat(end_time)
        if end.tzinfo is not None or end.microsecond:
            raise ValueError()
    except (TypeError, ValueError):
        raise ValueError("Enter a valid end date and time.") from None

    cur.execute(
        """SELECT StartTime, NOW() AS CurrentTime FROM ENTRY
           WHERE EntryID = %s AND UserID = %s AND EndTime IS NOT NULL
           FOR UPDATE""", (entry_id, user_id))
    session = cur.fetchone()
    if not session:
        raise ValueError("Finished session not found.")
    if end <= session["StartTime"]:
        raise ValueError("The end time must be after the start time.")
    if end > session["CurrentTime"]:
        raise ValueError("The end time cannot be in the future.")

    # Keep breaks within the corrected session; db.py commits these changes together.
    cur.execute("DELETE FROM BREAK WHERE EntryID = %s AND StartTime >= %s",
                (entry_id, end))
    cur.execute(
        """UPDATE BREAK SET EndTime = %s WHERE EntryID = %s
           AND (EndTime > %s OR EndTime IS NULL)""", (end, entry_id, end))
    cur.execute("UPDATE ENTRY SET EndTime = %s WHERE EntryID = %s AND UserID = %s",
                (end, entry_id, user_id))


ACTIONS["update_session_end"] = update_session_end


def session_details(cur, user_id, entry_id):
    """Return a finished session and its breaks, scoped to its owner."""
    cur.execute(
        """SELECT e.EntryID, a.Name AS Task, c.Name AS Course,
                  e.StartTime, e.EndTime
           FROM ENTRY e JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
           JOIN CATEGORY c ON c.CategoryID = a.CategoryID
           WHERE e.EntryID = %s AND e.UserID = %s AND e.EndTime IS NOT NULL""",
        (entry_id, user_id))
    session = cur.fetchone()
    if not session:
        raise ValueError("Finished session not found.")
    cur.execute(
        """SELECT StartTime, EndTime FROM BREAK
           WHERE EntryID = %s ORDER BY StartTime, BreakID""", (entry_id,))
    breaks = cur.fetchall()
    elapsed = int((session["EndTime"] - session["StartTime"]).total_seconds())
    for pause in breaks:
        start = max(pause["StartTime"], session["StartTime"])
        end = min(pause["EndTime"] or session["EndTime"], session["EndTime"])
        pause["Seconds"] = max(0, int((end - start).total_seconds()))
    paused = sum(pause["Seconds"] for pause in breaks)
    return {**session, "ElapsedSeconds": elapsed, "BreakSeconds": paused,
            "Seconds": max(0, elapsed - paused), "Breaks": breaks}


ACTIONS["session_details"] = session_details
