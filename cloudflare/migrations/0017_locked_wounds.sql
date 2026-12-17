CREATE TABLE locked_wounds (
 campaign TEXT NOT NULL, wound INTEGER NOT NULL, pokemon INTEGER NOT NULL,
 amount INTEGER NOT NULL CHECK(amount>=0), expires INTEGER,
 PRIMARY KEY(campaign,wound), FOREIGN KEY(campaign) REFERENCES campaigns(id)
);
CREATE INDEX locked_wounds_target ON locked_wounds(campaign,pokemon,expires);
