# COM-26–30 — interfaccia combattimento giocatore
7 dicembre 2026. **Decisioni funzionali approvate dall'utente.** Documento integrativo a 06_INTERFACCIA.md e 12_DECISIONI_E_CAMPO.md. Baseline main 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Nessun nuovo algoritmo di iniziativa, griglia tattica, modifica runtime o contratto cross-domain.

## Perimetro approvato
| ID | Requisito |
|---|---|
| COM-26 | Nascondere il pannello delle scelte abilità completate durante la lotta; riapribile in preparazione, mostrare eventuali scelte necessarie per nuovi Pokémon; abilità consultabile nella scheda. |
| COM-27 | Un unico pannello dei comandi inferiore per la vista giocatore; rimuovere i comandi ripetuti dalle card. Riusare BattleActions, non duplicare il motore. |
| COM-28 | Card compatte e griglia responsiva dei combattenti, informazioni essenziali, dettagli espandibili. Layout visivo, non movimento o distanze. |
| COM-29 | Seguire automaticamente il turno di un proprio combattente (default attivo), selezione manuale, distinzione attore/bersaglio; preservare bozze e reazioni fuori turno. |
| COM-30 | Pannello inferiore ancorato, riducibile, normale ed espanso; campo sempre consultabile, anche su mobile. |

## Audit
- BattleAbilitySelection.tsx blob 0f9b8b9ebafb69fd8d8a5c4b15ff7812f2ceca4e: return null solo ended o lista vuota; render di tutte le righe, comprese locked e non selezionabili. Non basta filtrare selectedId: in draft la scelta confermata è ancora modificabile. Proiezione in battle_ability_selection.php:55–77 include anche squadra non riserva del proprietario, required per partecipanti, locked se non draft e selected presente. Le riserve non ancora necessarie non devono mantenere permanentemente aperto il pannello. Scelta necessaria prima dello schieramento deve restare accessibile anche a lotta iniziata; preservare ACL, blocco e richiesta select_ability.
- BattlePlayer.tsx blob fa00c548752c5d1694242cd14db9c41558887ab0: selected = selection propria attiva o prima propria attiva, non segue activeKey; quickControls per ogni card includono apertura azioni, MegaBattleCommand e Skill. BattleActions montato dentro BattleDialog, chiave attore/reazione/actionKind; moduli e incoming nel dialog. Stato incoming attuale usa find e apertura automatica, attenzione a più reazioni pendenti. execute conserva requestId per payload e serializza invio con running; non duplicarlo nel nuovo pannello.
- BattleBoard.tsx blob c35a3e241722058453384547fc6060a7b18597fd: carosello orizzontale, larghezza card min(86%,17.75rem); onSelect e quickControls riutilizzabili. Ordinamento e drag/reorder Master già presenti. Applicare variante compatta giocatore senza alterare Master né ordinamento autoritativo.
- BattleView.tsx blob 76db0eb7279d06ff131a49be9f01be9b7addd764: CombatantCard ha PS/VOL, tipi, iniziativa, azioni Pokémon, dettagli, held e quickControls. Aggiungere conteggio trainer e stato zona secondo COM precedenti; rispettare proiezione pubblica. Separare bordo selezionato e turno attivo.
- BattleActions.tsx blob 05dde3bc3707fff6d50d32a668cfa80c7ac8ae55: categorie, mosse, manovre, strumenti, reazioni, roll, target e richieste pendenti già centralizzati; adattare presentazione, non creare secondo form. itemTurn/priorityOnly e altre guardie attuali da integrare con COM-05, COM-08, nuove finestre trainer. battleModel.ts contiene activeKey, readyRound, reactable, abilitySelection, own, roundActions.

## Specifiche di integrazione (proposte tecniche, non nuove regole)
- Pannello scelta abilità: in draft riepilogo compatto e apertura per modificare scelte; attivo/pausa nascondere scelte bloccate. Se esiste Pokémon proprio con scelta obbligatoria mancante, mostrare richiesta esplicita, oppure aprirla dal flusso di schieramento per Pokémon non ancora necessario. Non nascondere mancanza di opzioni per scelta obbligatoria; indicare intervento Master. Non modificare la selezione persistita né permettere cambio dopo lock. Dettagli leggono abilità effettiva, incluse sostituzioni legittime durante la scena.
- Pannello inferiore: intestazione con attore, stato del turno, costo/budget; categorie e azioni dal catalogo; descrizione, bersagli, tiro e invio secondo COM-12–19. Ridotto mostra attore/categorie, normale azioni, espanso dettagli/form. Layout sticky o fixed relativo al contenitore applicativo, contenuto scrollabile con spazio compensativo, safe-area mobile, tastiera e focus accessibile; nessuna sovrapposizione a navigazione globale. Mantenere tab Squadra/Campo/Registro, pending e log. Mega e Skill, moduli, ingresso/ritiro/cambio, reazioni, rilascio presa e abilità richieste devono restare raggiungibili. Nessuna richiesta partita al semplice click di selezione.
- Card: sprite/nome pubblico, tipo noto, PS/VOL autorizzati, iniziativa, azioni proprie, stato/condizioni e portata visibili, posizione trainer; dettagli su richiesta. Separare zona allenatori e arena secondo COM-01–03 senza alterare team/ordine. Riserva e KO distinguibili. Layout compatto non autorizza nuovi bersagli e non espone nomi, statistiche o abilità segreti.
- Stato UI: distinguere actorKey (proprio), targetKey/inspectedKey, activeKey server, followTurn, bozza dirty e reazione esplicita. Default seguire turno proprio quando non si modifica una bozza; click proprio cambia pannello, click altro è ispezione o scelta bersaglio contestuale senza cedere autorità. Su turno avversario mantenere ultimo attore valido; aggiornare le sole azioni consentite. Se cambia il turno durante bozza, non sovrascrivere valori e non inviare azione obsoleta; avviso e rivalidazione; ritorno al turno su scelta esplicita o fine/annullamento bozza. Politica esatta di conservazione per ogni form è proposta tecnica: nessun requisito di storage persistente fra refresh.
- Reazioni: avviso con elenco delle richieste consentite e scelta di quale rispondere; preservare actorKey targetKey reactionTo. Non reagire deve riferirsi all'attacco selezionato, mai al primo disponibile per errore. Reazione non distrugge bozza ordinaria: sospendere o chiedere conferma prima di abbandonarla. Se richiesta risolta/scaduta, disabilitare invio e aggiornare. Mega, moduli, pending, permessi e idempotenza restano regole del motore. Se attore diventa inattivo, KO, ritirato o non più proprio, non inviare a fallback silenzioso; indicare invalidità e selezione valida.
- Pausa/sospensione/ended: non inviare nuove azioni operative; mantenere consultazione e regole amministrative già autorizzate. Non bloccare preparazione lecita in draft. Server resta autoritativo; interfaccia usa proiezione e budget effettivi. Conservare possibilità di azione del trainer protetto durante proprio Pokémon e finestra finale round.
- Dipendenze: COM-01–03,05–10,12–20 per contenuti e ammissibilità; COM-21–24 per stato campo e descrizioni; COM-25 solo dopo Luoghi/Tempo. Moduli e Console Master mantengono ownership; condividere componenti, non ridisegnare console o menu globali. Regia stabilisce ordine; nessun nuovo contratto API imposto. Nessuna modifica delle regole Pokerole.

## Test di accettazione supplementari (non eseguiti)
| ID | Caso | Risultato atteso |
|---|---|---|
| U01 | Draft, scelte abilità tutte confermate | Riepilogo compatto, riapertura permette modifiche legittime. |
| U02 | Active, tutte le abilità necessarie bloccate | Pannello scelta scompare, abilità effettiva resta consultabile. |
| U03 | Pokémon aggiunto/schierabile senza scelta | Flusso accessibile prima dell'ingresso; se opzioni assenti messaggio Master. |
| U04 | Abilità sostituita da mossa | Visualizzazione aggiornata senza sbloccare scelta originale. |
| U05 | Turno proprio Pokémon/trainer | Auto-focus se follow attivo e nessuna bozza in corso. |
| U06 | Click proprio combattente fuori turno | Comandi pertinenti, azioni vietate disabilitate; reazioni e finestre legittime restano. |
| U07 | Click avversario/non proprio durante scelta bersaglio | Selezione bersaglio o ispezione, non controllo attore né dati riservati. |
| U08 | Cambio turno con bozza dirty | Bozza non persa, azione obsoleta non inviata, chiara rivalidazione. |
| U09 | Attacchi in arrivo multipli | Reazione associata alla corretta coppia attore/richiesta, Non reagire corretto; bozza ordinaria preservata. |
| U10 | Attore KO/ritirato o reazione scaduta mentre si compila | Invio disabilitato; nessun cambio attore silenzioso. |
| U11 | Pausa, sospensione, fine e refresh | Stato UI coerente; nessuna richiesta vietata; non duplicare requestId/azioni. |
| U12 | Mega, Skill, moduli, roster e pending | Tutte le operazioni precedentemente disponibili restano accessibili una volta sola. |
| U13 | Desktop e mobile con molti partecipanti | Più card leggibili, tre altezze pannello, scroll, safe-area, tastiera e focus; nessun controllo coperto. |
| U14 | Master, riordino iniziativa e privacy | Nessuna regressione ai controlli Master; turnOrder e proiezioni invariate. |
| U15 | Trainer protetto e in mischia, cure/comandi e copertura | Nuovo pannello rispetta finestre, costi e policy COM/Q1–Q3. |

Rieseguire tests/battle_ability_selection_ui.tsx e suite backend esistente in ambiente autorizzato; aggiungere test React/browser per selezione/reazione/pannello. I 15 casi sono specifiche, non risultati di esecuzione. Nessuna build, SQL, merge, deploy o modifica applicativa eseguita. Usare esclusivamente fixture sintetiche.
