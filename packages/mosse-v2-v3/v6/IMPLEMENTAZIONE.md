# Pokelar V6

Il menu Manovre del Battle Organizer dichiara le azioni degli Allenatori e dei Pokémon. Durante la preparazione si possono registrare Imboscata e Stabilizzare. Aiutare un alleato si aggancia alla dichiarazione di una mossa con precisione rinviata. Il Master registra le resistenze e guida le scelte di Fuga.

I 38 profili ordinari estendono il contratto `mechanics_json`. Cinque gruppi `effects_json` usano il contratto V1. Per i requisiti evolutivi il motore legge i flag booleani `isFinal` o `hasEvolution` da `evolution_json` quando presenti sui dati della specie e della forma corrispondenti. Quando il dato manca, il Master sceglie lo stadio per l’azione. Gli ambienti e la notte si impostano nelle opzioni dell’incontro. I terreni attivi sono disponibili automaticamente nella scelta ambientale.

Lo schema aggiunge le ferite bloccate con scadenza nel tempo di campagna e il registro orario di Stabilizzare. Le ferite letali pregresse rimangono guidate quando manca un conteggio verificato. Il registro conserva l’esito di Stabilizzare senza introdurre mortalità o deterioramento automatico.

## Importazione

1. Rendere disponibile il codice V6.
2. Importare `01_schema_SOLO_DOPO_CODEX.sql` dopo lo schema delle fasi precedenti.
3. Eseguire l’anteprima di `02_seed_SOLO_DOPO_CODEX.sql`. Verificare che i 38 esiti siano pronti o già applicati e che il totale dei conflitti sia zero.
4. Impostare `@applica_v6=1` nel seed e rieseguirlo. I conflitti di identità o di profilo bloccano l’aggiornamento dell'intero pacchetto.

Il runner `tests/moves_v6.py` verifica il seed su MariaDB con solo socket locale e carica i profili col medesimo parser del motore. `02_casi_accettazione.json` conserva i 110 scenari approvati.
