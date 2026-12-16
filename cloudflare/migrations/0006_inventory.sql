CREATE TABLE imports (name TEXT PRIMARY KEY, completed TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE bags (
 campaign TEXT NOT NULL, trainer INTEGER NOT NULL, token TEXT NOT NULL,
 items TEXT NOT NULL CHECK(json_valid(items)), PRIMARY KEY(campaign,trainer),
 FOREIGN KEY(campaign,trainer) REFERENCES trainers(campaign,id)
);
CREATE TABLE rules (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id),
 settings TEXT NOT NULL CHECK(json_valid(settings))
);
CREATE TABLE teaching_items (id INTEGER PRIMARY KEY, profile TEXT);
CREATE TABLE teaching_moves (id INTEGER PRIMARY KEY, category TEXT, power TEXT);
