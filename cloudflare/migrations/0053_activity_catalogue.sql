CREATE TABLE activity_windows (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 day INTEGER NOT NULL CHECK(day>=0),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 revision INTEGER NOT NULL CHECK(revision>0),
 PRIMARY KEY(campaign,day)
);
CREATE TABLE activity_budgets (
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 day INTEGER NOT NULL CHECK(day>=0),
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 budget INTEGER NOT NULL CHECK(budget BETWEEN 0 AND 2147483647),
 spent INTEGER NOT NULL CHECK(spent BETWEEN 0 AND budget),
 revision INTEGER NOT NULL CHECK(revision>0),
 PRIMARY KEY(campaign,trainer,day),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE TABLE activity_resources (
 campaign TEXT NOT NULL,
 location INTEGER NOT NULL,
 biome TEXT NOT NULL,
 capacity INTEGER,
 remaining INTEGER,
 enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),
 revision INTEGER NOT NULL CHECK(revision>0),
 policies TEXT NOT NULL CHECK(json_valid(policies)),
 materials TEXT NOT NULL CHECK(json_valid(materials)),
 PRIMARY KEY(campaign,location),
 FOREIGN KEY(campaign,location) REFERENCES location_directory(campaign,location) ON DELETE CASCADE,
 CHECK((capacity IS NULL AND remaining IS NULL) OR
       (capacity IS NOT NULL AND remaining IS NOT NULL AND capacity IN (4,8,16,32) AND remaining BETWEEN 0 AND capacity))
);
