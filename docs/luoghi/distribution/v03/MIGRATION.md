# Distribuzione v0.3 — piano di cutover MariaDB candidato

Non è DDL eseguibile; dipende da R00/R03/R04, D04/D07/D09, INT-04/05/06 e dal writer canonico. Nessun SQL eseguito. I file `../sql/00_preflight_candidate.sql` e `sql/01_cutover_preflight_candidate.sql` sono diagnostica da eseguire esclusivamente dopo autorizzazione, su copia isolata. Non pubblicare risultati del DB. Baseline audit runtime `3d1639b76ff0a2d1e677357e7620b6295a6f3456`.

## Contratto dati logico (proposta)

| Record | Campi e invarianti | Proprietario |
|---|---|---|
| Istanza | id canonico Entità, POI, quattro policy disabled/free/request, acceptUnlisted, revisione configurazione | Entità; posizione/ACL Luoghi |
| Riga stock | ID stabile, istanza, item canonico, quantità nullable (NULL = illimitato verificato), disponibilità, buy/sell price nullable, modalità consegna | Inventario/Distribuzione secondo regia |
| Origine legacy | source + legacy_id univoci, associazione a istanza/riga verificata, fingerprint cutover | Migrazione; nessuna duplicazione dello stock |
| Richiesta/receipt | trainer + requestKey univoco, requester user, input/hash immutabili, policyRevision, itemId/rowId, selection binding, pending/terminal, resolver | coda/regia e receipt esistenti, estensione da concordare |
| Registro | istanza, riga, item, PG, tipo, quantità, prezzo unitario, delta denaro, giorno/ora narrativa nullable, attore, request identity univoca | ledger canonico, estendere/riconciliare storico esistente |

Non creare una seconda tabella di istanze, una seconda Borsa o un ledger UT. Nessun FK hard-coded verso Entità prima del contratto. Tipi, signedness, JSON, collation, bound di quantità e saldo da verificare su schema reale; gli ID devono essere rappresentabili senza perdita tra PHP/JS/DB (usare stringhe canoniche se richiesto). Unicità proposta (istanza,item) solo dopo riconciliazione delle righe legacy duplicate, non fondere scorte automaticamente. Se due righe devono restare separate, definire il criterio canonico per deposito e vendita prima di attivare. Politica per nuovi articoli depositati: nessun prezzo implicito; il Master configura vendita/acquisto. Storico vecchio non riceve un giorno narrativo inventato.

## Sequenza per Codex

1. Preflight autorizzato: schema, writer, coda, clock, tabelle legacy, collisioni, stock, prezzi e limiti. Backup e report privato di riconciliazione. Audit dei lock di clock, trainer, stock, receipt, inventario, effetti e integrazioni; nessun ordine nuovo fissato in questo pacchetto.
2. Il Master configura le due istanze legacy e POI canonici. Senza associazione verificata non attivare prelievo/deposito. `LegacyPlan.php` associa origine + ID senza copiare scorte; `php/LegacyNormalize.php` verifica quantità/catalogo/prezzi confermati e disattiva enforcement legacy dei limiti (H6). Prezzi testuali non convertiti per estrazione cifre; NULL stock della mensa resta illimitato soltanto dopo validazione. Non assegnare prezzo di vendita implicito. Riconciliare eventuali righe senza item_id, nomi ambigui e conflitti.
3. Migrazione additive, idempotente, con associazioni univoche; scrivere DDL solo quando noti schema/contratti reali, includendo schema.sql, full_install, upgrade e migrator secondo regia. DDL MariaDB può fare commit impliciti; backup e verifica di ripetizione. Non sovrascrivere quantità attive da seed/import. Conservare limiti storici, ID, ledger e date originali; nessun limite applicato dopo cutover.
4. Installare adattatori di scrittura sotto transazione canonica, proiezioni autorizzate e ricevute. Migrare insieme `/warehouse/withdraw`, `/mensa/purchase`, ramo deposito `targetTrainerId=0` di inventory transfer, bundle legacy enciclopedie e UI/cache; non lasciare route senza H2/H9. Le operazioni verso altri PG non sono depositi Distribuzione. Operazioni E18 e AS-02 distinte.
5. Attivazione solo dopo prove SQL isolate (due sessioni concorrenti, ultimo articolo, retry, deadlock/retry, stock/saldo/ledger/receipt atomici; rollback dopo ogni writer; migrazione ripetuta e preservazione storico), collaudo browser desktop/mobile, privacy e assenza bypass legacy. Rimozione fisica dei campi legacy è una fase separata, non autorizzata qui.

## Raccordo effetti

`public/api/item_effects.php:256+` (`pokelar_use_item`) apre la propria transazione, blocca clock/trainer, richiede inventario e revision, applica profilo/dosi/target, gestisce effetti temporali e ricevute. **Non invocarla come endpoint o con transazione annidata**. Estrarre/riusare la logica interna necessaria sotto la transazione comune senza cambiare regole dei consumabili. `pokelar_append_inventory` (`db_ops.php:1040`) conserva metadata unità; usare per bag secondo writer canonico. Per consume, la quantità richiesta può richiedere più risoluzioni unitarie; chiavi effetto stabili e rollback completo. Non inviare una falsa richiesta di inventario o lasciare un item residuo dopo consumo. Il prototipo non sceglie target Pokémon, rareStat, ferite manuali o tempi di riposo: adattatore deve validare un target/uso supportato, o negare consumo finché pronto. Nessuna esecuzione automatica delle conseguenze minigioco. Nessun clock avanzato. Prove H13 reali da svolgere con profili ufficiali, effetti temporali, rifiuto target incompatibile, rollback e replay; non simulare come collaudo reale.
