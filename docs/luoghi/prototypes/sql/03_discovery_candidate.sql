-- CANDIDATO G1/G2, NON ESEGUIRE DAL BRANCH docs.
-- Distinguere il default nascosto (non ancora scoperto) dal veto live del Master.
-- Default conservativo per nuove colonne, nessuna rivelazione delle righe esistenti.
ALTER TABLE locations ADD COLUMN IF NOT EXISTS discovery_blocked TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE location_map_areas ADD COLUMN IF NOT EXISTS discovery_blocked TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE location_visibility ADD COLUMN IF NOT EXISTS discovery_blocked_override TINYINT(1) NULL;
-- Solo ACL location_id/area_id: NULL eredita il veto di gruppo, 0 revoca esplicita,
-- 1 veto individuale. Validare il bersaglio e la coerenza con visibility nel server.
-- Un hide live imposta anche hidden; un reveal live revoca il veto. Una modifica
-- iniziale di editor non equivale a un hide live. Mai cancellare identity_known/masked
-- per implementare un comando di gruppo. Nessuna riscrittura delle ACL storiche.
