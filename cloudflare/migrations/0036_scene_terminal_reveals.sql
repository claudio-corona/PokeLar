CREATE TABLE scene_terminal_reveals (
 campaign TEXT NOT NULL, entity INTEGER NOT NULL, profile_revision INTEGER NOT NULL,
 account TEXT NOT NULL, trainer INTEGER NOT NULL, document INTEGER NOT NULL, expires INTEGER,
 PRIMARY KEY(campaign,entity,profile_revision,account,trainer,document),
 FOREIGN KEY(campaign,entity) REFERENCES scene_terminal_profiles(campaign,entity)
);
