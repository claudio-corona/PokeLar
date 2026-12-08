# CAM — revisione del perimetro e dei test residui
8 dicembre 2026. Mandato del committente: proseguire CAM, evitando nuovo sviluppo e test approfonditi su funzioni destinate a sostituzione o revisione integrale. Magazzino e Mensa sono servizi associati ai Luoghi, non applicazioni separate. Non è autorizzazione a ridurre sicurezza, copertura di migrazione o gate di rilascio.

## Snapshot verificato
Runtime work/r00-r01: 5b6bd2031e870b66c1adabf0a729655fea7b3c92. Documentazione base e9b4858bc95db617ff9ecfd891ededa250d40407. Fonti prevalenti: EXECUTIVE_PLAN.md, EXECUTION_CONTRACTS.md, EXECUTIVE_PROMPTS_CODEX.md, DECISIONS.md, ../campaigns/ARCHITETTURA_CAMPAGNE.md e MIGRAZIONE_E_ROADMAP.md, ../luoghi/DISTRIBUZIONE_H4_H16.md e distribution/v03/MIGRATION.md. Audit statico mirato dei router e test runtime correnti, non nuovo test DB o browser.
- CI 48082978515, runtime 914ef6b2bfd025a8f35cd310c3b86bd7825a9518: 10/10 SUCCESS.
- CI 48086207227, runtime 5b6bd20: ultimo controllo 6/10 SUCCESS, 4 in corso, zero FAIL; r00_integration, r00_backup_upgrade, frontend, campaign_time, move_items_v5, module_synergies verdi. Nuovi E3/E4 esercitati dal job HTTP. Non certificare tutti i consumer o UI dal solo verde.
- CAM-D7-A7 (959826f): corregge ordine test staging CAM-C / normalizzazione CAM-D2, senza cancellazioni.
- D7-E1 98f4d86: bootstrap enciclopedie e stock Master scoped; D7-E2 914ef6b: luoghi e loot fisso Master-only; D7-E3 a735dab + d0b0c50: dashboard/log e modelli locali; D7-E4 5b6bd20: upload location_image e archive_doc.
- CAM-E1 38b5990: GET /platform/campaigns; altre funzioni amministrative già esistono come servizi PHP collaudati isolatamente, non ancora montati in HTTP. CampaignPreview.tsx non è l'interfaccia definitiva.

## Criterio di lavoro
1. Conservare suite esistenti, workflow CI e test di regressione. Non eliminare assert per ottenere verde.
2. Nuovi test CAM solo se coprono un contratto durevole: ownership A/B, role, redazione, revoca, contesto/cache, ID diretti, snapshot e receipt, concorrenza rilevante, scrittura atomica, migrazione, dati e fail-closed. Non testare come nuova feature le meccaniche o layout legacy che verranno cambiati.
3. Per dominio futuro non montato: negazione server verificata, nessun fallback globale; marcare NOT_RUN_FUTURE (o PARTIAL), non PASS. Se un percorso è ancora indispensabile nella release, implementarlo in modo scoped prima dell'attivazione oppure lasciare release bloccata. Non chiamare la preview parziale una campagna operativa.
4. Nessuna seconda campagna operativa, nessun merge/main, deploy, SQL di produzione o eliminazione dati. CAM-G tecnico distingue gate di sviluppo da gate di release e da scenari CAM-F futuri.

## Matrice domini: minimo CAM e destinazione
| Dominio | CAM: mantenere/completare | Differire, non duplicare |
|---|---|---|
| Login/sessioni, account, ruoli e co-controllo PG | Google identity, membership, revoca, stale responses, cache/tab, no fallback, console Admin separata | grafica login definitiva solo secondo SILPH; nessun redesign parallelo |
| DB/migrazione | schema/unique/FK, backup/restore, classificazione, invarianti ID/quantità/dosi/clock/TP, scope media/log, bootstrap reale privato | nuove tabelle R03–05, purge reale non autorizzato |
| Cataloghi/inventari | item ufficiale read-only, custom locale, ACL, CAS, receipt, stock/dosi/held, writer unico | nessun item_instances, nessun secondo catalogo/stock |
| Battle Organizer | root/roster/membership/event/receipt/lock e gate clock, cattura scope, DEX/Mega/consumi esclusivamente attraverso resolver autorizzato | R01 COM-01–36 e delta COM-37/38 secondo dossier corrente: turni/costi/target/coverage/reazioni, danni/effetti, UI; non costruire motore temporaneo trainer/Pokemon alternativo. Completa integrazione scoped del resolver reale nel lavoro R01, test di sicurezza obbligatori prima del cutover |
| Console Master | API localizzate, note/log/contatori senza fuga, permessi di editing, separazione Admin | R02 MC01–09: layout, live, tiro libero, schede, MC02 skill solo Pokemon e MC08 happinessPercent; niente test nuovi sull'aspetto dashboard legacy |
| Luoghi | root, immagini e ACL, loot fisso E18, niente doppia consegna | R03 gerarchia/presenza/POI/memoria/mappe/G1–4, hook D05/COM25. Non inventare POI o presenza prima contratto |
| ARCHIVE/media | scope file + alias, accesso autorizzato, no-store, revoca, upload/transazione/cleanup; mantenere policy avatar/screen/item/sprite con visibilità esplicita | R03 redazione mappe storiche, R04 CAMERA reveal; nessuna duplicazione ACL o storage. Non investire in UI upload legacy |
| Moduli | slot/ownership, risposte e DEX, scope log e autorizzazioni; preservare 4 sinergie | R01 M6 DEX target/incontro; R04 ACCESS, NERO slot, batteria 11%/8h, M1–8, terminali e 12 puzzle; niente nuovi test funzionali per grant a round o logica sostituita |
| Clock | radice unica, scoping batch/effetti/fame, revisioni e gate battle | R04 batteria, R05 legge clock senza mutarlo |
| Magazzino/Mensa | preservare stock correnti, ID, storico e link; deny legacy withdraw/purchase/transfer targetTrainerId=0; Master sola lettura dati migrazione | R04-D H1–16 istanze Distribuzione legate a Luoghi/Entità, presenza, H6 niente limiti, H14 stock correnti, H13 consumo atomico, H16 ledger. Non aprire CRUD/purchase/deposito legacy né test nuovi di limiti o acquisto remoto |
| Progressione e allenamento | proprietà, TP/Will, audit, CAS, nessun bypass; conservare storico | R02 MC02/08; R05 AS v3.1 sessioni, UT, AS14 recuperi, AS15 scarto selettivo sessioni test, crafting/foraging/riparazioni/riposo. Non aggiungere test funzionali a sessioni destinate a cutover |
| Sinergie | esistenti scoped, nessuna regressione | R06 sospesa, nessuna nuova sinergia |

## Registro CAM-T01–40 — triage, non certificazione
Legenda EVIDENZA = prove esistenti sullo snapshot, non certificazione totale del caso; PARTIAL = copertura incompleta; NOT_RUN_FUTURE = dominio proprietario futuro; BLOCKED = gate non disponibile; KEEP = mantenere test/regressione. Verificare log finale e caso per caso prima di CAM-G.
| Caso | Stato prudenziale | Evidenza / gate residuo |
|---|---|---|
| T01–03 | PARTIAL / KEEP | r00_backup_upgrade, CAM-B/C/D2; fixture, schema reale e mapping privato ancora gate |
| T04–05 | EVIDENZA / KEEP | cam_context + HTTP OAuth, platform metadata senza membership |
| T06–08 | PARTIAL | cam_admin.php prova servizi; HTTP invito/nomina/revoca/lifecycle e concorrenza ancora CAM-E, non test UI obsolete |
| T09–10 | EVIDENZA / KEEP | D7-A1/A5 roster, D7-D2a cattura manuale; resolver R01 ancora gate |
| T11 | PARTIAL | schema namespace e ACL, collisioni pre-cutover; collaudo upgrade con unique definitivi |
| T12 | PARTIAL | A/E1/E3 item locale/ufficiale, held; crafting R05 NOT_RUN_FUTURE |
| T13 | PARTIAL / NOT_RUN_FUTURE | E2 loot e transfer A2, 503 vecchie scorte; H1–16 solo R04-D |
| T14–16 | PARTIAL / KEEP | D5 clock/effetti/hunger e B active; batteria R04, battle resolver R01 |
| T17 | EVIDENZA / KEEP | D7-B ARCHIVE folder e doc/grants/binary; nuove CAMERA R04 |
| T18 | PARTIAL | D3/E2 root/immagini/loot, POI/Entità R03/R04 NOT_RUN_FUTURE |
| T19 | PARTIAL / KEEP | D3/E4 file e alias, no-store; avatar/item/sprite/screensaver, client/revoca cache residui |
| T20–21 | EVIDENZA / KEEP | D4 COM, C1–3 moduli/sinergie; nuova policy R01/R04 |
| T22 | NOT_RUN_FUTURE R05 | UT non ancora implementate |
| T23 | PARTIAL | preview context/abort; client applicativo reale e browser A/B da verificare |
| T24 | PARTIAL | E3 log Master; log piattaforma CAM-E e classificazione storica |
| T25 | PARTIAL / KEEP | snapshot/clock/transfer race presenti; combinazioni resolver/Distribuzione secondo R01/R04-D |
| T26 | BLOCKED CAM-E | copy_model gate chiuso; serve Admin + Master in entrambe, copia indipendente solo modello |
| T27 | PARTIAL | browser legacy e preview non equivalgono UI gioco integrata; niente redesign transitorio |
| T28 | EVIDENZA / KEEP | schema readiness, staged/quarantine denial, backup; reale preflight residuo |
| T29–31 | PARTIAL | context/admin service e preview; co-account/concorrenza/HTTP e UI completa residui |
| T32–33 | EVIDENZA / KEEP | E1/E3 HTTP catalogo e modelli ufficiali immutabili |
| T34 | PARTIAL | copy non montata e gate chiuso; test negazioni su API definitiva CAM-E |
| T35–36 | NOT_RUN_FUTURE R04-D | stock/presenza/duplica istanze non anticipare |
| T37 | PARTIAL | cam_admin lifecycle service, HTTP/client CAM-E e stale |
| T38 | BLOCKED | purge DB+storage e restore, conferma e manifest; non eseguire reale |
| T39 | KEEP | nessun clone campagna, assicurare negazione nelle API piattaforma |
| T40 | EVIDENZA / KEEP | A1/A2/A3/A6, backup; nuove operazioni R04-D/R05 da integrare |

## Prossime azioni concrete, in ordine
A. CAM-D: completare media privati ancora utilizzati (ACL esplicita e riferimenti canonici, proiezioni/upload autorizzati), client context wiring e cache/stale, audit route rimaste chiuse, log e permessi; non spendere tempo su vecchi layout o distribuzione. Evitare nuova implementazione delle meccaniche battle sostituite: garantire sicurezza dei percorsi attivi e documentare integrazione del resolver R01 come dipendenza di rilascio.
B. CAM-E: esporre in preview i servizi già scritti per account, membership, nomina/revoca Master, lifecycle; implementare UI Admin minima SILPH e verifica zero/una/più membership. Creation/copy/purge solo secondo gate approvati, nessuna attivazione prematura.
C. CAM-G: matrice precisa con SHA e test eseguiti; classificare residui in gate CAM, dipendenze R01/R02 e CAM-F R03–05. La sequenza già approvata consente sviluppo coordinato R01–R02 prima di un rilascio congiunto, non la certificazione di CAM completa senza isolamento. La regia deve approvare l'avanzamento con eventuali gate parziali espliciti.
