# Implementazione fase 4

55 profili `mechanics_json` e 7 gruppi aggiuntivi `effects_json`, sul ramo corrente `main`, base `1ef277668d1b33e4b6e2398b817f5b545366e9b8`. Nessun profilo V5/V6 installato. Le istruzioni dell’utente prevalgono sulle proposte del README relative a nuovo ramo e commit per famiglia: un solo commit finale sul ramo corrente.

## Integrazione

- `battle-field-contracts.json`: contratti chiusi e tipizzati delle nuove meccaniche; validazione indipendente da `effects_json`, con fallback esclusivo precedente per profili malformati.
- `battle_field_profiles.php`: installazione per azione/destinatario, contatori senza rinnovo, ambiti globali/lato/personali, rimozioni selettive e scambio atomico dei record di lato, overlay degli attributi, scudi, iniziativa, tick e pulizia. Riutilizza `state.effects`, ordine/round, gestione PS, condizioni, guarigione ordinaria e Melma.
- `battle_effects.php`: setter unici meteo/terreno, trappole d’ingresso comuni (anche per abilità e strumenti), rilevamento ingresso e cambio identità nello stesso slot, bonus e immunità, Reazione condizionata, deviazione legale. Le entrate si fermano al KO e rileggono la scheda tra gli effetti. Nessun tiro trappole al semplice refresh.
- `battle_protection.php` e `battle_routes.php`: Sostituto condiviso con costo separato dal destinatario, 2 PS e difese fotografate, assorbimento senza trabocco, bypass Sonoro; scudi con predicati distinti per danno e aggiunte; Breccia/Psicozanna senza mutazioni in preview e rimozione soltanto alla conferma valida.
- `battle_rules.php`/`battle_conditions.php`: terreni e meteo nei percorsi esistenti, Mirabilzona sulle basi di difesa senza perdere modificatori, Ventoincoda come overlay senza cancellare buff sottostanti, prevenzione delle nuove riduzioni/condizioni e tick senza rinnovo.
- Controlli Silph aggiunti soltanto per conferma ambiente, attivazione volontaria della cura/seme, eccezioni Sostituto, rimozione terreno globale, precedenza rispetto a Distortozona e classificazione salto/volo. Nessun consenso preimpostato; scelte azzerate al cambio azione/mossa. Deviazioni concorrenti si scelgono tramite il selettore bersaglio esistente, fra destinatari legali.

Fiammapatto è globale, dura quattro round incluso quello di applicazione, non viene trasferito da Cambiocampo. Parassiseme identifica fonte e bersaglio per Pokémon ID: il danno continua se la fonte si ritira, la cura richiede fonte attiva e cosciente e usa il danno effettivo con cap ordinario, ferite normali e sostituzione Melma comune. Riflettore usa Reazione 3 già presente nel catalogo, dura il round e conserva legalità/portata e attacchi ad area.

## Ambiguità residue bloccate esplicitamente

Il pacchetto non stabilisce queste precedenze: non è stata inventata una regola.

1. **Gravità con Mangiaterra**: la rimozione di immunità Volante/Levitazione e strumenti è operativa; un danno Terra verso Mangiaterra sotto Gravità viene rifiutato con messaggio esplicito di interazione non pronta. Lettura della scheda e altre azioni rimangono disponibili. Non si presume l’annullamento di un assorbimento da abilità.
2. **Pioggiaplasma con Normalità/Pelli**: la conversione delle mosse di danno Normali è operativa; il conflitto con una conversione dell’abilità viene segnalato e rifiutato durante precisione/danno. Supporto e altre mosse restano disponibili. La proiezione non modifica lo stato e non rende il combattimento illeggibile.
3. **Parassiseme da fonti differenti sullo stesso bersaglio**: il primo seme funziona; un secondo proveniente da altro Pokémon è rifiutato esplicitamente, senza spesa né sovrapposizione di tick. Serve decisione Master su sostituzione o coesistenza.

Gli altri casi indicati come guidati nel pacchetto dispongono di controlli espliciti. La conferma eccezionale di Sostituto non aggiunge una regola generale di sopravvivenza al KO; la pulizia ordinaria conserva le regole del combattente svenuto. Mirabilzona usa la modalità difesa già registrata (`tabletop` o opzionale).

## Verifica riproducibile

- `python3 tests/move_fields_v4.py`: 89 identificativi di accettazione, esecuzione dei 55 profili nel risolutore confermato/fallito/annullato, duplicati, tick/reload, protezioni, rimozioni, WP, strumenti e guardie delle ambiguità.
- Il runner usa MariaDB temporaneo, socket locale e `skip_networking=1`: flag seed 0, doppio gate, applicazione 55+7, replay, conflitti identità/profilo e fingerprint invariati dei 211 profili V1, 54 V2 e 46 V3.
- `python3 tests/move_fields_v4_ui.py`: controlli Master reali React/Playwright, payload delle sei conferme e classificazione Gravità sì/no senza default.
- Regressioni pertinenti: 40 casi V2, 49 V3 e selezione abilità (unità e HTTP autenticato); assorbimenti V2 rieseguiti dopo l’estensione condivisa Melma.
- TypeScript e sintassi PHP; una sola build finale Vite.

## SQL da importare manualmente

`03_seed_SOLO_DOPO_CODEX.sql`, intero file, dopo disponibilità del motore compatibile. Rimane identico al pacchetto approvato, con `@applica := 0` e `@motore_compatibile := 0`: entrambi i flag devono essere abilitati dall’operatore per applicare il seed. Richiede lo schema `mechanics_json`/`effects_json` già installato; non crea nuove colonne. Nessun SQL è stato eseguito in produzione.
