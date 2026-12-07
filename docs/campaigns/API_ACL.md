# Campagne — contratto API e autorizzazioni candidato v0.4
CAM-Q01–21 approvate, H1–16 recepite. Nessun nuovo endpoint attivo. Nomi indicativi; adattare a PHP/MariaDB e al router esistente.

## 1. Capability (contesto server)
| Azione | Admin piattaforma | Master attivo nella campagna | Trainer attivo assegnato |
|---|---|---|---|
| Elenco metadati campagne, crea/archivia/riapri/elimina | sì | no | no |
| Account globale, nomina/revoca Master | sì | no | no |
| Cataloghi ufficiali scrittura | sì | no | no |
| Modello custom inventario copia tra campagne | solo se anche Master in entrambe, origine/dest attive | no da solo | no |
| Leggere segreti, note e schede campagna | no senza Master | sì | solo proiezione autorizzata del proprio PG, non segreti Master |
| Modificare PG/PNG, stock, mappa, tempo, richieste, custom locali | no senza Master | sì | no |
| Invitare/revocare/assegnare giocatori locali | no senza Master | sì | no |
| Consultare enciclopedia ufficiale | sì | sì | sì |
| Consultare tutti i modelli locali | no senza membership | sì | sì nella campagna |
| Azione di gioco/trasferimento/distribuzione | no senza ruolo di gioco pertinente | flusso Master esplicito | proprio PG, ACL/regole dominio |
La colonna Admin indica solo ruolo piattaforma; le capability non sono ereditarie. Due Master hanno stesse capability. Nessun ruolo Master-assistente. Proposta tecnica: archiviata read-only Master, nessun gioco PG; admin lifecycle sempre esplicito, da verificare con regia. Deleting fail-closed.

## 2. Contesto e sessione
Autenticazione Google/identità globale esistente; verificare account.status e sub; bootstrap Admin esplicito una tantum lato server, nessuna promozione/riattivazione ad ogni request. Disattivare default/allowlist MASTER_EMAILS che oggi bypassa revoche dopo cutover verificato; non rimuovere prima di aver verificato accesso del primo Admin.
- GET session restituisce platformRole, lista minima di membership accessibili (campaignId/name/role, nessun segreto), eventuale contesto attivo, trainerId solo per membership pertinente, capability; zero = nessun ingresso gioco, una = diretto, più = selettore. Admin può entrare in Console Admin anche senza membership. Pending separato, non attivo.
- Richiesta gioco esplicita X-Pokelar-Campaign o route param (scegliere un solo contratto uniforme); server deriva account dal token, rilegge membership e campagna, controlla revisioni di contesto (account/membership/lifecycle) e permesso. Non fidarsi di trainer_id/role/scope nel body. Header non è autenticazione. Zero/multipla ambigua fail closed; legacy senza header ammesso temporaneamente soltanto quando una campagna autorizzata attiva e compatibilità approvata; non default globale.
- Context switch per tab, non aggiornamento globale di app_users: interrompere polling/request, cache per account+campaign+projection, abort e scarto risposte tardive con epoch lato client. Mutazioni già partite in campagna A restano esplicitamente A: non reindirizzarle in B, mostra esito solo nel contesto corretto. Revoca verifica DB anche in transazione prima del commit; vecchie richieste non trasferiscono autorità. No service worker cache privata cross-context, invalidare dati su logout/revoca; URL asset non grant.
- Errori candidati 401 sessione, 403 capability generale, 404 oggetto assente/non autorizzato senza distinzione, 409 contesto stale/conflitto, 422 input valido sintatticamente ma semantica errata. Non rivelare ID/nomi/quantità della campagna altra negli errori.

## 3. Route candidate e migrazione
| Route indicativa | Controllo / risposta |
|---|---|
| GET /api/session (adattare esistente) | account; lista membership minima e platformRole; nessun bundle non autorizzato |
| GET/POST /api/platform/campaigns | Admin; lista metadata, create id/name, request key; nessun clone; gate seconda campagna |
| PATCH /api/platform/campaigns/{id}/status | Admin, expectedLifecycleRevision, archive/reopen, transazione e invalidazione |
| POST /api/platform/campaigns/{id}/deletion-preview | Admin; impatto aggregato senza segreti, conferma one-time/expiry e revisione |
| POST /api/platform/campaigns/{id}/delete | Admin, conferma preview, request key/revision, purga controllata; nessun GET distruttivo |
| GET/PATCH /api/platform/users/{id} | Admin; status/account globale, non trainer globale; proteggere ultimo Admin |
| PUT/DELETE /api/platform/campaigns/{id}/masters/{userId} | Admin, account valido, membership Master esplicita; transazione e audit; protezione ultimo Master proposta |
| GET/POST/PATCH /api/admin/users[...] | Master corrente; evolvere in gestione membership trainer locale; no modifica global status/role, no DELETE account |
| /api/admin/trainers, archive, time, battle, locations, moduli, etc. | Master corrente, scope in ogni query; mantenere semantica Console Master, non richiedere Admin globale |
| /api/platform/catalog/... | Admin, scrittura solo ufficiale; import seed autorizzato e namespace verificato |
| /api/admin/catalog/items/... | Master locale, solo custom originale, no override ufficiale; listing combinato per lettura |
| POST /api/platform/item-model-copies | Admin + Master attivo in entrambe, sourceItemId/sourceCampaign/destinationCampaign/newSlug/expectedSourceRevision/requestKey, nuovo ID e snapshot; rifiuto riferimenti irrisolti |
| /api/media/asset/... /api/media/archive/... | proiezione scope+ACL; globali pubblici solo se esplicitamente classificati; no URL diretti privati |
| /api/trainers/me/sync, COM, battle, DEX, loot, item use | account+membership; derivare PG dal contesto; writer/CAS/idempotenza esistenti, presenza e ACL di dominio |
Attuale /api/admin/* è Console Master (index.php:238–241, admin_routes.php:5–6), non rinominare indiscriminatamente. Inventariare ogni route prima della migrazione; no doppio writer o rotta legacy che aggira capability.

## 4. Co-controllo, inviti, nomine
Master invita account esistente o invito locale pending con email verificata, senza promozione globale. Se nuovo account, onboarding autentica identità e consuma invito esplicito; non deve riattivare globalmente account bloccato. Master assegna un solo PG locale valido per membership trainer; più account sullo stesso PG ammessi, nessuna duplicazione. Revoca locale blocca solo membership, non account o PG né le altre membership. Proposta: actor_user_id auditato per tutti i writer; un receipt legacy condiviso sul PG non può essere replayato da diverso attore se richiesta personale. Revoca mentre pending: rivalidare attore che ha richiesto, nessuna approvazione automatica; altri co-controllori possono inviare nuova richiesta secondo policy del dominio.
Nomina Master solo Admin, più Master uguali, nessun privilegio narrativo dell'Admin stesso senza grant esplicito. Caso account già trainer nella stessa campagna: proposta cambio ruolo esplicito, mostra perdita/cessazione dell'assegnazione PG, invalidare context; nessuna doppia membership. Policy ultimo Master, revoca Admin e recupero amministrativo da convalidare; evitare auto-promozione e blocco irreversibile.

## 5. Contratti trasversali
Clock, batch, queue, ACL, asset, ricerca/export/import, chiavi idempotenti e cache devono rispettare scope e attore. H1–H16: presenza e policy per operazione server, H6 niente limite legacy, H14 snapshot locale, H16 storico per struttura, no approvazioni parziali. E18 resta loot, AS e UT restano per PG. NERO, ACCESS, DEX e batteria mantengono gate funzionali: scope non conferisce diritto. Due Master non possono applicare due volte una richiesta; CAS/receipt terminale, lock order R00, retry valido. Non creare un endpoint generico che aggiri i domini. Prototipo puro verifica capability e piani; non è autenticazione, router, ACL SQL, writer o collaudo concorrenza.
