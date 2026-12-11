# Cinquanta mosse ordinarie aggiuntive

La selezione parte dall’indice di 890 mosse usato dai pacchetti precedenti. L’indice distingue 844 mosse ordinarie. Di queste, 381 non figuravano nei manifest da V1 a V6. La cifra comprende mosse già gestite da regole comuni o dal codice precedente ai profili.

Il manifest `01_profili.json` identifica le 50 mosse selezionate e riporta per ciascuna la pagina di riferimento, il bersaglio, l’effetto dell’indice e i profili da importare. Completano effetti relativi ad attributi (18), Blocco (8), condizioni (6), danno (10) e tipi (8). Sono escluse le mosse Z e Dynamax.

Per Stored Power, Power Trip e Punishment si contano gli aumenti effettivi degli attributi, fino al limite della mossa. I cambi di tipo provvisori e il divieto delle mosse sonore scadono alla chiusura della scena.

## Importazione

Con il codice applicativo già disponibile, eseguire `02_seed_SOLO_DOPO_CODEX.sql` in anteprima. I 50 esiti devono risultare pronti o già applicati e il riepilogo deve indicare zero conflitti. Per applicare il seed, impostare `@applica_50=1` e rieseguirlo. I conflitti di identità, bersaglio o profilo bloccano l’intero aggiornamento. Si usano le colonne `mechanics_json` ed `effects_json` esistenti.

`python tests/moves_50.py` verifica l’anteprima, i conflitti, l’idempotenza e tutte le 50 mosse su MariaDB isolato tramite socket locale.
