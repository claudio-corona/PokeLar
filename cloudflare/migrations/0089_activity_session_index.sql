-- Training uses UUIDs and REPAIR uses numeric strings. Keep the public records
-- cursor numeric and stable without changing the IDs used to resume a session.
CREATE TABLE activity_session_index (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign TEXT NOT NULL REFERENCES campaigns(id),
  operation TEXT NOT NULL UNIQUE REFERENCES as_operations(id) ON DELETE CASCADE
);
CREATE INDEX activity_session_page ON activity_session_index(campaign,id);
INSERT INTO activity_session_index(campaign,operation)
  SELECT campaign,id FROM as_operations WHERE kind IN ('pokemon_training','repair')
  ORDER BY created_at,rowid;
CREATE TRIGGER index_activity_session AFTER INSERT ON as_operations
WHEN NEW.kind IN ('pokemon_training','repair')
BEGIN
  INSERT INTO activity_session_index(campaign,operation) VALUES(NEW.campaign,NEW.id);
END;
