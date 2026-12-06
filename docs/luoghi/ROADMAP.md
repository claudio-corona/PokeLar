# PokéLar — Luoghi: roadmap tecnica e consegna

> Revisione documentale 1.1: applicare [DECISIONI.md](DECISIONI.md) A1–F20, approvate il 6 dicembre 2026. Le specifiche tecniche restano proposte da validare.

> v0.1 | 6 dicembre 2026 | Sequenza proposta per la chat globale, non prompt né autorizzazione al deploy.
> Fonti: [LUOGHI.md](LUOGHI.md), [AUDIT.md](AUDIT.md), [DATABASE.md](DATABASE.md), [API.md](API.md), [REGOLE.md](REGOLE.md), [INTERFACCIA.md](INTERFACCIA.md), [INTEGRAZIONI.md](INTEGRAZIONI.md), [TEST.md](TEST.md).

## 1. Principi di esecuzione

La baseline Luoghi è approvata; la progettazione tecnica è proposta. La chat globale coordina le aree e risolve i contratti, prima di generare prompt o assegnare modifiche a Codex. Non espandere il perimetro. L'audit è ancorato al commit `3d1639b76ff0a2d1e677357e7620b6295a6f3456`; verificare il branch corrente e il DB reale prima di implementare. Codex non deve ricominciare ideazione o riscrivere sistemi riutilizzabili, ma deve validare e adattare le proposte al codice effettivo. Niente migrazioni o deploy senza autorizzazione e backup.

## 2. Fasi tecniche

| Fase | Lavoro / dipendenze | Gate verificabile |
|---|---|---|
| L0 — audit e allineamento | Ricontrollo main, documenti globali, schema/versioni, consumatori, media, lock e test. Chiudere decisioni necessarie alla fase successiva. | Inventario file/tabelle confermato; criticità P0 registrate; nessuna modifica funzionale. |
| L1 — fondazione dati | DDL additiva, gerarchia, migrazione mappe legacy idempotente, posizioni/ACL/runtime secondo schema concordato. Backup e fixture; non pubblicare asset. | DB01–DB11 pertinenti; nessun dato perso; schema readiness. |
| L2 — archivio e mappe | CRUD Master, editor immagine+overlay, poligoni, POI/link autonomi, caricamento sicuro. Preparare API/proiettore sin dall'inizio. | Creazione nome-only, più mappe, coordinate valide, cancellazioni protette. |
| L3 — privacy e proiezioni | Autorizzazioni individuali, anonimità, redazione server/media protetti, adattamento vecchie route MAP/CAMERA; policy D06/D08. | LOC-S01–S10 e I10; nessuna esposizione originaria o bypass legacy. |
| L4 — live Master | Posizioni, selezione party, PNG/Pokémon, rivelazioni, gestione richieste, revisione e polling, anteprima PG. Collocazione concordata con Console Master. | L01, L03–L08, L13–L14 e U05 pertinenti; party diviso. |
| L5 — giocatore e comandi | Vista autonoma senza MAP, viewport, click/tap, squadra e cinque comandi; modalità D02/D03 convalidate. | L02–L12, U01–U04; posizione DB persistente e follower atomici. |
| L6 — accessi e raccolta | Passaggi, richieste di trasferimento, POI autonomi, raccolta sempre Master e compatibilità loot; validare contratto D07. | I01–I07; nessuna raccolta remota/doppia, stato persistente. |
| L7 — integrazioni | Entità (interazione Pokémon/terminale), Moduli/Sinergie (MAP precedente) e Combattimenti (avvio da presenze, esiti) soltanto secondo contratti D04/D05/D09; nessuna implementazione delle otto MAP qui. | I08–I11 e suite dei domini competenti. |
| L8 — collaudo e rilascio | Fresh install/upgrade ripetuto, sicurezza, regressioni, test touch/desktop, backup/ripristino, cutover concordato. | LOC-R01–R03; P0 risolti; criteri LUOGHI §14 verificati. |

L1–L3 possono essere sviluppate in branch di lavoro senza rendere la funzionalità disponibile ai PG. Non esporre nuove route prima dei controlli di sicurezza; L3 è gate per distribuzione effettiva, non un rinvio della sicurezza. L4 e L5 condividono il proiettore e viewport, ma non dati Master lato giocatore. La sequenza può essere adattata per dipendenze reali, mantenendo i gate. Non creare task separati per nuove feature rimandate.

## 3. Decisioni da risolvere (registro globale)

| ID | Stato | Azione |
|---|---|---|
| D01 | Proposta DATABASE | Verificare se otto tabelle proposte si integrano con schema globale; evitare doppioni. |
| D02 | Funzionale approvata A1 | Default+override movimento; comando party azzera override. Default tecnico e gruppo visibilità da convalidare. |
| D03 | Funzionale approvata A2/A3/C10–C12/F20 | Ordini soggetti a modalità, annullamento richieste obsolete, setup Master, richiamo remoto Master. |
| D04 | Regole E16/E17 approvate; contratto aperto | Riferimento POI, proprietario stato, controller porta, soggetto interazione. |
| D05 | Regole D13–D15 approvate; contratto aperto | Avvio da presenze, sospensione partecipanti, esiti; agganci e posizione legacy da coordinare. |
| D06 | Regole B6/B7/B9/F19 approvate; tecnica aperta | Planimetrie precedenti MAP, non ARCHIVE; redazione, mappa principale e sovrapposizioni da validare. |
| D07 | E18 approvata; contratto aperto | Sempre autorizzazione Master; coda e correzione loot legacy senza duplicazione. |
| D08 | Verifica tecnica | PHP/MariaDB/storage, redazione, cache, limiti e migrazione. |
| D09 | Aperta — trasversale | Invalidazione e ordine dei lock fra sistemi; contratti API e idempotenza. |
| D10 | B8 approvata | Memoria identità persistente e mascheramento Master; modello tecnico da validare. |

Le decisioni funzionali A1–F20 sono approvate esplicitamente in DECISIONI.md. Restano proposte e contratti tecnici non ancora verificati. La chat globale aggiorna lo stato e registra l'eventuale decisione esplicita più recente, senza alterare LUOGHI silenziosamente.

## 4. File condivisi e rischio di conflitto

| Area | File candidati già verificati nell'audit | Coordinamento |
|---|---|---|
| Schema/migrazioni | database/schema.sql, database/full_install.sql, database/01_upgrade_database.sql, public/api/schema_migrator.php, database/migrations/ | Una strategia globale, fresh install/upgrade coerenti. |
| Router/permessi/media | public/api/index.php, admin_routes.php, bootstrap.php, media_routes.php | Modifiche mirate; verificare collisioni con Entità e Moduli. |
| Client e tipi | src/services/cloudDbClient.ts, apiClient.ts, src/types/pokelar.ts | Contratti coerenti; nessun nuovo client auth. |
| Navigazione/Console | src/App.tsx, components/TopNav.tsx, MobileBottomNav.tsx, MasterAdminModal.tsx | Chat Console Master; nessuna rimozione viste esistenti. |
| Moduli | MapRadarTouchScreen.tsx, CameraTouchScreen.tsx, MasterModules.tsx, synergy_routes.php | Compatibilità e policy unificate; niente nuove sinergie arbitrarie. |
| Combattimenti | public/api/battle_routes.php, src/components/battle/battleModel.ts | Contratto di stato e posizione, non refactor motore. |

I percorsi abbreviati sono risolti in AUDIT; non sono un elenco definitivo di file da modificare. Usare branch separati o serializzazione dei lavori sui file condivisi secondo decisione globale. Non applicare in parallelo migrazioni concorrenti senza verifica.

## 5. Cosa consegniamo a Codex e cosa resta da fare

| Già preparato qui | Codex / verifica tecnica |
|---|---|
| Baseline, audit ancorato a commit, mappa codice | Verificare delta del repository e schema effettivo. |
| Modello dati con vincoli e piano migrazione | Scrivere DDL/script idempotenti e validarli in ambiente isolato. |
| Contratti API e regole proposte | Allineare firme, status, transazioni, lock e integrazioni al codice. |
| Wireframe e comportamento desktop/mobile | Implementare componenti e adattare stile/gesti esistenti. |
| Fixture sintetica e casi di test | Realizzare suite eseguibili, eseguire e correggere regressioni. |
| Roadmap e dipendenze | Pianificare commit/PR, eseguire solo fasi autorizzate. |

Nessun prompt Codex nel pacchetto. Nessun test eseguibile o migrazione pronta per produzione. Nessuna stima di tempi. Per ciascuna fase, il futuro handoff deve includere specifica approvata, file verificati, decisioni chiuse, criterio di accettazione, diff e risultati test.

## 6. Checklist consegna e rilascio

- [x] LUOGHI.md v1.2, AUDIT.md v0.2, DATABASE.md v0.1 disponibili e conservati.
- [x] API, REGOLE, INTERFACCIA, INTEGRAZIONI, TEST, ROADMAP in bozza tecnica coordinata.
- [ ] Chat globale verifica documenti e conflitti con altre aree.
- [x] Utente approva le 20 decisioni operative A1–F20 (DECISIONI.md).
- [ ] Verifica stato attuale del repo, DB, media e infrastruttura.
- [ ] Prompt per Codex quando esplicitamente richiesto.
- [ ] Implementazione, migrazioni, test, regressioni e staging.
- [ ] Rilascio autorizzato e backup verificato.

Il push del pacchetto documentale può avvenire prima delle decisioni tecniche definitive purché le etichette «proposta» e «aperta» rimangano chiare. Un commit di documenti non equivale ad autorizzare il codice.
