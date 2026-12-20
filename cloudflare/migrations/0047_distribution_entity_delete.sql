CREATE TRIGGER remove_scene_distribution_dependencies BEFORE DELETE ON scene_entity_instances
WHEN EXISTS(SELECT 1 FROM scene_distribution_stations
  WHERE campaign=OLD.campaign AND entity_id=OLD.entity)
BEGIN
 SELECT RAISE(ABORT,'legacy_distribution_read_only')
 WHERE EXISTS(SELECT 1 FROM scene_distribution_stations
   WHERE campaign=OLD.campaign AND entity_id=OLD.entity AND legacy_source IS NOT NULL)
 OR EXISTS(SELECT 1 FROM scene_distribution_stock
   WHERE campaign=OLD.campaign AND entity_id=OLD.entity AND legacy_source IS NOT NULL);
 DELETE FROM scene_distribution_stock WHERE campaign=OLD.campaign AND entity_id=OLD.entity;
 DELETE FROM scene_distribution_stations WHERE campaign=OLD.campaign AND entity_id=OLD.entity;
END;
