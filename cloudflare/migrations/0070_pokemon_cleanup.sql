-- Keep deletion blocked for training operations still open at the source cutover.
CREATE TABLE pokemon_training_locks (
  campaign TEXT NOT NULL, pokemon INTEGER NOT NULL,
  PRIMARY KEY(campaign,pokemon),
  FOREIGN KEY(campaign,pokemon) REFERENCES admin_pokemon(campaign,pokemon)
);

-- Run only when the guarded deletion succeeds. Historical events, receipts,
-- Pokédex discoveries and the contents of the trainer's bag remain intact.
CREATE TRIGGER admin_pokemon_cleanup BEFORE DELETE ON admin_pokemon
BEGIN
  DELETE FROM wild_profiles WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM profiles WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM holders WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM dex_members WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM dex_targets WHERE campaign=OLD.campaign AND CAST(target->>'$.pokemonId' AS INTEGER)=OLD.pokemon;
  DELETE FROM scene_move_receipts WHERE campaign=OLD.campaign AND pokemon_id=OLD.pokemon AND status='pending';
  DELETE FROM locked_wounds WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM battle_shadow_wounds WHERE campaign=OLD.campaign AND pokemon_id=OLD.pokemon;
  DELETE FROM battle_condition_state WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM item_progression WHERE campaign=OLD.campaign AND kind='pokemon' AND subject=OLD.pokemon;
  DELETE FROM defensive_traits WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM vital_traits WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  DELETE FROM pokemon_happiness_baseline WHERE campaign=OLD.campaign AND pokemon=OLD.pokemon;
  UPDATE campaign_clock SET revision=revision+1,effects=(
    SELECT json_group_array(json(value)) FROM json_each(effects)
    WHERE CAST(value->>'$.pokemon_id' AS INTEGER) IS NOT OLD.pokemon
  ) WHERE campaign=OLD.campaign AND EXISTS (
    SELECT 1 FROM json_each(effects) WHERE CAST(value->>'$.pokemon_id' AS INTEGER)=OLD.pokemon
  );
END;
