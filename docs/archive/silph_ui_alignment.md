# Verifica implementazione grafica SILPH UI-01–19

> Archivio storico. Per il lavoro corrente consultare [STATUS](../../STATUS.md). Le procedure qui riportate non sono istruzioni operative.

Data: 10 dicembre 2026. Fonte: ramo docs/implementation-plans, registro 22, schede approvate UI-01–19, matrice 38, gate 08 e SILPH_UI_GUIDELINES.md. Baseline runtime: 975d1b97352a9c205b87df425c222cc3510399c2. Le approvazioni dei mockup non equivalgono a collaudo visivo. Nessuna modifica a PHP, SQL, meccaniche, autorizzazioni, flag di accesso o produzione.

## Riscontro per decisione

P = parziale: correzioni realmente presenti, non certificazione integrale. B = dipendenza contrattuale esplicita, anche se parte della grafica è stata corretta. Tutte le verifiche di confronto visivo completo originale/runtime rimangono NOT_RUN. I file sono sotto src/components salvo diversa indicazione.

| UI | Correzioni effettive | Stato e residui |
|---|---|---|
| 01 Accesso | CampaignPreview: logo SILPH, cornice, membership e Admin esplicito separato. | B — preview privata; shell finale CAM non attivata. |
| 02 Admin | PlatformCampaignConsole: sidebar responsive, tab campagne/account/cataloghi, ricerca e conteggi effettivi. | B — capability cataloghi/modelli e ingresso definitivo. |
| 03 Dashboard | MasterLiveDashboard: personalizzazione Fine/Personalizza, icona scorciatoie. | P — base widget e preferiti preservata; verifica estensioni preferiti e confronto visuale. |
| 04 Schede rapide | MasterQuickView/PokemonCardStats: PS/Volontà, soglia 20%, palette skill, tab per ruolo, navigazione tastiera, riuso stats. | P — sprite autorizzati, dot grid trainer, derivati/roll e confronto completo. |
| 05 Progressione | ProgressionPanel: pallini valore effettivo/bozza, mantenuti stepper e budget. | P — verifica sezioni richiudibili, confronto e responsive. |
| 06 Battle Master | BattleView: vitali coerenti, layout tattico e carousel conservati. | P — confronto stati/controlli e mobile. |
| 07 Battle Player | BattleBoard/BattlePlayer/BattleView: multi-target, ispezione distinta, gruppi da team e posizione proiettata; dock conservato. | P — selezione contestuale e dock con navbar reale da verificare. |
| 08 Luoghi live | MasterLocationLive: altezza adattiva, conteggio richieste. | P — tab mobile, preview distinta, marker/modalità e confronto. |
| 09 Luoghi/MAP | PlayerLocationWorkspace: Squadra/Interazioni/Accessi/Richieste; pannelli montati senza reset di stato; MAP separata invariata. | P — verifica completa marker, destinazione e resa. |
| 10 Archivio Luoghi | MasterLocationArchive: albero ricorsivo, ricerca con antenati, fallback orfani. | P — schede, livelli/toolbar, prova geometrie e bozze. |
| 11 Entità | MasterEntities: ricerca e filtro categoria, incluso luogo. | P — separazione lista/scheda, selettori nominativi, bozza e editor. |
| 12 Regia | EntityOperationQueue: conteggi, filtri, distinzione puzzle aperto/da valutare, selezione preservata. | P — ingresso regia Live, timer e confronto stati. |
| 13 Moduli | CampaignServicesWorkspace: classi SILPH e stato selezionato. | B — ingressi finali shell, pannelli/accents dei moduli e verifica completa. |
| 14 Terminali | TerminalPanel: tastierino PIN, barra timer e reduced motion. | B — directory/media da metadati autorizzati, confronto renderer originali. |
| 15 Macchinari | MachineryPanel: card compatte, valore manopola, controlli disabilitati coerenti, celle leggibili. | B — layout geometrico/media persistiti non definiti; recupero SVG originale non completato; nessun gate aggirato. |
| 16 Minigiochi | PuzzleAttempt: segmenti sequenza, timer, messaggi/hint. | P — confronto 11 renderer/12 tipi con Terminale-Silph e editor. |
| 17 Distribuzione | entities/distribution/v04/react/DistributionPlayer + CSS: stile Borsa, ricerca, stock zero, stepper, prezzo nullo. | B — consumo/cutover secondo contratto, sprite e confronto. |
| 18 Attività Master | ActivitiesWorkspace, ActivityRecords, CraftingMaster: griglia budget e aggregati, menu, scheda review leggibile con comando esatto. | P — prova regia, tutte le schede e screenshot. |
| 19 Attività PG | ActivitiesWorkspace, CraftingPlayer, ActivityRecords: menu cinque card, budget persistente, ricerca ricette, conservazione pannelli e bozza al rientro. | P — dettaglio completo adapter, confronti e ingresso finale. |

## Evidenza verificabile

- dc165b8b9d0faa7bbc874a409049afe67f3e7f5c: primo riallineamento. Run 307: frontend, browser, backup/upgrade success; restante run superata/cancellata dalla CI successiva.
- 68070f817312c4061fb67f9146352fee835084a3: secondo riallineamento; run 48482924463 (CI 308) 15/15 job success.
- b00dd8be3f16e6ffbc327b80e7525c686ac87706: zone, tab luoghi, vitali, review, coda e preservazione bozza; run 48483451316 (CI 309) non ancora conclusa al momento della verifica.
- Questo commit: tab schede rapide e soglia PS corretta, test browser aggiornati; esiti da verificare sul suo SHA.

I test browser esistenti operano con fixture sintetiche e viewport desktop/mobile; nessun screenshot comparativo acquisito durante questa verifica. Non sostituire i criteri G5 con la sola CI. Non rimuovere VITE_CAM_SCOPED_PREVIEW o i gate CAM/AS15/R04. G6 e migrazione/deploy separati.

## Intervento pre-merge successivo
CI 310: frontend e tutti 13 backend PASS, browser FAIL nel test QuickView (fixture senza CSS, barra di altezza zero). Non è un gate superato. Correzione del fixture con il CSS della build reale; focus trap esclude pannelli nascosti. Verifica da eseguire sul nuovo SHA.
- UI-08: schede operative Master e anteprima PG separata con ritorno; bozza in memoria, nessuna mutazione al cambio scheda.
- UI-14: confrontati AccessGate, PlayerPortal e DocumentViewerModal originali a 859f63e797f38d76a50d822fafdb5b042fc638cd; griglia dei soli file autorizzati e dialogo locale a tema, Blob associato al documento effettivo. Cartelle e formati estesi restano vincolati alle proiezioni server.
- UI-15: confrontati MachineryView e RotatingCircuitsGame originali; riuso del renderer SVG esistente nel macchinario, stesso evaluateCircuitGrid, nessun inventario virtuale o cambio payload, banda di stabilità dai valori canonici. Persistenza geometrica e asset restano BLOCKED.
- UI-16: riordino della sequenza Master con comandi accessibili, cornice più adattiva; nessuna modifica al generatore, alle soluzioni o ai tentativi.
Nessun merge/deploy. La preview resta privata e i gate CAM/AS/R04 non vengono rimossi. Tutte le evidenze visive restano da confrontare con mockup/originali. 

## Revisione successiva — preparazione al merge
CI 311 (48486256740), SHA 99f5fe47257af5c7594e23dfa2f982f293642e90: tutti i 15 job PASS, inclusi browser e backup/upgrade. UI-11: schede separate, archivio/regia nella medesima workspace e coda unica, guardia bozza principale/terminale. UI-12: timer locale di sola presentazione, conferma reset/forzature, protezione della bozza di conseguenze, collegamento onDirty. UI-15: anteprima SVG nel Master e ridimensionamento conservativo delle celle. Test nuovi con fixture sintetiche e artefatti PNG desktop/mobile; nessun confronto pixel automatico, nessun accesso a dati reali. I residui di shell, asset/geometria persistiti, configurazioni specializzate Distribuzione e cutover restano separati. Non autorizza merge o deploy. 
