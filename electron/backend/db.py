


import json
import os
import sys

import mysql.connector

db = None

COURSE_COLORS = [
    "#df168b",
    "#588157",
    "#3a86ff",
    "#ff9f1c",
    "#845ec2",
    "#00a896",
    "#e76f51",
    "#577590",
]

def connect():
    global db
    if db is None:
        db = mysql.connector.connect(
            host=os.getenv("HOURGLASS_DB_HOST", "localhost"),
            user=os.getenv("HOURGLASS_DB_USER", "hourglass"),
            password=os.getenv("HOURGLASS_DB_PASSWORD", ""),
            database=os.getenv("HOURGLASS_DB_NAME", "study_tracker"),
        )
    else:
        db.ping(reconnect=True)
    return db


def get_or_create(cur, select_sql, select_args, insert_sql, insert_args):
    cur.execute(select_sql, select_args)
    rows = cur.fetchall()
    if rows:
        return next(iter(rows[0].values()))
    cur.execute(insert_sql, insert_args)
    return cur.lastrowid


# ---------- users ----------

def login(cur, email):
    cur.execute("SELECT UserID, Fname, Lname, Email FROM USERS WHERE Email = %s",
                (email.strip(),))
    user = cur.fetchone()
    if not user:
        raise ValueError("No account with that email.")
    return user


def signup(cur, fname, lname, email, birthdate, phones=""):
    cur.execute(
        "INSERT INTO USERS (Fname, Lname, Email, Birthdate) VALUES (%s, %s, %s, %s)",
        (fname.strip(), lname.strip(), email.strip(), birthdate))
    user_id = cur.lastrowid
    for phone in {p.strip() for p in phones.split(",") if p.strip()}:
        cur.execute("INSERT INTO USERPHONE (UserID, Phone) VALUES (%s, %s)",
                    (user_id, phone))
    return login(cur, email)


# ---------- courses ----------

def list_courses(cur):
    cur.execute("SELECT CategoryID, Name, Color FROM CATEGORY ORDER BY Name")
    return cur.fetchall()


def add_course(cur, name, color=None):
    name = name.strip()
    if not name:
        raise ValueError("Course name is required.")

    if not color:
        cur.execute("SELECT COUNT(*) AS Total FROM CATEGORY")
        count = cur.fetchone()["Total"]
        color = COURSE_COLORS[count % len(COURSE_COLORS)]

    return get_or_create(
        cur,
        "SELECT CategoryID FROM CATEGORY WHERE Name = %s", (name,),
        "INSERT INTO CATEGORY (Name, Color) VALUES (%s, %s)",
        (name, color)
    )


def rename_course(cur, category_id, name):
    name = name.strip()
    if not name:
        raise ValueError("Course name is required.")

    cur.execute(
        "SELECT CategoryID FROM CATEGORY WHERE CategoryID = %s",
        (category_id,)
    )
    if not cur.fetchone():
        raise ValueError("Course not found.")

    cur.execute(
        "UPDATE CATEGORY SET Name = %s WHERE CategoryID = %s",
        (name, category_id)
    )

    return {"success": True}


def update_course_color(cur, category_id, color):
    if color is not None and (
        len(color) != 7 or not color.startswith("#")
    ):
        raise ValueError("Invalid color. Use a hex color.")

    cur.execute(
        "SELECT CategoryID FROM CATEGORY WHERE CategoryID = %s",
        (category_id,)
    )
    if not cur.fetchone():
        raise ValueError("Course not found.")

    cur.execute(
        "UPDATE CATEGORY SET Color = %s WHERE CategoryID = %s",
        (color, category_id)
    )

    return {"success": True}



def delete_course(cur, category_id):
    # Find activities belonging to this course.
    cur.execute(
        "SELECT ActivityID FROM ACTIVITY WHERE CategoryID = %s",
        (category_id,)
    )
    activities = [row["ActivityID"] for row in cur.fetchall()]

    if activities:
        placeholders = ",".join(["%s"] * len(activities))

        # Delete associated study sessions.
        cur.execute(
            f"""DELETE FROM ENTRY
                WHERE ActivityID IN ({placeholders})""",
            tuple(activities)
        )
        # BREAK and TOPICTAG records cascade automatically.

        cur.execute(
            f"DELETE FROM ACTIVITY WHERE ActivityID IN ({placeholders})",
            tuple(activities)
        )

    # Delete goals belonging to this course.
    cur.execute(
        "DELETE FROM GOAL WHERE CategoryID = %s",
        (category_id,)
    )

    # Delete the course.
    cur.execute(
        "DELETE FROM CATEGORY WHERE CategoryID = %s",
        (category_id,)
    )

    if cur.rowcount == 0:
        raise ValueError("Course not found.")

    return {"success": True}



# ---------- sessions ----------

def start_session(cur, user_id, category_id, task=""):
    task = task.strip() or "Study session"
    activity_id = get_or_create(
        cur,
        "SELECT ActivityID FROM ACTIVITY WHERE Name = %s AND CategoryID = %s",
        (task, category_id),
        "INSERT INTO ACTIVITY (Name, CategoryID) VALUES (%s, %s)",
        (task, category_id))
    cur.execute(
        "INSERT INTO ENTRY (StartTime, ActivityID, UserID) VALUES (NOW(), %s, %s)",
        (activity_id, user_id))
    return cur.lastrowid


def pause_session(cur, user_id, entry_id):
    cur.execute(
        """SELECT EntryID FROM ENTRY
           WHERE EntryID = %s AND UserID = %s AND EndTime IS NULL""",
        (entry_id, user_id))
    if not cur.fetchall():
        raise ValueError("No running session to pause.")
    cur.execute(
        """SELECT COALESCE(MAX(BreakID), 0) + 1 AS NextID
           FROM BREAK WHERE EntryID = %s""",
        (entry_id,))
    break_id = cur.fetchone()["NextID"]
    cur.execute(
        "INSERT INTO BREAK (BreakID, StartTime, EntryID) VALUES (%s, NOW(), %s)",
        (break_id, entry_id))
    return break_id


def resume_session(cur, user_id, entry_id):
    owned = """EntryID = %s AND EndTime IS NULL
               AND EntryID IN (SELECT EntryID FROM ENTRY WHERE UserID = %s)"""
    # a break under one second is dropped, since CHECK needs EndTime > StartTime
    cur.execute(f"DELETE FROM BREAK WHERE {owned} AND StartTime >= NOW()",
                (entry_id, user_id))
    cur.execute(f"UPDATE BREAK SET EndTime = NOW() WHERE {owned}",
                (entry_id, user_id))


def stop_session(cur, user_id, entry_id, task=""):
    resume_session(cur, user_id, entry_id)   # close a break if still paused
    task = task.strip()
    if task:
        cur.execute(
            """SELECT a.CategoryID FROM ENTRY e
               JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
               WHERE e.EntryID = %s AND e.UserID = %s""",
            (entry_id, user_id))
        category_id = cur.fetchone()["CategoryID"]
        activity_id = get_or_create(
            cur,
            "SELECT ActivityID FROM ACTIVITY WHERE Name = %s AND CategoryID = %s",
            (task, category_id),
            "INSERT INTO ACTIVITY (Name, CategoryID) VALUES (%s, %s)",
            (task, category_id))
        cur.execute(
            "UPDATE ENTRY SET ActivityID = %s WHERE EntryID = %s AND UserID = %s",
            (activity_id, entry_id, user_id))

    cur.execute(
        """UPDATE ENTRY
           SET EndTime = GREATEST(NOW(), StartTime + INTERVAL 1 SECOND)
           WHERE EntryID = %s AND UserID = %s AND EndTime IS NULL""",
        (entry_id, user_id))
    return cur.rowcount == 1


def get_sessions(cur, user_id, days=7):
    """Finished sessions, newest first. Seconds = end - start - breaks."""
    cur.execute(
        """SELECT e.EntryID, a.Name AS Task, c.Name AS Course, e.StartTime,
                  (SELECT COALESCE(g.Name, CONCAT(g.TargetMinutes, ' min goal'))
                   FROM GOAL g WHERE g.GoalID = e.GoalID) AS Goal,
                  CAST(TIMESTAMPDIFF(SECOND, e.StartTime, e.EndTime)
                       - COALESCE((SELECT SUM(TIMESTAMPDIFF(SECOND, b.StartTime, b.EndTime))
                                   FROM BREAK b WHERE b.EntryID = e.EntryID), 0)
                       AS SIGNED) AS Seconds
           FROM ENTRY e
           JOIN ACTIVITY a ON a.ActivityID = e.ActivityID
           JOIN CATEGORY c ON c.CategoryID = a.CategoryID
           WHERE e.UserID = %s AND e.EndTime IS NOT NULL
                 AND e.StartTime >= CURDATE() - INTERVAL %s DAY
           ORDER BY e.StartTime DESC""",
        (user_id, days - 1))
    return cur.fetchall()


ACTIONS = {f.__name__: f for f in (
    login, signup, list_courses, add_course,
    rename_course, update_course_color, delete_course,
    start_session, pause_session, resume_session,
    stop_session, get_sessions)}


import pages
ACTIONS.update(pages.ACTIONS)


def main():
    for line in sys.stdin:
        request = {}
        try:
            request = json.loads(line)
            conn = connect()
            cur = conn.cursor(dictionary=True)
            try:
                data = ACTIONS[request["action"]](cur, **request.get("args", {}))
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                cur.close()
            reply = {"id": request["id"], "ok": True, "data": data}
        except Exception as err:
            reply = {"id": request.get("id"), "ok": False, "error": str(err)}
        print(json.dumps(reply, default=str), flush=True)


if __name__ == "__main__":
    main()
