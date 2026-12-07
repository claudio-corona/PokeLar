# Terminali, macchinari, componenti e regia — baseline v0.4
Stato: **funzionalità Q07–Q12 approvate il 7 dicembre 2026**; dettagli tecnici e collaudo da completare. Fonte: audit statico main Terminale-Silph 859f63e797f38d76a50d822fafdb5b042fc638cd. Le sei decisioni Q01–Q06 restano vincolanti; 12 minigiochi, escluso node_connection. Non introdurre un secondo motore delle prove.

## Terminali
Recuperare editor e visualizzatore esistenti, otto temi (corporate, scientific, industrial, security, medical, damaged, experimental, ancient), nove modalità di accesso (free, password, pin, symbols, security_question, colors, external_clue, master_approval, virtual_item). ACCESS usa credenziali autorizzate; NERO segue Moduli, oggetti via Inventario. Tutti i nuovi sblocchi/conseguenze richiedono Master. Distinguere semplice lettura/navigazione già autorizzata e nuova autorizzazione. Non richiedere un tiro aggiuntivo se un minigioco è la prova.
Unica fonte documenti ARCHIVE: terminale referenzia documenti/cartelle; consulta sul posto vs acquisisci nell'archivio personale. Niente nuova copia fisica implicita, ACL per documento, assegnazione individuale e can_share esistenti. Master configura quattro possibilità funzionali: nascosto (esistenza non rivelata), protetto (titolo visibile ma contenuto non leggibile), consultabile (lettura contestuale), acquisibile (richiesta di copia nel proprio ARCHIVE). Separare visibilità titolo, leggibilità e possibilità di acquisizione; non imporre ancora un enum SQL esclusivo. Non esporre titoli/file/URL/soluzioni non rivelati. Formati sorgente: testo, gdoc, gsheet, PDF, immagine, video, audio, link. Google Drive tramite gestione autorizzata esistente, niente token privati o link pubblici per aggirare ACL.
Reveal mode sorgente: permanent, timed_hide, glitch_video, blinking_code, progressive_corrupt, simulated_delete, power_loss. Approvato mantenere tutti; durata e replay configurabili dal Master, timer e replay server, effetti grafici client. Cancellazione/perdita simulata non cancella record né copie acquisite senza decisione esplicita. Non promettere DRM.

## Macchinari
Recuperare MachineryEditor, MachineryView e circuitEngine, senza rifare gli editor. Otto controlli esistenti: button, lever, knob, display, gauge, item_slot, circuit_grid, stability_meter; riuso dei link manopola-indicatore, prerequisiti leve, leva obbligatoria all'avvio, compatibilità, stabilità e griglia.
Distinguere stato locale del tentativo (posizioni, rotazioni, slot provvisori, esito) da stato operativo canonico (alimentazione, danno, operatività, porta, proprietà/consumo item). Il Master non approva ogni gesto del minigioco, ma ogni conseguenza sul mondo, Q06. Verificare disponibilità effettiva dei componenti, riserve e concorrenza; nessun secondo inventario. Entità e modelli non includono il catalogo virtuale del sorgente.
Per Crafting, un macchinario fissa una sola identità fisica e operatività condivisa con POI/postazione. No simulazione automatica dell'intero mondo o reti tra luoghi. Q11: il Master può predisporre più conseguenze, anche su entità differenti, e applicarle insieme esplicitamente. Una lista semplice è la proposta tecnica; niente scripting o propagazione autonoma.

## Regia
Approvato recuperare i controlli utili del LiveDirectorPanel nella Console Master: aggiungi/sottrai tempo, suggerimenti e messaggi, successo/fallimento forzato, reset, sblocchi accessi/documenti, allarmi, blackout, guasti simulati, effetti sonori e sequenze. Flusso tecnico proposto: risultato in attesa, approva/rifiuta/applica o risolvi manualmente. Reset del tentativo non resetta il mondo. Non aspettare Master sotto lock, rivalidare presenza/permessi/versione/item, applicare una volta. Timer reali separati dal clock/UT. Niente nuova dashboard.
Sequenze di più minigiochi e interazioni approvate (Q12); riuso delle sequenze interne utili del sorgente. Non è approvato un motore generale o scripting arbitrario. Nessuna cascata automatica di conseguenze.

## Decisioni confermate integralmente (7 dicembre 2026)
| ID | Questione | Decisione approvata |
|---|---|---|
| ENT-Q07 | Recuperare temi e modalità di accesso? | Mantenere gli otto temi e tutte le modalità esistenti. Navigazione/consultazione già autorizzata senza nuova conferma a ogni click; nuovi sblocchi e conseguenze sempre Master. |
| ENT-Q08 | Documenti: lettura e copia? | Master configura per documento leggibilità e possibilità di acquisizione; copia in ARCHIVE solo se autorizzata, senza assegnazione automatica dal minigioco. |
| ENT-Q09 | Reveal temporanei? | Mantenere sette modalità e replay configurabile; scadenza server; non cancellare copie già acquisite automaticamente. |
| ENT-Q10 | Componenti macchina? | Riutilizzare oggetti reali esistenti; inserimenti provvisori durante tentativo, consumo/installazione/rimozione definitivi soltanto con intervento Master. Decidere catalogo/compatibilità dopo audit inventario, non duplicare item. |
| ENT-Q11 | Collegamenti tra entità? | Consentire al Master di selezionare più conseguenze (es. alimentazione di un'altra entità), applicazione esplicita; niente propagazione automatica o editor di reti. |
| ENT-Q12 | Regia e sequenze? | Riutilizzare controlli LiveDirectorPanel nella Console Master; mantenere sequenze interne utili se necessarie, niente motore generale; definire conferma/rifiuto e reset del tentativo. |

## Materiali e verifiche (preparazione e collaudo)
1. Manifest dei 12 minigiochi, dipendenze e parametri, casi positivi/negativi e limiti di validazione: preparati in MINIGIOCHI.md, catalog/Puzzles.json e tests/TECHNICAL.md; nessun sorgente privato pubblicato senza autorizzazione.
2. Matrice test macchinari (isolata preparata; runtime da eseguire): link indicatore, prerequisiti, leva obbligatoria, slot, griglia, più circuiti, valori invalidi, replay, nessun effetto senza Master.
3. Matrice test terminali (isolata preparata; runtime da eseguire): autorizzazione per attore/POI, accesso vs lettura vs acquisizione, titoli nascosti, revoca, reveal/replay/scadenza, copia non duplicata.
4. Concordare identificativo/POI, inventario, Moduli e regia; progettare contratto e test in modo coordinato, non aggiungere SQL/API prima.
5. Verifica su codice aggiornato e runtime isolato dopo autorizzazione. Audit statico non equivale a test.

Questo file è documentazione di progettazione, non un prompt per Codex.
