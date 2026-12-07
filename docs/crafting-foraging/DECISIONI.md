# Registro delle decisioni — AS v3.1
Rif. [regia](../coordination/README.md). Decisioni del 6 dicembre 2026 dopo confronto con supplemento di design del 3 novembre. Le regole approvate prevalgono sulla v2.1; valori numerici e dettagli tecnici non esplicitamente approvati rimangono proposte. Nessun link o dettaglio di campagna riservato.

| ID | Stato | Decisione / criterio |
|---|---|---|
| A01 | Approvata | Un motore, 10 materiali + 2 ingredienti generici, riuso catalogo e inventario; 3 nuclei speciali distinti non sostituibili. |
| A02 | Approvata | Ricettario ampio, risultati per ricetta/successi; 126 attive v2.2, due ID ritirati e due alternative nuove. |
| A03 | Approvata | Postazioni sbloccano ricette, niente apprendimento individuale. Livello superiore include inferiori della stessa specializzazione; livello 0 solo esplicito. |
| A04 | Approvata | Foraging nelle Attività Secondarie, dipendente dal contesto Luoghi, quattro attività, profili ambientali riutilizzabili, tempo e tiro determinano bottino; nessuno stock per singolo oggetto obbligatorio. |
| A05 | Approvata | Automatico senza tiro, tiro obbligatorio o situazionale per ricetta; per prove D6 automatico/manual dice/manual successes. |
| A06 | Approvata | Nessuna economia, vendita o baratto nella fase corrente; non aggiungere strutture commerciali. |
| A07 | Approvata — AS01/02/03/08 | 8 UT individuali/giorno, modificabili dal Master, finestra globale/individuale; residuo riposo narrativo, nessun recupero automatico o conversione UT/ore. |
| A08 | Approvata | Nuclei standard/avanzato/superiore necessari per rispettivi modelli di sfera; non fabbricabili e mai Foraging casuale. Recupero di nucleo integro da sfera vuota; sfere specializzate da nucleo/sfera compatibile. |
| A09 | Approvata / regolamento | Ritirare MED-008 e MED-009; Radicenergia → fino a 4 Rimedi (Corebook p.120); aggiungere alternative da reagenti. Effetti item invariati; critico con margine >=3 è regolamento p.35, non house rule. |
| A10 | Approvata | Risoluzione immediata: niente lavorazioni incomplete, recupero lavori, prenotazioni persistenti di ingredienti o completamento con 1 UT extra. |
| A11 | Approvata | Risorse comuni dal profilo, rare soltanto per famiglia abilitata dal Master, oggetti speciali/narrativi loot fisso con approvazione Master E18 per ciascuna raccolta; eventuale indizio narrativo manuale senza nuovo motore. |
| A12 | Approvata | Cucina semplificata: resa fissa per lotto, no duplicazione effetti bacche, no scadenze/conservazione/deterioramento automatico. Master può modificare inventario con strumenti esistenti. |
| A13 | Approvata | Nessuna fonte produttiva periodica o automatica, niente orti/produzione/rifornimenti programmati come feature. |
| A14 | Approvata — AS-01/02 | Raccolta fisica Luoghi/POI separata: E18 richiede autorizzazione esplicita Master per ogni raccolta, nessun trasferimento prima; nessun costo UT implicito. Foraging non passa dalla coda E18; approvazione solo se prescritta dalla propria policy. |
| A15 | Approvata — AS-03/04 | Un solo menu Attività Secondarie, disponibile nel momento dedicato: Crafting (cucina inclusa), Foraging, Riparazioni, Riposo Extra, Allenamento Pokémon. Budget UT condiviso fra le cinque attività, nessun nuovo inventario/orologio/progressione. |
| P01 | Proposta | Sei specializzazioni e tre livelli; mapping dettagliato e capacità cooling; costo/potenziamenti non inclusi. |
| P02 | Proposta | Estrazione e riciclo 1–4 UT, formule INS+science / INS+alert, tempo +0/+1/+2/+2 e 1 D10/UT; quantità e rarità da playtest. |
| P03 | Proposta | Capacità aggregata luogo 4/8/16/32 UT o illimitata, consumo individuale anche in fallimento; eventuale ripristino manuale Master, niente rigenerazione programmata. |
| P04 | Proposta | Ricerca mirata con whitelist effettiva dopo filtro rare, soglia e fascia; niente bypass della rarità. |
| P05 | Proposta | Bonus di campagna per moduli/Pokémon/attrezzi, non cumulabilità; confermare con domini competenti. |
| P06 | Proposta | Soglie fallback esplicite solo non alimentari; consumo in fallimento per ricetta, riciclo distrugge sorgente, un batch per operazione; automatico usa soglia base senza successi fittizi. |
| P07 | Proposta tecnica | Ledger individuale per PG/giorno, finestra/revisioni, reset logico senza planner, capacità locale distinta dal budget. Scope individuale, default e controllo Master approvati in AS01–03; mapping/atomicità da convalidare. |
| P08 | Proposta | Mapping 3 nuovi slug nuclei, quantità/costi e UT delle sfere, resa fissa alimentare, classificazione famiglie rare e ricette auto/situazionali/obbligatorie come fixture v2.2. |
| Q01 | Aperta — gate | CF-INT-01 / D04: POI/posizione/accesso e identità fisica Entità; niente FK autonoma finché contratto non chiuso. |
| Q02 | Aperta — gate | CF-INT-02 / AS-Q06: contratto ledger individuale Attività Secondarie, giorno canonico incluso 0, finestra, clock nullo, revisione/cambio giorno; 6/8 UT di TEC-006, TEC-007, ART-012 da convalidare. |
| Q03 | Aperta — gate | CF-INT-03 / D07/D09: audit completo lock order, factory inventario e sync stale, migrazione legacy loot coordinata. |
| Q04 | Aperta — gate | CF-INT-04 / D05: presenza narrativa e battaglia; nessuna attività dei partecipanti in battaglia attiva/sospesa nella prima versione. |
| Q05 | Aperta — gate | CF-INT-05: bonus per slot reali, nessuna nuova sinergia, convalida policy moduli. |
| Q06 | Aperta — gate | Preflight catalogo sul DB target, mapping slug/nome, collisioni, schema e seed idempotente; niente ID nuovi hardcoded. |
| Q07 | Aperta — playtest | Resa medica, ricette potenziatori, cicli indiretti, nuclei e compatibilità sfere speciali, quantità/rarità/capacità; prezzi rinviati. |
| Q08 | Aperta — UX | Autorizzazione Master/manuale, pericolo, postazioni portatili non mappate, accesso mobile e integrazione Console. |

Le scelte A10/A12/A13/A06 escludono volutamente le funzionalità proposte nel confronto. Non aggiungerle come prerequisito, tabella o servizio runtime. Per qualsiasi espansione futura serve una richiesta distinta. Il coordinatore risolve sovrapposizioni e gate, senza modificare le decisioni funzionali approvate.

## Decisioni AS01–AS15 del 7 dicembre
Registro completo in [ATTIVITA_SECONDARIE.md](ATTIVITA_SECONDARIE.md). AS-Q01: scope/default/finestra chiusi funzionalmente; AS-Q02: riposo narrativo senza effetti automatici; AS-Q03: 2 UT per Pokémon, uno al giorno, selezione multipla, prove ufficiali con Master configura e PG lancia (autorizzazione circoscritta, non rimuovere guardia globale legacy). AS14: +2 Will trainer massimo una volta/giorno al primo successo, Pokémon riusciti +2 ciascuno. AS15: scartare sessioni test pre-cutover, nessuna migrazione day mapping legacy; preservare altri dati e storico contabile. AS-Q04: configurazione e durata da Entità/Master, esiti Master. AS-Q05: collaborazione +1 dado allenatore con costo uguale, Pokémon +1 o requisito, niente doppio bonus, approvazione solo dove prevista; parametri CF da playtest. AS-Q06: fallimento consuma, pre-avvio gratuito; dettagli concorrenza, sospensione e migrazione tecnici aperti. Il coordinatore recepisce queste approvazioni in DECISIONS.md centrale; non modificarlo da questa cartella. Corebook pp.104–106 prevale sulla formula training semplificata ritirata. Nessuna modifica fixture.

AS14 e AS15 confermate esplicitamente dall'utente il 7 dicembre. Restano tecnici (non nuove scelte di gioco): giorno 0 distinto da null, marker cutover idempotente, transazioni start/TP/Will, revisione e lock graph. Prima della pulizia reale backup/preflight/collaudo; nessuna esecuzione SQL da questo branch.
