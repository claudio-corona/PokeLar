# Completamento delle mosse ordinarie

L’indice `03_indice_844.csv` comprende le 844 mosse ordinarie secondo il catalogo. Le 613 righe dei manifest precedenti conservano la provenienza del profilo. Le altre 231 righe indicano se bastano le regole comuni, se serve solo un profilo JSON, se interviene una nuova meccanica o se la risoluzione richiede il Master. Le mosse Z e Dynamax sono escluse. Le mosse ordinarie con una clausola Dynamax sono indicizzate per il solo uso ordinario.

`01_profili.json` contiene i 183 profili da installare. Il Master vede le istruzioni nella Console di lotta e annota le decisioni in risoluzione. Le istruzioni coprono, fra l’altro, copie, cambi di forma privi di metadati, azioni fuori dall’arena, opzioni della campagna e ricompense. Per Sonnolalia il motore sorteggia mossa e nemico. Il Master risolve la mossa estratta e annota eventuali incompatibilità fra bersagli, cariche, copie e costi.

## Importazione

Eseguire `02_seed_SOLO_DOPO_CODEX.sql` con il codice aggiornato e le colonne `mechanics_json` ed `effects_json` già disponibili. Il valore predefinito `@applica_finale=0` mostra l’anteprima senza aggiornare le righe. Se tutte le righe sono pronte o già applicate, impostare `@applica_finale=1` nella copia da importare. Una discordanza di ID, slug, bersaglio o profilo occupato blocca l’intero aggiornamento. Una seconda applicazione identica aggiorna zero righe.

`tests/moves_closeout.py` verifica l’indice, il seed e i casi funzionali mirati su MariaDB con accesso da socket locale.
