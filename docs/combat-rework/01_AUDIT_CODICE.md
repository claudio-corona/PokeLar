# Audit statico — baseline main

## File ispezionati (SHA dei blob, non commit)
| File | SHA |
|---|---|
| public/api/battle_routes.php | bb584a79d88403218c028f5246db56e2c706d31e |
| public/api/battle_rules.php | 7c7d5652b0e8ce40aca62a92a75d9aa472eba87a |
| public/api/battle_maneuvers.php | c34bbeb783740345a68acb625ea26b4e8616aed9 |
| public/api/battle_move_timing.php | dc6a239ca5f47278136c15cf1ef48ce622134125 |
| src/components/battle/BattleActions.tsx | 05dde3bc3707fff6d50d32a668cfa80c7ac8ae55 |
| src/components/battle/BattleControl.tsx | fc96035f457ba996fac339b7d8947f00840d4457 |
| src/components/battle/BattleView.tsx | 76db0eb7279d06ff131a49be9f01be9b7addd764 |
| src/components/battle/BattlePlayer.tsx | fa00c548752c5d1694242cd14db9c41558887ab0 |
| src/components/battle/battleModel.ts | 558340c81ef5093709f7da4567c4739d6d8978e6 |

## Risultati
| COM | Stato / evidenza | Intervento |
|---|---|---|
| 01–03 | `inArena` esiste. BattleControl 499–500 invia modifica immediata; routes 964–966 la applica direttamente. BattleView 53–105 non mostra zona sulla card e mostra INI anche agli allenatori protetti. | Riutilizzare inArena, aggiungere gruppi visivi, indicatore e transizione al confine del round. |
| 04 | `pokelar_battle_turn_order` routes 2592–2600 filtra solo active, non inArena. | Verificare che gli allenatori protetti non entrino nell'ordine ordinario; mantenere opportunità di azione protetta, gestione iniziativa del Master. |
| 05A | command esiste in routes 1530 e UI 259; ResolveForm 660–661 imposta counts di default; routes 2838 usa countsAction client. | Rendere costo server-authoritative; non contare comandi gratuiti in pending. |
| 05B | `pokelar_battle_item_payer` routes 59–65 restituisce una sola chiave. Cure area pagate dal Pokémon, mischia dal trainer. 1798–1810 difficoltà calcolata sul payer singolo; test items_v5.php 115–139 conferma comportamento attuale. | Due pagatori per cura protetta su Pokémon schierato; prova del trainer. Non generalizzare a ogni item. |
| 05C | `pokelar_battle_lineup_cost` rules 736–744 calcola quota gratuita e costo; routes 3249–3257/3844–3851 aggiorna entry.key, non sempre actionKey. `count_resolution` 68–75 preferisce actionKey. | Testare attribuzione errata se fonte Pokémon; uniformare costo/chiavi e pending. |
| 06 | FieldControls 371–390 ha coperture generiche; `cover-an-ally` è altra meccanica. Non risulta un comando dedicato per cercare/raggiungere copertura integrale nella lista kinds. | Aggiungere workflow e rimozione Master, senza sostituire effetti esistenti. |
| 07 | outOfRange è array per attaccante, non flag globale. BattleControl 451, 462, 471–475; routes 970–975. | Flag generale distinto, toggle Master. |
| 08 | Esclusione degli allenatori confermata in tre punti: BattleActions 147–148, rules 640, routes 2008–2009. `pokelar_battle_damage` routes 2369 usa già maneuver_card per vittime umane: non basta togliere il filtro, verificare l'intera pipeline. | Ammissibilità partecipanti umani in mischia per mosse compatibili; danno, difese, effetti e proiezioni. |
| 09 | `target_access` timing 73–97 applica esclusione manuale e profili charge.allowedMoves; special case sonic-boom/unrestrictedReach, vulnerabilità separata. | Preservare e aggiungere eccezione monouso autorizzata, non disattivare condizioni. |
| 10 | battle_effects.php contiene logica contatto `a-distanza`/`ranged` e Long Reach. | Mostrare metadati effettivi; non reinterpretare le abilità. |
| 12–13 | BattleActions 64–69 definisce manovre come triple ID/label/formula. Nessun catalogo descrittivo completo in questo array. | Usare testi strutturati di 04. |
| 14–15 | BattleActions 149,164–188: targetMode solo move, canChooseTarget sempre true per non-move; allowedCount usa tutti i partecipanti. canSend 281–289 blocca manovre con numero non valido solo dopo selezione. Backend maneuvers 46–53 impone un target, no self e squadra corretta. | Unificare contratti e candidati, impedire scelta incoerente da subito. |
| 16–18 | `withdraw` è disponibile a trainer e Pokémon (UI 258–259), non compare nel fieldset target (422). ResolveForm 793 attiva withdraw sul source; routes 3820–3835 disattiva source. switch attuale ritira source e attiva target; UI 147–148 propone solo Pokémon inattivi già presenti. | Richiamo/cambio espliciti, roster completo, actor trainer distinto da recallKey/deployPokemonId. |
| 19 | UI itemDifficulty esistente; manca anteprima uniforme per comandi e cambi. | Proiezione costo per ogni pagatore e quota gratuita. |
| 20 | GIÀ PRESENTE: routes 1215–1220 `release_grapple` gratuito, controlli proprietà; UI BattleActions 336–337 «Libera la presa» solo nella categoria Manovre; projection 366 `grappling`. | Non ricreare API. Rendere evidente sulla card/area azioni, testare pulizia e restrizioni. |

## Rischi trasversali / ulteriori verifiche, non nuovi COM approvati
- Pending: routes 77–94 conta per default +1; deploy escluso, command non escluso, switch non riserva 2. Confrontare ledger risolto, pending e snapshot; evitare doppia contabilizzazione nelle mosse multi-bersaglio (`counted`).
- Turni: focus/next/start e `turn_order` devono concordare. `readyRound` blocca azioni dei nuovi entranti; verificare anche opportunità di turno e reazioni esistenti, senza mutare iniziativa o abilità di priorità.
- `participant.active` è appartenenza al combattimento, non sicurezza. Non usare active=false per zona allenatori. Distinguere gestione amministrativa da azione che consuma budget.
- `own` nella UI non è autorizzazione sufficiente: il server deve verificare trainerId, squadra, identità del bersaglio e ruolo. In particolare selezione Master di PNG.
- Acquisizione bersagli: la projection routes 303–306 emette `targetCandidates` per mossa. Estendere con motivi pubblici sicuri, non inviare informazioni segrete.
- `battle_maneuvers.php` 31–89 e 92–177 sono il riferimento effettivo per formule, opposizioni, Reazione 1, durata, blocco e stabilizzazione. Non sostituirli con un nuovo motore.
- Possibile divergenza lessicale Insight: la copertura richiede Insight + Alert (p.66); backend ambush usa «Intuito + Allerta», medicine «Acume + Medicina» (Clever). Non equiparare Insight e Clever; risolvere con la mappatura attributi del progetto.
- Verificare differenza fra formule alternative e scelta automatica del pool; verificare resistenza in parità e fallimento. Non introdurre limiti di peso/taglia per Grapple non indicati nella sua scheda.
- Analisi statica, non prova runtime. Le righe sono riferite ai blob sopra; leggere il codice corrente prima delle patch.
