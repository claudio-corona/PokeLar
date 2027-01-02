-- Pulizia della voce di collaudo «Collaudo Enciclopedie» creata durante il
-- collaudo del bootstrap Master. Il catalogo nature è un pool fisso di 25
-- nature ufficiali: la creazione è ora rifiutata dall'API (NATURE_POOL_FIXED)
-- e la voce di prova va rimossa dal catalogo globale.
DELETE FROM catalog_metadata WHERE kind='natures' AND record->>'$.name'='Collaudo Enciclopedie';
DELETE FROM pokemon_natures WHERE name='Collaudo Enciclopedie';