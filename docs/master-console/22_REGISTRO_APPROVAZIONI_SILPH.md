# SILPH — registro delle approvazioni grafiche
9 dicembre 2026. UI-01–19: tutte e diciannove le impostazioni grafiche approvate esplicitamente dall'utente. Non equivale a implementazione completata, gate visuale PASS o autorizzazione di merge/deploy. Fonte di verità per integrazione: documenti individuali, catalogo 10, gate 08, AGENTS.md e SILPH_UI_GUIDELINES.md. Conservare le regole e l'ordine esecutivo della regia. 
| ID | Vista | Decisione | Fonte |
|---|---|---|---|
| UI-01 | Login e selezione campagna | APPROVATA | [15](15_UI01_LOGIN_APPROVATO.md) |
| UI-02 | Console Admin | APPROVATA | [16](16_UI02_ADMIN_APPROVATO.md) |
| UI-03 | Dashboard Live Master | APPROVATA | [17](17_UI03_DASHBOARD_APPROVATA.md) |
| UI-04 | Schede rapide Master | APPROVATA | [18](18_UI04_SCHEDE_RAPIDE_APPROVATE.md) |
| UI-05 | Progressione Allenatori e Pokémon | APPROVATA | [19](19_UI05_PROGRESSIONE_APPROVATA.md) |
| UI-06 | Battle Organizer Master | APPROVATA | [20](20_UI06_BATTLE_MASTER_APPROVATO.md) |
| UI-07 | Combattimento giocatore | APPROVATA | [21](21_UI07_BATTLE_PLAYER_APPROVATO.md) |
| UI-08 | Luoghi Live Master | APPROVATA | [24](24_UI08_LUOGHI_LIVE_APPROVATA.md) |
| UI-09 | Luoghi e MAP giocatore | APPROVATA | [25](25_UI09_LUOGHI_MAP_APPROVATA.md) |
| UI-10 | Archivio ed editor planimetrie | APPROVATA | [26](26_UI10_ARCHIVIO_EDITOR_APPROVATA.md) |
| UI-11 | Archivio Entità Master | APPROVATA | [28](28_UI11_ARCHIVIO_ENTITA_APPROVATA.md) |
| UI-12 | Regia Entità e richieste | APPROVATA | [29](29_UI12_REGIA_ENTITA_APPROVATA.md) |
| UI-13 | Interazioni e moduli giocatore | APPROVATA | [30](30_UI13_INTERAZIONI_MODULI_APPROVATA.md) |
| UI-14 | Terminali | APPROVATA | [31](31_UI14_TERMINALI_APPROVATA.md) |
| UI-15 | Macchinari e circuiti | APPROVATA | [32](32_UI15_MACCHINARI_CIRCUITI_APPROVATA.md) |
| UI-16 | Minigiochi | APPROVATA | [33](33_UI16_MINIGIOCHI_APPROVATA.md) |
| UI-17 | Distribuzione | APPROVATA | [34](34_UI17_DISTRIBUZIONE_APPROVATA.md) |
| UI-18 | Attività Secondarie Master | APPROVATA | [35](35_UI18_ATTIVITA_MASTER_APPROVATA.md) |
| UI-19 | Attività Secondarie giocatore | APPROVATA | [36](36_UI19_ATTIVITA_GIOCATORE_APPROVATA.md) |
## Handoff
La regia può usare questo registro come indice unico delle approvazioni, senza riaprire decisioni già prese. Prima di intervenire verificare HEAD runtime, diff effettivo e consumer condivisi: alcune parti sono già implementate. Integrare solo delta mancanti nella fase autorizzata, non riapplicare codice o ridisegnare tutte le viste. UI-01/02 CAM, UI-03/04/05 R02, UI-06/07 R01 e raccordi successivi secondo regia, senza rollback o interruzioni arbitrarie. MC-03 intro già approvata come proposta separata; restano i rispettivi test. UI-08/09/10 appartengono a R03; tutte e tre approvate separatamente. UI-11/12/13/14/15/16 appartengono a R04; UI-17 a R04-D; UI-18/19 a R05, entrambe approvate separatamente. Altre viste future non sono approvate implicitamente. Nessun nuovo tema, nessuna modifica meccanica per grafica.
## Collaudo
Per ciascuna UI, baseline e SHA risultante, screenshot desktop/mobile a stessa risoluzione e fixture, verifica classi esatte, stati e ruoli, test funzionali e regressione consumer, confronto visivo e report dei residui. Usare [08_SILPH_STYLE_GATE.md](08_SILPH_STYLE_GATE.md). Tutte le verifiche di rendering di questa consegna sono NOT_RUN: il registro attesta le decisioni, non l'esito dei test di Codex. Nessuna modifica applicativa, SQL, merge/deploy.
