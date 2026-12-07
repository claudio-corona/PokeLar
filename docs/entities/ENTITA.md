# Entità — specifica funzionale v0.4
7 dicembre 2026. **Approvato** = decisione esplicita nella chat; **proposta** = da confermare; **aperto** = non deciso. Non è uno schema DB/API.

## A. Baseline approvata
1. Unica applicazione PokéLar: Luoghi → Luogo/POI → singola Entità → schermata specifica (eventualmente minigioco). Console Master come regia, PHP e MariaDB esistenti; Terminale-Silph come sorgente selettiva di funzionalità, non seconda app. Poche categorie, proprietà e interazioni. Complessità nel singolo minigioco o macchinario, non nel framework.
2. Gerarchia concettuale: **Entità → categoria → modello riutilizzabile → singolo oggetto/istanza**. L'istanza ha identità, collocazione, configurazione e stato indipendenti. Duplicazione prevista. Singolo oggetto significa istanza fisica interattiva, non necessariamente item della Borsa.
3. Cinque categorie: Terminale (PC, archivi digitali, pannelli); Macchinario (generatori, circuiti, reattori, capsule, antenne); Porta (cancelli, botole, varchi); Contenitore (casse, armadi, cassetti, casseforti); Altro (reperti, elementi particolari). Circuito non è categoria autonoma; niente editor di categorie nella baseline.
4. Proprietà minime: nome, categoria, riferimento Luogo/POI, stato (solo dimensioni pertinenti); descrizione, immagine, note Master e interazioni facoltative. Identità tecnica univoca, nessun codice manuale obbligatorio. Il modello non ha un luogo né uno stato operativo reale.
5. Stati essenziali, combinabili: alimentazione accesa/spenta; integrità integra/danneggiata/distrutta; accesso libero/bloccato; allarme attivo/disattivato. Non inventare stati per le categorie cui non si applicano. Accesso dell'entità non equivale al permesso spaziale, personale o documentale. Stato persistente, non resettato alla riapertura.
6. Cinque interazioni: ACCESS (ordinaria, nessun modulo obbligatorio, non accesso incondizionato), REPAIR (diagnostica/riparazione), SCAN (analisi), TRACE (tracce), NERO (bypass secondo Moduli). Abilitazione esplicita dal Master, nessuna associazione automatica categoria-modulo. Perimetro ristretto discusso con Moduli: REPAIR su macchinari; SCAN su reperti (Altro); NERO su porte/terminali compatibili; TRACE facoltativo quando pertinente. Gli esempi più ampi delle prime bozze non estendono questo perimetro. Niente RADAR sulle Entità, niente nuove sinergie. Contratto finale da verificare con il pacchetto Moduli.
7. Risoluzione: azione semplice, prova Pokérole esistente oppure minigioco. Se l'interazione prevede un minigioco, il minigioco è la prova: nessun tiro aggiuntivo per la stessa interazione. Non creare un nuovo motore delle prove.
8. Luoghi è proprietario di movimento, presenza, POI, scoperta, accessibilità e proiezioni autorizzate; niente seconda mappa. Inventario e ARCHIVE restano unici. Pokémon e PNG non sono categorie di Entità.
9. Esclusioni iniziali: entità figlie, gerarchie arbitrarie di componenti generici, variabili arbitrarie, scripting, automazioni complesse, categorie aggiuntive, account/inventario/archivio/database paralleli. Componenti interni solo quando necessari per lo specifico macchinario o terminale.

## B. D01 — modello e istanza (principi approvati, dettaglio campi proposto)
| Proprietà | Modello | Istanza |
|---|---|---|
| Categoria | definita | ricevuta |
| Nome | nome modello | nome effettivo |
| Immagine/descrizione | default | modificabili |
| Interfaccia | configurazione riusabile | copia iniziale |
| Interazioni/minigioco | default | personalizzabili |
| Stato iniziale | default | personalizzabile |
| Stato attuale | assente | indipendente |
| Luogo/POI | assente | riferimento canonico |
| Protezione | tipo generico | configurazione effettiva |
| Password, PIN, documenti, contenuti specifici | assenti | configurati per istanza in ambiente autorizzato |
| Note Master | generali | specifiche |
| Tentativi, risultati, ricompense | assenti | dati operativi |

Operazioni proposte: crea/modifica/duplica modello, elimina se non referenziato; crea istanza da modello; duplica istanza; salva configurazione di istanza come modello. Approvato: modello obbligatorio (creabile contestualmente), copia iniziale e indipendenza senza propagazione dinamica; duplicazione di configurazione con stato iniziale. Nessun versionamento obbligatorio. Mai copiare implicitamente segreti, autorizzazioni personali, tentativi, sessioni o ricompense riscosse. Confermare i contenuti specifici da duplicare.

## C. D02 — interazioni (proposta di dettaglio)
Configurazione minima: tipo, modalità (semplice/prova/minigioco), eventuali requisiti (modulo, oggetto, condizione pertinente), configurazione del minigioco se presente, risultato di successo/fallimento, ripetibilità. Nessun editor di script. Requisiti verificati server-side usando domini esistenti. Esempi di effetti da validare: aprire/sbloccare, modificare uno stato pertinente, mostrare informazioni, acquisire un documento tramite ARCHIVE, acquisire un oggetto tramite inventario. Q11–Q12 approvano conseguenze su più entità e sequenze interne, controlli timer e regia; catalogo effetti e formato tecnico da definire, nessuna propagazione automatica. Il Master interviene sempre per applicare le conseguenze: successo/fallimento rilevato dal minigioco non produce da solo mutazioni operative, ricompense o sblocchi. La regia recupera i controlli esistenti (Q12); il flusso tecnico di conferma resta da definire. La semplice lettura di contenuti già autorizzati senza conseguenze non richiede una nuova conferma a ogni click (Q07).

## D. Sei decisioni approvate (6 dicembre 2026)
| ID | Questione | Decisione |
|---|---|---|
| ENT-Q01 | Modello obbligatorio | Sì, creabile contestualmente senza doppio passaggio. |
| ENT-Q02 | Modifica modello | Solo nuove istanze; nessuna modifica alle precedenti. |
| ENT-Q03 | Duplicazione | Copia configurazione, minigiochi e interazioni; ripristina stato iniziale. Non copiare storico, tentativi, ricompense riscosse o permessi personali. Dettaglio copia contenuti specifici ancora da definire. |
| ENT-Q04 | Prove/minigiochi | Alternative: il minigioco è già la prova per l'interazione che lo prevede; nessun tiro prima o dopo per la medesima azione. |
| ENT-Q05 | Tentativi | Limite configurabile dal Master, anche illimitato; Master può autorizzare ulteriori tentativi. |
| ENT-Q06 | Conseguenze | Il Master interviene sempre per applicare le conseguenze. Nessuna mutazione automatica del mondo dal risultato del minigioco. |

## D.1 Selezione minigiochi approvata
Mantenere 12 dei 13 tipi storici. Escludere soltanto A. Connessione dei nodi (node_connection). Non eliminare rotating_circuits o energy_circuit. Gli editor macchinari/circuiti sono stati verificati staticamente nell'audit incrementale del commit 859f63e797f38d76a50d822fafdb5b042fc638cd; il collaudo runtime resta da fare. Non è approvazione del porting tecnico.

## D.2 Ulteriori sei decisioni approvate (7 dicembre 2026)
Conferma esplicita dell'utente: Q07, Q08, Q09, Q10, Q11, Q12 tutte approvate; nessuna da rivedere.

| ID | Questione | Decisione |
|---|---|---|
| ENT-Q07 | Terminali | Mantenere otto temi e nove modalità di accesso del sorgente, integrate con Modulo Nero e inventario reale. Consultazione già autorizzata senza nuova conferma per ogni click; nuovi sblocchi e conseguenze Master. |
| ENT-Q08 | Documenti | Master configura per documento nascosto, protetto, consultabile e acquisibile (lettura e possibilità di copia distinte). Riuso ARCHIVE, nessun secondo archivio; copia richiesta/autorizzata, non premio automatico. |
| ENT-Q09 | Rivelazioni | Mantenere tutte le sette modalità, durata e replay configurabili dal Master, scadenza verificata server. |
| ENT-Q10 | Componenti | Solo inventario reale; inserimenti provvisori nel tentativo, Master decide consumo/installazione definitiva/restituzione. Nessun inventario parallelo. |
| ENT-Q11 | Collegamenti | Più conseguenze anche su entità differenti, predisposte e applicate esplicitamente dal Master; niente automazioni autonome o rete globale complessa. |
| ENT-Q12 | Regia e sequenze | Recuperare timer, suggerimenti, messaggi, esiti forzati, reset, sblocchi, allarmi, blackout, guasti simulati, audio e sequenze di più minigiochi/interazioni nella Console Master esistente. |

Dettagli e limiti: [TERMINALI_MACCHINARI.md](TERMINALI_MACCHINARI.md).

## E. Gate tecnici rimanenti
Tutte le 12 decisioni funzionali principali sono approvate. Restano porting/validazione/difficoltà, formato dei parametri e delle sequenze, catalogo effetti e compatibilità item, stati porta e operatività Crafting, contratti POI/ACL/moduli/inventario/ARCHIVE/regia, lock, replay e test runtime. Nessun DDL, API o rilascio approvato da questa conferma. Vedi FUNZIONI_ENTITA.md e CONTRATTO_REGIA_DATI.md.
