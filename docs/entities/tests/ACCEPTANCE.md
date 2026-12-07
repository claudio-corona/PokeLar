# Entità — test e criteri di accettazione
v0.4. Nessun test PHP/MariaDB/React o end-to-end eseguito. I casi sotto sono attesi, non risultati.

| ID | Caso | Atteso | Stato decisione |
|---|---|---|---|
| ENT-T01 | Due istanze stesso modello | identità e stati indipendenti | baseline |
| ENT-T02 | Modello modificato dopo utilizzo | istanze precedenti invariate | Q02 approvata |
| ENT-T03 | Duplica istanza usata | stato iniziale; nessun tentativo/permesso/ricompensa copiato | Q03 approvata |
| ENT-T04 | Salva terminale come modello | nessun segreto specifico copiato implicitamente | D01 proposta, privacy vincolante |
| ENT-T05 | Cassa ordinaria | ACCESS senza modulo obbligatorio | baseline |
| ENT-T06 | REPAIR non abilitato | rifiuto server, stato invariato | baseline |
| ENT-T07 | Prova associata a modulo | sistema esistente e bersaglio reale | baseline, Q04 approvata: solo prova se non c'è minigioco |
| ENT-T08 | Ricarica/replay dopo successo | persistenza, niente doppia ricompensa | integrità |
| ENT-T09 | Fallimento senza effetto | stato invariato, tentativo se previsto | Q05 approvata, effetto specifico aperto |
| ENT-T10 | Entità non autorizzata | negata, nessun payload riservato | privacy |
| ENT-T11 | NERO su terminale con documento riservato | nessun bypass ACL ARCHIVE | confine |
| ENT-T12 | Contenitore non elettrico | nessuno stato energetico fittizio | baseline |
| ENT-T13 | Modulo rimosso o item non posseduto | rifiuto server, nessun consumo | integrazione |
| ENT-T14 | Due utenti tentano stessa ricompensa | al più una assegnazione prevista, stato consistente | integrazione |
| ENT-T15 | Ricarica durante minigioco | recupero sicuro o annullamento secondo policy approvata, no reset mondo | D03/D08 aperti |
| ENT-T16 | Master conferma risultato | applicazione una volta, niente lock durante attesa | Q06 approvata |
| ENT-T17 | Postazione Crafting e POI referenziano stessa entità | stato unico, danno/operatività coerenti | D07/D09 aperti |
| ENT-T18 | Revoca presenza durante tentativo | rivalutare autorizzazione prima di applicare effetti | integrazione |
| ENT-T19 | Attività concorrente con loot/battle/clock | nessun deadlock o consumo duplicato; policy condivisa | CF-INT-03/04 |
| ENT-T20 | Timer reale | nessuna modifica implicita di campaign_hour o UT | confine |
| ENT-T21 | Interazione con minigioco | nessun tiro aggiuntivo per la stessa azione | Q04 approvata |
| ENT-T22 | Minigioco risolto, Master non ancora intervenuto | esito registrato, nessuna conseguenza operativa/ricompensa/sblocco | Q06 approvata |
| ENT-T23 | Limite tentativi raggiunto | nuovo tentativo negato salvo sblocco Master; illimitato se configurato | Q05 approvata |
| ENT-T24 | Catalogo puzzle | 12 tipi, node_connection escluso; energy_circuit e rotating_circuits mantenuti | selezione approvata |
| ENT-T25 | Creazione istanza | modello obbligatorio, anche creabile contestualmente | Q01 approvata |
| ENT-T26 | Otto temi e nove modalità di accesso | tutti disponibili nel contesto autorizzato; NERO e oggetti reali | Q07 approvata |
| ENT-T27 | Lettura di documento già autorizzato | nessuna nuova conferma per navigazione/lettura senza conseguenza | Q07–Q08 approvate |
| ENT-T28 | Documento nascosto/protetto/consultabile/acquisibile | proiezione e lettura coerenti; copia separata e autorizzata in ARCHIVE | Q08 approvata |
| ENT-T29 | Sette reveal mode | durata e replay configurabili; scadenza verificata dal server, niente cancellazioni implicite | Q09 approvata |
| ENT-T30 | Inserimento componente durante tentativo | nessun consumo o installazione definitiva prima del Master | Q10 approvata |
| ENT-T31 | Master decide consumo/installazione/restituzione | inventario unico, nessuna duplicazione; stato e ownership coerenti | Q10 approvata |
| ENT-T32 | Esito su più entità | nessuna conseguenza prima della conferma Master; applicazione esplicita e una volta | Q11 approvata |
| ENT-T33 | Controlli di regia | tempo, suggerimenti, messaggi, esiti forzati, reset, sblocchi, allarmi, blackout, guasti e audio nelle viste autorizzate | Q12 approvata |
| ENT-T34 | Sequenza di minigiochi/interazioni | progressione secondo configurazione e decisione Master; nessun doppio tiro/effetto | Q04/Q06/Q12 approvate |

## Verifica effettivamente svolta
Il JSON sintetico è stato serializzato, riletto e validato con la funzione JS inclusa in validate-fixtures.mjs, eseguita isolatamente durante la preparazione del commit: PASS (5 modelli, 3 istanze). Controlli: categorie e interazioni, ID univoci, riferimenti, valori di stato, compatibilità esemplificativa, assenza di collocazione/stato operativo nei modelli, due istanze indipendenti e contenitore non elettrico. Non è una validazione del contratto definitivo né dimostra persistenza reale. Il wrapper Node non è stato eseguito nel repository; comando per ripetere: node docs/entities/tests/validate-fixtures.mjs.

Fixture volutamente ridotta: ID e riferimenti fittizi, nessun item canonico, documento, credenziale, soluzione o dato della campagna. Le chiavi inglesi sono dimostrative, non API/enum SQL obbligatori. Non usare come seed. I test runtime richiedono decisioni approvate, integrazione Codex, DB isolato, test PHP, build/lint, browser desktop/mobile e regressioni esistenti.

Aggiornamento v0.3: i nuovi casi T21–T25 sono specifiche, non eseguiti. Fixture e validatore invariati; nessuna nuova esecuzione dichiarata.

Aggiornamento v0.4: 34 casi di accettazione definiti; T26–T34 non eseguiti. Le suite isolate precedenti (67 controlli, TECHNICAL_RESULTS.json) non sono test runtime e non sono state rieseguite in questa revisione.
