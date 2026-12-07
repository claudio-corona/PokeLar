# Luoghi — prototipi isolati v0.2

6 dicembre 2026. Destinazione proposta: `docs/luoghi/prototypes/`, ramo `docs/implementation-plans`. Revisione 0.2 cumulativa della 0.1. Fonti: dossier Luoghi v1.2 (decisioni A1–F20), DATABASE/API/REGOLE, pacchetto v0.1 e README di coordinamento già consultato. Nessuna modifica applicativa, nessun push, nessun SQL eseguito. Il README.md precedente è conservato come storico v0.1; questo documento aggiorna stato e istruzioni.

## Nuovi file

| File | Finalità | Stato |
|---|---|---|
| php/ActionService.php | Port ActionStore, coda azioni, replay con hash, approvazione, cancellazione obsoleti alla decisione, transazione delegata | Test sintetici |
| php/ActionRoutes.php | Dispatch isolato POST /locations/me/actions e PATCH /admin/locations/live/requests/{id}, actor verificato dal server, errori pubblici | Test sintetici |
| php/LocationReadRepository.php | Letture PDO parametrizzate di posizioni, squadra, ACL presenze, aree, richieste, modalità | PHP lint; non eseguito PDO |
| php/SceneProjection.php | Proiezione marker filtrati per mappa e ACL, token HMAC per vista già autorizzata | Test sintetici |
| ts/client.ts | Client candidato con trasporto iniettato, richieste, lettura, download blob protetto | Test mock fetch |
| react/LocationMapViewport.tsx | Rendering mappa e marker, fit, pan, zoom ancorato, pinch, tap, centering | Solo sintassi/transpilazione |
| react/LocationPlayerMap.tsx | Vista corrente, marker, POI, accessi, selezione Vai lì, click movimento, vista narrativa | Solo sintassi/transpilazione |
| react/useAuthorizedMap.ts | Fetch protetto, annullamento, scoping e revoca Blob | Solo sintassi/transpilazione |
| react/usePlayerLocation.ts | Polling seriale, focus, stato obsoleto e revoca 401/403 | Solo sintassi/transpilazione |
| tests/MemoryActionStore.php | Finto repository, rollback simulato; nessun DB e nessuna autorizzazione di produzione | Fixture |
| tests/api_test.php | 34 asserzioni API/proiezione | Passato |
| tests/client_test.ts | 16 asserzioni client | Passato |
| tests/check_react_syntax.cjs | Controllo sintassi/transpilazione TypeScript JSX | Passato |

## Verifiche svolte

`bash tests/run.sh`: 65 + 34 asserzioni PHP e 19 + 16 TypeScript (134 totali). Lint dei file PHP, typecheck strict dei moduli TS puri e casi negativi di compilazione. `NODE_PATH="$(npm root -g)" node tests/check_react_syntax.cjs`: quattro file React transpilati senza diagnostiche di sintassi. React e @types/react non presenti nell'ambiente: NON è typecheck completo, build React, test DOM o browser. Nessun driver MariaDB PHP in ambiente; nessun SQL/PDO eseguito, nessuna verifica reale di lock/rollback. Il mock simula soltanto applicazione e rollback, non un inventario o database reale.

## Integrazione e limiti

- ActionRoutes non è registrato nel router; il runtime deve autenticare l'attore via helper esistenti, normalizzare ID dal DB, verificare account/PG corrente e adattare le risposte. Il parametro actor non è accettabile dal client. Il prototipo copre due rotte, non tutto API.md. Il campo facoltativo decision_note non è implementato. Non è un server funzionante autonomamente.
- ActionStore è un port, NON l'adapter PDO di scrittura. Il codice di produzione deve implementare transazioni, lock e rivalidazione completa di proprietà, contesto, battle, destinazioni e visibilità. `insert` crea pending; `apply` e `finish` devono condividere transazione, bloccare retry concorrenti e cancellare richieste incompatibili al mutare di posizione o modalità (A3; il prototipo annulla alla risoluzione, non implementa la cancellazione proattiva). `payload_hash` del candidato SQL supporta il replay; la ricostruzione dei payload richiede verifica del contratto persistente. Nessun ordine lock cross-domain fissato. Il mock copre move e collect_loot; transfer e Pokémon restano nelle funzioni pure v0.1.
- E18: mai raccogliere direttamente da PG. L'adapter di produzione deve usare la factory inventario e aggiornare receipt, loot, revisione e inventario atomicamente; finché D07/D09 aperti, non fingere esito applied. Il mock lootReady non è una capacità runtime. No SQL di scrittura nuovo oltre ai tre candidati v0.1.
- Repository PDO legge dati interni, non restituirli direttamente via JSON. SceneProjection proietta solo presenze, non è un proiettore completo di scene, mappe, POI e ACL. Il chiamante deve verificare contesto, etichette, asset e snapshot; B7/B9 restano da salvare atomicamente. Versione HMAC con chiave server, DTO autorizzato ordinato stabilmente e versione media: non usare contatore globale. Redazione pixel lato server non implementata.
- Il client è candidato da adattare a apiRequest, non un secondo login. La sessione/scoping deve essere fornita dalla app; il polling revoca la vista per 401/403. Per i retry conservare lo stesso payload e requestKey nel controller superiore; nessuna coda offline. Il componente mostra Vai lì ma non l'intero pannello squadra (usare nomi/avatar esistenti, non ID in UI finale); gli altri ordini sono ancora nei contratti/regole pure. Click POI/link seleziona, non risolve. Non implementati editor poligoni, console Master completa, anteprima PG, libreria MAP storica e componenti di combattimento. `scene.version` invalida anche il blob: in produzione ottimizzare usando una versione media autorizzata separata, non mantenere pixel revocati durante il cambio. Verificare gesti, marker, resize, accessibilità tastiera, polling con React StrictMode e cambi account in browser; usare componenti/palette esistenti. Non inviare originali al browser. La vista non è un mockup definitivo.
- D04/D05/D06/D07/D08/D09 restano gate globali. Nessuna FK Entità aggiunta, nessuna griglia, nessuna nuova sinergia. Le 20 decisioni approvate non cambiano. SQL v0.1 invariato e da collaudare solo dopo autorizzazione. Non attivare runtime dal ramo docs.
