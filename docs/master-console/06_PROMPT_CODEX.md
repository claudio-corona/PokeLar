# Handoff alla regia Codex: Ordine e Prompt
Questo è un piano, non un comando di deploy o di esecuzione immediata. Leggere ../coordination/README.md e tutto il dossier. Prima di ogni patch confrontare HEAD runtime con baseline, codice e altri pacchetti; non usare un vecchio apply script alla cieca. Verificare se ciascuna funzione esiste già.

1. Unificare MC-01/04/05/06: aggiungere una sola dashboard, raggruppare voci attuali, specie/forma, quick view condivisa e link; preservare editor, ricerca, progressione, callback e stili. Collegare dati/API esistenti. Adattare al Combat Rework senza duplicare ledger o azioni.
2. Integrare tiro libero e appunti master-only con contratti revisionati; riusare RNG, formule, guardie, cache e protezione media. Chiudere privacy, retry, retention, bozza e cambio account. Completare PS/Will, condivisione pubblica e schede multiple solo dopo contratto/approvazione; non fare mutazioni in battaglia fuori motore.
3. MC-02: correggere allowlist e consumer Pokémon, lasciare trainer/medicinali invariati; audit dati, test di bonifica e rimborso, rollback, backup e manutenzione. Nessuna esecuzione produzione senza autorizzazione esplicita.
4. MC-03: bonus SVG/CSS usando asset autorizzato, skip/reduced motion, verificare accesso. Non bloccare altri interventi.
5. Validare il piano test e gli altri domini, produrre diff piccoli e commit separati per Console Master, competenze e bonus SOLO sul ramo runtime che la regia indicherà. Nessuna scrittura runtime ora, nessun merge o deploy dal ramo docs. Non applicare SQL reale. Restituire SHA/test effettivi e lacune al coordinatore.

Il pacchetto completo v2 della chat è un riferimento concreto, non prova di compilazione. Prototipi sotto docs sono isolati. Nuovi modelli/tabelle/route sono proposte da riconciliare, non obblighi. Nessuna informazione riservata nelle fixture.

Leggere [10_SILPH_CLASS_CATALOG.md](10_SILPH_CLASS_CATALOG.md) e [JSON](10_SILPH_CLASS_CATALOG.json); mappare ogni nuovo elemento al ruolo/classe esatto, non inventare stili; per MC-07 applicare [11_MC07_CLASS_MAP.md](11_MC07_CLASS_MAP.md). Le estrazioni sono proposte, non runtime già presente.

## Aggiornamento 7 dicembre — gate visivo e MC-07
Includere [08_SILPH_STYLE_GATE.md](08_SILPH_STYLE_GATE.md) in ogni prompt runtime, dalla prima fase, e usare la [checklist](08_SILPH_STYLE_GATE.json). Prima leggere AGENTS.md e SILPH_UI_GUIDELINES.md. Lo stile raggiunto non è da ridisegnare. Screenshot prima/dopo desktop/mobile, consumer condivisi e regressioni visuali sono gate obbligatorio; se non eseguiti, NOT_RUN e review, non PASS. [MC-07](09_MC07_PROGRESSIONE.md): l'utente segnala Progressione nello Status Allenatore come non conforme; correggere presentazione inline secondo Status/DEX senza cambiare meccaniche e senza restyling Master; estensione Pokémon ora autorizzata separatamente da MC-09. Regia decide collocazione, utente valida la resa. Nessun runtime in questa consegna.

## MC-08 v2 — Eliminazione del parametro Felicità percentuale Pokémon
La richiesta successiva sostituisce la limitazione alla sola UI. Seguire [12_MC08_FELICITA_PERCENTUALE.md](12_MC08_FELICITA_PERCENTUALE.md): eliminare happinessPercent/happiness_percent come parametro attivo, mantenere solo happiness in punti 0–5 e loyalty/hungerPercent. Rimuovere il tipo effetto percentuale storico happiness, preservare happinessScore; riconciliare profili legacy senza conversione implicita né consumo parziale. Audit e migrazione coordinati con Inventario e regia, fresh/upgrade/backup/restore, drop finale solo dopo gate e autorizzazione. Preservare stile Silph, zero/null e altri parametri. Nessuna esecuzione SQL, modifica runtime o deploy dal ramo docs.

## MC-09 — Progressione Pokémon
L'utente approva l'impostazione MC-07 e chiede uniformazione della Progressione Pokémon. Leggere [13_MC09_PROGRESSIONE_POKEMON.md](13_MC09_PROGRESSIONE_POKEMON.md) e [13_MC09_TEST.json](13_MC09_TEST.json). Unificare presentazione con MC-07, usare classi esatte 10/11/13 e PokemonCardStats, mantenere tutti i flussi/permessi/API, nessun restyling Master non autorizzato. Dipendenze MC-02, MC-08 e Combat/UT. Nessuna modifica runtime dal branch docs; gate 08 prima di rilascio.

## UI-01 — Login e selezione campagna, approvazione grafica
Seguire [15_UI01_LOGIN_APPROVATO.md](15_UI01_LOGIN_APPROVATO.md). Impostazione approvata dall'utente; preservare AccessGateScreen e usare la stessa shell per selettore e ingresso Admin separato. Non riusare CampaignPreview come layout definitivo. Classi puntuali e stati nel documento. Nessuna modifica alle ACL o all'ordine CAM; confronto browser ancora NOT_RUN.

## UI-02 — Console Admin, approvazione grafica
Seguire [16_UI02_ADMIN_APPROVATO.md](16_UI02_ADMIN_APPROVATO.md). Impostazione approvata: shell separata UI-01, sidebar e componenti esatti della Console Master, gruppo Piattaforma e Enciclopedie ultime. Conservare contratti CAM e gate delle operazioni, non promuovere preview a UI finale. Nessuna nuova famiglia grafica; collaudo visivo NOT_RUN.

## UI-03 — Dashboard Live Master, approvazione grafica
Seguire [17_UI03_DASHBOARD_APPROVATA.md](17_UI03_DASHBOARD_APPROVATA.md). Cinque widget personalizzabili, riepilogo tempo, scorciatoie, preferiti, ultimo tiro/storico e appunti. Riusare runtime MasterLiveDashboard/MasterPrivateWorkspace, classi catalogo 10, preservare scope, guardie e contratti. Preferiti estesi secondo MC-06 e domini proprietari; nessuna nuova logica. Collaudo visivo NOT_RUN.

## UI-04 — Schede rapide Master, approvazione grafica
Seguire [18_UI04_SCHEDE_RAPIDE_APPROVATE.md](18_UI04_SCHEDE_RAPIDE_APPROVATE.md). Riuso effettivo Status/PokemonCardStats e SilphDialog, tab, HP rose/WILL purple, palette skill esatta, dati e tiri privati. Conservare editor distinto e autorizzazioni; niente mutazioni dirette in battaglia. Collaudo visivo NOT_RUN.

## UI-05 — Progressione Allenatori e Pokémon, approvazione grafica
Seguire [19_UI05_PROGRESSIONE_APPROVATA.md](19_UI05_PROGRESSIONE_APPROVATA.md) e definizioni MC-07/09. Completare il layout già parzialmente implementato, non duplicare motore; pallini, valori, palette completa, stepper sociali e sezioni richiudibili senza perdita di stato. Ambito player, Master invariato, MC-02/08 rispettati. Collaudo visivo NOT_RUN.

## UI-06 — Battle Organizer Master, approvazione grafica
Seguire [20_UI06_BATTLE_MASTER_APPROVATO.md](20_UI06_BATTLE_MASTER_APPROVATO.md). Master: conservare layout tattico e classi esistenti, HP semantico e WILL viola; niente modifiche meccaniche. Non propagare automaticamente al player. UI-07 separata: COM-26–30 già approvate funzionalmente e in buona parte implementate, residui di raggruppamento campo, selezione bersagli e collaudo; coordinare con combat-rework e regia. Collaudo visivo NOT_RUN.

## UI-07 — Combattimento giocatore, approvazione grafica
Seguire [21_UI07_BATTLE_PLAYER_APPROVATO.md](21_UI07_BATTLE_PLAYER_APPROVATO.md). COM-26–30 già approvate funzionalmente; completare solo delta su BattlePlayer/Board/Actions/View, raggruppamento visivo, tutti i bersagli, dock sopra nav mobile, vitali semantici, reazioni e bozza. UI-06 Master resta distinta. Collaudo visivo NOT_RUN. Tutte le sette impostazioni ora approvate: [registro unico](22_REGISTRO_APPROVAZIONI_SILPH.md); seguire gate e ordine regia.

## UI-08 — Luoghi Live Master, approvazione grafica
Seguire [24_UI08_LUOGHI_LIVE_APPROVATA.md](24_UI08_LUOGHI_LIVE_APPROVATA.md), dossier Luoghi e regia. Mappa protagonista, party/richieste, comandi contestuali, movimento, anteprima server read-only, palette e classi esatte. Solo delta su runtime R03, preservare ACL, coordinate, revisioni e motore Combattimenti. Nessuna estensione automatica UI-09/10. Collaudo visivo NOT_RUN.

## UI-09 — Luoghi e MAP giocatore, approvazione grafica
Seguire [25_UI09_LUOGHI_MAP_APPROVATA.md](25_UI09_LUOGHI_MAP_APPROVATA.md). Riuso viewport, mappa protagonista, menù Squadra/Interazioni/Accessi/Richieste, marker autorizzati, MAP sola lettura separato e solo equipaggiato. Conservare eccezione corrente completa, ACL, ordini, retry e policy R03/R04. Nessuna estensione automatica UI-10. Collaudo visivo NOT_RUN.

## UI-10 — Archivio Luoghi ed editor planimetrie, approvazione grafica
Seguire [26_UI10_ARCHIVIO_EDITOR_APPROVATA.md](26_UI10_ARCHIVIO_EDITOR_APPROVATA.md). Albero gerarchico, schede per sezioni, note Master, viewport e strumenti contestuali con livelli locali. Preservare draft/revision, upload, coordinate e policy; nessuna mutazione Live o nuova regola. Solo delta sul runtime esistente. Tutte le dieci impostazioni UI-01–10 ora approvate nel [registro unico](22_REGISTRO_APPROVAZIONI_SILPH.md), collaudo visivo NOT_RUN in queste consegne. Seguire ordine della regia e gate 08.

## UI-11 — Archivio Entità Master, approvazione grafica
Seguire [28_UI11_ARCHIVIO_ENTITA_APPROVATA.md](28_UI11_ARCHIVIO_ENTITA_APPROVATA.md). Riuso MasterEntities/FieldGroup/masterField e editor specializzati, sei categorie, modelli/istanze, sezioni, bozza e revisioni; regia distinta ma coda unica conservata fino al raccordo UI-12. Nessuna nuova regola o API implicita. Collaudo visivo NOT_RUN.

## UI-12 — Regia Entità e richieste, approvazione grafica
Seguire [29_UI12_REGIA_ENTITA_APPROVATA.md](29_UI12_REGIA_ENTITA_APPROVATA.md). Coda unica nella Console Live, dettaglio contestuale, esito distinto da conseguenza, timer/controlli esistenti, decisione multi-entità e distribuzione integrale. Preservare scope, revisioni, ricevute e bozza; raccordo UI-11. Nessun nuovo stato DB o motore. Collaudo visivo NOT_RUN.

## UI-13 — Interazioni e moduli giocatore, approvazione grafica
Seguire [30_UI13_INTERAZIONI_MODULI_APPROVATA.md](30_UI13_INTERAZIONI_MODULI_APPROVATA.md). Riuso unico PlayerLocationWorkspace, EntityRollInput e CameraWorkspace; accenti originali, proiezioni autorizzate, requisiti, ricevute, M1–M8, ARCHIVE canonico, revoca e batteria. UI-14–17 separate. Nessuna nuova regola o API implicita. Collaudo visivo NOT_RUN.

## UI-14 — Terminali, approvazione grafica
Seguire [31_UI14_TERMINALI_APPROVATA.md](31_UI14_TERMINALI_APPROVATA.md). Otto palette identiche verificate, recuperare UI AccessGate/PlayerPortal/DocumentViewerModal originali senza importare infrastrutture. Directory solo su riferimenti ARCHIVE autorizzati, grant/reveal server, editor Master Silph. Rispettare Q07–09, M1–M8 e UI-11/13. Collaudo visivo NOT_RUN.

## UI-15 — Macchinari e circuiti, approvazione grafica
Seguire [32_UI15_MACCHINARI_CIRCUITI_APPROVATA.md](32_UI15_MACCHINARI_CIRCUITI_APPROVATA.md). Recuperare MachineryEditor/MachineryView e renderer circuiti originale, senza duplicare motore o inventario. Layout persistente e media richiedono raccordo contrattuale regia; non improvvisare schema/API. Preservare fallback, riserva, conseguenze Master e gates mixed-stock/elementali. Collaudo visivo NOT_RUN.

## UI-16 — Minigiochi, approvazione grafica
Seguire [33_UI16_MINIGIOCHI_APPROVATA.md](33_UI16_MINIGIOCHI_APPROVATA.md). Conservare undici renderer originali/dodici tipi, uniformare PuzzleAttempt/PuzzleHost e PuzzleEditor; sequenza, timer, errori, messaggi, hint, riordino. Nessuna nuova prova o effetto automatico, rispettare regia, gate e proiezioni. Confronto individuale incompleto, collaudo visivo NOT_RUN.

## UI-17 — Distribuzione, approvazione grafica
Seguire [34_UI17_DISTRIBUZIONE_APPROVATA.md](34_UI17_DISTRIBUZIONE_APPROVATA.md). Unica vista contestuale v04, stile Borsa/stepper, prezzi/scorte/receipt reali, MasterDistribution e coda unica UI-12. Preservare H1–H16, controller, scope e guardie; consumo/cutover restano gated. Nessun writer legacy o costo UT implicito. Collaudo visivo NOT_RUN.

## UI-18 — Attività Secondarie Master, approvazione grafica
Seguire [35_UI18_ATTIVITA_MASTER_APPROVATA.md](35_UI18_ATTIVITA_MASTER_APPROVATA.md). Riuso ActivitiesWorkspace/ActivityRecords e adapter canonici; finestra e budget individuali, riepilogo non spendibile, sessioni/richieste, inviti/storico e collegamenti agli editor esistenti. Preservare AS, R05, CAS, riconciliazione e regia unica; nessun nuovo scheduler o writer. UI-19 separata. Collaudo visivo NOT_RUN.

## UI-19 — Attività Secondarie giocatore, approvazione grafica
Seguire [36_UI19_ATTIVITA_GIOCATORE_APPROVATA.md](36_UI19_ATTIVITA_GIOCATORE_APPROVATA.md). Un menu e budget UT condiviso, cinque attività contestuali, adapter canonici, preview/receipt, collaborazione e progressione. Preservare R05/AS15, E18 separato, gate e scope. Tutte le UI-01–19 ora approvate nel [registro unico](22_REGISTRO_APPROVAZIONI_SILPH.md); non riprogettare, integrare solo delta secondo regia. Collaudo visivo NOT_RUN in queste consegne.

## Controllo di chiusura UI-01–19 (QA, non nuova fase)
Leggere [38_QA_MATRICE_UI01_19.md](38_QA_MATRICE_UI01_19.md) e il registro 22 aggiornato a HEAD; non limitarsi ai dossier storici 01–13. Ogni UI: requisito→file/linee→commit→stato implementazione→raggiungibilità effettiva→test→screenshot comparativo desktop/mobile. Separare preview privata CAM da shell finale, non aggirare gate. Segnalare delta e blocchi di contratto, mantenere tutte le nuove funzioni. G5 non equivale a CI verde; G6 separato. Seguire ordine e ownership della regia; non creare fase aggiuntiva o riscrivere viste già conformi.

## BLOCCO SHELL — rifiuto utente Master e giocatore (10 dicembre 2026)
Leggere il blocco in [38_QA_MATRICE_UI01_19.md](38_QA_MATRICE_UI01_19.md). CampaignPreview non è una GUI finale accettata. Ripristinare la continuità del vero PokelarChassis e della Console Master originale integrando i servizi scoped attraverso la regia, senza riattivare writer legacy né aggirare ACL/flag. Non basta cambiare CSS o nascondere la directory. Prove reali login→campagna→ruolo→PokéLar/Console Master, desktop/mobile, con SHA e confronto originale, prima della chiusura grafica G5. Nessun merge/deploy implicito.
