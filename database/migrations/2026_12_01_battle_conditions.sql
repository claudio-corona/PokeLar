ALTER TABLE trainer_pokemon
  MODIFY COLUMN status_condition VARCHAR(255) NOT NULL DEFAULT 'Sano',
  ADD COLUMN IF NOT EXISTS battle_conditions_json LONGTEXT NULL;
