# UI-19 — Attività Secondarie giocatore: APPROVATA
Decisione esplicita dell'utente: «Approvo la revisione grafica 19 — Attività Secondarie giocatore.» Approvazione delle cinque interfacce e della presentazione del budget condiviso, non della resa runtime né di un rilascio. Audit proposta: work/r00-r01 91f07eca2f2f89d62e41bf6af3f7be8610fee2a6, ActivitiesWorkspace, ActivityRecords, CraftingPlayer, TrainingWorkspace, RepairWorkspace, runtime docs/activities_r05.md. Riferimenti: ../crafting-foraging/INTERFACCIA.md, dossier AS e ALLENAMENTO.md, UI-05/09/13/15/16/17/18, catalogo 10, gate 08. Tutte le UI-01–19 sono ora approvate separatamente.

## Menu e budget
- Un solo ingresso «Attività Secondarie» nel menu PokéLar autorizzato; niente cinque budget, menu Crafting autonomo o nuova navigazione globale. Header con Clock, giorno narrativo canonico, refresh, stato finestra e abilitazione individuale. Giorno 0 valido, null sconosciuto. Riuso ActivitiesWorkspace/Meter/ActivityRecords. Riepilogo UT residue/totali, consumate, barra cyan sempre consultabile anche nei dettagli; valori reali, nessun default fittizio. Non fissare 8 UT nella UI. Zero distinto da ignoto; nessun costo per consultazione, cambio tab o anteprima. Non rendere la barra sticky se copre navigazione o contenuto.
- Menu cinque card Crafting e cucina, Foraging, Riparazioni, Riposo Extra, Allenamento Pokémon; icona, nome, descrizione breve e disponibilità. Stessi accenti UI-18: orange Hammer, emerald Leaf, sky Wrench, indigo Moon, amber TrendingUp; colore tipo distinto da stato. Back al menu, Sessioni/Storico/Inviti con ActivityRecords e ricevute effettive; niente planner obbligatorio. Stato non autorizzato, budget insufficiente, stale, busy, offline, errore e scope espliciti, azioni bloccate secondo server. Consultazione e ripresa soltanto come da contratto, non forzare perdita delle bozze o delle sessioni al cambio pannello. Simulatore finestra e reset del mockup non sono controlli player.

## Crafting e cucina
- Riusare CraftingPlayer e catalogo autorizzato. Lista ricette con categorie/ricerca, filtri Tutte/Realizzabili/Materiali mancanti/Postazione insufficiente, nome e sprite/immagine canonici se disponibili, costo UT e stato derivato dai dati effettivi. Nessun titolo o conteggio di ricetta privata. Se motivo non determinabile localmente, non inventarlo: anteprima canonica. Non scegliere ricetta nascosta dal filtro implicitamente.
- Dettaglio: ingredienti richiesti/quantità/disponibili, selezione per gruppo dagli item idonei, niente inventario riservato o unità parziali; postazioni fisse/portatili accessibili con specializzazione/livello, motivo non disponibile. Modulo/strumento/supporto soltanto se previsto. Risultato previsto e costi effettivi. Riusare sprite/Borsa/DEX senza writer legacy. Anteprima gratuita con token/snapshot e comando esatto, costo UT, breakdown, output e requisiti; invalidare se cambia comando o contesto. Conferma esplicita, senza prova se ammesso; modalità tiro esistenti solo se autorizzate, niente successi fittizi no_roll o doppio tiro. Ricevuta con esito/dadi se pertinenti/ingredienti consumati/risultati raggruppati, poi refresh Borsa e ledger; no mutazione ottimistica. Special Master approvals, Pokémon support e modalità non attive restano gated. Nessuna produzione periodica o lavori incompleti introdotti.

## Foraging
- Luogo corrente autorizzato, ambiente e attività consentite, stato risorsa, capacità o motivi blocco solo se proiettati; nessuna scelta remota, tabella segreta, resa futura o D10 prima della risoluzione. Selezione Raccolta/Recupero/Riciclo da server, ricerca generica o mirata se consentita, risorsa canonica idonea (nuclei speciali esclusi secondo contratto), UT investite con limiti effettivi. Modulo facoltativo SCAN/REPAIR dove ammesso, strumenti/bonus/supporto solo da quote autorizzate. Nessuna nuova regola ricavata dagli esempi del mockup.
- Anteprima gratuita: costo UT, pool, attributo/skill, bonus, difficoltà e soglia mirata se disponibili; risultato solo dopo risoluzione e receipt, quantità raggruppate; pericolo come segnale narrativo/regia, non combattimento automatico. Risorsa esaurita, inaccessibile, station down e inventario stale distinti. Raccolta fisica E18 resta in Luoghi con richiesta Master e senza costo UT implicito; scorciatoia Foraging apre stessa vista, non avvia raccolta.

## Riparazioni
- Riusare RepairWorkspace e azioni REPAIR realmente accessibili nel luogo corrente, costo UT configurato, stato pubblico, componenti dalla Borsa e requisiti. Riuso EntityRollInput/PlayerMachinery/PuzzleAttempt secondo modalità effettiva, UI-13/15/16. Preview gratuita; start confermato addebita UT e crea un unico tentativo Entità canonico collegato, anche in caso di fallimento secondo contratto. Nessun doppio tiro o seconda risoluzione; conseguenze Master nella coda UI-12 con finish AS atomico. Sessione sospesa/ripresa/revoca/batteria secondo server, no cancel arbitrario. Non attivare funzionalità macchinario ancora gated.

## Riposo Extra
- Scheda narrativa read-only: UT residue reali e testo che il personaggio può concordare il riposo col Master. Nessuna spesa obbligatoria, tiro, timer, recupero PS/Will, ricarica o mutazione automatica; niente nuova richiesta server. Non presentare UT come durata civile o clock indipendente.

## Allenamento Pokémon
- Riusare TrainingWorkspace, sprites e stile Progressione UI-05. Selezione multipla dei propri Pokémon idonei con motivo blocco quando noto (presenza, limite giornaliero, ownership, budget), descrizione attività, costo previsto 2×N UT secondo contratto, richiesta gratuita. Stato in attesa di configurazione Master distinto da autorizzato e sessione avviata; niente riserva/addebito anticipato. Start per singolo Pokémon con costo effettivo 2 UT, limiti canonici e receipt.
- Scheda per ciascun Pokémon: sfida configurata, prova Pokémon con pool/attributo/competenza/modificatore e D effettivi, retry solo secondo regole (non confondere con retry trasporto), poi prova Allenatore se successo della prova Pokémon. Fase 2 bloccata finché non autorizzata; digitali/fisici/successi dichiarati con renderer e validazione esistenti. Non inventare formule, tiri o premi, non accorpare prove per più Pokémon. TP e Will effettivi e storico canonico; zero successi valido ove previsto. Conservare fasi, giorno addebito/esecuzione, sospensione e riconciliazione verificata Master, niente reset o ripresa automatica. AS15 cutover resta gated secondo regia, nessun writer progressione alternativo o uso legacy.

## Collaborazione e ricevute
- Collaborazione CF ordinaria già integrata nel sorgente audit: proposta durevole esatta da anteprima, aiutante idoneo stesso luogo/postazione, +1 dado dopo consenso, costo pari al principale per ciascuno, unico risultato al principale. Nessun invito no_roll o bonus aggiuntivo non previsto. Invito mostra attività, PG principale/aiutante, costo personale, bonus e destinazione output; accetta/rifiuta/cancella soltanto secondo ruolo e stato, nessun addebito all'invito; addebito atomico e ricevuta reale all'esecuzione. Riusare ActivityRecords e controller esistenti; non mostrare pulsanti demo, selezione non è consenso. Special approval e Pokémon support restano gated; non estendere collaborazione ad altre attività senza contratto.
- Tutte le attività: requestKey, payload/token e scope immutati per recovery, no retry automatico, receipt lookup e refresh esplicito, distinzione pending/uncertain/succeeded/failed/critical/cancelled secondo stato effettivo. Nessuna duplicazione del ledger UT o cache privata, nessuna preview interpretata come esito. Preservare protezioni su cambio campagna, logout, giorno, revisione, inventario/risorsa e finestra chiusa. Nessun rimborso automatico. Conservare navigazione e draft ove possibile; non perdere richieste reali come nel mockup.

## Classi precise
| Elemento | Definizione |
|---|---|
| Contenitore | silph-container min-w-0 |
| Intestazione | silph-titolo-container; heading text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2 |
| Valore UT | font-mono text-2xl font-bold text-cyan-200 tabular-nums |
| Barra | h-2 overflow-hidden rounded-full bg-slate-800; riempimento h-full bg-cyan-400; width da residuo/totale con guardia zero e label accessibile |
| Card attività | rounded-xl border border-slate-800 bg-slate-900 p-3; nome text-sm font-bold e descrizione text-xs text-slate-400 |
| Icona | size-10 rounded-lg border flex items-center justify-center shrink-0; accento UI-18 e label testuale |
| Filtri | silph-tasto-menu + silph-tasto-menu-attivo; focus e aria-pressed |
| Riga ricetta | flex min-w-0 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 p-2; selezione orange border-orange-500/60 bg-orange-950/30 |
| Requisiti | text-emerald-400 disponibile, text-amber-400 mancante; motivo testuale |
| Card Pokémon | rounded-lg border border-slate-800 bg-slate-900 p-2; sprite canonico object-contain, nome e stato |
| Pokémon selezionato | border-amber-500/60 bg-amber-950/30; aria-pressed |
| Anteprima | silphTransferSummary; costo e residuo previsto distinti dall'effettivo |
| Azione | silphAction; silphSecondary per secondarie, target touch adeguato |
| Prove | EntityRollInput / sistema dadi canonico secondo adapter |
| Invito e pending | rounded-lg border border-amber-500/30 bg-amber-950/20 p-2.5 |
| Conferme | SilphDialog / SilphDialogHeader |
| Storico | ActivityRecords, righe compatte o tabella responsiva |
Utility complementari per integrazione, nessun tema nuovo; classi letterali e componenti esistenti. Desktop/mobile in spazio effettivo, nessuna sovrapposizione con Borsa/moduli/tattica. Dati del mockup sintetici, non nuove ricette, soglie, costi, policy o regole.

## Gate
Screenshot desktop/mobile reali stessa fixture, un budget fra cinque attività, zero/ignoto/giorno 0, finestra e scope, filtri e ricette private, ingredienti/postazioni/moduli/preview stale, no_roll e prove supportate, Foraging generico/mirato e limiti UT, segretezza ritrovamenti, E18 separato, repair start/finish unico e sospensione, Riposo Extra read-only, training multiplo e due fasi/retry/TP/Will, consenso collaborazione e costo atomico, pending/uncertain/receipt/recovery senza doppio addebito, storico/inviti, no cutover implicito e gate R05/AS15. Regressione UI-05/09/13/15/16/17/18. Collaborazione verificata nel sorgente, collaudo completo non attestato; rendering NOT_RUN. Nessuna modifica runtime, SQL, merge o deploy. Regia coordina raccordi e collaudo.
