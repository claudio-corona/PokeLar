# CAM — priorità creazione campagne, ritiro copia intercampagna
8 dicembre 2026. Mandato del committente: «copie tra campagne non è importante, via.. più importante creazione campagne».

## Decisione prevalente
- Rimuovere la copia intercampagna dei modelli dal perimetro corrente. CAM-Q06/Q15/Q16, CAM-T26/T34 e la relativa voce Console Admin sono storici: nessuna implementazione aggiuntiva, UI o risoluzione di dipendenze di copia. Resta obbligatoria la negazione di qualsiasi copia intercampagna non autorizzata; nessun clone di campagna. Le duplicazioni interne di Distribuzione H14/Q18 sono un requisito separato e invariato (R04-D).
- CAM-E7 439c5b6 è storico; il commit a0396ba disconnette l'endpoint e sostituisce le prove di successo della copia con due prove di negazione HTTP. Il servizio non montato resta recuperabile dal repository; non è funzionalità attiva.
- Priorità: creazione di campagne vuote, nomina/revoca Master, ingresso esplicito, isolamento, integrazione client; nessuna duplicazione del lavoro R01–R05.

## Implementazione candidata CAM-E8
Runtime work/r00-r01 a0396ba829c5425ba9ca4b036bf3b054f2b120a3: POST /platform/campaigns con nome, masterUserId facoltativo e requestKey. Identificativo casuale 32 caratteri; root db_only, clock non impostato, revisioni iniziali zero. Nessun dato di gioco, legacy link, configurazione locale, stock o documento copiato. Master esplicito se indicato, account attivo e verificato; Admin non eredita membership. Senza Master la campagna è amministrabile ma non accessibile ai giocatori. Transazione root/account, audit globale e ricevuta idempotente legata all'attore/payload. UI SILPH con conferma e nomina opzionale.
- CI 48098187018 precedente: r00_integration, r00_backup_upgrade, frontend e quattro job di regressione verdi al controllo; restante CI non certificata.
- CI 48099011454 su E8 in coda al controllo; creazione HTTP verificata solo dopo esito positivo. Test nuovo usa radice sintetica nel DB isolato. Nessuna seconda campagna di produzione creata.
- Gate CAM-G di attivazione, backup/restore, schema finale, integrazione client e tutte le autorizzazioni ancora necessari. Nessun merge/deploy. Purge definitivo distinto dalla creazione, resta bloccato.

## Dati test
Il committente ha autorizzato a sacrificare le vecchie planimetrie di test. Non implementare recuperi speciali; eventuale rimozione durante il cutover dopo identificazione e backup, senza cancellare indiscriminatamente media reali. Nessun intervento sui dati di produzione in questa fase.


## Decisione successiva del committente: rinvio eliminazione definitiva
Confermata la priorità di chiusura CAM-D/E. Il purge definitivo DB/storage è rinviato, non costituisce lavoro da sviluppare per la chiusura tecnica D/E: l'endpoint distruttivo resta negato, archiviazione/riapertura restano disponibili, anteprima aggregata E9 è solo informativa e non un manifest di cancellazione. CAM-T38 è DEFERRED/PURGE_GATE, non PASS. Retention, journal e backup/restore del purge da definire separatamente prima di una futura attivazione. Nessuna autorizzazione a cancellare dati reali.
- Evidenza runtime 8ffbf09cfd209aff151892da635e756143df8cc1: CI 48117678920 completata 10/10 SUCCESS, incluso r00_backup_upgrade, r00_integration, frontend e browser. Non equivale a rilascio del client completo.
- Pacchetti 1–3 avviati con runtime 3b8df3d3f059535bef440e6276642e7c8bd4c9c3: client legato all'epoca di selezione, trasporto upload/download privati, componenti COM/clock/creazione Pokémon riutilizzati nella preview, consultazione ARCHIVE e cataloghi. CI 48120700510 accodata; esito da verificare. Editor avanzati, assegnazioni documenti e altre schermate legacy non ancora integrate. R01–R05 mantengono le dipendenze documentate.
