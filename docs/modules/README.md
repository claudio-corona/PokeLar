# Moduli — dossier di coordinamento, scope ridotto
Data: 6 dicembre 2026. Baseline audit main: 3d1639b76ff0a2d1e677357e7620b6295a6f3456.
Stato: specifiche da sottoporre a revisione incrociata. Nessuna autorizzazione di implementazione o migrazione. Leggere prima ../coordination/README.md.

## Decisioni finali M1–M8 — approvate
Leggere [DECISIONI_FINALI_M1_M8.md](DECISIONI_FINALI_M1_M8.md): prevale su tutte le formulazioni anteriori incompatibili. ACCESS iniziale LV1, rate minimo 1% ogni 8 ore, indicatore verde/giallo/rosso, annullamento a zero, CAMERA salva immagini autorizzate in ARCHIVE, grant DEX per bersaglio valido per l'intero combattimento, soglia più alta raggiunta, conservazione di TUTTE le risposte attuali. Nessuna espansione dello scope; la regia integra il delta in R01/R04. Nessuna implementazione runtime.

## Aggiornamento del 7 dicembre 2026 (prevale sulle proposte anteriori)
Consultare [AGGIORNAMENTO_2026-12-07.md](AGGIORNAMENTO_2026-12-07.md) per audit delle nove funzioni, decisioni Entità Q01–Q12, doppio ingresso Luoghi/PokéLar, tre modalità di tiro approvate e MOD-06 confermato dall'utente. [risposte-neutre.json](risposte-neutre.json) contiene 45 modelli storici non approvati per sostituzione (M8), non seed; [ROLL_TESTS.json](ROLL_TESTS.json) registra i controlli isolati e i casi ancora da eseguire. Non riaprire Q04–Q06: minigioco alternativo al tiro, conseguenze Master. Le categorie sono cinque e le associazioni non sono automatiche; REPAIR solo Macchinario nello scope iniziale, SCAN reperti Altro, NERO Porta/Terminale, TRACE facoltativo. R00-04 della regia è proprietario della correzione legacy NERO; non creare patch concorrenti. Nessuna nuova sinergia.

## Audit individuale — 7 dicembre 2026, seconda revisione
Leggere [AUDIT_INDIVIDUALE.md](AUDIT_INDIVIDUALE.md) e [REGRESSION_MODULI.json](REGRESSION_MODULI.json). Decisioni esplicite nuove: Modulo Nero non installato non utilizzabile; DEX in combattimento autorizzato per singolo bersaglio. Prevalgono sulle precedenti questioni aperte relative a queste due policy. R00-04 mantiene la correzione candidata della regia distinta dalla nuova policy; quest'ultima va pianificata prima del rilascio coerente. Audit statico di 16 moduli (12 già in scope + 4 base); fixture e scenari di regressione non eseguiti end-to-end. Nessuna espansione delle sinergie.

## STATUS e ACCESS — estensione approvata il 7 dicembre 2026
Leggere [STATUS_ACCESS.md](STATUS_ACCESS.md). Nuovi requisiti: batteria PG decrescente col tempo narrativo, carica iniziale 100%, schermo spento a 0% fino a ricarica Master; nel menù Campagna campo della percentuale persa ogni 8 ore e pulsante Ricarica con selettore multiplo PG e campo delta positivo/negativo; ACCESS preinstallato sempre presente nel pannello individuale, livello di sicurezza 1–3. Sostituiscono le precedenti note di batteria puramente decorativa e ACCESS privo di livello individuale. Il rate di 8 punti percentuali/fase è unicamente un dato sintetico di test, non un default approvato; livello iniziale ACCESS 1 è approvato; rate minimo 1% per fase. La carica iniziale, lo spegnimento a zero e i controlli Campagna sono decisioni approvate; dettagli tecnici e velocità iniziale da coordinare. Prototipo device_rules.php con 33 controlli isolati superati. Nessuna patch runtime.

## Decisioni approvate dal committente
- Conservare l'interfaccia Console Master Moduli/Sinergie/Dispositivi PG/Operazioni approvata graficamente (c883cd4).
- Prima collegare i moduli esistenti alle entità e ai luoghi; sospendere l'espansione delle sinergie. Non costruire un simulatore completo di sensori, né moltiplicare le categorie, i campi obbligatori o le prove.
- Poche interazioni principali; TRACE sul terminale solo facoltativo; RADAR non va collegato indiscriminatamente alle entità.
- Preparare l'elemento una volta nella gestione del mondo, riusare i record esistenti. Non obbligare il Master a compilare ripetutamente referti per ciascun uso.
- SPETTROSONDA ordinaria; Modulo Nero riservato. Accento ambra dorato per la sezione Sinergie, già approvato. Le sinergie MAP restano rinviate.
- Luoghi/editor e Entità sono competenza delle rispettive chat: nessun secondo catalogo, schema, stato o motore di movimento.

## Proposte (non specifiche già approvate)
Le sei famiglie ipotizzate nella prima discussione sono superate dalla baseline approvata Entità v0.2 (cinque categorie: Terminale, Macchinario, Porta, Contenitore, Altro; reperti inclusi in Altro). Non introdurre nuove categorie solo per Moduli. Prima versione consigliata: ACCESS su porte/terminali, REPAIR su macchinari, SCAN su reperti, TRACE solo se previsto, NERO su protezioni compatibili. Conservare il comportamento ordinario fuori contesto. Vedi SPECIFICHE.md.

## Indice
- AUDIT.md: evidenze codice/schema e MOD-01–07.
- Raccordo già verificato con ../entities/ENTITA.md, ../entities/FUNZIONI_ENTITA.md, ../entities/INTEGRAZIONE.md, ../luoghi/DECISIONI.md e ../luoghi/INTEGRAZIONI.md, nella versione pubblicata sul branch al commit 6ffbbe08636fc88c00d1634e931ab02c4dd204d9. Le decisioni approvate di quei domini prevalgono sulle nostre ipotesi precedenti.
- SPECIFICHE.md: contratto minimo, flussi, proposte e questioni aperte.
- TESTS.json: scenari di accettazione sintetici (non eseguiti).
- prototype/world_facts.php e prototype/test_world_facts.php: estratto isolato e facoltativo del precedente studio; non è il motore da integrare obbligatoriamente. Dieci controlli PHP locali superati; nessuna integrazione MariaDB.
- ../synergies/README.md e catalogo-risposte.json: materiale progettuale precedente, congelato; non fa parte dello scope corrente.

## Confini e consegna
Il precedente studio geometrico e l'editor delle planimetrie appartengono a Luoghi, non a questo pacchetto. Non importare l'HTML o il catalogo locale derivato dai dati reali: contengono riferimenti non adatti al repository pubblico. Il prototipo qui incluso usa soltanto dati sintetici. Sono esclusi dump, screenshot con dati reali, nomi/record di campagna, contenuti di documenti riservati, credenziali, SQL operativo, codice applicativo e workflow. Audit di combattimento, strumenti e alimentazione non sono parte di questo dossier; la regia gestisce i relativi pacchetti separatamente.

Ordine definitivo, eventuale migrazione e prompt di implementazione competono a Codex: Ordine e Prompt. Nessun merge/deploy. Nessuna decisione tecnica aperta va considerata approvata per il solo fatto che è documentata.
