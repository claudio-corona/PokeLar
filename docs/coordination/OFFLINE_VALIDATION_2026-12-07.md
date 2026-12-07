# Collaudo offline e preparazione tecnica — 7 dicembre 2026
Fonti: ZIP main 3d1639b76ff0a2d1e677357e7620b6295a6f3456 e docs c048a37633117d3eb32e91467ef642ef02ebe413; entrambi integri (testzip), commento ZIP SHA coincidente con GitHub al controllo. Diff fra checkout: solo cartelle documentali di progetto. MC-08 v2 successiva (8e41ecd5602c771d4af7da42d38f7163f3a835aa) letta direttamente dal connettore; aggiornata regia. DNS github.com ancora non risolto, ma ZIP consentono test locali. PHP 8.4.24, Node 22.16, TypeScript globale e Python disponibili; PDO MySQL, MariaDB, GD, mbstring e Docker assenti. npm ci --offline --ignore-scripts --no-audit --no-fund fallisce ENOTCACHED (yocto-queue). Nessun npm build/lint completo, DB o browser end-to-end.
## Risultati realmente eseguiti
| Comando sul checkout | Esito |
|---|---|
| PHP lint public/api | 44/44 file baseline |
| bash docs/combat-rework/level2/tests/run.sh | 57 PHP + 23 TS PASS |
| python docs/crafting-foraging/verify_data.py | 126 ricette, 147 riferimenti, 780 slot, 15 sorgenti riciclo |
| sha256sum -c MANIFEST.sha256 (CF) | 18/18 |
| node docs/coordination/prototypes/test-crafting-reference.mjs | 45.902 assert, 2.604 esiti, 17 no-roll, 2.496 filtri, 1.911 target |
| node docs/coordination/prototypes/check-handoffs.mjs | 18/18 (snapshot precedente, non nuovo gate G) |
| bash docs/luoghi/prototypes/tests/run.sh | 300 assert: 65 regole, 34 API, 29 mask, 17 media fake, 83 write scripted, 19 TS, 16 client, 37 editor/master. GD pixel encode/decode SKIP |
| sha256sum -c SHA256SUMS (Luoghi prototypes) | 50/50 |
| node docs/entities/tests/validate-fixtures.mjs | 5 modelli, 3 istanze PASS |
| node docs/entities/tests/run-technical.mjs | 67/67 (oracoli isolati, non porting originale) |
| php docs/modules/prototype/test_world_facts.php | 10/10 |
| php docs/master-console/tests/skill-cleanup.test.php | PASS |
| php tests/item_effects_unit_test.php | PASS |
Nessuna suite DB eseguita, nessuna migrazione; test di accettazione pianificati non vengono marcati PASS automaticamente.
## Consegna locale alla regia
Archivio consegnato in chat: Pokelar_pre_codex_2026-12-07.zip, patch candidate contro main baseline, log, audit e prototipi isolati. Non è stato applicato/pushato alcun runtime GitHub.
- R00-B1-nero.patch: helper canonico con lock opzionale in transazione; POST NERO acquisisce lock trainer, rivalida accesso e cartella. Test del vero helper con PDO probe: 9/9. Non prova SQL o revoca concorrente.
- R00-B2-pokemon-locks.patch: lock trainer coinvolti ordinati prima di Pokemon, rivalidazione proprietario. PHP lint; test DB ancora obbligatorio.
- R00-C1-loot-legacy.patch: negazione server raccolta diretta non Master, messaggio UI senza assegnazione automatica; transitorio, niente richiesta E18 o verifica presenza. Verificare flusso Master e UX.
- R00-D0-inventory-writers.patch: tre percorsi scrittura legacy acquisiscono lock prima di allocazione slot (nuova riga player, assegnazione Master, trasferimento Master ordinato). Non risolve snapshot stale da solo. Audit testuale 227 match di lock/scritture: non certificazione grafo dinamico.
- R02-MC08-felicita.patch: soltanto la rimozione percentuale dal pannello, compatibile come passo iniziale v2, non la rimozione del parametro. Audit 36 occorrenze source/SQL/test/doc; nessun drop, nessuna conversione. Nuovi effetti e profili legacy da riconciliare. 
- Tutte e cinque le patch applicate su copia di file baseline con git apply --check; tre file PHP modificati lint OK; due TSX transpileModule senza diagnostica sintattica, NON typecheck completo o browser. Patch D0 applicata dopo le altre R00.
- Moduli: module-roll-input.php, adattatore puro valida modalità/input, pool/difficoltà solo da contesto trusted, delega al roller esistente con pool nota, dichiarazione pool ignota senza facce inventate. 16 test passati. Nessun RNG/effetto/permesso runtime.
- Attività Secondarie: activity-ledger-reference.mjs, modello puro con scope e costi forniti da policy, revision, giorno 0, replay e conflitto, niente clock, E18 escluso. 17 test passati. Non autoritativo, nessuna DB/approval/integrazione, non approva 8 UT individuali.
## Gate prioritari rimasti
R00: CAS inventario con snapshot consistente e copertura tutti writer, protezione media in MAP/CAMERA e URL legacy (non bloccare immagini legittime), schema readiness, SQL/lock DB reali, UI e build. NERO policy slot rinviata a R04. R01: test puri OK, integrazione 70 scenari. R02: MC-02, MC-07 layout, MC-08 v2 compatibilità (effetto happiness vs happinessScore). R03: 24 decisioni, prototipo v0.4 testato, SQL candidato non eseguito, D04/D05/D07/D09, vera redazione e renderer. R04: Q01–12 approvate, prototipo 67 controlli, porting 12 giochi da sorgente autorizzato Terminale-Silph ancora da acquisire, regia/ACL. R05: AS-Q01–06 e CF gate; ledger prototipo non motore runtime. R06: preservare quattro sinergie, nessuna espansione.
Nessun merge, deploy, SQL reale, dati riservati o dichiarazione di completamento. Le patch restano candidate finché integrazione, test DB e UI non verificati.
