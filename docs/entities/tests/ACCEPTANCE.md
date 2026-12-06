# Entità — test e criteri di accettazione
v0.2. Nessun test PHP/MariaDB/React o end-to-end eseguito. I casi sotto sono attesi, non risultati.

| ID | Caso | Atteso | Stato decisione |
|---|---|---|---|
| ENT-T01 | Due istanze stesso modello | identità e stati indipendenti | baseline |
| ENT-T02 | Modello modificato dopo utilizzo | istanze precedenti invariate | Q02 proposta |
| ENT-T03 | Duplica istanza usata | stato iniziale; nessun tentativo/permesso/ricompensa copiato | Q03 proposta |
| ENT-T04 | Salva terminale come modello | nessun segreto specifico copiato implicitamente | D01 proposta, privacy vincolante |
| ENT-T05 | Cassa ordinaria | ACCESS senza modulo obbligatorio | baseline |
| ENT-T06 | REPAIR non abilitato | rifiuto server, stato invariato | baseline |
| ENT-T07 | Prova associata a modulo | sistema esistente e bersaglio reale | baseline, Q04 aperta |
| ENT-T08 | Ricarica/replay dopo successo | persistenza, niente doppia ricompensa | integrità |
| ENT-T09 | Fallimento senza effetto | stato invariato, tentativo se previsto | Q05 proposta |
| ENT-T10 | Entità non autorizzata | negata, nessun payload riservato | privacy |
| ENT-T11 | NERO su terminale con documento riservato | nessun bypass ACL ARCHIVE | confine |
| ENT-T12 | Contenitore non elettrico | nessuno stato energetico fittizio | baseline |
| ENT-T13 | Modulo rimosso o item non posseduto | rifiuto server, nessun consumo | integrazione |
| ENT-T14 | Due utenti tentano stessa ricompensa | al più una assegnazione prevista, stato consistente | integrazione |
| ENT-T15 | Ricarica durante minigioco | recupero sicuro o annullamento secondo policy approvata, no reset mondo | D03/D08 aperti |
| ENT-T16 | Master conferma risultato | applicazione una volta, niente lock durante attesa | Q06 proposta |
| ENT-T17 | Postazione Crafting e POI referenziano stessa entità | stato unico, danno/operatività coerenti | D07/D09 aperti |
| ENT-T18 | Revoca presenza durante tentativo | rivalutare autorizzazione prima di applicare effetti | integrazione |
| ENT-T19 | Attività concorrente con loot/battle/clock | nessun deadlock o consumo duplicato; policy condivisa | CF-INT-03/04 |
| ENT-T20 | Timer reale | nessuna modifica implicita di campaign_hour o UT | confine |

## Verifica effettivamente svolta
Il JSON sintetico è stato serializzato, riletto e validato con la funzione JS inclusa in validate-fixtures.mjs, eseguita isolatamente durante la preparazione del commit: PASS (5 modelli, 3 istanze). Controlli: categorie e interazioni, ID univoci, riferimenti, valori di stato, compatibilità esemplificativa, assenza di collocazione/stato operativo nei modelli, due istanze indipendenti e contenitore non elettrico. Non è una validazione del contratto definitivo né dimostra persistenza reale. Il wrapper Node non è stato eseguito nel repository; comando per ripetere: node docs/entities/tests/validate-fixtures.mjs.

Fixture volutamente ridotta: ID e riferimenti fittizi, nessun item canonico, documento, credenziale, soluzione o dato della campagna. Le chiavi inglesi sono dimostrative, non API/enum SQL obbligatori. Non usare come seed. I test runtime richiedono decisioni approvate, integrazione Codex, DB isolato, test PHP, build/lint, browser desktop/mobile e regressioni esistenti.
