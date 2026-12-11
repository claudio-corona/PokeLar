-- Relazioni catalogo, Pokémon senza allenatore e bersaglio DEX individuale.
ALTER TABLE `trainer_pokemon` MODIFY COLUMN `trainer_id` BIGINT UNSIGNED NULL;
ALTER TABLE `mensa_items`
  ADD COLUMN IF NOT EXISTS `item_id` BIGINT UNSIGNED NULL,
  ADD CONSTRAINT `fk_mensa_catalog_item` FOREIGN KEY IF NOT EXISTS `fk_mensa_catalog_item` (`item_id`) REFERENCES `items` (`id`) ON DELETE SET NULL;

ALTER TABLE `master_dex_target`
  ADD COLUMN IF NOT EXISTS `trainer_pokemon_id` BIGINT UNSIGNED NULL,
  ADD CONSTRAINT `fk_dex_target_pokemon` FOREIGN KEY IF NOT EXISTS `fk_dex_target_pokemon` (`trainer_pokemon_id`) REFERENCES `trainer_pokemon` (`id`) ON DELETE SET NULL;
