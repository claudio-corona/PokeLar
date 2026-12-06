# PokéLar — Luoghi: contratti API

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> v0.1 | 6 dicembre 2026 | Proposta tecnica, non implementazione.
> Fonti: [LUOGHI.md](LUOGHI.md), [AUDIT.md](AUDIT.md), [DATABASE.md](DATABASE.md), [REGOLE.md](REGOLE.md).
> Riferimento repository: `main` / `3d1639b76ff0a2d1e677357e7620b6295a6f3456` (ricognizione statica documentata in AUDIT).

## 1. Convenzioni

Le rotte qui nominate sono proposte, da verificare contro il router PHP esistente. URL con prefisso `/api`; JSON con camelCase nei nuovi contratti. Mantenere i contratti snake_case dei consumer legacy fino al cutover coordinato. `apiRequest` di `src/services/apiClient.ts` rimane il trasporto autenticato. Identità e ruolo vengono ricavati da `pokelar_require_auth`; le rotte admin usano `pokelar_require_master`. Non introdurre nuovi login, WebSocket, o endpoint pubblici di scena. PG senza allenatore assegnato non può operare sulla scena. Luoghi non richiede MAP.

Gli ID interni sono BIGINT UNSIGNED: concordare serializzazione sicura (stringa decimale se oltre `Number.MAX_SAFE_INTEGER`), senza conversioni silenziose. `publicKey` è una chiave opaca di posizione; non è un ID di scheda. Usarla per i marker PG, incluso quello sconosciuto. Le coordinate sono normalizzate [0,1] e riferite alla mappa originale. Coppia x/y entrambe presenti o entrambe assenti. Per i payload di scrittura distinguere proprietà omessa (immutata in PATCH) da null (rimozione esplicita di valore facoltativo). Validare tipi, stringhe, FK, enum e quantità; nessun mass assignment.

## 2. Rotte attuali da mantenere o adeguare

| Rotta esistente | Azione prevista |
|---|---|
| `GET /locations/published` | Conservare compatibilità per MAP/RADAR/CAMERA; sostituire SELECT * con proiezione autorizzata, URL protetti e mappa principale derivata. Filtrare planimetrie precedenti secondo modulo MAP installato e autorizzazioni; RADAR/CAMERA non devono offrire un bypass. |
| `POST /locations/loot/{lootId}/collect` | Conservare URL/servizio come ingresso a richiesta pendente; nessuna raccolta diretta da PG. Approvazione Master rivalida e usa transazione inventario/loot, senza duplicazioni (E18). |
| `GET, POST /admin/locations` | Conservare archivio; POST crea nuovo ID e slug univoco senza upsert per omonimia. |
| `PUT, DELETE /admin/locations/{id}` | Conservare modifica completa e cancellazione protetta; niente distruzione a cascata di dati campagna. |
| `POST /admin/locations/{id}/loot` | Conservare creazione, eventuale poiId coerente. |
| `PATCH, DELETE /admin/location-loot/{id}` | Conservare gestione Master, definire correzione senza duplicare inventario. |
| `POST /admin/upload` | Riutilizzare storage, validazione MIME e limiti; aggiungere tipo originale mappa privato. |
| `GET /media/asset/{id}` | Negare distribuzione generica degli originali protetti, incluso percorso legacy. Non rompere avatar pubblici. |
| `/media/archive/*`, `/rocket/terminal`, `/battle/*`, `/synergies/*` | Non riscrivere. Integrare solo mediante contratti concordati. |

Le rotte elencate senza prefisso `/api` sono relative all'API. Riferimenti a codice e righe in AUDIT §1. Non attivare i nuovi consumer se la migrazione è incompleta. Le funzioni `fetchPublishedLocationsFromDb`, `collectLocationLootInDb`, `fetchAdminLocations`, `saveAdminLocation` e upload in cloudDbClient sono i punti di adattamento.

## 3. Archivio e editor Master

| Metodo e percorso proposti | Input / effetto |
|---|---|
| `GET /admin/locations` | Lista completa Master, gerarchia e riepiloghi; preservare eventuali campi legacy consumati. |
| `POST /admin/locations` | name obbligatorio; parentId, publicName, category, description, masterNotes, coverAssetId, isPublished, isSecret, sortOrder facoltativi. |
| `GET /admin/locations/{id}` | Scheda Master e riferimenti a mappe, figli, POI, accessi e loot. |
| `PUT /admin/locations/{id}` | Modifica controllata; verifica cicli, mappe e riferimenti dipendenti. |
| `DELETE /admin/locations/{id}` | Solo se nessun riferimento da preservare; altrimenti conflitto. |
| `GET, POST /admin/locations/{id}/maps` | Elenco/creazione mappa con name, assetId, defaultVisible, sortOrder; dimensioni lette dal server. |
| `PATCH, DELETE /admin/location-maps/{id}` | Modifica o rimozione protetta. Sostituzione immagine richiede conferma se cambia geometria. |
| `POST /admin/location-maps/{id}/areas` | locationId, polygon, defaultVisible; valida discendenza e geometria. |
| `PATCH, DELETE /admin/location-areas/{id}` | Modifica/rimozione del poligono, non della scheda luogo. |
| `POST /admin/locations/{id}/pois` | name, poiType, iconKey, description, masterNotes, mapId/x/y, stateLabel, defaultVisible, archiveDocumentId/itemId facoltativi. |
| `PATCH, DELETE /admin/location-pois/{id}` | Modifica/rimozione; stato collegato non scrivibile qui se posseduto da Entità. |
| `POST /admin/location-links` | name, linkType, from/to con locationId/mapId/x/y, bidirectional, accessState, requirementsNote, defaultVisible, requiresMasterApproval, controllerPoiId facoltativo. |
| `PATCH, DELETE /admin/location-links/{id}` | Aggiorna entrambe le direzioni della stessa riga; rimozione sicura. |

Risposte create: 201 `{ok:true,id:...}`; patch/put/delete: 200 `{ok:true}` e revisione o nuova rappresentazione se utile. Il client rilegge la scheda. Proposta: raggruppare il codice in handler dedicato `location_routes.php`/helper condivisi, non moltiplicare il blocco index.php; non riorganizzare indiscriminatamente il backend.

Esempio creazione luogo minimo:

```json
{"name":"Deposito di prova"}
```

Esempio poligono (rettangolo dimostrativo):

```json
{"locationId":12,"polygon":[{"x":0.1,"y":0.1},{"x":0.4,"y":0.1},{"x":0.4,"y":0.3},{"x":0.1,"y":0.3}],"defaultVisible":false}
```

## 4. Lettura live e consultazione

| Metodo e percorso proposti | Ruolo | Risposta |
|---|---|---|
| `GET /locations/me?version=...` | PG autenticato | Stato corrente, squadra, richieste proprie, proiezione autorizzata della scena corrente; `{ok:true,unchanged:true}` se token valido. |
| `GET /locations/maps/{id}` | PG autenticato | Mappa corrente autorizzata; consultazione remota di mappe precedenti riservata al modulo MAP e verificata lato server, senza presenze live. |
| `GET /locations/known/{id}` | PG autenticato | Scheda narrativa autorizzata nel contesto corrente; nessun archivio di planimetrie precedenti in Luoghi. |
| `GET /admin/locations/live?locationId=...&mapId=...&version=...` | Master | Scena selezionata, posizioni party e richieste in sospeso. Parametri di vista non sono mutazioni. |
| `GET /admin/locations/preview/{trainerId}?mapId=...` | Master | Stesso proiettore PG, non un filtro CSS della vista Master. |

Schema di esempio (ID fittizi, campi omissibili; versione opaca non contatore globale):

```json
{
  "ok": true,
  "version": "opaque-view-token",
  "current": {"locationId":12,"mapId":31,"x":0.42,"y":0.67,"positionRevision":8},
  "movementMode":"request",
  "location":{"id":12,"name":"Deposito di prova","description":"Un deposito."},
  "map":{"id":31,"name":"Piano terra","width":1600,"height":900,"imageUrl":"/api/locations/maps/31/image"},
  "presences":[{"publicKey":"019-test-opaque-key","visibility":"unknown","anonymousKind":"presence","label":"Presenza sconosciuta","x":0.62,"y":0.45}],
  "pois":[{"id":41,"name":"Cassa","x":0.3,"y":0.3,"actions":["examine","interact"]}],
  "links":[{"id":51,"name":"Porta","accessState":"blocked","x":0.2,"y":0.4}],
  "squad":[{"pokemonId":71,"mode":"ball","positionRevision":2}],
  "requests":[]
}
```

Il valore di `publicKey` illustrato non è un UUID reale. Identificato: aggiungere solo label e avatar pubblicabili, mai scheda intera per default. Nascosto: nessuna riga, ID, geometria o conteggio sensibile. Destinazione link assente se non autorizzata. Le informazioni della propria squadra vanno combinate con il bundle esistente, non inviare due copie di statistiche. Se PG non collocato, `current:null`, nessuna scena inventata. Per mappa non disponibile, `map:null` e vista narrativa.

Il proiettore costruisce il payload con allowlist esplicite; nessun oggetto DB grezzo, note Master, asset originali o URL identificativi. La chiave di revisione PG è legata ad attore, autorizzazioni e contenuti consentiti; l'uguaglianza del token non esonera da autenticazione. Non mostrare la revisione globale come contatore di azioni segrete. Lettura e token devono descrivere lo stesso snapshot.

## 5. Azioni PG e risoluzione Master

Proposta di contratto unico per le richieste Luoghi (movimento, ordini Pokémon e raccolta) (corrisponde a `location_action_requests`, non motore universale di interazioni):

`POST /locations/me/actions`

```json
{"requestKey":"client-generated-unique-key","type":"move","expectedPositionRevision":8,"target":{"mapId":31,"x":0.48,"y":0.62}}
```

| type | Campi specifici | Vincoli |
|---|---|---|
| `move` | target.mapId, x/y | Solo PG proprio, stessa mappa fisica; sottoluogo determinato dal server se univoco. |
| `transfer` | linkId | Estremità e direzione ricavate dal server; non accettare destinazione arbitraria. |
| `pokemon_command` | pokemonId, command, target solo per goto | Proprietà e squadra validate; command release/recall/follow/stay/goto. |
| `collect_loot` | lootId | Sempre pending per il PG; approvazione Master specifica e transazione inventario. |

Per comandi Pokémon la revisione attesa è quella dell'esemplare (se inizialmente non configurato, si usa procedura Master; niente creazione arbitraria). Target senza coordinate è valido soltanto nei flussi narrativi autorizzati. Per movimento libero non passare a un'altra mappa o luogo tramite ID scelto dal client; la transizione fra sottoluoghi sulla stessa mappa è distinta da un trasferimento via accesso.

Risposta applicata `200 {ok:true,status:"applied",requestId:101}`; in attesa `202 {ok:true,status:"pending",requestId:101}`. Il client aggiorna subito la proiezione; non muove definitivamente il token prima dell'esito. Retry con stesso attore, requestKey e contenuto normalizzato restituisce l'esito originale, anche se la posizione è cambiata; stessa chiave con contenuto diverso = 409. Lo stato terminale non viene rieseguito.

| Metodo e percorso proposti | Azione Master |
|---|---|
| `POST /admin/locations/live/place` | Colloca/sposta uno o più PG/PNG/Pokémon, target comune o posizioni per soggetto; usa ID schede esistenti, transazione atomica. |
| `POST /admin/locations/live/remove` | Rimuove presenza, non scheda; gestisce follower e richieste pendenti. |
| `PATCH /admin/locations/live/movement-mode` | mode free/request/locked, scope party o trainerId; override null per ripristino default. |
| `PATCH /admin/locations/live/visibility` | target {type,id}, audience party o trainerId, visibility, anonymousKind facoltativo; semantica in REGOLE. |
| `PATCH /admin/locations/live/requests/{id}` | decision approve/reject/cancel; eventuale nota riservata; applica e chiude atomicamente, anche per la raccolta oggetti. |
| `POST /admin/locations/live/start-battle` | Proposta: passa presenze selezionate al sistema Combattimenti; nessuna seconda battaglia o simulazione. Contratto D05. |
| `POST /admin/locations/live/pokemon-command` | Intervento Master sui comandi e stato esplorazione, senza modificare scheda. |

Azioni Master dirette rispettano integrità e registrano audit. La libertà di regia non permette di bypassare FK o divulgare segreti accidentalmente. Il trasferimento forzato non cambia automaticamente il flag di pubblicazione: se il contesto è nascosto, richiedere esplicita scelta Master di renderlo fruibile. Nessun movimento remoto da una mappa soltanto consultata.

## 6. POI e loot

`GET /locations/pois/{id}` restituisce solo POI autorizzato nel contesto e azioni disponibili; un ID indovinato non conferisce accesso. `examine` può essere semplice lettura; `interact` può essere gestito narrativamente dal Master. Non creare un endpoint che prometta automaticamente esiti di prove. Per oggetti raccoglibili mantenere la rotta esistente come ingresso alla coda, con 202 pending; esporre solo righe accessibili/non raccolte. Approvazione Master tramite coda, 200 applied solo dopo transazione effettiva; verificare retry e rifiuto. E16 terminale accessibile a distanza nella stessa stanza; E17 soggetto dell’interazione può essere Pokémon proprio presente, risoluzione Entità/Master. Nessun bypass via route legacy. Per un POI collegato utilizzare il contratto di Entità, o la funzionalità ARCHIVE/inventario competente. L'azione `use_module` è un ingresso verso il modulo installato compatibile, non una nuova risoluzione. Non introdurre un servizio universale di azioni prima dell'accordo inter-chat.

## 7. Immagini e riservatezza

Proposte: `GET /locations/maps/{id}/image` (redatta per PG); `GET /admin/location-maps/{id}/original` (Master); anteprima Master con proiezione e media del PG selezionato, rotta admin esplicita. Accesso verificato ad ogni richiesta. `Cache-Control: private, no-store`, `Vary: Authorization`; niente filename segreto. Usare fetch Bearer con allowlist di percorsi interni e Blob URL revocabili; non passare token in query string né a host arbitrari. Per i link CAMERA/cover protetti applicare policy equivalente; non basta il controllo della scheda. Sincronizzare versione immagine e JSON (se cambia l'autorizzazione, invalidare la risorsa locale); non conservare copie non autorizzate in PWA/cache. Non servire originale riservato da `/media/asset/{id}` o storage diretto. Verifica PHP/GD/Imagick e dimensioni in staging obbligatoria. I contenuti già ottenuti legittimamente non sono revocabili retroattivamente.

## 8. Errori, concorrenza e audit

| HTTP | Codice proposto / comportamento |
|---|---|
| 400/422 | `INVALID_INPUT`, `INVALID_COORDINATES`, `INVALID_HIERARCHY` (allineare convenzioni PHP). |
| 401 | Sessione non valida: usare codici auth esistenti, pulire dati privati. |
| 403 | `MOVEMENT_LOCKED`, azione non propria, account non abilitato. |
| 404 | Oggetto non disponibile/non autorizzato, senza confermarne l'esistenza segreta. |
| 409 | `STALE_POSITION`, `LINK_BLOCKED`, `REQUEST_CONFLICT`, `REFERENCED_RESOURCE`, loot non disponibile. |
| 503 | Schema non pronto o servizio temporaneamente non disponibile; nessuna scrittura parziale. |

Formato coerente con `pokelar_json`: `{ok:false,code:"...",error:"Testo italiano non rivelatore"}`; niente stack trace, SQL o nomi segreti nelle risposte PG. Le operazioni usano lock e transazioni di DATABASE §11, revisione soggetto e idempotenza. L'approvazione rivalida policy, direzione, visibilità, proprietà e stato attuali; conflitto = nessun movimento. Il log `pokelar_log_operation` resta Master. Polling seriale indicativamente 3s con vista attiva; refresh dopo azione/focus, ignorare risposte obsolete, non accodare scritture offline. 401/403 revoca vista; errore di rete temporaneo mostra ultimo stato autorizzato come non aggiornato.

## 9. Gate prima della codifica

Nomi rotte, status, schema e contratti POI/Combattimenti/Inventari/MAP sono proposte da allineare. Regole A1–F20 approvate; non riaprirle come se fossero indecise. Nessuna rotta qui descritta è dichiarata implementata. Verificare insieme REGOLE, DATABASE e INTEGRAZIONI, non creare API concorrenti con altre chat. Test di accettazione in [TEST.md](TEST.md).

### Compatibilità client della raccolta e di MAP

`collectLocationLootInDb` e i consumer attuali devono distinguere pending da applied: il vecchio messaggio «aggiunto alla Borsa» è vietato prima dell’effettiva approvazione. La richiesta legacy usa la stessa coda e una chiave idempotente; aggiornare i consumer insieme al backend. Ogni rotta che restituisce planimetrie o immagini (comprese URL legacy e download diretti) verifica lato server posizione corrente oppure MAP installato e conoscenza autorizzata per consultazione precedente. Non delegare questo controllo alla navigazione client.
