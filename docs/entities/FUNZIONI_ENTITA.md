# Entità — inventario funzionale e preparazione tecnica
v0.4 consolidata. ID documentali, non firme API, né una tabella/servizio per ciascuna voce.

| ID | Funzione | Responsabilità |
|---|---|---|
| ENT-F01 | Gestire modelli | Creare e riutilizzare configurazioni |
| ENT-F02 | Creare istanza | Identità propria, anche da modello |
| ENT-F03 | Duplicare istanza | Riutilizzare configurazione, stato indipendente |
| ENT-F04 | Associare a Luogo/POI | Collegare al dominio Luoghi |
| ENT-F05 | Configurare proprietà | Nome, categoria, descrizione, immagine, note Master |
| ENT-F06 | Gestire stato | Solo dimensioni pertinenti, persistenza |
| ENT-F07 | Configurare interazioni | Solo quelle utili e compatibili |
| ENT-F08 | Mostrare entità accessibili | Proiezioni e accesso Luoghi |
| ENT-F09 | Aprire schermata | Interna a PokéLar |
| ENT-F10 | ACCESS | Uso ordinario |
| ENT-F11 | REPAIR | Diagnostica/riparazione secondo Moduli |
| ENT-F12 | SCAN | Analisi secondo Moduli |
| ENT-F13 | TRACE | Tracce solo se previsto |
| ENT-F14 | NERO | Bypass secondo Moduli |
| ENT-F15 | Risolvere interazione | Semplice, prova o minigioco |
| ENT-F16 | Registrare risultato | Persistenza e conseguenze |
| ENT-F17 | Regia Master | Controllo centralizzato |

### Dettagli operativi (principi Q01–Q12 approvati, contratti tecnici da definire)
F01: crea/modifica/duplica/elimina modello; estrai configurazione riusabile da istanza, senza segreti o dati operativi. F02/F03: istanzia con collocazione, identità e stato iniziale; duplicazione secondo Q03. F07/F15: verifica requisiti reali, modalità e ripetibilità. F16: registra esito, senza applicare conseguenze autonomamente; F17: intervento Master obbligatorio per applicare conseguenze, una sola volta, con tracciamento. F15: nessun tiro aggiuntivo quando l'interazione ha un minigioco. Vedi Q01–Q12. F06/F16: conseguenze multiple su entità diverse con applicazione Master. F09/F10: temi/accessi e ARCHIVE con lettura/acquisizione distinte. F11/F15: componenti reali, provvisori fino a decisione Master. F17: recupero regia e sequenze del sorgente.

## Registro decisioni
| ID | Stato | Argomento | Dipendenze |
|---|---|---|---|
| ENT-D01 | principi approvati, dettagli aperti | Modelli, campi, copia, modifica, editor minimo | Q01–Q03 |
| ENT-D02 | principi approvati, dettagli aperti | Requisiti, condizioni, risultati, prove/minigiochi, ripetizione | D01, Moduli, Q04–Q06 |
| ENT-D03 | selezione approvata, audit statico svolto, porting aperto | Mantenere 12 tipi, escludere node_connection; difficoltà e validazione | D02, audit 859f63e, test runtime |
| ENT-D04 | funzionalità Q07–Q09 approvate, integrazione aperta | Terminali, accesso, documenti, protezioni, ARCHIVE | D02–D03, Moduli |
| ENT-D05 | editor verificati staticamente, collaudo aperto | Macchinari, circuiti, controlli, guasti | D02–D03, audit 859f63e |
| ENT-D06 | Q10 approvata, raccordo inventario aperto | Installazione, consumo, recupero, materiali | D05, Inventario |
| ENT-D07 | Q11 approvata, contratto stati aperto | Stati, operatività, effetti, eventuali collegamenti e sequenze | D02–D06, Luoghi/Crafting |
| ENT-D08 | Q12 approvata, integrazione regia aperta | Regia, timer, tentativi, override, anteprima | D02–D07, Console |
| ENT-D09 | aperto | Contratti definitivi Luoghi, Moduli, Console, Inventario, ARCHIVE, Crafting | documenti tematici |
| ENT-D10 | aperto | Pacchetto finale, schema, API, migrazioni, codice, test | D09, approvazione |

## Preparazione per ridurre il lavoro di Codex
| Materiale | Stato / gate |
|---|---|
| Specifiche e funzioni | presenti in questo dossier |
| Audit | storico e incrementale presenti (859f63e); aggiornare delta prima del porting |
| Fixture e casi di accettazione | presenti, sintetici, non seed/contratto definitivo |
| Minigiochi React isolati | dopo D03 e audit licenze; selezione approvata (12) |
| Motore circuiti e test puri | prototipo isolato e test presenti; motore originale da collaudare |
| Validatori PHP e fixture positive/negative | dopo decisioni sulle modalità e audit dei trust boundary |
| Modelli JSON | cinque esempi sintetici presenti; schema reale da consolidare |
| Editor isolati | solo se necessari, dopo decisioni funzionali |
| Migrazioni additive | dopo D09 e audit schema/lock, mai eseguire dal ramo docs |
| Test integrazione e regressioni | Codex, DB isolato, frontend desktop/mobile, nessun deploy implicito |

Nessun ordine globale imposto: il coordinatore gestisce i gate. Non importare automaticamente tutte le funzioni del sorgente. Nessun prompt in questa fase.

## Avanzamento dopo v0.3
Audit incrementale eseguito sul commit 859f63e797f38d76a50d822fafdb5b042fc638cd; D03 (selezione chiusa, porting/validazione aperti), D05 (editor presenti e dipendenze verificate staticamente, test aperti). D04/D06/D07/D08: Q07–Q12 approvate integralmente il 7 dicembre, vedi TERMINALI_MACCHINARI.md. Q01–Q06 restano approvate. Preparazione R04: catalogo, mappa porting, modelli e 67 controlli isolati registrati in tests/TECHNICAL_RESULTS.json; nessun nuovo test in questa revisione. Nessun nuovo codice, SQL o test runtime.
