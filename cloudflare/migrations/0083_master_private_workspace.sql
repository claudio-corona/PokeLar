CREATE TABLE master_private_workspace(
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 user_account TEXT NOT NULL REFERENCES accounts(id),
 notes TEXT NOT NULL DEFAULT '',
 notes_revision INTEGER NOT NULL DEFAULT 0,
 rolls_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(rolls_json)),
 PRIMARY KEY(campaign,user_account)
);