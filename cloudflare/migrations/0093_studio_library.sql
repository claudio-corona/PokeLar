CREATE TABLE studio_templates (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 revision INTEGER NOT NULL DEFAULT 1,
 document TEXT NOT NULL CHECK(json_valid(document))
);
CREATE INDEX studio_templates_campaign ON studio_templates(campaign,id);
INSERT INTO studio_templates(campaign,document) SELECT campaign,document FROM studio_maps;
