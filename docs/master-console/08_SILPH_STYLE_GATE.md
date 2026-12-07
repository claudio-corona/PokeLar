# SILPH — presidio grafico trasversale e gate di accettazione
Data: 7 dicembre 2026. Mandato utente: preservare lo stile Silph già raggiunto in tutte le future implementazioni; la chat Console Master cura la coerenza grafica. Questo documento integra AGENTS.md e SILPH_UI_GUIDELINES.md, non è un nuovo design system. La regia Codex: Ordine e Prompt integra il gate in ogni fase. Nessuna modifica runtime autorizzata da questa consegna.

## 1. Fonti e precedenza
- [AGENTS.md](../../AGENTS.md) e [SILPH_UI_GUIDELINES.md](../../SILPH_UI_GUIDELINES.md): leggere le regole esistenti nel checkout effettivo prima di ogni intervento.
- Schermate e screenshot approvati dall'utente prevalgono su mockup non approvati. Conservare il risultato raggiunto, non ripristinare indiscriminatamente versioni precedenti.
- Commit AI Studio originale: 3d64c595685c7395dfc43054f5cea2b2e6c8044a, riferimento storico obbligatorio per origine delle scelte.
- Baseline ispezionata: main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Le classi qui riportate sono un audit, non valori da duplicare in un secondo tema.
- Console Master, PokéLar giocatori e Battle Organizer condividono identità, non layout identici. Una modifica autorizzata in un ambiente non autorizza automaticamente gli altri.
- I prototipi isolati dei dossier rappresentano funzioni e flussi; non sostituiscono il tema o le schermate approvate.
- Eccezione esplicita: Status Allenatore / Progressione è indicato dall'utente come non conforme. Vedi MC-07. Non usarlo come modello da replicare.

## 2. Contratto visivo da conservare
| Elemento | Riferimento esistente | Vincolo |
|---|---|---|
| Font | src/index.css, @theme | Chakra Petch (display), JetBrains Mono (mono), Plus Jakarta Sans (sans). Conservare gerarchia e uso corrente. |
| Sfondo | src/index.css, body | #080c14, testo #e2e8f0; superfici slate, accenti cyan secondo ruolo. Nessun nuovo tema globale. |
| Contenitore informativo | silph-container | p-3.5, rounded-xl, bg-slate-950, border-slate-800, space-y-3.5, shadow-sm. Riutilizzare la classe. |
| Intestazione interna | silph-titolo-container | Allineamento e bordo inferiore esistenti. Icona/titolo secondo il DEX. |
| Menu interno | silph-tasto-menu + silph-tasto-menu-attivo | Aggiungere variante attiva alla base; preservare proporzioni. |
| Barra dispositivo | silph-tasto-pokelar | Solo pulsanti della barra superiore del dispositivo. |
| Azione compatta | silphCompactAction / silphMasterAction | Entrambe richiamano silph-compact-action: cyan, rounded-md, font-mono 9px, px-2 py-0.5, icona size-2.5. Non usarla per qualunque controllo. |
| Altre azioni | silphAction, silphSecondary, silphRadioAction, silphClose | Conservare gerarchia e contesto; non uniformare tutti i pulsanti. |
| Dialoghi | silphDialogSurface, silphHeader, SilphDialogHeader, SilphDialog, SilphTransferDialog | Riusare secondo funzione; focus, chiusura, scroll, tastiera, disabled e busy. |
| Tabelle/editor Master | CompactTable, FieldGroup, masterField, NumberStepper, EditorTabs | Riusare componenti; righe e azioni compatte, ricerca e filtri. |
| Attributi e skill | DEX AttributeDotRow, DexSection; StatusTouchScreen; PokemonCardStats | Griglie compatte, valori e punti, categorie e bonus; geometria delle celle interattive. Griglie guida già definite nelle linee guida. |
| HP/WILL | StatusTouchScreen, righe 423–519 | Mantenere pannelli specifici e distinzione HP rose / WILL purple; non trasformarli in badge generici. |
| Inventario | BorsaTouchScreen, Trasferisci/Equipaggia | Riga informativa leggibile, quantità/effetto/assegnazione; dettagli nella scheda. |
| Battaglia | BattleView CombatantCard/BattleField, BattleControl | Densità, gerarchia, stati e controlli contestuali; niente griglia nuova. |
| Mobile | TopNav, MobileBottomNav | Preservare layout frameless, safe area, navigazione e controlli touch; non imporre densità desktop ai touch target. |
| Logo e moduli | SilphLogo, AccessGateScreen, componenti touchscreen/chassis | Asset autorizzati e identità specifiche; preservare animazioni, scanline/radar ed eventuali suoni secondo contesto. |

Niente dashboard SaaS generica, restyling di colori, font, raggi, bordi, ombre, iconografia, spaziature, effetti o gerarchia estraneo alla richiesta. Non introdurre librerie UI o font alternativi. Gli accenti di modulo/categoria/stato, tipo Pokémon e HP/WILL restano semantici, non tutti cyan. Usare Lucide e asset già esistenti; non sostituire icone caratteristiche senza motivo. Evitare elementi giganti, header ridondanti, testo ripetuto e spazi vuoti. Le nuove funzionalità devono sembrare native.

## 3. Mappa dei riferimenti per implementazioni future
| Fase/dominio | Modello grafico | Proteggere |
|---|---|---|
| R00 preflight/backend | Nessuna modifica visuale non necessaria | Layout esistente; se cambia solo PHP non riscrivere JSX/CSS. |
| R01 Combat Rework | BattleView/BattleControl + controlli Silph esistenti | Arena, carte, selettori, turni, azioni, mobile; niente redesign o griglia nuova. |
| R02 Console Master | MasterAdminModal, CompactTable, FieldGroup, SilphDialogHeader, PokemonCardStats, Status/DEX | Dashboard compatta, menù minimale, specie e quick view senza alterare editor. |
| MC-07 Progressione | Status (Attributi/Skill), DEX, controlli specifici | Correggere solo Progressione Allenatore; no change regole/API. |
| R03 Luoghi | Pannelli DEX/Status, menu esistente e shell terminale | Mappa/viewport e marker sono funzionali, non motivo per cambiare interfaccia generale. Distinguere vista live/edit/PG. |
| R04 Entità | Terminale, header, selettori, dialoghi esistenti | Identità dei minigiochi e dei moduli; non rendere il terminale un editor generico. |
| R04 Moduli | Touchscreen del modulo coinvolto, silphRadioAction dove pertinente | Colori e controlli specifici; preservare chassis, slot e risposte. |
| R05 Attività Secondarie / Crafting / Foraging | Borsa per ricette/risorse/quantità; DEX per schede; menu interno standard | Nessun nuovo stile inventario, nessuna duplicazione schede; UT e requisiti compatti. |
| R06 Sinergie | Viste e componenti sinergie esistenti | Accenti di modulo e combinazioni già approvate. |
| MC-03 intro | SilphLogo/AccessGate, movimento approvato | Bonus, non modifica globale del logo né blocco login. |

Mappa tecnica, non approvazione di nuovi layout o sequenza funzionale. La regia decide la collocazione delle funzionalità e le priorità.

## 4. Gate SILPH-UI (da inserire nei prompt Codex)
Prima:
1. Leggere AGENTS.md, SILPH_UI_GUIDELINES.md e questo dossier; verificare HEAD e ambito autorizzato.
2. Elencare viste toccate, componenti equivalenti da riusare, consumer condivisi (ricerca nel sorgente, import diretti/indiretti) e classi che si prevede di cambiare.
3. Acquisire screenshot baseline su desktop/mobile delle viste interessate e dei consumer condivisi; usare stessa risoluzione e dati sintetici/staging. Proposta dimensioni minime se mancano riferimenti: desktop 1440x900 e mobile 390x844, più viewport effettiva del dispositivo di riferimento. Se mancano screenshot approvati, distinguere baseline tecnica da approvazione utente.
4. Per restyling sostanziale o cambiamento trasversale fermarsi e ottenere approvazione preventiva. Nessun cambio globale per rendere possibile un singolo widget.

Durante:
5. Riusare il componente esistente o estrarlo preservando aspetto, comportamento, stato e autorizzazioni dell'origine. Se manca equivalente costruire con primitive Silph esistenti; motivare nuove classi locali e non estendere il tema senza necessità.
6. Vietare modifiche collaterali non richieste a src/index.css, silphTheme.ts, logo, chassis, shell, TopNav, MobileBottomNav e stili condivisi. Non sono file immutabili: cambiamenti necessari e autorizzati richiedono elenco consumer e regressioni.
7. Separare patch funzionale da proposta di restyling; non usare un refactor come pretesto per aggiornare la grafica. Non ripristinare l'intero file da una baseline perdendo altre funzionalità.

Dopo:
8. Controllare diff e ogni variazione grafica, build e lint; aprire nel browser desktop/mobile, confrontare con gli stessi dati/viewport e riferimenti approvati. Provare stato normale, selected, hover/focus, disabled, busy, error, empty; dialoghi (apertura, Escape, focus e ritorno), scroll, testi lunghi, griglie, safe area, touch, colori semantici e animazioni/reduced motion dove applicabile.
9. Screenshot prima/dopo per viste interessate e consumer condivisi. Le viste non autorizzate devono rimanere invariate. Non pubblicare screenshot con dati privati nel repo pubblico. Conservare evidenze in ambiente autorizzato; su branch docs solo esiti sintetici.
10. Consegnare report breve: SHA baseline/risultato, viste e componenti, cambiamenti grafici intenzionali e motivazione, consumer verificati, evidenze, esito di ciascun test. Build verde NON certifica stile. Se browser non disponibile o confronto non eseguito: gate visivo NOT_RUN, non PASS; correggere regressioni o attendere review/approvazione, non dichiarare pronto per merge/deploy.

Criterio di accettazione: funzionalità corretta + conformità grafica verificata + assenza di regressioni visuali non autorizzate. Nessuna approvazione automatica della chat. La regia applica gate a ogni fase e conserva la revisione finale.

### Catalogo vincolante per il riuso
Leggere anche [10_SILPH_CLASS_CATALOG.md](10_SILPH_CLASS_CATALOG.md) e [10_SILPH_CLASS_CATALOG.json](10_SILPH_CLASS_CATALOG.json): ogni elemento deve dichiarare ruolo e classe/componente riutilizzato. Nuovi nomi di estrazione sono proposte, non classi già disponibili. Per MC-07 seguire [11_MC07_CLASS_MAP.md](11_MC07_CLASS_MAP.md).

## 5. Audit e limiti
Ispezionati via GitHub: AGENTS.md, SILPH_UI_GUIDELINES.md, src/index.css, silphTheme.ts, SilphTransferDialog.tsx, MasterRecordFields.tsx, ConditionTile.tsx, TopNav.tsx, MobileBottomNav.tsx, DEX/Status/Borsa, MasterAdminModal, BattleView, ProgressionPanel. Audit statico al commit sopra, nessuna ispezione browser in questa consegna. L'utente ha esplicitamente segnalato Progressione non conforme; non si dichiara approvata ogni altra vista per inferenza. Il gate è una policy richiesta dall'utente; risoluzioni minime, formato report e collocazione MC-07 sono proposte tecniche. Nessun codice applicativo, tema globale, workflow, SQL o deploy modificato.
