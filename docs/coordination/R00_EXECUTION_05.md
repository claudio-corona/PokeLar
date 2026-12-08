# R00 — registro di esecuzione 05
8 dicembre 2026. Mandato: prosecuzione backup/restore/upgrade su dati sintetici. Main 3d1639b76ff0a2d1e677357e7620b6295a6f3456 invariata all'avvio. Baseline runtime ab50200a940c8dccae3e1d1e192be89049e6253f, CI 11 run 47938339994 9/9 PASS.
## Nuovo commit
d8d5924cab05b2c13c00c3ec4752de45bd685c57: tests/r00_backup_upgrade.py e matrice workflow. Ramo work/r00-r01 17 commit avanti, 35 file da main. Nessun cambio al runtime applicativo o alle migrazioni.
- Istanza MariaDB nuova, datadir temporaneo, socket privato, skip_networking, ambiente senza configurazioni reali; tre DB con nomi fissi di fixture.
- Schema legacy riproducibile da database/schema.sql e 01_upgrade_database.sql, prima delle migrazioni datate (non dump storico Cloudways). Verifica assenza campaign_hour. Dati sintetici: PG, account disabled, denaro, Will, Pokémon con TP/felicità zero, oggetto custom, Borsa con due unità/dosi, held, ARCHIVE e permesso can_copy=0, luogo segreto e media.
- Dump logico con single-transaction e manifest SHA256 storage a fixture quiescente. Ripristino pre-upgrade in DB separato, confronto dump/schema/righe/conteggi e 10 invarianti.
- Esecuzione DDL datati come harness R00 già collaudato, escluso seed 2026_12_02_item_use_data.sql; due passaggi, 8 readiness contratti reali, conservazione invarianti e conteggi. Non equivale a test seed completo o migrazione da qualsiasi versione storica.
- Dump post-upgrade, modifica deliberata dei dati sintetici e di un file nella copia di lavoro, restore in terzo DB e storage distinto, confronto byte-level e conservazione backup precedente. Non include backup fisico o simulazione perdita server reale.
## Gate
Run 48005558511 (CI 12, 10 job) avviato, esito nuovo test non ancora verificato. Non dichiarare PASS prima di leggere log. Nessun accesso Cloudways, dati reali, credenziali, merge/deploy. Residui: 4 moderate npm, audit complessivo writer/lock, verifica storage reale, procedura manutenzione/backup/restore operativa sul server autorizzato; CAM non avviata.

## Chiusura sviluppo R00 — 8 dicembre 2026
[R00_CLOSEOUT.md](R00_CLOSEOUT.md): runtime d8d5924cab05b2c13c00c3ec4752de45bd685c57, CI 12 10/10 PASS, 17 commit e 35 file da main. Backup/restore e upgrade legacy sintetico verificati. R00 baseline sviluppo conclusa, G6 deploy bloccato, T01–12 con copertura parziale esplicitata e 4 moderate dev-only residue. Prossimo CAM-A su stesso ramo, audit sola lettura; gate writer/ACL/migrazione prima delle mutazioni dipendenti. Delta COM31–36 approvato secondo dossier type-fix e ui, inserito in R01.4/5/8, nessuna modifica runtime R00. Ordine invariato.
