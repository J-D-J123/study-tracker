-- CMP_SC 3380 - Phase 3 
-- Author: Joey Johnson (JDJQWN) 
-- RDBMS Used: MYSQL 
-- --------------------------------
-- Assumptions
-- 1. UserID, CategoryID, ActivityID, GoalID, EntryID and TopicID are
--      generated automatically via AUTO_INCREMENT.
-- 2. A user can have more than one phone number (USERPHONE).
-- 3. Age is calculated from Birthdate (3NF).
-- 4. Duration is calculated as
--      EndTime - StartTime - total break time (3NF).
-- 5. An ENTRY with EndTime = NULL is a study session still in progress.
-- 6. A BREAK belongs to one ENTRY 
-- 7. EndTime must be after StartTime, and TargetMinutes must be > 0.
-- 8. Deleting a user deletes their phones, goals, entries, breaks
--      and topic tags (ON DELETE CASCADE).
-- ----

-- Fresh installation only. Never drop an existing database here.
-- For an existing installation, apply the reviewed migrations instead.
CREATE DATABASE IF NOT EXISTS study_tracker;
USE study_tracker; 

-- ---
-- TABLES 
-- --


CREATE TABLE USERS (

    UserID      INT NOT NULL AUTO_INCREMENT,
    Fname       VARCHAR(20) NOT NULL, 
    Lname       VARCHAR(20) NOT NULL, 
    Email       VARCHAR(50) NOT NULL UNIQUE, 
    Birthdate   DATE NOT NULL,

    -- Public leaderboard participation requires explicit consent.
    LeaderboardOptIn BOOLEAN NOT NULL DEFAULT FALSE,

    -- primary key
    PRIMARY KEY (UserID)
);


CREATE TABLE LEADERBOARD_SYNC (
    UserID INT NOT NULL,
    PublicID CHAR(36) NOT NULL UNIQUE,
    Revision BIGINT NOT NULL DEFAULT 1,
    SyncedRevision BIGINT NOT NULL DEFAULT 0,
    SyncedOptIn BOOLEAN NOT NULL DEFAULT FALSE,
    WeekStart DATE NULL,
    LastSyncedAt DATETIME NULL,
    LastError VARCHAR(255) NULL,
    PRIMARY KEY (UserID),
    FOREIGN KEY (UserID) REFERENCES USERS (UserID) ON DELETE CASCADE
);

CREATE TABLE USERPHONE (

    UserID      INT NOT NULL, 
    Phone       VARCHAR(20) NOT NULL, 

    -- keys relations
    PRIMARY KEY (UserID, Phone),
    FOREIGN KEY (UserID) REFERENCES USERS (UserID) ON DELETE CASCADE

);

CREATE TABLE CATEGORY (

    CategoryID  INT NOT NULL AUTO_INCREMENT, 
    Name        VARCHAR(50) NOT NULL, 
    Color       CHAR(7) NULL, 

    --  primary key 
    PRIMARY KEY (CategoryID) 

);

CREATE TABLE ACTIVITY (

    ActivityID  INT NOT NULL AUTO_INCREMENT, 
    Name        VARCHAR(100) NOT NULL, 
    Description VARCHAR(255) NULL, 
    CategoryID  INT NOT NULL, 
    
    -- keys relations
    PRIMARY KEY (ActivityID), 
    FOREIGN KEY (CategoryID) REFERENCES CATEGORY (CategoryID) 

);

CREATE TABLE GOAL (

    GoalID          INT NOT NULL AUTO_INCREMENT, 
    UserID          INT NOT NULL, 
    CategoryID      INT NOT NULL, 
    TargetMinutes   INT NOT NULL CHECK (TargetMinutes > 0 ), 
    StartDate       DATE NOT NULL, 
    EndDate         DATE NULL, 
    Name            VARCHAR(50) NULL,

    -- keys relations
    PRIMARY KEY (GoalID), 
    FOREIGN KEY (UserID) REFERENCES USERS (UserID) ON DELETE CASCADE, 
    FOREIGN KEY (CategoryID) REFERENCES CATEGORY (CategoryID)
);

CREATE TABLE ENTRY (

    EntryID     INT NOT NULL AUTO_INCREMENT, 
    Notes       VARCHAR(255) NULL, 
    StartTime   DATETIME NOT NULL, 
    EndTime     DATETIME NULL, 
    ActivityID  INT NOT NULL, 
    UserID      INT NOT NULL, 
    GoalID      INT NULL, 

    -- keys relations & checks 
    PRIMARY KEY (EntryID), 
    FOREIGN KEY (UserID) REFERENCES USERS(UserID) ON DELETE CASCADE, 
    FOREIGN KEY (ActivityID) REFERENCES ACTIVITY (ActivityID), 
    FOREIGN KEY (GoalID) REFERENCES GOAL (GoalID) ON DELETE SET NULL, 
    CHECK (EndTime IS NULL OR EndTime > StartTime)
);

CREATE TABLE BREAK (

    BreakID INT NOT NULL, 
    StartTime DATETIME NOT NULL, 
    EndTime DATETIME NULL, 
    EntryID INT NOT NULL, 

    -- keys relations & checks 
    PRIMARY KEY (EntryID, BreakID), 
    FOREIGN KEY (EntryID) REFERENCES ENTRY (EntryID) ON DELETE CASCADE, 
    CHECK (EndTime IS NULL OR EndTime > StartTime)
); 

CREATE TABLE TOPIC (

    TopicID INT NOT NULL AUTO_INCREMENT, 
    Label VARCHAR(50) NOT NULL UNIQUE, 

    -- keys relations & checks 
    PRIMARY KEY (TopicID)
);

CREATE TABLE TOPICTAG (

    EntryID INT NOT NULL, 
    TopicID INT NOT NULL, 

    -- keys relations & checks 
    PRIMARY KEY (EntryID, TopicID), 
    FOREIGN KEY (EntryID) REFERENCES ENTRY (EntryID) ON DELETE CASCADE, 
    FOREIGN KEY (TopicID) REFERENCES TOPIC (TopicID)
);  

-- end of phase3.sql 
