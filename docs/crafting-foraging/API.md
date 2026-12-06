# Contratto API proposto
Nomi orientativi da allineare a Luoghi e Attività Secondarie (AS-01–04). Le route /api/activities/* sono contratti condivisi del dominio superiore R05, non endpoint paralleli di Crafting; CF fornisce i due adattatori. Non definire qui le API Riposo/Training/Riparazioni. Tutti gli endpoint autenticati; Master per configurazione/override; trainer actor dal token, mai body arbitrario. Visibilità server-side. JSON coerente con {ok,error} e client API esistente.

| Metodo / endpoint | Contratto |
|---|---|
| GET /api/crafting/recipes | ricette visibili, ingredienti, soglie, UT, disponibilità postazione/motivi blocco; non pubblicare private |
| GET /api/locations/{id}/activities | solo contesto autorizzato: foraging abilitato, tipi, stato pubblico, postazioni accessibili; nessuna azione E18; profili e loot segreti solo Master |
| POST /api/activities/preview | tipo, recipeKey/version o activity/locationId, requestedUT, selectedInventory, stationRef, targetSlug opzionale, module/tool refs; server calcola pool/requisiti, restituisce revisions e disponibilità; nessun RNG o costo |
| POST /api/activities/resolve | requestId UUID, preview hash/revisions, selection, rollMode (automatic D6, manual_dice, manual_successes, no_roll), manualDice oppure manualSuccesses; policy ricetta e approvazione Master se necessaria; revalidazione e commit atomico |
| GET /api/activities/{id} | receipt visibile al proprietario o Master, roll, esiti, output, consumo e UT |
| GET /api/activities/history | filtrato e paginato |
| GET /api/activities/day | contratto condiviso: disponibilità, remainingUT, scope autorizzato, giorno e revisioni, stato finestra; scope individuale/gruppo AS-Q01 aperto |
| PUT /api/admin/locations/{id}/foraging | configurazione profili, capacità, attività, famiglie rare opt-in, override, expectedRevision |
| POST /api/admin/locations/{id}/stations | create/link station, capacità, livello, reference fisico da CF-INT-01 |
| PATCH /api/admin/crafting/stations/{id} | livello/capacità/abilitazione con revisione; stato effettivo da Entità |
| PUT /api/admin/crafting/recipes/{key} | nuova revisione validata; no mutazione storico |
| PUT /api/admin/foraging/profiles/{key} | nuova revisione, whitelist e fascia completa |
| POST /api/admin/activities/{id}/override | solo prima del commit oppure compensazione separata motivata; mai riscrivere receipt |

## Resolve server
1. Auth; replay prima di RNG: stesso request e hash → receipt; diverso → 409. Validate auth/giorno/finestra/partecipazione/location/station/UT/capacity/inventory/active battle, versione seed e bonus; finestra Master proposta, regole AS-Q01/06 da chiudere. Se cambiato, 409 senza consumi né roll. Presenza/accesso da Luoghi; stato da Entità.
2. Per policy automatic/no_roll o situational autorizzata: nessun D6, successes null e soglia base esplicita; altrimenti D6 random_int(1,6) oppure input manuale validato; D10 random_int(1,10) per UT quando successi positivi, poi gruppi whitelist. Per famiglie rare, esclusioni e blocklist determinare slot e gruppi effettivi prima del roll; mirata non bypassa filtro. Nuclei mai random. Manual input Master ammesso con traccia.
3. Consumo/output, addebito UT e decremento capacità (solo ambientale), append inventory tramite helper/profilo. Audit D6, D10, quantità/modificatori. Un'unica transazione e receipt di Attività Secondarie, addebito attraverso ledger condiviso. Restituire bundle/refresh token e revisioni, no segreti. Non modificare clock.
4. Annullamento preview gratis; dopo resolve no reroll gratuito. Operazioni che richiedono regia Master pending solo autorizzazione, senza consumo/riserve persistenti o RNG anticipato; no lock durante attesa; revalidare al resolve. Nessuna route per riprendere lavorazione incompleta, scadenze, produzione periodica o commercio. Override con log originale e nuovo; compensazione separata dopo commit.

Codici: 400 input non valido, 401 auth, 403 permesso, 404 risorsa non visibile, 409 conflitto stato/revisione/capacità/replay, 422 ricetta/profilo dati non validi, 500 errore sanitizzato. Non esporre eccezioni SQL o note segrete. Test doppio click, retry dopo timeout, multi-device. Contratti e lock vanno chiusi con regia.

## Distinzione E18 e integrazioni AS
E18 Luoghi è richiesta/approvazione esplicita Master per ogni raccolta di oggetto fisico; nessun trasferimento prima, nessun costo UT implicito. Foraging non chiama E18, non consuma location_loot, nessuna approvazione individuale dei risultati soltanto perché sono oggetti. Autorizzazione Master solo dove prescritta dalla policy attività. Scorciatoie UI o route legacy non aggirano finestra/ledger o E18. Riparazioni delegano esiti ad Entità, training conserva train_start/train_roll master-only (R00_PREFLIGHT); costi e momento addebito AS-Q03/04 aperti. Non duplicare progressione, stato macchinario o riposo.
