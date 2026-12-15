-- this data is all AI generated 
-- Run only against study_tracker_sample. Re-running fills missing study days.
START TRANSACTION;
SET @seed = (SELECT COUNT(*) = 0 FROM USERS) AND (SELECT COUNT(*) = 0 FROM CATEGORY)
    AND DATABASE() = 'study_tracker_sample';

INSERT INTO USERS (Fname, Lname, Email, Birthdate)
SELECT 'Alex', 'Student', 'alex@example.com', '2004-06-15' WHERE @seed
UNION ALL SELECT 'Jordan', 'Lee', 'jordan@example.com', '2003-09-22' WHERE @seed
UNION ALL SELECT 'Sam', 'Rivera', 'sam@example.com', '2005-02-10' WHERE @seed;

INSERT INTO CATEGORY (Name, Color)
SELECT 'Computer Science', '#457b9d' WHERE @seed
UNION ALL SELECT 'Calculus', '#588157' WHERE @seed
UNION ALL SELECT 'Physics', '#d4a373' WHERE @seed;

INSERT INTO ACTIVITY (Name, Description, CategoryID)
SELECT CONCAT(Name, ' Study'), 'Sample study session', CategoryID
FROM CATEGORY WHERE @seed;

INSERT INTO GOAL (UserID, CategoryID, Name, TargetMinutes, StartDate, EndDate)
SELECT u.UserID, c.CategoryID, CONCAT(c.Name, ' practice'), 240,
       CURRENT_DATE - INTERVAL 6 DAY, CURRENT_DATE + INTERVAL 7 DAY
FROM USERS u CROSS JOIN CATEGORY c WHERE @seed;

-- Ten weeks, with quiet days and heavier project/exam weeks. Existing days
-- are left alone, including sessions edited or added by the user.
INSERT INTO ENTRY (Notes, StartTime, EndTime, ActivityID, UserID, GoalID)
SELECT CASE WHEN MOD(FLOOR(d.days_ago / 7), 4) = 1
            THEN 'Sample: exam preparation and project work.'
            ELSE 'Sample: lecture review and practice problems.' END,
       TIMESTAMP(CURRENT_DATE - INTERVAL d.days_ago DAY,
                 MAKETIME(11 + slot.n * 4, MOD(d.days_ago * 7, 60), 0)),
       TIMESTAMP(CURRENT_DATE - INTERVAL d.days_ago DAY,
                 MAKETIME(11 + slot.n * 4, MOD(d.days_ago * 7, 60), 0))
         + INTERVAL (25 + MOD(u.UserID * 17 + d.days_ago * 13 + slot.n * 19, 65)
           + IF(MOD(FLOOR(d.days_ago / 7), 4) = 1, 30, 0)) MINUTE,
       a.ActivityID, u.UserID, NULL
FROM USERS u
CROSS JOIN (
  SELECT tens.n * 10 + ones.n + 1 AS days_ago
  FROM (SELECT 0 n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
        UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6) tens
  CROSS JOIN (SELECT 0 n UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
        UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
        UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9) ones
) d
CROSS JOIN (SELECT 0 n UNION ALL SELECT 1 UNION ALL SELECT 2) slot
JOIN ACTIVITY a ON a.CategoryID = (
  SELECT CategoryID FROM CATEGORY WHERE Name =
    CASE MOD(d.days_ago + slot.n, 3) WHEN 0 THEN 'Computer Science'
         WHEN 1 THEN 'Calculus' ELSE 'Physics' END
  ORDER BY CategoryID LIMIT 1)
WHERE DATABASE() = 'study_tracker_sample'
  AND u.Email IN ('alex@example.com', 'jordan@example.com', 'sam@example.com')
  AND MOD(d.days_ago + u.UserID, 7) NOT IN (0, 3)
  AND MOD(d.days_ago + u.UserID, 19) NOT IN (0, 1)
  AND slot.n < IF(MOD(FLOOR(d.days_ago / 7), 4) = 1, 3,
                 1 + MOD(d.days_ago + u.UserID, 2))
  AND NOT EXISTS (SELECT 1 FROM ENTRY existing
                  WHERE existing.UserID = u.UserID
                    AND DATE(existing.StartTime) = CURRENT_DATE - INTERVAL d.days_ago DAY);
COMMIT;
