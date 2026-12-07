# Test di accettazione e regressione CF — v3.1
Specifiche non eseguite runtime in questa chat. Usare suite PHP/MariaDB temporanea come tests/campaign_time.py, tests/module_synergies.py e UI tests/campaign_time_ui.py; migrazione due volte e fresh install. Fixture sintetiche senza dati utenti reali. Casi che dipendono da proposte richiedono convalida delle regole prima dell'attivazione. I test CF presuppongono finestra/contesto autorizzati e ledger unico Attività Secondarie; usano il budget individuale approvato AS01–03, default 8.

| ID | Caso | Atteso |
|---|---|---|
| C01 | MED-001 L1, 2 Baccarancia+1 reagente, successi 0/1/3/5 | 0/1/2/3 Pozioni; input consumati, 1 UT |
| C02 | CUC-004 a L2, poi L3 con 1/2/5 successi | L2 bloccata; L3 0/2/2 Cibi Alte Prestazioni: resa fissa e nessun fallback |
| C03 | BAL-002 nucleo avanzato, postazione L1/L2, successi 1/3 | L1 blocco; L2 fallimento consuma 1 materiale sintetico, nucleo preservato; successo 1 Mega Ball |
| C04 | MED-015 tre bacche uguali/differenti | Rifiuto/accettazione esattamente whitelist |
| C05 | Ingredienti a dosi parziali, held, Poké Ball occupata, tool anche input | Rifiuto prima del tiro |
| C06 | RIC-005 0/1/2/3/4/5 successi | sorgente distrutta; output soglia esatta; niente reroll |
| C07 | CUC-011 senza/con cooling | rifiuto/permesso; livello richiesto invariato |
| C08 | TEC-005 prodotto | non abilita automaticamente modulo |
| C09 | L3 include L1 della stessa specializzazione ma non altra | filtro corretto |
| C10 | Ricetta riservata non visibile | 404 e nessuna fuga in liste/search |
| F01 | Bosco 1 UT, pool 5, successi 0 | zero loot; -1 UT e capacità |
| F02 | Bosco 3 UT, base pool 5 | 7 dadi senza bonus altri, 3 D10 se successo |
| F03 | Recupero stazione, 3 UT, 3 successi, slot 1/5/8 | 3 Tessuto, 2 Componenti elettronici, 1 Pozione |
| F04 | Riciclo 4 UT, 6+ successi | cap fascia 6, 4 D10, niente quinto |
| F05 | Luogo senza attività / secret / remoto | blocco server anche con request forgiata |
| F06 | Capacità 2 UT, richiesta 3 | 409; nessun costo/roll |
| F07 | Due PG contemporanei 2 UT ciascuno, stessa finestra | Ciascuno spende 2 UT dal proprio budget; capacità locale distinta, aggregazione proposta da playtest; nessun doppio addebito. |
| F08 | Ricerca mirata item non nel profilo o fascia non raggiunta | rifiuto prima del tiro / zero output dopo tiro |
| F09 | Ricerca mirata Pietralunare, grotta tier 5, 2 UT, famiglia pietre evolutive abilitata | due estrazioni target compatibili, non scegliere item extra |
| F10 | Escludi tutti gli slot validi | attività non disponibile, nessuna estrazione arbitraria |
| F11 | Loot fisso E18 e Foraging stessa stanza | E18 richiede Master per ciascuna raccolta, nessuna UT implicita; loot fisso immutato dal Foraging, no duplicate |
| F12 | Profilo con slug ignoto, quantità 0, tier mancante, gruppo vuoto | seed/admin validation reject |
| X01 | Dadi manuali count errato, faccia 7, successi >pool | 400, nessun consumo |
| X02 | retry stesso UUID, payload diverso | receipt identico/409; no roll doppio |
| X03 | Fallimento SQL dopo consumo prima dell'output | rollback di tutto: input, UT, capacità, receipt |
| X04 | Two-device stesso item o stessa capacità | una risoluzione vince; altra 409; quantità non negativa |
| X05 | Clock cambiato, station/entity down dopo preview | 409 e refresh; niente risultati anticipati |
| X06 | Replay dopo cambio giorno o recipe version | receipt storico originale, non nuovo consumo |
| X07 | Ruolo trainer prova API admin o legge segreti | 403/404 |
| X08 | Legacy inventory sync stale dopo resolve | output non sovrascritto; refresh/409 |
| X09 | Clock 24 e ledger UT 3 → resolve 2 UT | clock 24 invariato, ledger 5, effetti/fame immutati |
| X10 | Cambio giorno Master e reset ledger | giornata nuova, storico precedente intatto |
| X11 | Seed già applicato e import ripetuto | nessun duplicato, ID persistenti |
| X12 | Cattura, cure, tenuti, scambi, Borsa, legacy MAP, mobile e battle | regressioni assenti |

| V01 | MED-008/009 richieste e catalogo item | ricette assenti/ritirate, oggetti esistenti invariati |
| V02 | MED-019, Radicenergia integra, 1/2/6 successi | 0/4/4 Rimedi; niente lavoro incompleto; durata 2 UT |
| V03 | MED-020/021 con soli reagenti | rispettivamente 1 Pozione/1 Super Pozione alla soglia; no bacche |
| V04 | BAL-001/002/003 con nucleo mancante o di livello diverso | blocco prima del roll; nessun upgrade da sfera inferiore |
| V05 | RIC-001/002/003 sfera occupata o nucleo non confermato integro | blocco; sfera libera e integrità confermata produce un solo nucleo corretto a successo |
| V06 | Policy automatic (CUC-012/013) | nessun RNG, successes null, costo/UT, un prodotto, receipt idempotente |
| V07 | Policy situational, operatore competente e autorizzazione Master / senza autorizzazione | no_roll ammesso / prova necessaria |
| V08 | Policy required, richiesta no_roll forgiata o postazione mancante | rifiuto, nessuna mutazione |
| V09 | Cucina, stesso lotto a soglia o 6 successi | stessa quantità, nessun effetto ingrediente duplicato |
| V10 | Tier 6 grotta con rare disabilitate / abilitate | nessuna pietra evolutiva / possibili pietre consentite |
| V11 | Nucleo aggiunto a override random o target mirato | rifiuto anche con rare abilitate; loot fisso resta disponibile |
| V12 | Gruppo raro filtrato e tutti gli slot di fascia esclusi | nessuna estrazione fuori whitelist; niente reroll gratuito |
| V13 | Quota esposta non configurata | raccolta non disponibile; nessuna fonte alimentare implicita |
| V14 | 5 UT spese su budget 8 alla fine del giorno | 3 UT residue, riposo extra narrativo; voce Riposo Extra esplicita, esclusivamente narrativa; niente recupero automatico o clock alterato |
| V15 | Cambio giorno, oggetto alimentare in borsa | nessuna scadenza, rimozione o deterioramento automatico |
| V16 | Cambio giorno, risorsa locale esaurita | niente produzione o ripristino automatico; reset solo Master |
| V17 | D3 con 2 successi in ricetta senza fallback | fallimento risolto subito, niente prenotazione/attività incompleta |

## Raccordo Attività Secondarie — casi di accettazione aggiuntivi (non eseguiti)
| ID | Caso | Atteso |
|---|---|---|
| AS-T01 | Menu PG desktop/mobile nel momento dedicato | Un solo menu Attività Secondarie con cinque voci, Crafting include cucina; budget unico, niente menu Crafting autonomo |
| AS-T02 | Tentativo di raccogliere oggetto fisico dal POI | Nessun trasferimento prima dell'approvazione esplicita Master E18, nessun costo UT implicito; rifiuto lascia inventario intatto |
| AS-T03 | Foraging autorizzato con risultato casuale | Risoluzione secondo propria policy senza coda E18 per ciascun oggetto; location_loot intatto; una ricevuta e un addebito |
| AS-T04 | Finestra chiusa o giorno/posizione cambiati dopo preview; scorciatoia o chiamata diretta | Server respinge nuove operazioni non autorizzate senza RNG o mutazioni; replay storico immutato; dettagli concorrenza AS-Q06 |
| AS-T05 | Crafting e Foraging successivi, poi altra attività | Tutti consumano lo stesso ledger secondo costi approvati, niente contatori duplicati; scope individuale AS01 |
| AS-T06 | Riparazione di Entità tramite attività secondaria | Un solo minigioco o tiro; conseguenza applicata dal Master, un solo addebito secondo costo Master e policy tecnica, nessun lock in attesa; interazione esplorativa non costa automaticamente UT |
| AS-T07 | Allenamento Pokémon dal nuovo menu | Riuso training ufficiale, guardie legacy Master-only preservate, PG lancia solo prove autorizzate; 2 UT/Pokémon una volta, giorno canonico incluso 0, AS14 trainer +2 Will una volta/giorno, AS15 scarto sessioni test al cutover senza azzerare altre progressioni; nessuna equivalenza ore/UT |
| AS-T08 | Riposo Extra e tempo residuo | Voce esplicita; niente effetti automatici su PS, Volontà, fame o clock (AS08 approvata) |
| AS-T09 | Cambio giorno/fine finestra/battaglia durante autorizzazione | Rivalidare prima di risolvere, transazione unica, rollback e receipt idempotente; AS-Q06 |
| AS-T10 | Foraging mirato o override di nucleo collocato nel POI | Niente bypass del loot fisso E18 o delle whitelist, nessun nucleo casuale |

## Controlli supplementari di integrazione (non eseguiti)
- Clock nullo non crea giornata; accesso movimento libero non equivale a permesso attività; POI padre non eredita automaticamente capacità.
- Lotte attive/sospese: partecipanti non possono consumare risorse tramite attività concorrente; posizione narrativa separata da inArena.
- Concorrenza tra loot fisso, cambio clock, transfer, attività e cambi stato Entità: niente deadlock/duplicati/perdite; piano lock concordato.
- Test property: recipe_id unico, outcome threshold crescenti, output positivi e slug validi; nessun ciclo costruzione/riciclo che restituisce più materia prima (controllare anche cicli indiretti); nessun incremento statistiche tramite item creation; profili 6x10, whitelist, 0 successi sempre nulla.
- Test UI desktop/mobile secondo AGENTS: screenshot locali, focus, overflow, touch, annullamento, doppio tap, navigazione More/tattica. Non dichiarare pass finché realmente eseguiti.

I casi estesi dell'intero R05 sono in [AS_TEST.md](AS_TEST.md). I test di integrazione sono specifiche, non risultati di esecuzione.

Per AS14/15 e nuovi scenari T19–T34 consultare AS_TEST.md e AS_VERIFICA.json: 723 assert supplementari in modello puro, 63 scenari AS runtime da eseguire. Nessuna modifica dei dati CF.
