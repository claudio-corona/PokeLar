CREATE TABLE IF NOT EXISTS `archive_folders` (
  `label` VARCHAR(120) NOT NULL PRIMARY KEY,
  `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `archive_folders`
  ADD COLUMN IF NOT EXISTS `visibility` ENUM('restricted','campaign') NOT NULL DEFAULT 'campaign';

CREATE TABLE IF NOT EXISTS `archive_folder_assignments` (
  `folder_label` VARCHAR(120) NOT NULL,
  `trainer_id` BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (`folder_label`, `trainer_id`),
  CONSTRAINT `fk_afa_folder` FOREIGN KEY (`folder_label`) REFERENCES `archive_folders` (`label`) ON DELETE CASCADE,
  CONSTRAINT `fk_afa_trainer` FOREIGN KEY (`trainer_id`) REFERENCES `trainers` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO archive_folders (label)
SELECT DISTINCT folder_label FROM archive_documents
WHERE folder_label IS NOT NULL AND TRIM(folder_label) <> ''
ON DUPLICATE KEY UPDATE label = archive_folders.label;

-- Existing Master assignments take precedence over the legacy campaign flag.
UPDATE archive_documents ad
SET ad.visibility = 'restricted'
WHERE ad.visibility = 'campaign' AND EXISTS (
  SELECT 1 FROM archive_document_assignments ada WHERE ada.document_id = ad.id AND ada.can_copy = 1
);
