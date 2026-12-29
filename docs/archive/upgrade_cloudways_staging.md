# Migrazione 3.0 su staging Cloudways (non produzione)

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.

La nuova modalità mantiene il controllo socket-only della copia isolata originale. Su hosting condiviso verifica nomi distinti e privilegi del solo schema staging. Non usare credenziali master del server, né account con ruoli, grant wildcard o permessi globali. Non rende automaticamente il sito privato e non garantisce quiescenza: tenere la nuova applicazione in manutenzione, senza accessi o writer concorrenti, e verificare backup e restore prima dell'apply. Non scrivere file privati nella webroot, né committare credenziali/manifesti.

Aggiungere al solo config privato della nuova applicazione:
- CAM_STAGING_DATABASE: nome esatto database copia (uguale a DB_NAME)
- CAM_PRODUCTION_DATABASE: nome del database originale (diverso)
- CAM_MIGRATION_MANIFEST: percorso assoluto privato del manifesto
- CAM_STAGING_MAINTENANCE_CONFIRMED: true solo dopo backup verificato e writer fermati

Da public_html, con umask 077:
`bash scripts/upgrade_db_3_0.sh --staging-manifest ./pokelar-config.php NOME_COPIA > /percorso/privato/manifesto.json`

Questo genera un template in sola lettura (a parte il lock consultivo). Verificare tutte le righe e le impronte; ogni riga items deve avere scope official o campaign, le altre global o campaign. Soltanto se un item locale ha flag legacy 0, l'operatore può approvare esplicitamente normalizeCustomFlag:true nella singola riga insieme a scope campaign. Nessuna classificazione da flag/nome soltanto. Verifica finale di tutte le colonne originali (eccetto metadata flag esplicitamente riconciliato) e di tutti i flag attesi. Non ignorare errori o sostituire i fingerprint.

Dopo classificazione approvata e backup verificato:
`bash scripts/upgrade_db_3_0.sh --apply-to-staging ./pokelar-config.php NOME_COPIA`

Non è un cutover CAM: primo Admin, modalità scoped, training e Distribuzione richiedono procedure separate. Non eseguire sul DB di produzione. Se un gate fallisce dopo DDL ripristinare la copia, non forzare.
