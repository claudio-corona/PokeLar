-- Mantiene visibili i messaggi radio storici e distingue quelli privati per Campo Base.
ALTER TABLE `com_messages`
  ADD COLUMN IF NOT EXISTS `recipient_is_base` TINYINT(1) NOT NULL DEFAULT 0 AFTER `recipient_trainer_id`;
