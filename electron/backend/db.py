"""Reads one JSON request per line on stdin, writes one JSON reply per line on stdout.
Don't print() anything else here, or it will corrupt the replies."""
import json
import os
import sys

import mysql.connector

db = None


def connect():
    global db
    if db is None:
        db = mysql.connector.connect(
            host=os.getenv("HOURGLASS_DB_HOST", "localhost"),
            user=os.getenv("HOURGLASS_DB_USER", "hourglass"),
            password=os.getenv("HOURGLASS_DB_PASSWORD", ""),
            database="study_tracker",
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
    return get_or_create(
        cur,
        "SELECT CategoryID FROM CATEGORY WHERE Name = %s", (name,),
        "INSERT INTO CATEGORY (Name, Color) VALUES (%s, %s)", (name, color))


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


def stop_session(cur, user_id, entry_id, task=""):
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


# Only these can be called from the app
ACTIONS = {f.__name__: f for f in (
    login, signup, list_courses, add_course,
    start_session, stop_session, get_sessions)}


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
