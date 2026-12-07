# Contratto API proposto
Nomi orientativi da allineare a Luoghi e Attività Secondarie (AS-01–04). Le route /api/activities/* sono contratti condivisi R05; CF fornisce due adattatori, training e repair riusano i domini canonici. API candidate, non nuove autorità globali. Tutti gli endpoint autenticati; Master per configurazione/override; trainer actor dal token, mai body arbitrario. Visibilità server-side. JSON coerente con {ok,error} e client API esistente.

| Metodo / endpoint | Contratto |
|---|---|
| GET /api/crafting/recipes | ricette visibili, ingredienti, soglie, UT, disponibilità postazione/motivi blocco; non pubblicare private |
| GET /api/locations/{id}/activities | solo contesto autorizzato: foraging abilitato, tipi, stato pubblico, postazioni accessibili; nessuna azione E18; profili e loot segreti solo Master |
| POST /api/activities/preview | tipo, recipeKey/version o activity/locationId, requestedUT, selectedInventory, stationRef, targetSlug opzionale, module/tool refs; server calcola pool/requisiti, restituisce revisions e disponibilità; nessun RNG o costo |
| POST /api/activities/resolve | requestId UUID, preview hash/revisions, selection, rollMode (automatic D6, manual_dice, manual_successes, no_roll), manualDice oppure manualSuccesses; policy ricetta e approvazione Master se necessaria; revalidazione e commit atomico |
| GET /api/activities/{id} | receipt visibile al proprietario o Master, roll, esiti, output, consumo e UT |
| GET /api/activities/history | filtrato e paginato |
| GET /api/activities/day | contratto condiviso: disponibilità, remainingUT, scope autorizzato, giorno e revisioni, stato finestra; scope individuale approvato, giorno incluso zero, budget/spent/remainingUT e revisioni |
| PUT /api/admin/locations/{id}/foraging | configurazione profili, capacità, attività, famiglie rare opt-in, override, expectedRevision |
| POST /api/admin/locations/{id}/stations | create/link station, capacità, livello, reference fisico da CF-INT-01 |
| PATCH /api/admin/crafting/stations/{id} | livello/capacità/abilitazione con revisione; stato effettivo da Entità |
| PUT /api/admin/crafting/recipes/{key} | nuova revisione validata; no mutazione storico |
| PUT /api/admin/foraging/profiles/{key} | nuova revisione, whitelist e fascia completa |
| POST /api/admin/activities/{id}/override | solo prima del commit oppure compensazione separata motivata; mai riscrivere receipt |

## Resolve server
1. Auth; replay prima di RNG: stesso request e hash → receipt; diverso → 409. Validate auth/giorno/finestra/partecipazione/location/station/UT/capacity/inventory/active battle, versione seed e bonus; finestra Master globale e individuale approvata; concorrenza/revisioni AS-Q06 da chiudere. Se cambiato, 409 senza consumi né roll. Presenza/accesso da Luoghi; stato da Entità.
2. Per policy automatic/no_roll o situational autorizzata: nessun D6, successes null e soglia base esplicita; altrimenti D6 random_int(1,6) oppure input manuale validato; D10 random_int(1,10) per UT quando successi positivi, poi gruppi whitelist. Per famiglie rare, esclusioni e blocklist determinare slot e gruppi effettivi prima del roll; mirata non bypassa filtro. Nuclei mai random. Manual input Master ammesso con traccia.
3. Consumo/output, addebito UT e decremento capacità (solo ambientale), append inventory tramite helper/profilo. Audit D6, D10, quantità/modificatori. Un'unica transazione e receipt di Attività Secondarie, addebito attraverso ledger condiviso. Restituire bundle/refresh token e revisioni, no segreti. Non modificare clock.
4. Annullamento preview gratis; dopo resolve no reroll gratuito. Operazioni che richiedono regia Master pending solo autorizzazione, senza consumo/riserve persistenti o RNG anticipato; no lock durante attesa; revalidare al resolve. Nessuna route per riprendere lavorazione incompleta, scadenze, produzione periodica o commercio. Override con log originale e nuovo; compensazione separata dopo commit.

Codici: 400 input non valido, 401 auth, 403 permesso, 404 risorsa non visibile, 409 conflitto stato/revisione/capacità/replay, 422 ricetta/profilo dati non validi, 500 errore sanitizzato. Non esporre eccezioni SQL o note segrete. Test doppio click, retry dopo timeout, multi-device. Contratti e lock vanno chiusi con regia.

## Distinzione E18 e integrazioni AS
E18 Luoghi è richiesta/approvazione esplicita Master per ogni raccolta di oggetto fisico; nessun trasferimento prima, nessun costo UT implicito. Foraging non chiama E18, non consuma location_loot, nessuna approvazione individuale dei risultati soltanto perché sono oggetti. Autorizzazione Master solo dove prescritta dalla policy attività. Scorciatoie UI o route legacy non aggirano finestra/ledger o E18. Riparazioni delegano esiti ad Entità; training 2 UT/Pokémon, ufficiale, Master configura e PG lancia prova autorizzata senza allentare train_* master-only globali. Non duplicare progressione, stato macchinario o riposo.

## API candidate della fondazione (oltre CF)
| Metodo / endpoint | Contratto |
|---|---|
| PUT /api/admin/activities/window | giorno canonico, enabled globale, expectedRevision; Master-only, no reset |
| PUT /api/admin/activities/budgets | selezione trainer, totalBudgetUT, individualEnabled, revisioni; Master-only; rifiuto sotto spent salvo rettifica auditata |
| POST /api/activities/{id}/invite | invito aiutante, consenso/decline autenticato, stesso costo UT; nessun debit in attesa |
| POST /api/activities/training/requests | Pokémon propri distinti, descrizione libera, requestId/revision; preview 2×N; niente TP o tiro |
| POST /api/admin/activities/training/{id}/decision | approve/reject e prova Pokémon/trainer per ciascun ID, difficoltà/modificatori, expectedRevision |
| POST /api/activities/training/{session}/start | PG owner su autorizzazione Master specifica, verifica giorno/finestra/budget/ownership/obbedienza; addebito singolo 2 UT e start canonico atomici |
| POST /api/activities/training/{session}/roll | PG owner o Master autorizzato, phase/attempt/version, rollMode digital/manual_dice/manual_successes, facce o successi; prova/pool dal server, non client; replay |
| POST /api/activities/repair/{attempt}/start | ref Entità/azione già autorizzata, cost/version, debit unico; usa stesso attempt canonico |
| POST /api/admin/activities/repair/{attempt}/decision | applica/rifiuta esiti e componenti con Entità/Inventario; no secondo debit |
| POST /api/admin/activities/{id}/reconcile | rettifica motivata/sospensione/chiusura; append audit, niente riscrittura receipt/TP storico |
Rifiutare richieste cross-owner, duplicate o già terminali; replay stesso hash restituisce ricevuta anche dopo cambio giorno. Master-only guard di progression legacy resta: nuova submit circoscritta non abilita award/bonds/train_start arbitrari. Per training/prove Entità usare helper canonici e tre modalità coerenti con Moduli; no_roll solo policy senza prova, minigioco è prova alternativa. E18 non chiama API AS. Riposo narrativo non ha endpoint di cura automatica.

## Training v3.1 — AS14/15
Il limite +2 Will trainer al primo successo per giorno canonico è approvato; Pokémon riusciti +2 ciascuno entro cap. Start, addebito e slot unico Pokémon/giorno in transazione; completamento TP/Will/marker/receipt atomico, chiave idempotenza scope attore e hash semantico server, replay prima del controllo revisione senza ripetere mutazioni, mismatch 409. Nessun recupero trainer aggiuntivo al cap raggiunto, non accumulare crediti. Giorno 0 distinto da assente. Cutover una tantum elimina sessioni di test preesistenti (AS15), invalidare token precedenti e impedire ripresa; non importare o addebitare retroattivamente; non esporre endpoint reset arbitrario o cancellazione storico/TP. Nessuna esecuzione SQL da questo dossier.
