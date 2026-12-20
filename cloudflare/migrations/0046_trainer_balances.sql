CREATE TABLE trainer_balances (
 campaign TEXT NOT NULL,
 trainer INTEGER NOT NULL,
 pokedollars INTEGER NOT NULL CHECK(pokedollars BETWEEN 0 AND 9007199254740991),
 PRIMARY KEY(campaign,trainer),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
