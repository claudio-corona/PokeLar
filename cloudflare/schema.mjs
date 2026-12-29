import {readFileSync,readdirSync} from 'node:fs';
export const groups={
  excludedEffects:['legacy_excluded_effects'],
  campaignHistory:['legacy_campaign_summary','legacy_operations','legacy_closed_effects','legacy_distribution_sources','legacy_distribution_rows'],
  catalogMetadata:['catalog_metadata'],
  pokemonCreation:['pokemon_templates','pokemon_natures','pokeball_catalog'],
  speciesMoves:['species_moves'],
  battleForms:['battle_form_keys'],
  battleSpecies:['battle_species'],
  adminPokemon:['admin_pokemon'],
  wildProfiles:['wild_profiles'],
  trainerSheets:['trainer_sheets'],
  trainingLocks:['pokemon_training_locks'],
  battleConditionState:['battle_condition_state'],
  battleCapture:['battle_capture_catalog'],
  battleCatalogue:['battle_move_catalog','battle_ability_catalog'],
  stock:['teaching_items','teaching_moves','rules','bags'],
  balances:['trainer_balances'],
  equipment:['held_catalog','holders','reservations'],
  team:['team_settings','profiles'],
  power:['campaign_clock','batteries'],
  clock:['trainer_hunger_baseline'],
  wounds:['locked_wounds'],
  defenseTraits:['defensive_traits'],
  vitalsTraits:['vital_traits'],
  happiness:['pokemon_happiness_baseline'],
  itemProgression:['item_progression'],
  locationDirectory:['location_directory','scene_positions','scene_location_acl','scene_maps','scene_map_assets','scene_master_state'],
  locationBattleSubjects:['scene_battle_subjects'],
  portraits:['scene_portraits'],
  machineryMedia:['scene_machinery_media'],
  sceneLoot:['scene_loot_catalog','scene_loot'],
  distribution:['scene_distribution_stations','scene_distribution_stock','scene_distribution_history','scene_distribution_legacy_history'],
  playerMaps:['scene_player_maps'],
  sceneEntities:['scene_entity_models','scene_entity_instances'],
  trainerRollProfiles:['scene_trainer_roll_profiles'],
  terminalProfiles:['scene_terminal_profiles'],
  activities:['activity_windows','activity_budgets','activity_resources'],
  activityMaterials:['activity_materials'],
  activityMaterialCandidates:['activity_material_candidates'],
  activityHistory:['legacy_activity_history','legacy_activity_participants'],
  craftingCatalogue:['crafting_recipe_edits','crafting_stations','crafting_item_refs'],
  cameraAssets:['camera_location_assets'],
  cameraReceipts:['archive_camera_captures'],
  synergies:['synergy_settings','synergy_operations','synergy_request_replays','synergy_responses'],
  dex:['dex_species','dex_members','dex_targets'],
  devices:['module_defs','responses']
};
export function migrate(db){
  db.exec('PRAGMA foreign_keys=ON');
  const dir=new URL('./migrations/',import.meta.url);
  for(const name of readdirSync(dir).filter(n=>/^\d+_\w+\.sql$/.test(n)).sort())
    db.exec(readFileSync(new URL(name,dir),'utf8'));
}
