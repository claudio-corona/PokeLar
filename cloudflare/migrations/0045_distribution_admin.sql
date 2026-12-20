CREATE TABLE scene_distribution_stations (
 campaign TEXT NOT NULL,
 entity_id INTEGER NOT NULL,
 legacy_source TEXT CHECK(legacy_source IN ('warehouse','mensa')),
 revision INTEGER NOT NULL DEFAULT 0,
 operations_json TEXT NOT NULL CHECK(json_valid(operations_json)),
 accept_unlisted INTEGER NOT NULL CHECK(accept_unlisted IN (0,1)),
 PRIMARY KEY(campaign,entity_id),
 FOREIGN KEY(campaign,entity_id) REFERENCES scene_entity_instances(campaign,entity)
);

CREATE TABLE scene_distribution_stock (
 id INTEGER NOT NULL,
 campaign TEXT NOT NULL,
 entity_id INTEGER NOT NULL,
 item_id INTEGER NOT NULL REFERENCES scene_loot_catalog(item),
 legacy_source TEXT CHECK(legacy_source IN ('warehouse','mensa')),
 stock_qty INTEGER CHECK(stock_qty BETWEEN 0 AND 2147483647),
 available INTEGER NOT NULL CHECK(available IN (0,1)),
 buy_price INTEGER CHECK(buy_price BETWEEN 0 AND 2147483647),
 sell_price INTEGER CHECK(sell_price BETWEEN 0 AND 2147483647),
 delivery TEXT NOT NULL CHECK(delivery IN ('bag','consume','both')),
 revision INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(campaign,id),
 UNIQUE(campaign,entity_id,item_id),
 FOREIGN KEY(campaign,entity_id) REFERENCES scene_distribution_stations(campaign,entity_id)
);

CREATE TABLE scene_distribution_history (
 campaign TEXT NOT NULL,
 id INTEGER NOT NULL,
 entity_id INTEGER NOT NULL,
 actor_user_id TEXT NOT NULL,
 action TEXT NOT NULL,
 event TEXT NOT NULL CHECK(json_valid(event)),
 created_at TEXT NOT NULL,
 request_key TEXT,
 fingerprint TEXT,
 PRIMARY KEY(campaign,id),
 UNIQUE(campaign,entity_id,actor_user_id,request_key)
);
CREATE INDEX scene_distribution_history_page ON scene_distribution_history(campaign,entity_id,id DESC);

CREATE TABLE scene_distribution_legacy_history (
 campaign TEXT NOT NULL REFERENCES campaigns(id),
 source TEXT NOT NULL CHECK(source IN ('warehouse','mensa')),
 id INTEGER NOT NULL,
 record TEXT NOT NULL CHECK(json_valid(record)),
 PRIMARY KEY(campaign,source,id)
);
