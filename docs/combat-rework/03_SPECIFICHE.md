# Specifiche funzionali e contratto tecnico proposto

## Fase 1 — COM-01,02,03 (COM-04 integrazione, non nuovo sistema)
- `active` rimane indipendente dalla zona. Conservare `inArena` come fonte di compatibilità; assenza = false per trainer legacy. Pokémon attivi in arena salvo stati esistenti.
- UI Master e giocatore: zone allenatori per squadra, arena per schieramento; non alterare roster, visibilità o filtri di proprietà. Card trainer: posizione, azioni usate/5, eventuale transizione prevista. Non mostrare un trainer protetto come combattente con iniziativa ordinaria.
- In preparazione il Master può impostare mischia per combattimenti non ufficiali (anche tutti esposti). In corso `pendingArena` proposto: applicare ingresso/uscita al confine del round e ricalcolare ordine con iniziativa esistente. Possibilità di annullare prima del confine. Uscita solo se Master conferma zona sicura. Match ufficiale: niente mischia. Nessun nuovo algoritmo di iniziativa.
- Opportunità protetta: durante turno di un proprio Pokémon e finestra trainer prima del round successivo. Riusare focus/next/turnSequence; non incrementare il round finché le azioni pendenti non sono risolte. Stabilire con test come esporre questa finestra senza confonderla con iniziativa autonoma.

## Fase 2 — COM-05A/B/C,16–19
### Ledger proposto (non schema attuale)
Una azione ha `actorKey`, bersagli e `actionCharges: [{key, cost}]`, costi interi >=0, chiavi univoche (unire costi della stessa chiave). Separare da `turnSequence`/opportunità. Risoluzione: usare cariche server calcolate; per eventi legacy fallback `actionKey ?? key`, `actionCost ?? 1` se countsAction. Pending riserva esattamente le cariche previste, cancellazione libera, fallimento effettivamente tentato consuma. Mantenere `counted`, freeDance, ambush, held, noDefense, regole Switcher. Non cambiare storico già risolto. Se il vecchio pending è ambiguo, risolvere/annullare con il vecchio contratto o migrazione esplicita, senza ricostruire arbitrariamente costi.

Calcolare costi nel backend, non fidarsi di countsAction inviato dal client per azioni con costo normato. La UI riceve anteprima delle cariche e motivi di indisponibilità; revalidare prima di qualsiasi mutazione. Usare transazione/revision/requestId esistenti. Per pending concorrenti, riservare anche quota di lineup gratuita; impedirne il riuso. Non contare il pending che si sta risolvendo due volte. Un evento con più destinatari non è più azioni salvo regola specifica.

| Operazione | Zona allenatori (o copertura) | Mischia |
|---|---|---|
| Comando | 0 | 1 trainer |
| Cura Pokémon in campo | 1 trainer + 1 Pokémon che riceve la cura e si avvicina nel suo turno | 1 trainer |
| Richiamo | quota 2 operazioni gratuite, poi 1 trainer | 1 trainer |
| Schieramento | quota 2 operazioni gratuite, poi 1 trainer | 1 trainer |
| Cambio | consuma 2 operazioni della quota, addebito solo eccedenza | 2 trainer |

Prova cure Clever + Medicine, difficoltà delle azioni del trainer, non del Pokémon; preservare limiti PS, dosi, ferite, consumi, annullamento, restrizioni ufficiali. Il Pokémon che si avvicina non compie altra azione ordinaria nella stessa opportunità. In mischia può curare alleato compatibile, non addebitare al ricevente. Non applicare doppio costo a strumenti tenuti, Poké Ball, cure su trainer o oggetti non medicinali senza verifica di regola.

Quota lineup: esistente `lineupChanges`. Formula attuale max(0, prev+n-2)-max(0,prev-2) se protetto; in mischia n. Usarla e verificare transizioni: il caso operazioni precedenti in mischia poi ritorno protetto va dichiarato come comportamento esistente, non nuova regola inventata. Reset round. Avere trainer key reale, non lasciare fallback implicito a Pokémon quando dovrebbe pagare trainer; in casi senza trainer attivo spiegare indisponibilità o preservare flusso Master già autorizzato.

### Richiamo/cambio
Proposta payload: `kind:'withdraw'|'switch'`, `key:trainerKey`, `recallKey:participantKey`, `deployPokemonId:dbId` solo switch. Dal pannello Pokémon precompilare recallKey, non reinterpretare source. `deploy` esistente accetta pokemonId. Riusare `pokelar_battle_deploy_candidate` e roster DB per includere membri non ancora partecipanti. Verificare ownership server, attivo/inattivo, KO, blocchi, Pursuit, abilità, capacità ufficiale, `readyRound`, forme, held items. Non ritirare trainer per errore. Cambio come operazione atomica normale; se un effetto già esistente intercetta il richiamo, conservarne la risoluzione e non forzare schieramento/costo non avvenuto. Non alterare Switcher Moves.

## Fase 3 — COM-06
Workflow: inArena -> ricerca riuscita (`coverLocated`, proposta identificatore/label) -> raggiungimento riuscito (`coverRef`, inArena=false) -> zona protetta provvisoria. Cerca: 1 azione, Insight + Alert, difficoltà Master, nessun bersaglio; Raggiungi: 1 azione senza tiro ordinario salvo situazione eccezionale gestita Master. Fallimento ricerca consuma azione ma niente cover. Annullamento non consuma. Raggiungi solo se la copertura è ancora valida. Abbandona: rientro mischia al normale confine round (scelta applicativa); distruzione/annullamento Master immediato per perdita sicurezza. Mantenere `inArena` coerente con stato protetto e ledger, aggiornare UI. Niente HP automatici per coperture senza specifica: Master decide integrità. Non confondere con Cover an Ally o coperture parziali esistenti.

## Fase 4 — COM-07,08,09,14,15
- `manualOutOfRange` boolean proposto, distinto da array per attaccante `outOfRange` e da `combatEffects.charge`. Toggle Master rapido, idempotente, persistente; no reset indiscriminato.
- Candidati generati sul server per azione/mossa, non solo UI. Proposta `targetOptions: [{key, eligible, reasonCode, reasonLabel}]` proiettati rispettando visibilità; preservare `targetCandidates` per compatibilità. Gli esclusi restano leggibili quando pubblicamente noti, disabilitati con ragione. Auto-selezione solo quando richiesta; singola scelta sostituisce, non accumula. Validazione a submit e resolve; aggiornare dopo cambio stato, round, copertura e carica. Non eliminare le modalità field/side/random/self e le eccezioni catalogo.
- Bersaglio trainer: attivo e inArena, mosse/manovre compatibili, non KO quando regola lo esclude. Per cure/soccorso e azioni non ostili non confondere protezione con immunità generale. Non esporre allenatori protetti agli attacchi ordinari. Verificare HP, danno progressivo, status applicabili, reazioni, immunità/abilità e guardie su pokemonId; per effetti solo Pokémon, escludere o dare gestione Master esplicita, mai scrivere su ID nullo. Non inventare tipo umano.
- `target_access` esistente applica outOfRange e charge. Estendere con flag globale e risultato esplicito, non perdere boolean Vulnerable. Eccezioni automatiche di catalogo conservate. Override Master per una dichiarazione specifica (source, action/move, target, requestId), autorizzato server, registrato, scaduto/cancellato con azione. Non supera ownership, tipo bersaglio, KO, limiti Rank o zona protetta; riguarda solo portata. Non concede bonus Vulnerable, non altera charge o altri blocchi. Le verifiche di danno/resolve devono riconoscere lo stesso override senza riutilizzarlo altrove.
- Matrìce 05 per ogni kind; limiti del catalogo per move; nei casi multipli ordinare secondo Rank/area già gestiti, non cambiare casualità e priorità. Selezione manovre in base alla squadra, azione in attesa, raggiungibilità e momento. La scelta master-only è esplicita e auditabile.

## Fase 5 — COM-10,12,13
Catalogo 04: testi italiani, costo dinamico, prova/opposizione, effetto, durata, restrizioni e riferimento. Integrare in BattleActions sopra i bersagli; messaggi accessibili anche da mobile senza hover. La descrizione non è autorità di calcolo. Icone contatto/distanza/supporto dai metadati effettivi (speciali a distanza, fisiche Ranged senza contatto, abilità esistenti come Distacco). Non usare la categoria come distanza geometrica.

## Fase 6 — COM-20
Riusare release_grapple e grappling esistenti, comando visibile sulla card e durante le azioni, gratuito, solo proprietario/Master. Mostrare chi trattiene e chi è bloccato secondo visibilità. Guardie già esistenti: verificare impedimento azioni del trattenente, liberazione, KO/ritiro/scena, no blocco residuo, opposizione in parità. Confrontare tutte le manovre con p.528–529; eventuali discrepanze al di fuori dei COM vanno riportate, non corrette silenziosamente.
