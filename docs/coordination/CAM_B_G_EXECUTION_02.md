# CAM — stato esecuzione e consegna alla nuova chat di regia
8 dicembre 2026. La chat Prompt Codex 2 assume la regia generale. L'utente ha autorizzato proseguimento CAM dopo CAM-A; COM-37/38 restano nella chat tematica e devono essere recepite prima di R01. Nessun deploy, merge, SQL produzione o riapertura di R00.

## Evidenze
Runtime work/r00-r01:
- CAM-A ebdc4b4f540524affcb1b2ace97b3560bc7a5f90, CI 48026427961 verde 10/10: 44 tabelle nel DB fixture, 2 opzionali assenti.
- CAM-B 0d30f430241c7f40dcd01ad2d3566faaf1e219da, CI 48028805390 verde: schema additivo e idempotente.
- CAM-C 14817d7232bbaaca71018388ecffcceff83d8c11, CI 48029450848 verde: mapping privato, dry-run, rollback, quarantena, bootstrap Admin una tantum. Corretto test fresh per usare solo DDL full_install, senza seed. Nessun mapping produzione o identità reale.
- CAM-D1 deac032f219af9b67d832f1494c509146e8f67cd; correzione test Node24 d39917faea79eacde868bf2feeab9c5fe2e32dbc, CI 48030760031 verde. Context PHP e client TS per tab, verifiche SQL A/B isolate, non login/HTTP attivo.
- CAM-D2 f991c055aef6009988818a9d47795756382fbfd5; correzione colonna legacy opzionale 90fa44bd9a2f596fa0691393ade9ea6d2990f6a8, CI 48031510329 verde 10/10. Log backup job 147357414600: schema fresh/upgrade, backfill, finalizzazione scope e rerun PASS. Test iniziali falliti rispettivamente per API TS e colonna opzionale; corretti, non occultati.
- CAM-E service layer 6ae97df9ce100d3079aa4a8ae86db2b556d49b90, CI 48032598121 non conclusa al momento della registrazione: servizi transazionali membership, nomina/revoca, protezione ultimo Admin/Master, sospensione giocatori senza Master, archiviazione/riapertura, audit. Non collegati alla UI/HTTP. Creazione/purge/copia bloccate. Invitare account nuovi e OAuth rimangono aperti.
Main verificata invariata a 3d1639b76ff0a2d1e677357e7620b6295a6f3456.

## Raccordo CAM-F (contratto, non attivazione)
- R01: actor account verificato + PG derivato da membership, incontro e combatant nella stessa campagna; nessuna autorità narrativa implicita Admin. Receipt con scope e account, non solo PG; autorizzazione corrente prima di replay; stessi lock per co-controllo. Tutti gli effetti e storico con radice locale o derivazione verificata.
- R02: Console Master solo per membership Master, non platform_role. Console Admin vede metadati, gestisce account/campagne e nomina, non schede o note. Sessione nuova e UI selector dipendono da CAM-D/E. Non trasformare automatismi legacy in grant.
- R03: Luoghi, Entità, contenitori, fonti, accessi ARCHIVE e asset: root esplicita, FK composte o controllo con lock, nessuna lettura/scrittura da ID fornito senza scope. Risolvere anche link JSON, media e riferimenti orfani.
- R04/R04-D: usare i writer esistenti di stock/inventario e receipt; account = attore, PG = titolare. Stock e storico per istanza locale, non clonare stock per modelli, niente prelievo remoto, niente duplicazione inventario. H1–16, Q17–18 e regressioni E18. Non modificare meccaniche ora.
- R05: tempo/UT/effetti, crafting, attività e batch vincolati alla radice; scadenze/fame e storico non attraversano campagne. Regole specifiche restano nei dossier relativi.
- R06 sospesa.

## CAM-G — gate e residui
PASS parziale sui componenti MariaDB/TS e regressione CI; nessuna attestazione CAM-T01–40 integrale. Restano necessari:
1. CAM-D integrazione runtime: login Google e claims, sostituire allowlist legacy, tutti i reader/writer, SQL join, query per ID, bulk/batch, clock, battle, moduli, inventario/receipt/CAS, asset/ACL/cache/PWA; nessun percorso alternativo. Concorrenza reale con due connessioni e HTTP, UI A/B e verifica errori/count/autocomplete.
2. CAM-E endpoint autentici e UI SILPH, onboarding account nuovo, selettore, cataloghi e copia dipendenze/nuovo ID, creazione controllata, purge con journal DB/storage e conferma. Non collegare servizi nuovi al router legacy prima delle guardie. Nessun clone campagna.
3. CAM-F implementazione nel rispettivo dominio; non dichiarare collaudati moduli futuri. CAM-G collaudo integrale, mapping reale privato, backup e ripristino DB/storage, maintenance e rollback verificati. Non attivare seconda campagna.
4. Preservare default campagna legacy master e account/PG, dati e invarianti; non eseguire finalizzazione DDL su produzione senza writer compatibili e mapping completo.

Conclusione: CAM-B/C candidati collaudati su fixture; CAM-D/E parziali, CAM-F raccordo scritto, CAM-G aperta. **CAM non chiusa e R01 non avviata.** La prossima unità esecutiva è CAM-D runtime end-to-end, non ulteriore schema teorico.
