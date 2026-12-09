# Console Master Live — pacchetto documentale
Data: 2026-12-06. Fonte: chat Codex: grafica / Console Master, pacchetto v2. Baseline applicativa verificata: main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Branch di raccolta: docs/implementation-plans. Stato: **specifica e prototipi, non implementazione integrata**.

## Perimetro
- MC-01 schede rapide Allenatori/PG/PNG/Pokémon, tiri.
- MC-02 rimozione Empatia e Medicina solo dai Pokémon, salvaguardia punti.
- MC-03 intro Poké Ball → Silph, bonus separabile.
- MC-04 riordino minimale del menu.
- MC-05 colonna Specie/forma.
- MC-06 dashboard live personalizzabile.
- MC-07 correzione grafica Status Allenatore / Progressione (impostazione approvata 7 dicembre).
- MC-09 uniformazione grafica Progressione Pokémon, coordinata con MC-07.
- Gate SILPH-UI trasversale: rispetto obbligatorio delle regole grafiche esistenti, per tutte le fasi.
MC-01/04/05/06 sono un unico pacchetto UX: un solo componente di consultazione, nessuna seconda dashboard. MC-02 è correzione trasversale regolamento; MC-03 non blocca il resto.

## Indice
- [Decisioni e specifiche](01_SPECIFICHE.md)
- [Audit baseline e criticità](02_AUDIT.md)
- [Contratti proposti e dipendenze](03_INTEGRAZIONE.md)
- [Fixture sintetiche](04_CONTRATTI.json)
- [Piano test](05_TEST.md) e [casi dati](05_TEST.json)
- [Handoff Codex](06_PROMPT_CODEX.md)
- [Gate grafico SILPH-UI](08_SILPH_STYLE_GATE.md) e [checklist/report](08_SILPH_STYLE_GATE.json)
- [MC-07 Progressione Allenatore](09_MC07_PROGRESSIONE.md)
- [Catalogo classi Silph](10_SILPH_CLASS_CATALOG.md) · [Definizioni JSON](10_SILPH_CLASS_CATALOG.json)
- [MC-07 mappatura grafica puntuale](11_MC07_CLASS_MAP.md)
- [MC-09 Progressione Pokémon](13_MC09_PROGRESSIONE_POKEMON.md) · [test](13_MC09_TEST.json)
- [Prototipi isolati](prototypes/README.md), [test puro](tests/skill-cleanup.test.php).

## Provenienza e limiti
Il precedente ZIP completo della chat, pokelar-codex-completo.zip, SHA-256 de789cc95d7cdcd0ac446cb63acce158bb2b93691c20293ccd706288c243b9ef, è stato riaperto e ispezionato. Contiene i candidati React/TSX, PHP, SQL e script di integrazione. Questa consegna trasferisce la specifica consolidata, i contratti, gli audit, i casi test, il nucleo PHP puro con test e demo HTML autonome; non trasferisce lo ZIP binario né gli script che riscrivono il checkout o eseguono migrazioni. I candidati originali restano nel pacchetto della chat; non sono un rilascio, non applicarli alla cieca. Il prompt precedente che chiedeva push runtime è sostituito, per la raccolta documentale, dal presente handoff.

Repository pubblico: esempi sintetici, nessun dato della campagna, nessuna credenziale, nessun dump, nessun media riservato. Nessuna modifica runtime, SQL, merge o deploy. Il coordinatore decide ordine definitivo e conflitti tra pacchetti; non modificare docs/coordination o gli altri domini in questo lavoro.

- [MC-08 v2 — Eliminazione del parametro Felicità percentuale Pokémon](12_MC08_FELICITA_PERCENTUALE.md) (approvata; include UI, modello, API, effetti strumenti e percorso migrazione; dati legacy da verificare).

- [Audit grafico Prompt Codex 2 / CAM — 8 dicembre](14_AUDIT_SILPH_CAM_2026-12-08.md): snapshot runtime, conservazione tema, selettore provvisorio e gate visivo residuo.

- [UI-01 — Login e selezione campagna (impostazione approvata)](15_UI01_LOGIN_APPROVATO.md): classi esatte, stati e gate di integrazione.

- [UI-02 — Console Admin (impostazione approvata)](16_UI02_ADMIN_APPROVATO.md): navigazione, separazione piattaforma/campagna, classi e gate.

- [UI-03 — Dashboard Live Master (impostazione approvata)](17_UI03_DASHBOARD_APPROVATA.md): riquadri, classi precise e residui funzionali.

- [UI-04 — Schede rapide Master (impostazione approvata)](18_UI04_SCHEDE_RAPIDE_APPROVATE.md): tab, vitali, palette, classi e integrazione tiri.

- [UI-05 — Progressione Allenatori e Pokémon (impostazione approvata)](19_UI05_PROGRESSIONE_APPROVATA.md): completamento MC-07/09, pallini, palette e sezioni richiudibili.

- [UI-06 — Battle Organizer Master (impostazione approvata); UI-07 distinta](20_UI06_BATTLE_MASTER_APPROVATO.md): classi tattiche, vitali e audit COM-26–30 lato player.

- [UI-07 — Combattimento giocatore (impostazione approvata)](21_UI07_BATTLE_PLAYER_APPROVATO.md): COM-26–30, campo, dock, target e classi.
- [Registro delle sette approvazioni grafiche](22_REGISTRO_APPROVAZIONI_SILPH.md): indice unico per la regia e Codex.

- [Audit Silph R03 — 9 dicembre 2026](23_AUDIT_SILPH_R03_2026-12-09.md): verifica delle sette approvazioni, nuovi Luoghi/MAP, CI e delta residui.

- [UI-08 — Luoghi Live Master (impostazione approvata)](24_UI08_LUOGHI_LIVE_APPROVATA.md): planimetria, presenze, richieste, palette e classi.

- [UI-09 — Luoghi e MAP giocatore (impostazione approvata)](25_UI09_LUOGHI_MAP_APPROVATA.md): mappa, comandi contestuali, marker, separazione MAP e classi.

- [UI-10 — Archivio Luoghi ed editor planimetrie (impostazione approvata)](26_UI10_ARCHIVIO_EDITOR_APPROVATA.md): albero, schede, strumenti, livelli grafici e classi. Il [registro unico](22_REGISTRO_APPROVAZIONI_SILPH.md) comprende ora tutte e dieci le approvazioni.

- [Audit Silph R04/R05 — 9 dicembre 2026](27_AUDIT_SILPH_R04_R05_2026-12-09.md): nuove interfacce e coda proposta UI-11–19, continuità UI-01–10, CI e limiti.

- [UI-11 — Archivio Entità Master (impostazione approvata)](28_UI11_ARCHIVIO_ENTITA_APPROVATA.md): modelli/istanze, filtri, schede, classi e separazione regia.

- [UI-12 — Regia Entità e richieste (impostazione approvata)](29_UI12_REGIA_ENTITA_APPROVATA.md): coda unica, dettaglio, timer, esiti, conseguenze e classi.

- [UI-13 — Interazioni e moduli giocatore (impostazione approvata)](30_UI13_INTERAZIONI_MODULI_APPROVATA.md): ingressi condivisi, bersagli, requisiti, tiro, risposte, CAMERA e batteria.

- [UI-14 — Terminali (impostazione approvata)](31_UI14_TERMINALI_APPROVATA.md): fedeltà all'originale, otto temi, accesso, directory, viewer, reveal e editor.

- [UI-15 — Macchinari e circuiti (impostazione approvata)](32_UI15_MACCHINARI_CIRCUITI_APPROVATA.md): pannello originale, editor visuale, circuiti, componenti e raccordo layout/media.

- [UI-16 — Minigiochi (impostazione approvata)](33_UI16_MINIGIOCHI_APPROVATA.md): conservazione degli originali, cornice comune, sequenza, editor e gate di fedeltà.

- [UI-17 — Distribuzione (impostazione approvata)](34_UI17_DISTRIBUZIONE_APPROVATA.md): stile Borsa, operazioni, scorte, ricevute, editor e H1–H16.

- [UI-18 — Attività Secondarie Master (impostazione approvata)](35_UI18_ATTIVITA_MASTER_APPROVATA.md): finestra UT, budget, supervisione, configurazioni e palette.

- [UI-19 — Attività Secondarie giocatore (impostazione approvata)](36_UI19_ATTIVITA_GIOCATORE_APPROVATA.md): budget condiviso, cinque attività, collaborazione e ricevute. Il [registro unico](22_REGISTRO_APPROVAZIONI_SILPH.md) comprende tutte le diciannove approvazioni.

- [Audit Silph R05 — chiusura progettazione UI-01–19](37_AUDIT_SILPH_R05_CHIUSURA_PROGETTAZIONE.md): delta runtime, nuove autorizzazioni CF, raccordo UI-18/19, CI e residui.

- [QA Silph — matrice UI-01–19](38_QA_MATRICE_UI01_19.md): evidenze a SHA, delta approvati, raggiungibilità CAM vs app, dipendenze, controllo di chiusura e report per Codex.
