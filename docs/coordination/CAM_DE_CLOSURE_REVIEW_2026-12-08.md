# CAM-D/E — pacchetto 5, revisione di chiusura tecnica
8 dicembre 2026. Runtime candidato f4d758939b916d1b67b121ad7cd494d6e55abea9 (work/r00-r01). Non è un certificato di release. Nessun merge/deploy, nessun accesso al DB reale.
 
## Modello semplice da preservare
Una campagna è una radice `campaign_config.id`. Monte Argento mantiene la radice legacy `master` (non rinominare chiavi o rigenerare ID). Le nuove radici sono vuote, con ID casuale. I record di gioco appartengono direttamente alla radice o indirettamente tramite FK al padre (inventario/skill/mosse del Pokémon, ecc.). Le definizioni ufficiali sono globali; strumenti personalizzati, media e storico misto sono classificati esplicitamente. App_users è globale; campaign_memberships associa ruolo e, per i giocatori, PG locale. Non creare colonne ridondanti, copie di tabelle o nuove applicazioni. Non alterare semantica dei dati per ottenere isolamento.

## Evidenze
- 8ffbf09: CI 48117678920 10/10 SUCCESS, inclusa creazione campagna via HTTP, roster, co-controllo, late callback A/B/A, browser desktop/mobile, backup/restore.
- 3b8df3d: CI 48120700510 10/10 SUCCESS, inclusi trasporto file con contesto, revoca blob, upload ACL, compilazione, regressioni HTTP e browser. Non inferire da questi job una prova end-to-end di tutte le schermate aggiunte.
- f4d7589: pacchetto 4: inviti globali espliciti, prima verifica OAuth con indirizzo corrispondente e subject non riassociabile, nessuna membership automatica, editor strumenti ufficiali con revisione, metadati descrittivi cataloghi globali, diagnostica e audit non narrativi. CI 48121732915 in corso alla revisione. Prove aggiunte su CLI OAuth isolata e HTTP reale; collaudo UI puntuale ancora da confermare.

## Accettazione per sviluppo e release
| Contratto | Stato tecnico | Azione residua |
|---|---|---|
| Contesto account/campagna, revoca, ruoli e callback tardive (T04–08, T23, T29–31, T37) | EVIDENCE; preview protetta, CI 10/10 a 3b8df3d | non inserire selezione globale mutabile nei servizi legacy; mantenere client legato all'epoca |
| Roster, catalogo locale, inventario, moduli, COM, tempo, archive, luoghi (T09–21, T24–25, T32–33, T40) | EVIDENCE backend; UI PARTIAL | riutilizzare i consumer definitivi; verificare scope e route in ogni macro proprietaria |
| File e riferimenti (T17–19) | EVIDENCE ACL e upload/download; PARTIAL media non ancora convertiti | nessun URL privato diretto, preservare alias autorizzati; sprite e proiezioni residue da verificare |
| E: creazione, Master, assegnazioni, lifecycle | EVIDENCE | conservare preview, nessun clone |
| E: account nuovi, audit e cataloghi ufficiali | CANDIDATE f4d7589 | CI, verifica browser mirata; editor strumenti base attivo, altre enciclopedie solo descrizioni; import e modifica strutturale non dichiarati completati |
| E: copia modelli T26/T34 | STRALCIATA | deny; H14 intra-campagna invariato |
| E: purge T38 | DEFERRED su mandato esplicito | deny, archiviazione reversibile; non sviluppare ora |
| T01–03/T11/T28 backup/schema | EVIDENCE sintetica | preflight reale e backup DB/storage con restore su copia prima del cutover |
| R01/R02/R03/R04/R04-D/R05 | NOT_RUN_FUTURE sulle funzioni sostituite | applicare gli stessi contratti, evitare riscrittura temporanea di schermate e meccaniche |
| T27 client completo | PARTIAL / RELEASE_BLOCKED | src/main.tsx attiva App legacy in build normale; preview locale non è app operativa. Non cambiare questo gate senza copertura dei consumer definitivi. |

## Prossimo gate
1. Confermare CI 48121732915 e risolvere eventuali regressioni senza ridurre assert.
2. Verificare flusso Admin e nuovi servizi nel browser; classificare residui per macro proprietaria. Non equiparare frontend compilato a collaudo UI completo.
3. Chiusura tecnica D/E solo con decisione esplicita sul perimetro residuo: editor completi, inventari/ARCHIVE, media e app definitiva rimangono PARTIAL fino al raccordo. Non costruire seconda UI temporanea.
4. CAM-F: raccordare R01/R02 e poi R03–05 con ownership, cache, audit, transazioni. CAM-G: completare matrice T01–40, eseguire preflight/migrazione su copia autorizzata, backup/restore, verificare regressioni e attivazione; non dichiarare CAM-G PASS dal solo CI sintetico.
 
Riferimenti: CAM_SCOPE_REVIEW_2026-12-08.md, CAM_CREATION_PRIORITY_2026-12-08.md, ../campaigns/MIGRAZIONE_E_ROADMAP.md, ../campaigns/CONSOLE_ADMIN.md. La decisione del committente sul rinvio purge e rimozione copia prevale sulle specifiche storiche. 

## Esito e decisione di avanzamento
CI 48121732915 completata 10/10 SUCCESS sul candidato f4d7589. Il committente autorizza passaggio a R01. Chiusura del ciclo fondazione CAM per sviluppo, con dipendenze parziali e gate release ancora aperti. Vedere [CAM_R01_HANDOFF_2026-12-08.md](CAM_R01_HANDOFF_2026-12-08.md). Nessuna dichiarazione CAM-G PASS.
