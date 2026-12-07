# Distribuzione v0.3 — servizio integrato candidato H1–H16

7 dicembre 2026. **Decisioni:** [H1–H3](../../DISTRIBUZIONE.md), [H4–H16](../../DISTRIBUZIONE_H4_H16.md). Riuso effettivo di `../v02/php/Rules.php`, non di v0.1 Rules/Input. v0.1 e v0.2 restano snapshot storici; non attivare i motori contemporaneamente. Nessuna modifica runtime, SQL, merge o deploy. La regia mantiene l'ordine definitivo.

| File | Scopo |
|---|---|
| php/Service.php | Orchestrazione transazionale, planner H1–H16, coda/receipt, binding della selezione, autorizzazioni, inventario, effetti e storico tramite porte canoniche |
| php/Routes.php | Adapter candidato catalogo, submit e decisione Master |
| php/LegacyNormalize.php | Normalizzazione conservativa dopo riconciliazione, limiti storici non applicati |
| ts/distribution.ts | Contratti e builder per quattro operazioni, prezzo, consegna, quantità e receipt |
| MIGRATION.md | Contratto dati logico, cutover e raccordo writer/effetti |
| sql/01_cutover_preflight_candidate.sql | Diagnostica read-only, non eseguita |
| tests/ | MemoryStore e test, nessun accesso DB o sistema reale |

## Test effettivamente svolti

Da questa cartella `bash tests/run.sh` (PHP CLI 8.4.24, Node 22.16.0, tsc 5.8.3): **223 PHP + 35 TypeScript = 258 nuove asserzioni superate**, lint e strict compile positivi. Rieseguiti anche v0.1 (171) e v0.2 (77) senza errori: 506 asserzioni sommate fra versioni, non 504 scenari indipendenti né test di produzione. Le 171 v0.1 riguardano il comportamento storico, compresi limiti aboliti da H6, e non sono criteri di accettazione attuali. Test della competizione seriale e rollback in memoria; nessun DB, browser, concorrenza reale, writer o profilo di consumabile reale provato.

Copertura v0.3: quattro operazioni × free/request; integrità di quantità e prezzo; nessun grant durante attesa; retry terminale e hash conflict; approvazione Master integrale, rifiuto, ACL e presenza, policy, account, profilo, unità, stock e prezzo modificati; rollback simulato in stock/saldo/inventario/consume/history/receipt; ultimo articolo; catalogo allowlist; scorta illimitata e quantità >99 senza limiti individuali; unlisted deposit; giorno 0/nullable (fixture hour49=giorno2 e clock null), storico e normalizzazione conservativa. Rifornimento manuale e duplicazione restano planner v0.2 (non nuove route di scrittura).

## Contratti tecnici proposti

- Host autentica attore, Store rivalida account/ruolo/PG, deriva posizione/stato battaglia e istanza canonica. `selection` deve risolvere row (null solo assenza accertata) e owned dal writer. Binding SHA256 stabile su identità, configurazione/effect target e selezione esatta delle unità, **non** stock o saldo: cambi di questi ultimi si rivalidano, non riservano. Stato/profilo/permessi cambiati annullano conservativamente. Approvatore non può modificare quantità/payload. Retry restituisce solo receipt proprio senza nuovi dati del servizio. Un solo flusso coda/regia; l'API di lettura Master della coda/storico resta da collegare alla Console.
- `Service::apply` usa le porte writeStock/changeMoney/changeInventory/consume/appendHistory/saveReceipt, tutte sotto transazione host-owned, senza commit interni. L'ordine delle chiamate NON è ordine di acquisizione lock. Lo Store reale deve acquisire tutti i lock secondo regia prima delle mutazioni; nessun I/O esterno, effetti non transazionali o attesa Master. `saveReceipt` unique trainer+key e hash invariabile; collisione concorrente = rollback e retry/replay secondo writer canonico. Errori infrastrutturali non sono annullamenti: rollback, richiesta pendente ritentabile. Nessun cap di 99, bound tecnico INT/JS da validare; unità selezionate/riserve/equipaggiamento gestite dal writer. `bag` delega sezione canonica, non sceglie BORSA/TASCA/HEALING dal client; `consume` è consentito solo per uso/target verificato e profilo supportato (vedi MIGRATION). Proposta conservativa vendita solo unità integre, già dichiarata in v0.2.
- H16: giorno derivato da campaignHour/24 con indice narrativo 0; null se non impostato. Una sola riga logica di storico per receipt applicato con quantità, articolo, istanza, trainer e attore. Rifiuti/annullamenti nel receipt, non movimenti stock. Riusare ledger legacy, non crearne uno parallelo; storico Master only. Per rifornimento/duplicazione usare audit esistente sotto lock; nessun auto-restock. La semantica dei ledger effettivi e l'adattatore PDO/writer sono aperti.
- TS `incoming`/`outgoing` costruiscono il payload strettamente v0.2/v0.3, niente remainingLimit, no stock mutation ottimistica. Quote prezzo solo guardia; su `applied` aggiornare Borsa/saldo/effetti e proiezione corrente. Riutilizzare key/payload dopo risposta ambigua, eliminare vista servizio alla perdita di contesto. Nessun componente UI/route registrato. Contratto fisico, E18, Foraging, ACCESS/device e separazione catalogo neutro invariati.

**Gate per rilascio**: definire FK/DDL/compatibilità storici, implementare Store PDO e writer canonico, rifattorizzare effetti senza transazioni annidate, collegare rifornimento/duplicazione e storico Master, testare migrazione e concorrenza reale, adeguare route legacy/cache e UI. Non interpretare il passaggio dei test isolati come collaudo applicativo.
