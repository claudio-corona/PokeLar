CREATE TABLE held_catalog (
 campaign TEXT REFERENCES campaigns(id), item INTEGER NOT NULL, metadata TEXT NOT NULL CHECK(json_valid(metadata)),
 PRIMARY KEY(campaign,item)
);
CREATE TABLE holders (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, pokemon INTEGER NOT NULL, name TEXT NOT NULL, blocked TEXT,
 PRIMARY KEY(campaign,pokemon), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE TABLE reservations (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, inventory INTEGER NOT NULL, quantity INTEGER NOT NULL,
 PRIMARY KEY(campaign,trainer,inventory), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
