# Registro decisioni trasversali — 6 dicembre 2026
Fonti: decisioni esplicite dell'utente nella chat Codex: Ordine e Prompt; dossier tematici al commit e06b575338ba1465be335ff32fb7364b5083b238. Baseline runtime 3d1639b76ff0a2d1e677357e7620b6295a6f3456. Questo registro prevale su formulazioni anteriori incompatibili, senza autorizzare implementazione, SQL o deploy. Le regole di gioco non esplicitamente definite restano aperte.

## Approvate — Attività Secondarie
| ID | Decisione |
|---|---|
| AS-01 | Raccolta esplorativa di oggetti specifici presenti in Luoghi e POI: autorizzazione esplicita Master per ciascuna raccolta (E18 Luoghi); nessun trasferimento prima dell'approvazione. Non è Foraging, non usa implicitamente UT. |
| AS-02 | Foraging è un'attività secondaria svolta nel tempo libero usando UT, distinta dal loot fisso. Non passa attraverso la coda di raccolta E18; resta soggetto alle regole proprie, ai profili ambientali, al contesto e a eventuali decisioni Master previste dall'attività. Nessuna autorizzazione individuale al bottino per il solo fatto che è un oggetto. |
| AS-03 | Un unico menu PokéLar «Attività Secondarie», disponibile quando è il momento dedicato; elenco: Crafting (cucina inclusa nel ricettario esistente), Foraging, Riparazioni, Riposo Extra, Allenamento Pokémon. Tutte le attività condividono la disponibilità giornaliera UT. |
| AS-04 | Nessun nuovo inventario, orologio o progressione: Attività Secondarie integra i domini esistenti. Separare attività di riparazione da interazione esplorativa immediata; non alterare REPAIR o il sistema Entità per il solo addebito UT. |

## Raccordi tecnici proposti (non nuove regole di gioco)
- Attività Secondarie possiede il ledger giornaliero UT, disponibilità della finestra, preventivi, ricevute e coordinamento; Crafting/Foraging possiede ricette, postazioni come capacità e profili casuali. Luoghi definisce dove il PG è e quali attività sono disponibili, non il menu principale né il ledger. Ogni scorciatoia rimanda alla stessa operazione autorizzata.
- Finestra aperta/chiusa dal Master è la proposta più semplice per «quando è il momento». Server valida sessione, giorno, partecipazione, presenza e disponibilità prima di qualsiasi costo. UI nascosta non è autorizzazione. Proposta di default 8 UT a PG/giorno, coerente con base A07 e tempo libero personale; la precedente ipotesi 8 UT di gruppo/parallelismo necessita conferma. Non imporre il planner di gruppo. Il reset del budget segue il giorno narrativo, senza cancellare ricevute e senza avanzare campaign_hour.
- Riposo Extra è ora una voce esplicita; le precedenti frasi CF «residuo = riposo extra narrativo» non autorizzano recupero automatico di PS/Volontà. Regole, costo, effetti e rapporto tra residuo e riposo scelto da definire; non introdurre un sistema sonno.
- Allenamento: riusare train_start/train_roll in public/api/progression.php, la sessione per Pokémon, prove, limiti giornalieri, disobbedienza, TP e recupero Volontà. Oggi durationHours=2, gameDay è input client con minimo 1; non dedurre 2 UT, riconciliare indice giorno (campaign day può essere 0), risolvere la data lato server, impedire doppio allenamento e bypass dalle route legacy. Proposta addebito una volta all'avvio autorizzato con replay; sessione training preesistente non è lavoro Crafting incompleto. Policy abbandono/fallimento, allenamento simultaneo, sessioni già aperte e attività prima/dopo attivazione da confermare.
- Riparazioni: REPAIR diagnostica, Entità possiede stato/azione/minigioco, Inventario oggetti e consumi, Attività Secondarie UT solo in questo contesto. Esito del minigioco o tiro non modifica il mondo senza intervento Master ENT-Q06. Nessun doppio tiro per la stessa azione ENT-Q04, nessun doppio addebito. Proposta prenotazione logica o addebito unico alla risoluzione autorizzata, da concordare; mai lock mentre il Master decide. Interazione ordinaria fuori dalla finestra non acquisisce automaticamente un costo UT.
- E18 continua a valere per loot fisso, contenitori, eventuali oggetti specifici acquisiti durante interazioni. Foraging usa profili, non location_loot come stock. Rarità e nuclei speciali seguono Crafting v2.2, nessun risultato narrativo automatico.

## Questioni da chiudere per le Attività Secondarie
| ID | Questione |
|---|---|
| AS-Q01 | Budget individuale o di gruppo, parallelismo, finestre Master, eccezioni/variazione giornaliera. Base 8 UT già documentata; nessun costo in ore inferito. |
| AS-Q02 | Riposo Extra: costo per unità, recupero concreto se previsto e rapporto col residuo. |
| AS-Q03 | Allenamento: costo UT, una sola sessione per Pokémon/giorno, più Pokémon, gestione fallimento/abbandono/legacy, giorno canonico incluso giorno 0; preservare regole esistenti. |
| AS-Q04 | Riparazioni: quali bersagli (anche equipaggiamento portatile?), costo UT/materiali, modalità tiro/minigioco e momento addebito, esiti Master. |
| AS-Q05 | Foraging e Crafting: approvazione solo dove prescritta dalla propria policy, non E18; pericolo, supporti, durate e quantità da playtest. |
| AS-Q06 | Coda autorizzazioni, revisioni, conflitti tra cambio giorno, fine finestra, battaglia e attività; nessun lock in attesa. |

## Altre decisioni approvate da conservare
- Luoghi A1–F20 (v1.2), incluso E16 stessa stanza per terminale remoto, E17 interazione fisica Pokémon proprio presente, D13–D15 combattimento da presenze ed esiti, F19 MAP per mappe precedenti. E18 va interpretato secondo AS-01/02.
- Entità Q01–Q06 v0.3: modello obbligatorio creabile contestualmente, copia iniziale indipendente, duplicazione configurazione con stato iniziale senza storico, minigioco alternativo al tiro, limite tentativi configurabile, Master applica conseguenze. 12 tipi mantenuti, escluso node_connection. Q07–Q12 approvate nella successiva baseline v0.4 del 7 dicembre: leggere entities/ENTITA.md e TERMINALI_MACCHINARI.md. Restano aperti i contratti tecnici, non le dodici scelte funzionali.
- Combattimento: COM-04 e COM-11 esclusi come nuove funzioni. Non cambiare algoritmo iniziativa né introdurre griglie/distanze. Conservare iniziativa Master e adeguare finestre allenatori.
- Moduli: perimetro ristretto Entità v0.3, ACCESS base, REPAIR macchinari, SCAN reperti, TRACE facoltativo, NERO su protezioni compatibili; nessun RADAR generico sulle Entità. Dettagli slot NERO da definire; nessun ampliamento tacito. Sinergie nuove rinviate, quattro esistenti preservate.
- Console Master: schede rapide, dashboard live, specie/forma e riordino minimale; editor separati. Rimuovere Empatia/Medicina solo Pokémon, preservare Allenatori. Rimborso e migrazione dati da validare prima dell'applicazione.

Consultare MASTER_ROADMAP.md per priorità e gate. Le decisioni approvate nei dossier originali restano valide salvo esplicita modifica registrata qui.

## Aggiornamenti consolidati — 7 dicembre 2026
Snapshot documentale allegato e verificato c048a37633117d3eb32e91467ef642ef02ebe413; ulteriore aggiornamento MC-08 v2 al commit 8e41ecd5602c771d4af7da42d38f7163f3a835aa.
- Luoghi G1–G4: come registrato in luoghi/DECISIONI_G.md, veto esplicito Master prevale sulla scoperta; comando party sostituisce override visibilità senza cancellare conoscenza/mascheramenti; stessa stanza significa location_id più specifico; follow/stay dopo battaglia ripristinato solo se plausibile, senza teletrasporto. 24 decisioni complessive. G1–G4 risultano approvate nel dossier; DDL/API ancora candidati.
- ENT-Q07–12: tutti approvati. 8 temi, 9 modalità accesso, 7 reveal, lettura autorizzata distinta da nuovi sblocchi/copie, componenti solo inventario reale e provvisori fino a decisione Master, effetti multipli espliciti, sequenze e regia nella Console esistente. Nessuna automazione globale. Porting, contratti POI/stati, validazione, riserve e NERO slot ancora aperti.
- Moduli: due ingressi (Luoghi e PokéLar) sullo stesso flusso, titoli neutri e tre modalità digitale/facce fisiche/successi dichiarati. Riutilizzare motore prove esistente, no tiro aggiuntivo per minigioco. Zero dichiarato è diverso da assenza; pool ignota non inventata; input e override autorizzati server. Risposte neutre candidate non seed automatico. R00 preserva policy NERO legacy.
- R02/MC-07: correggere Progressione inline Allenatore seguendo Status, nessuna modifica meccanica o grafica collaterale; layout da approvare. Gate SILPH 08 e catalogo classi 10/11 obbligatori per tutte le fasi.
- R02/MC-08 v2: rimuovere parametro duplicato happinessPercent dai Pokémon, conservando happiness 0–5, zero, null, Affiatamento e Sazietà. Non convertire percentuali in punti. Effetto legacy JSON happiness distinto da happinessScore; strategia di compatibilità e riconciliazione da validare con Inventario, prima del drop fisico della colonna e di nuovi profili R05. Nessun drop o conversione autorizzati in questo documento.
- AS-Q01–06 e CF-Q01–08 invariati. Sinergie nuove rinviate.

## Aggiornamento R01 — 7 dicembre, livello 3
Si applicano le decisioni Q1–Q3 e COM-21–30 approvate, come riportate in combat-rework/12_DECISIONI_E_CAMPO.md e 13_INTERFACCIA_GIOCATORE.md. COM-25 differita al raccordo R03; nessuna griglia o nuova iniziativa. MC-07 e MC-09: uniformazione grafica condivisa delle due viste Progressione giocatore approvata; resa runtime da verificare. Vedere [R01_SCOPE_UPDATE_2026-12-07.md](R01_SCOPE_UPDATE_2026-12-07.md) per audit e proposta di sequenza, non autorizzazione di rilascio.
