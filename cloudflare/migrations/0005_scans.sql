CREATE TABLE dex_scans (
 id INTEGER PRIMARY KEY, campaign TEXT NOT NULL, trainer INTEGER NOT NULL,
 species INTEGER REFERENCES species(id), name TEXT NOT NULL, level INTEGER NOT NULL,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
