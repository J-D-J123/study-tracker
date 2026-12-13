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
Run these from the 'electron' folder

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
    .venv/bin/pip install mysql-connector python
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

### Interactive demo

Open **Demo** before signing in to try the actual dashboard, timer, courses,
History, goals, leaderboard, and profile with sample data. Demo changes stay in
memory and never reach MySQL. **Reset demo** starts over; **Create an account**
opens registration in the real app.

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
