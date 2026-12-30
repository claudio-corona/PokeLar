# PokeLar · Direttive vincolanti per la migrazione Cloudflare

**Fallo com'era prima, ma che funzioni su Cloudflare.**
Il codice originale su `main` è la specifica funzionale, salvo modifiche successive approvate e [regole di gioco approvate](docs/GAME_RULES.md), nel rispetto di Pokérole.
Obiettivo: un'applicazione sicura, fedele all'originale e utilizzabile nelle sessioni di gioco; completare prima di espandere.

## Implementazione diretta

- Individua la funzione originale e riproducila su Cloudflare conservando comportamento, grafica, contratti API e regole approvate.
- Riutilizza codice, componenti e strutture disponibili; adatta direttamente a Workers, Hono, D1 e R2, senza dipendenze operative da PHP e MariaDB.
- Mantieni ID e chiavi tecniche. Non riprogettare funzionalità funzionanti; limita gli adattamenti ai vincoli tecnici concreti.
- Preferisci la soluzione funzionante più semplice. Non aggiungere astrazioni, planner, helper o dipendenze senza necessità tecnica concreta.

## Test e verifica

- È vietato creare nuovi file di test automatici. È vietato aggiungere nuovi casi automatici durante la normale implementazione, anche in file esistenti.
- Non chiedere al proprietario il permesso di creare test: non crearli e continua il lavoro.
- Non creare mock, fixture, framework o infrastrutture di testing; non perseguire obiettivi di copertura.
- L'assenza di test dedicati non è un blocco. Usa controlli esistenti pertinenti, compilazione TypeScript, build e collaudo funzionale in staging.
- Correggi i test esistenti solo se indispensabile; non alterare il comportamento corretto per farli passare né dedicare intere sessioni alla loro manutenzione.
- Non eliminare indiscriminatamente i test esistenti. Il divieto di crearne non riduce gli obblighi di sicurezza, autorizzazione, isolamento e integrità dei dati.
- Riproduci i flussi originali con i ruoli interessati, correggi problemi concreti e verifica di nuovo solo quanto necessario; segnala le verifiche aperte.

## Documentazione e analisi

- I documenti operativi condivisi sono solo AGENTS.md (direttive), [ROADMAP.md](ROADMAP.md) (attività) e [STATUS.md](STATUS.md) (stato e coordinamento).
- Non creare come attività ordinaria analisi, specifiche, report, checkpoint, roadmap secondarie o piani di implementazione.
- Aggiorna i documenti esistenti sinteticamente, senza duplicare codice o cronologia Git; conserva la documentazione funzionale necessaria e le regole approvate.
- Leggi solo file pertinenti; non rileggere file invariati senza motivo concreto. Individuato il punto di intervento, implementa con piccoli cambiamenti.
- Dopo una compressione del contesto, riparti dalle conclusioni raggiunte. Se un approccio non produce risultati, semplificalo.
- Non delegare ad altri agenti attività che puoi completare direttamente. Il progresso si misura in funzionalità implementate, non in letture, token, documenti o test.

## Autonomia e coordinamento

- Codex, Google AI Studio e Qwen locale tramite Strata lavorano contemporaneamente sul branch condiviso `cloudflare`, su ambiti distinti.
- Controlla stato locale e GitHub; consulta solo le voci pertinenti di ROADMAP e STATUS e rispetta incarichi, dipendenze e patch altrui.
- Scegli un task libero delle fasi 0.00–3.00, contrassegnalo IN_PROGRESS in ROADMAP e registra agente e ambito in STATUS prima di intervenire.
- Se un ambito è occupato, scegli un'attività indipendente. Non sovrascrivere o annullare modifiche altrui e non usare force push.
- Prima di una migrazione D1, riserva numero e ambito in STATUS e verifica quelli già assegnati su GitHub; non riutilizzare numeri né modificare migrazioni già applicate.
- Implementa, verifica, aggiorna ROADMAP e STATUS, libera l'incarico e completa la consegna secondo le autorizzazioni Git ricevute; passa subito al prossimo task disponibile.
- Non chiedere conferme per decisioni implementative ordinarie, bug, adattamenti tecnici o verifiche ordinarie.
- Chiedi intervento solo per impedimenti reali, decisioni funzionali non ricavabili dalle fonti, conflitti con regole approvate oppure operazioni distruttive o non autorizzate.
- Se un task è bloccato, registra sinteticamente motivo e dipendenza, usa BLOCKED e passa a un'altra attività indipendente senza fermare il lavoro.
- Le fasi dalla 4.00 e tutti i task DEFERRED restano congelati fino a sblocco esplicito, anche a migrazione conclusa; solo correzioni indispensabili a compilazione, sicurezza o uso attuale.

## Sicurezza e dati

- Verifica sul server identità, autorizzazioni e isolamento tra campagne per ogni accesso a dati e file; tutela i dati privati anche nelle viste e nei canali multiplayer.
- Proteggi operazioni sensibili da scritture parziali, concorrenti o duplicate; conserva revisioni, ricevute, storico e possibilità di ripristino.
- Tieni credenziali, dati privati ed estratti del manuale fuori da Git, log e servizi esterni; usa dati sintetici isolati nelle verifiche locali.
- Servono approvazioni esplicite e separate per operazioni distruttive, cambi architetturali importanti, produzione e dismissione dell'ambiente precedente; non per normali adattamenti tecnici.

## Consegna

- Controlla il diff e sincronizzati con `origin/cloudflare` prima del push, integrando gli aggiornamenti senza perdere lavoro altrui.
- Commit e push solo secondo le autorizzazioni ricevute; verifica SHA remoto e CI esistente. L'autorizzazione Git non autorizza deploy o scritture remote non approvati.
- Distingui implementazione, verifica e pubblicazione: IMPLEMENTED se manca il collaudo, DONE solo con obiettivo verificato e senza regressioni note.
- Conserva il vecchio ambiente per il ripristino; produzione e dismissione richiedono approvazioni separate. Non sbloccare espansioni al rilascio.

**Semplificare prima di aggiungere. Riutilizzare prima di riscrivere. Implementare prima di documentare. Verificare senza costruire nuovi sistemi di testing.**
