# Dati e migrazioni

## Fonte autorevole

Per il Worker vale la sequenza [cloudflare/migrations](../cloudflare/migrations/) configurata in `wrangler.jsonc` sul binding `DB`. Attualmente sono presenti 90 file, da `0001_core.sql` a `0090_clock_trigger_pokemon_json.sql`. L’elenco locale non prova quali siano applicati sul remoto.

Aggiungere un file `NNNN_nome.sql` con il numero successivo libero dopo la sincronizzazione. Conservare le migrazioni applicate: non cancellarle né modificarle. Verificare compatibilità SQLite/D1 e distinguere modifica di schema, riempimento, verifica e ripristino. Le migrazioni del Durable Object in Wrangler hanno una sequenza separata.

| Ambito | Relazioni da preservare |
|---|---|
| Accesso | Account attivo e sessione, appartenenza per campagna e account, ruolo ed eventuale allenatore |
| Schede | Allenatore e roster, `holders` associa il proprietario a `profiles` per campagna e Pokémon. Distinguere selvatici e schede amministrative |
| Inventario | Borse, quantità riservate, assegnazioni, dosi e modificatori temporizzati seguono titolare e orologio della campagna |
| Comunicazioni e media | Messaggi, NOTE e riferimenti agli oggetti R2. La 0061 aggiunge catture CAMERA, operazioni, risposte e ricevute delle sinergie |
| Luoghi e attività | Posizione e mappa, visibilità individuale, entità, scorte e scena condivisa. Giornata, inviti, ricette ed esiti con ricevute |
| Incontri | Dalla 0063, `battle_encounters` conserva stato e revisione. Membri, eventi e ricevute legano accesso e richieste all’incontro. Condizioni e schede possono sopravvivere alla scena |

Filtrare ogni risorsa di campagna sul contesto autenticato. Per le scritture multiple usare i batch D1 e i controlli di revisione del servizio. Una scrittura condizionata che aggiorna zero righe deve impedire anche gli effetti successivi. Verificare doppia richiesta e concorrenza. Tenere separata la gestione degli oggetti R2, esterna alla transazione D1.

## Dati correnti

Il D1 di staging contiene i dati di campagna importati; il bucket R2 privato `pokelar` conserva media, audio e planimetrie. Non eseguire scritture remote su D1 o R2 fuori dai percorsi autorizzati del workflow di staging. Backup, pacchetti ed estratti restano privati, fuori dal repository e mai in Git.

Il caricamento dei dati su una destinazione nuova è una procedura gestita dal proprietario e fuori dalla CI.

## Scritture remote e ripristino

Il [workflow di staging](../cloudflare/README.md) usa `npx --yes wrangler@4.50.0 d1 migrations apply DB --remote` tramite l'opzione manuale `prepare_d1`; applica solo le migrazioni pendenti e non modifica i dati esistenti.

Procedura di recupero coordinato D1 e R2, ripetibile con i comandi wrangler 4.50.0 verificati. Eseguirli dalla radice solo in ambiente autorizzato.

1. **Backup.** `npx --yes wrangler@4.50.0 d1 export DB --remote --output=backup.sql` esporta schema e dati. I media restano nel bucket privato `pokelar`: conservare copia privata completa; `uploads.zip` archivia gli upload.
2. **Import su copia.** `npx --yes wrangler@4.50.0 d1 execute <destinazione> --remote --file=backup.sql` su destinazione verificata vuota secondo la guida di collaudo.
3. **Verifica contenuti.** Conteggi SQL della guida di collaudo (utenti, campagne, membri); input manuale `audit_maps` per planimetrie e hash in sola lettura; `/api/health` con `dbConnected` e `schemaReady`.
4. **Ripristino.** Prima un nuovo backup dello stato corrente. `d1 execute DB --remote --file=backup.sql` per D1; risincronizzazione dei media dal backup privato per R2. Mai sostituire righe vive con dump vecchi fuori da una finestra gestita.
5. **Ritorno alla versione precedente.** `npx --yes wrangler@4.50.0 deployments list` individua la versione; ripubblicare il commit precedente (`git checkout <SHA>` più deploy con il token, oppure dashboard). In 4.50.0 `deployments` non offre il rollback da CLI. Il rollback del Worker da solo non ripristina D1 o R2: ripetere i passi 1 e 4.
6. Nota ambiente: su Windows `d1 migrations apply --local` può interrompere sulla 0020 (splitter dei trigger `BEGIN...END`); il percorso verificato è quello remoto del workflow.