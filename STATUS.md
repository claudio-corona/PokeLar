# PokeLar · Stato

Branch `cloudflare`, riferimento per lo sviluppo. La migrazione Cloudflare è chiusa: qui restano solo i lavori in corso e i problemi aperti. Direttive in [AGENTS](AGENTS.md), attività in [ROADMAP](ROADMAP.md).

## Lavori in corso

| ID | Agente | Ambito occupato |
|---|---|---|
| 4.02, 5.01 | Codex | Map Studio in Regia, mappe riutilizzabili e cataloghi. Riservata 0093_studio_library.sql. |
| 2.04 | Codex | Battle organizer: la bozza da Regia Luoghi è verificata in locale (PG e PNG, visibilità, blocco duplicati, controllo presenze all'avvio); restano il collaudo multiutente e D1 su staging |
| 3.01 | Qwen locale | Progressione (`/api/progression/*`): implementata e verificata localmente, resta il collaudo D1 su staging |
| 3.08 | Qwen locale | Collaudo funzionale su staging (COLLAUDO CLOUDFLARE): lato Master verificato via UI; ripreso collaudo lato giocatore e flussi attività. Catalogo nature reso fisso (creazione rifiutata in UI e API); migrazione 0092 applicata. Creazione Pokémon su staging bloccata dai marker d'import mancanti: migrazione 0094 riservata |
| — | Qwen locale | Migrazione 0094: semina `pokemon_templates` dai profili `dex_species`, sincronizza `pokemon_natures` e completa i marker d'import (pokemonCreation, wildProfiles, trainingLocks); numero riservato dopo verifica su GitHub (0093 assegnata a Codex) |

Registrare solo prese in carico effettive e preservare quelle altrui. Riservare qui numero e ambito prima di introdurre migrazioni D1, dopo verifica dei numeri già assegnati su GitHub.

## Problemi aperti

- Map Studio (4.02, 5.01, 6.01, migrazione 0091) integrato in Luoghi. Cambio 2D/3D verificato in Chromium. Da importare lo ZIP privato in R2 e collaudare con Master e PG. Libreria parziale, modelli e versi dipendono dagli asset disponibili.

- Collaudi D1 su staging da eseguire: 2.04 (battaglie con due profili), 3.01 (progressione), 3.02 (riparazione, raccolta e crafting con due PG), 3.04 (collaudo visivo Luoghi/Entità), 3.05 (CAMERA e ARCHIVE con due PG), 3.06 (dispositivi su D1 LIVE), 3.07 (riconnessione audio su due dispositivi), 1.06 (media e amministrazione), avanzamento orologio (0090).
- 1.07: ri-eseguire la verifica di copertura API dopo le correzioni recenti e chiudere i gap residui; resta da provare la riconciliazione REPAIR con una richiesta reale.
- Attività secondarie (crafting, raccolta, riparazione, riposo, allenamento): contratti client↔Worker verificati; per la decisione funzionale 2027-01-02 (GAME_RULES) qualsiasi Pokémon della squadra è allenabile indipendentemente da posizione e Pokéball, senza dipendenze da scene_positions/followingPokemon; da confermare in collaudo su staging.
- 3.08: collaudo finale applicativo completo (flussi reali per ruolo su desktop e touch).
- 2.01: validazione residua di chiamanti e cataloghi; 2.02: casi selvatici e D1.
- Se su staging `held_catalog` fosse vuoto (import precedente a `cdaba5e`) serve un re-import delle attrezzature.
- Enciclopedie su staging: bootstrap live pubblicata (`4f41e7f`) e verificata via UI Master — Specie 1396, Mosse 890, Abilità 305, Strumenti 412, Nature 25, Legenda mosse 87. Il catalogo nature è un pool fisso: la creazione è bloccata in UI e API (`NATURE_POOL_FIXED`); la prova «Collaudo Enciclopedie» (id 26) sarà rimossa dalla migrazione 0092 applicata via workflow di staging.
- Strumenti già aggiunti alla borsa senza metadati d'uso: `bag()` ora li recupera dal modello del catalogo a ogni lettura (stessa logica di `adminAddItem`), quindi il tasto «Mangia/Bevi/Usa» compare anche per le voci storiche; da collaudare su staging.
- 1.09: esecuzione isolata della procedura di backup e ripristino coordinato D1+R2 (documentata in [DATABASE](docs/DATABASE.md)) su copia di staging in ambiente autorizzato.
- Produzione: non autorizzata; richiede approvazione esplicita e separata. Conservare il vecchio ambiente per il ripristino fino alla dismissione approvata.
- Codice morto nel client (funzioni senza uso nei componenti montati): import-csv, CRUD admin warehouse/mensa, diagnostics e migrazioni additive, transfer inventario, update/save loot, `fetchRocketTerminal`.