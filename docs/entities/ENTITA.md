# Entità — specifica funzionale v0.2
6 dicembre 2026. **Approvato** = decisione esplicita nella chat; **proposta** = da confermare; **aperto** = non deciso. Non è uno schema DB/API.

## A. Baseline approvata
1. Unica applicazione PokéLar: Luoghi → Luogo/POI → singola Entità → schermata specifica (eventualmente minigioco). Console Master come regia, PHP e MariaDB esistenti; Terminale-Silph come sorgente selettiva di funzionalità, non seconda app. Poche categorie, proprietà e interazioni. Complessità nel singolo minigioco o macchinario, non nel framework.
2. Gerarchia concettuale: **Entità → categoria → modello riutilizzabile → singolo oggetto/istanza**. L'istanza ha identità, collocazione, configurazione e stato indipendenti. Duplicazione prevista. Singolo oggetto significa istanza fisica interattiva, non necessariamente item della Borsa.
3. Cinque categorie: Terminale (PC, archivi digitali, pannelli); Macchinario (generatori, circuiti, reattori, capsule, antenne); Porta (cancelli, botole, varchi); Contenitore (casse, armadi, cassetti, casseforti); Altro (reperti, elementi particolari). Circuito non è categoria autonoma; niente editor di categorie nella baseline.
4. Proprietà minime: nome, categoria, riferimento Luogo/POI, stato (solo dimensioni pertinenti); descrizione, immagine, note Master e interazioni facoltative. Identità tecnica univoca, nessun codice manuale obbligatorio. Il modello non ha un luogo né uno stato operativo reale.
5. Stati essenziali, combinabili: alimentazione accesa/spenta; integrità integra/danneggiata/distrutta; accesso libero/bloccato; allarme attivo/disattivato. Non inventare stati per le categorie cui non si applicano. Accesso dell'entità non equivale al permesso spaziale, personale o documentale. Stato persistente, non resettato alla riapertura.
6. Cinque interazioni: ACCESS (ordinaria, nessun modulo obbligatorio, non accesso incondizionato), REPAIR (diagnostica/riparazione), SCAN (analisi), TRACE (tracce), NERO (bypass secondo Moduli). Abilitazione esplicita dal Master, nessuna associazione automatica categoria-modulo. Perimetro ristretto discusso con Moduli: REPAIR su macchinari; SCAN su reperti (Altro); NERO su porte/terminali compatibili; TRACE facoltativo quando pertinente. Gli esempi più ampi delle prime bozze non estendono questo perimetro. Niente RADAR sulle Entità, niente nuove sinergie. Contratto finale da verificare con il pacchetto Moduli.
7. Risoluzione: azione semplice, prova Pokérole esistente oppure minigioco. Relazione prova/minigioco ancora aperta. Non creare un nuovo motore delle prove.
8. Luoghi è proprietario di movimento, presenza, POI, scoperta, accessibilità e proiezioni autorizzate; niente seconda mappa. Inventario e ARCHIVE restano unici. Pokémon e PNG non sono categorie di Entità.
9. Esclusioni iniziali: entità figlie, gerarchie arbitrarie di componenti generici, variabili arbitrarie, scripting, automazioni complesse, categorie aggiuntive, account/inventario/archivio/database paralleli. Componenti interni solo quando necessari per lo specifico macchinario o terminale.

## B. D01 — modello e istanza (proposta di dettaglio)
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

Operazioni proposte: crea/modifica/duplica modello, elimina se non referenziato; crea istanza da modello; duplica istanza; salva configurazione di istanza come modello. Preferire copia iniziale e indipendenza, senza ereditarietà dinamica o versionamento obbligatorio. Mai copiare implicitamente segreti, autorizzazioni personali, tentativi, sessioni o ricompense riscosse. Confermare i contenuti specifici da duplicare.

## C. D02 — interazioni (proposta di dettaglio)
Configurazione minima: tipo, modalità (semplice/prova/minigioco), eventuali requisiti (modulo, oggetto, condizione pertinente), configurazione del minigioco se presente, risultato di successo/fallimento, ripetibilità. Nessun editor di script. Requisiti verificati server-side usando domini esistenti. Esempi di effetti da validare: aprire/sbloccare, modificare uno stato pertinente, mostrare informazioni, acquisire un documento tramite ARCHIVE, acquisire un oggetto tramite inventario. Non fissare ancora un catalogo di effetti, sequenze o timer. Il Master deve poter risolvere narrativamente situazioni quando opportuno; dettaglio regia da concordare.

## D. Sei domande aperte (non approvate)
| ID | Domanda | Proposta |
|---|---|---|
| ENT-Q01 | Modello obbligatorio anche per un elemento unico? | Sì, creabile contestualmente senza doppio passaggio. |
| ENT-Q02 | Modifica modello: propagare alle istanze? | No, solo nuove istanze. |
| ENT-Q03 | Duplicazione: copiare anche stato operativo? | No, ripartire dallo stato iniziale; confermare contenuti specifici, non copiare storico/permessi/ricompense. |
| ENT-Q04 | Prova prima del minigioco o alternativa? | Entrambe configurabili; preservare prove obbligatorie del modulo, nessun bonus inventato. |
| ENT-Q05 | Nuovo tentativo dopo fallimento? | Ripetibile salvo limite o intervento Master; nessun effetto operativo se non configurato. |
| ENT-Q06 | Successo automatico o conferma Master? | Automatico per risultato configurato, conferma facoltativa per interazioni delicate. |

## E. Ancora da progettare
Dettaglio minigiochi (selezione, difficoltà, validazione), terminali (accessi, documenti, rivelazioni), macchinari (controlli, circuiti, guasti), componenti/consumo, stati porta e operatività per Crafting, eventuali collegamenti tra entità, effetti, regia, contratti finali. Nessun SQL, API, editor o minigioco definitivo approvato. Vedi FUNZIONI_ENTITA.md.
