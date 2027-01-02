# PokeLar · Direttive vincolanti per lo sviluppo su Cloudflare

**Sviluppo nativo su Cloudflare: `cloudflare` è il riferimento.**
L'applicazione è composta dalla PWA React/Vite (`src/`) e dal Worker Cloudflare (Hono, D1, R2, Durable Objects) in `cloudflare/`. La migrazione dal vecchio ambiente PHP/MariaDB/Cloudways è chiusa: quell'ambiente esiste solo per il ripristino fino a dismissione approvata separatamente e non è una specifica da replicare né da estendere.

Obiettivo: un'applicazione sicura, semplice e funzionante nelle sessioni di gioco; completare prima di espandere.

## Implementazione

- Riutilizza codice, componenti, moduli Worker e strutture disponibili; adatta direttamente senza riscrivere funzionalità funzionanti.
- Mantieni ID, chiavi tecniche, contratti API e regole approvate ([GAME_RULES](docs/GAME_RULES.md)). Non riprogettare ciò che funziona; limita gli adattamenti ai vincoli tecnici concreti.
- Preferisci la soluzione funzionante più semplice. Non aggiungere astrazioni, planner, helper o dipendenze senza necessità tecnica concreta.
- Nuove funzionalità seguono l'architettura esistente: rotte Hono nel Worker, schema D1 solo con nuove migrazioni `NNNN_nome.sql`, media su R2, real-time con i Durable Objects esistenti.
- Filtra ogni risorsa sul contesto autenticato; verifica isolamento tra campagne, ruoli e proprietà per ogni accesso a dati e file.

## Test e verifica

- È vietato creare nuovi file di test automatici. È vietato aggiungere nuovi casi automatici durante la normale implementazione, anche in file esistenti.
- Non chiedere al proprietario il permesso di creare test: non crearli e continua il lavoro.
- Non creare mock, fixture, framework o infrastrutture di testing; non perseguire obiettivi di copertura.
- L'assenza di test dedicati non è un blocco. Usa i controlli esistenti pertinenti: `npm run lint`, `npx tsc -p cloudflare` (unico controllo valido per il Worker), `node cloudflare/smoke.mjs`, `node tests/cam_session_client.mjs`, build e collaudo funzionale in staging.
- Correggi i controlli esistenti solo se indispensabile; non alterare il comportamento corretto per farli passare.
- Non eliminare indiscriminatamente i controlli esistenti. Il divieto di crearne non riduce gli obblighi di sicurezza, autorizzazione, isolamento e integrità dei dati.
- Riproduci i flussi con i ruoli interessati, correggi problemi concreti e verifica di nuovo solo quanto necessario; segnala le verifiche aperte in [STATUS](STATUS.md).

## Documentazione e analisi

- I documenti operativi condivisi sono solo AGENTS.md (direttive), [ROADMAP.md](ROADMAP.md) (attività e priorità) e [STATUS.md](STATUS.md) (lavori in corso e problemi aperti).
- Non creare come attività ordinaria analisi, specifiche, report, checkpoint, roadmap secondarie o piani di implementazione.
- Aggiorna i documenti esistenti sinteticamente, senza duplicare codice o cronologia Git; conserva la documentazione funzionale necessaria e le regole approvate.
- Leggi solo file pertinenti; non rileggere file invariati senza motivo concreto. Individuato il punto di intervento, implementa con piccoli cambiamenti.
- Dopo una compressione del contesto, riparti dalle conclusioni raggiunte. Se un approccio non produce risultati, semplificalo.
- Non delegare ad altri agenti attività che puoi completare direttamente. Il progresso si misura in funzionalità implementate, non in letture, token, documenti o test.

## Autonomia e coordinamento

- Codex, Google AI Studio e Qwen locale tramite Strata lavorano contemporaneamente sul branch condiviso `cloudflare`, su ambiti distinti.
- Controlla stato locale e GitHub; consulta solo le voci pertinenti di ROADMAP e STATUS e rispetta incarichi, dipendenze e patch altrui.
- Scegli una priorità libera di [ROADMAP](ROADMAP.md), contrassegnala IN_PROGRESS e registra agente e ambito in STATUS prima di intervenire.
- Se un ambito è occupato, scegli un'attività indipendente. Non sovrascrivere o annullare modifiche altrui e non usare force push.
- Prima di una migrazione D1, riserva numero e ambito in STATUS e verifica quelli già assegnati su GitHub; non riutilizzare numeri né modificare migrazioni già applicate.
- Implementa, verifica, aggiorna ROADMAP e STATUS, libera l'incarico e completa la consegna secondo le autorizzazioni Git ricevute; passa subito alla prossima attività disponibile.
- Non chiedere conferme per decisioni implementative ordinarie, bug, adattamenti tecnici o verifiche ordinarie.
- Chiedi intervento solo per impedimenti reali, decisioni funzionali non ricavabili dal contesto approvato, conflitti con regole approvate oppure operazioni distruttive o non autorizzate.
- Se un'attività è bloccata, registra sinteticamente motivo e dipendenza, usa BLOCKED e passa a un'attività indipendente senza fermare il lavoro.

## Sicurezza e dati

- Verifica sul server identità, autorizzazioni e isolamento tra campagne per ogni accesso a dati e file; tutela i dati privati anche nelle viste e nei canali multiplayer.
- Proteggi operazioni sensibili da scritture parziali, concorrenti o duplicate; conserva revisioni, ricevute, storico e possibilità di ripristino.
- Tieni credenziali, dati privati ed estratti del manuale fuori da Git, log e servizi esterni; usa dati sintetici isolati nelle verifiche locali.
- Servono approvazioni esplicite e separate per operazioni distruttive, cambi architetturali importanti, produzione e dismissione dell'ambiente precedente; non per normali adattamenti tecnici.
- Non eseguire scritture remote su D1 o R2 fuori dai percorsi autorizzati del workflow di staging; le migrazioni D1 non si cancellano e non si modificano una volta applicate.

## Consegna

- Controlla il diff e sincronizzati con `origin/cloudflare` prima del push, integrando gli aggiornamenti senza perdere lavoro altrui.
- Commit e push solo secondo le autorizzazioni ricevute; verifica SHA remoto e CI esistente. L'autorizzazione Git non autorizza deploy o scritture remote non approvati.
- Distingui implementazione, verifica e pubblicazione: IMPLEMENTED se manca il collaudo, DONE solo con obiettivo verificato e senza regressioni note.
- Conserva il vecchio ambiente per il ripristino; produzione e dismissione richiedono approvazioni separate.

**Semplificare prima di aggiungere. Riutilizzare prima di riscrivere. Implementare prima di documentare. Verificare senza costruire nuovi sistemi di testing.**