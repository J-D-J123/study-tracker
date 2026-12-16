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

1a. Easy Install

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```
<!--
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
-->

### On Mac / Linux

1a. Easy Install

```bash
chmod +x setup.sh
./setup.sh
```

<!--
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
-->

## Start after setup

Once setup is complete, use these commands from the `electron` folder for
everyday launches. The scripts select the virtual environment automatically
and prompt for your app database password if `HOURGLASS_DB_PASSWORD` is not
already set. They do not install dependencies or recreate the database.
Make sure MySQL is running first.

### Windows (PowerShell)

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

### macOS / Linux

```bash
bash start.sh
```

### Saved sample MySQL database

To automatically create and fill a separate `study_tracker_sample` database,
run one of these from `electron` (MySQL must be installed and running):

```bash
# macOS / Linux: first-time sample setup and launch
bash setup.sh --sample
# Later launches
bash start.sh --sample
```

```powershell
# Windows: first-time sample setup and launch
powershell -ExecutionPolicy Bypass -File .\setup.ps1 -Sample
# Later launches
powershell -ExecutionPolicy Bypass -File .\start.ps1 -Sample
```

Setup asks you to choose a password for the separate `hourglass_sample` database
user. Use that password for later sample launches. Your regular `study_tracker`
database and its database user are unchanged by sample setup.

Click **Log In** at the top right and enter `alex@example.com` to use saved sample
data. Other sample accounts are `jordan@example.com` and `sam@example.com`.
The database includes three courses, goals, and ten weeks of varied study history for
each account. Changes after signing in are saved in MySQL; the opening demo
still uses temporary data until you sign in.

Study days vary in length, with days off and busier exam/project weeks.
Use the month arrows in **History** to browse earlier months; the dashboard shows
the most recent week. Running sample setup again fills missing sample study days
without replacing existing sessions. To rebuild only the sample
database with fresh dates, use `bash setup.sh --sample --reset` or
`.\setup.ps1 -Sample -Reset`; this asks for confirmation before deleting sample data.
Run the launch script without the sample option to return to your regular database.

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

The app opens directly in the demo so you can try the dashboard, timer, courses,
History, goals, leaderboard, and profile with sample data. Demo changes stay in
memory and never reach MySQL. **Reset demo** starts over. Use **Log In** at the top right to sign in or create an account.

### Optional sign-in key

Restart the app after upgrading. Select **Save a sign-in key after login or
registration**, or open your profile and choose **Save a key file**. Choose a new
`.hgkey` file on your computer or a USB drive. Hour Glass remembers its location
and checks it at launch. If a drive's location changes, use **Sign in with a key
file** to select it again.

Keys use the operating system's secure storage and work with the original
computer/system account. Keys expire after 90 days. Profile settings
can revoke keys registered on this device, including a lost USB key. Logging out disables automatic
sign-in until a key is selected again. Disconnecting a drive does not end an
already-open session.

Checks:

```bash
node --test electron/tests/*.test.js
python3 -m unittest discover -s electron/backend/tests -v
```
