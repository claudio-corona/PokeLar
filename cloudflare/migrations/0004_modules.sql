CREATE TABLE species (
 id INTEGER PRIMARY KEY, dex TEXT, name TEXT, catalog TEXT, form TEXT, base INTEGER, gen INTEGER
);
CREATE INDEX species_number ON species(dex,base);
CREATE TABLE pokedex (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, species INTEGER REFERENCES species(id),
 seen INTEGER NOT NULL, caught INTEGER NOT NULL, notes TEXT,
 PRIMARY KEY(campaign,trainer,species), FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE TABLE dice_rolls (
 id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id TEXT REFERENCES campaigns(id), trainer_id INTEGER,
 user_email TEXT,module_id TEXT,action_name TEXT,dice_count INTEGER,results_json TEXT,successes INTEGER,
 outcome TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX dice_history ON dice_rolls(campaign_id,trainer_id,id);
CREATE TABLE folders (
 campaign TEXT REFERENCES campaigns(id), label TEXT NOT NULL, recipients TEXT NOT NULL, PRIMARY KEY(campaign,label)
);
CREATE TABLE nero (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id), folder TEXT
);
CREATE TABLE documents (
 id INTEGER PRIMARY KEY AUTOINCREMENT, campaign TEXT REFERENCES campaigns(id),
 metadata TEXT NOT NULL, permissions TEXT NOT NULL, file_ref TEXT, rev INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX archive_index ON documents(campaign,id);
CREATE TABLE archive_files (
 campaign TEXT REFERENCES campaigns(id), ref TEXT NOT NULL, object_key TEXT NOT NULL, mime TEXT NOT NULL,
 PRIMARY KEY(campaign,ref)
);
CREATE TABLE uploads (
 id INTEGER PRIMARY KEY AUTOINCREMENT, campaign TEXT REFERENCES campaigns(id), owner TEXT REFERENCES accounts(id),
 kind TEXT NOT NULL, filename TEXT NOT NULL, size INTEGER NOT NULL, object_key TEXT NOT NULL, mime TEXT NOT NULL
);
