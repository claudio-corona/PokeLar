CREATE TABLE soundboards (
 campaign TEXT PRIMARY KEY REFERENCES campaigns(id), revision INTEGER NOT NULL, config TEXT NOT NULL
);
CREATE TABLE audio_places (
 campaign TEXT REFERENCES campaigns(id), id INTEGER, parent INTEGER, name TEXT NOT NULL, PRIMARY KEY(campaign,id)
);
CREATE TABLE audio_positions (
 campaign TEXT REFERENCES campaigns(id), trainer INTEGER, location INTEGER, clocks TEXT NOT NULL DEFAULT '{}',
 PRIMARY KEY(campaign,trainer)
);
CREATE TABLE audio_encounters (
 campaign TEXT REFERENCES campaigns(id), id INTEGER, name TEXT NOT NULL, status TEXT NOT NULL,
 started INTEGER, ended INTEGER, ending TEXT, PRIMARY KEY(campaign,id)
);
CREATE TABLE audio_participants (
 campaign TEXT REFERENCES campaigns(id), battle INTEGER, trainer INTEGER, PRIMARY KEY(campaign,battle,trainer)
);
