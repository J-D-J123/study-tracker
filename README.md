<div align="center">

  <img src="https://github.com/J-D-J123/study-tracker/blob/main/electron/icons/hour-glass-no-bg.png" alt="Hour Glass logo" width="140">

  <h1>Hour Glass</h1>

  <p>
    See where your study hours go.
    <br />
    <a href="#setup"><strong>Get it running »</strong></a>
  </p>

![Electron](https://img.shields.io/badge/Electron-344e41?style=for-the-badge&logo=electron&logoColor=white)
![Python](https://img.shields.io/badge/Python-3a5a40?style=for-the-badge&logo=python&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-588157?style=for-the-badge&logo=mysql&logoColor=white)

</div>


# Hour Glass
TlDr; A desktop app that tracks your study time by course. 

The application allows users to log how much time they spend on specific activities, such as tracking study sessions by subject and many more examples. To make this work, the database must store users, activities, categories, and time entries. 

The schema is designed around several functional requirements. First, users must be able to record a study session, including pausing it to take a break and resuming it later if the user chooses to. Second, users can label each session with what they studied so they can look back and see how their time was spent and on what material. Finally, users can set goals, such as preparing for an upcoming exam or studying a certain number of hours each day.  

## Setup 
`phase3.sql` is for a fresh installation only. It does not reset an existing
database. Do not source it as an upgrade script.

Run these from the 'electron' folder. `npm start` automatically starts the Python
backend using this folder's `.venv` when available and waits for a successful
database connection before opening the app. Startup failures show an error
instead of opening an unusable dashboard. You can set `HOURGLASS_PYTHON` to
another Python executable if needed.

### On Windows 

1. Install dependencies

```powershell
npm install
python -m venv .venv
.venv\Scripts\pip install mysql-connector-python
```

2. Open MySQL with `mysql -u root -p`, then replace `password` with your own unique password.

```sql
source phase3.sql
CREATE USER 'hourglass'@'localhost' IDENTIFIED BY 'your_password';
GRANT SELECT, INSERT, UPDATE, DELETE ON study_tracker.* TO 'hourglass'@'localhost';
exit
```

3. Start the app via PowerShell

```powershell
$env:HOURGLASS_DB_PASSWORD='your_password'
npm start
```


### On Mac / Linux

1. Install Dependencies
```bash 
    npm install 
    python3 -m venv .venv 
    .venv/bin/pip install mysql-connector-python
```

2. Open MySQL with 'sudo mysql', then switch the 'password' phrase and replace with your own custom password. 

```sql
   source phase3.sql
   CREATE USER 'hourglass'@'localhost' IDENTIFIED BY 'your_password';
   GRANT SELECT, INSERT, UPDATE, DELETE ON study_tracker.* TO 'hourglass'@'localhost';
```

3. Start the App
```bash 
    source .venv/bin/activate
    export HOURGLASS_DB_PASSWORD='your_password'
    npm start
```

### Remembering the database connection

For launches without a terminal environment, copy `electron/db-config.example.json`
to `electron/db-config.json` and enter your MySQL `hourglass` account's password
in the `password` field. This local file is ignored by Git and contains the
password in plain text; keep it private. Environment variables
`HOURGLASS_DB_HOST`, `HOURGLASS_DB_USER`, and `HOURGLASS_DB_PASSWORD` take precedence.
Restart the app after changing the configuration.

An error saying `using password: NO` means no password was provided to MySQL.
Python is running; supply the existing database password using either method above.

### Interactive demo

Open **Demo** before signing in to try the actual dashboard, timer, courses,
History, goals, leaderboard, and profile with sample data. Demo changes stay in
memory and never reach MySQL. **Reset demo** starts over; **Create an account**
opens registration in the real app.

### Optional sign-in key

No database changes or migrations are needed. Key registration, expiration, and
revocation are stored locally in the app’s user-data folder.

Restart the app after upgrading. Select **Save a sign-in key after login or
registration**, or open your profile and choose **Save a key file**. Choose a new
`.hgkey` file on your computer or a USB drive. Hour Glass remembers its location
and checks it at launch. If a drive's location changes, use **Sign in with a key
file** to select it again.

Keys use the operating system's secure storage and work with the original
computer/system account. Linux requires an unlocked supported keyring; the
plaintext fallback is refused. The key contains a random credential, and the device stores its SHA-256 hash. After local key validation, the app uses
the existing email login to load the account. Keys expire after 90 days. Profile settings
can revoke keys registered on this device, including a lost USB key. Logging out disables automatic
sign-in until a key is selected again. Disconnecting a drive does not end an
already-open session.

The existing email-only login remains unchanged. Device keys add convenience;
they do not replace the need for stronger account verification in a deployed app.

### leaderbaord sharing and automatic sync

Publishing now follows this path:

```text
Local MySQL → desktop Python sender → https://74.208.19.56:8443 → Supabase
```

Accounts, authentication, courses, sessions, breaks and study history stay in
local MySQL. The server hosts only an authenticated publishing relay. It runs as
`hourglass-relay.service`, starts on boot and keeps the Supabase secret key in
`/etc/hourglass-relay/relay.env`. The SSH root password is not stored in the
application, deployment files or configuration.

Restart Hour Glass completely after this update. The app starts its small Python
sender when `electron/.env.relay` is configured. In **leaderbaord** or profile
settings, enable **Share my study time** to publish your existing completed study
time. Ending, correcting or deleting a session queues updated totals in the same
MySQL transaction. Profile renames and shared course deletion also queue updates.
The sender checks the queue every five seconds and retries failures. **Sync now**
queues a retry; it never bypasses consent. Opt-out queues public profile removal
without deleting study history. The app/sender must be running with internet
access to deliver new updates and removals; the relay cannot read local MySQL
while the desktop is offline.

The sender calculates totals from MySQL, subtracts breaks, excludes running
sessions and clips cross-week sessions and breaks at Monday 00:00 UTC. It sends
only a public UUID, first name and last initial, aggregate study times, consent,
week and revision. No email, birthdate, phone, courses or individual sessions are
sent. The relay validates payloads, enforces publisher ownership, rejects stale
revisions and restricts Supabase writes to its server-side key. Because MySQL is
local, a modified client or database can falsify its own totals; this relay is
not an independent anti-cheating authority. The existing email-only local login
is unchanged.

`electron/.env` contains only the public Supabase read configuration. The
Git-ignored, owner-readable `electron/.env.relay` contains the relay URL and a
limited credential for this desktop. The public certificate at
`electron/certs/relay.pem` verifies the IP-based HTTPS endpoint; TLS verification
is never disabled. The old local `.env.publisher` secret file has been removed.
Do not distribute this desktop's relay credential to other installations: use
[server/README.md](server/README.md) to provision separate publishers.

The deployed server keeps only hashed publisher credentials, profile ownership,
revision/week metadata and payload hashes in SQLite. Supabase continues to store
the public profiles. The server's existing applications and database services
are unchanged. Public leaderboard reads continue directly through Supabase RLS.

For a fresh MySQL setup, use `phase3.sql`. For an existing installation missing
these fields, apply `migrations/001_leaderboard_opt_in.sql` followed by
`migrations/002_leaderboard_sync.sql` using an administrator. These migrations
preserve history and never opt users in automatically. Both are already applied
to this local database; the relay change needs no additional MySQL migration.

Existing MySQL DATETIME values use the local study clock. The sender defaults to
`America/Chicago`, matching the inspected database's CST clock. Set
`HOURGLASS_STUDY_TIMEZONE` if stored dates use another timezone. On platforms
without IANA timezone data, install `tzdata` in the Python environment.

Schema-only inspection:

```bash
# From electron:
.venv/bin/python backend/export_schema.py > /tmp/hourglass-active-schema.sql
```

Checks:

```bash
node --test electron/tests/*.test.js
python3 -m unittest discover -s electron/backend/tests -v
```
