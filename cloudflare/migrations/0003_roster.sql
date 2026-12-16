CREATE TABLE roster (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 0,
 state TEXT NOT NULL CHECK(json_valid(state)), PRIMARY KEY(campaign,trainer),
 FOREIGN KEY (campaign,trainer) REFERENCES trainers(campaign,id)
);
