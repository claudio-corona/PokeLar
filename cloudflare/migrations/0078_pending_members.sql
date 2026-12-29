-- An invitation has no PG yet. Rebuild the dependent media grants before
-- replacing the original parent, without disabling foreign key enforcement.
CREATE TABLE members_v2 (
 campaign TEXT NOT NULL REFERENCES campaigns(id), account TEXT NOT NULL REFERENCES accounts(id),
 role TEXT NOT NULL, trainer TEXT, revision TEXT NOT NULL,
 revoked INTEGER NOT NULL DEFAULT 0 CHECK(revoked IN (0,1)),
 pending INTEGER NOT NULL DEFAULT 0 CHECK(pending IN (0,1) AND pending+revoked<=1),
 PRIMARY KEY(campaign,account),
 CHECK((role='master' AND trainer IS NULL AND pending=0)
   OR (role='trainer' AND (trainer IS NOT NULL OR pending=1 OR revoked=1)))
);
INSERT INTO members_v2(campaign,account,role,trainer,revision,revoked)
 SELECT campaign,account,role,trainer,revision,revoked FROM members;
CREATE TABLE resources_v2 (
 campaign TEXT NOT NULL, account TEXT NOT NULL, context TEXT NOT NULL,
 route TEXT NOT NULL, object_key TEXT NOT NULL, mime TEXT NOT NULL,
 PRIMARY KEY(campaign,account,context,route),
 FOREIGN KEY(campaign,account) REFERENCES members_v2(campaign,account)
);
INSERT INTO resources_v2 SELECT campaign,account,context,route,object_key,mime FROM resources;
DROP VIEW active_members;
DROP TABLE resources;
DROP TABLE members;
ALTER TABLE members_v2 RENAME TO members;
ALTER TABLE resources_v2 RENAME TO resources;
CREATE INDEX account_members ON members(account);
CREATE VIEW active_members AS SELECT campaign,account,role,trainer,revision FROM members WHERE revoked=0 AND pending=0;
