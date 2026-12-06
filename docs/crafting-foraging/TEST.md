# Test di accettazione e regressione
Specifiche non eseguite runtime in questa chat. Usare suite PHP/MariaDB temporanea come tests/campaign_time.py, tests/module_synergies.py e UI tests/campaign_time_ui.py; migrazione due volte e fresh install. Fixture sintetiche senza dati utenti reali. Casi che dipendono da proposte richiedono convalida delle regole prima dell'attivazione.

| ID | Caso | Atteso |
|---|---|---|
| C01 | MED-001 L1, 2 Baccarancia+1 reagente, successi 0/1/3/5 | 0/1/2/3 Pozioni; input consumati, 1 UT |
| C02 | CUC-004 a L2, poi L3 con 1/2/5 successi | L2 bloccata; L3 1 Cibo Secco/1 Cibo Alte Prestazioni/4 unità |
| C03 | BAL-002 postazione L1/L2, successi 1/3 | L1 blocco; L2 fallimento consuma solo 1 Metallo; successo 1 Mega Ball |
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
| F07 | Due PG contemporanei 2 UT ciascuno, stessa finestra | 2 UT tempo gruppo, 4 capacità luogo |
| F08 | Ricerca mirata item non nel profilo o fascia non raggiunta | rifiuto prima del tiro / zero output dopo tiro |
| F09 | Ricerca mirata Pietralunare, grotta tier 5, 2 UT | due estrazioni target compatibili, non scegliere item extra |
| F10 | Escludi tutti gli slot validi | attività non disponibile, nessuna estrazione arbitraria |
| F11 | Loot fisso raccolto e Foraging stessa stanza | loot fisso immutato dal foraging; no duplicate |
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

## Controlli supplementari di integrazione (non eseguiti)
- Clock nullo non crea giornata; accesso movimento libero non equivale a permesso attività; POI padre non eredita automaticamente capacità.
- Lotte attive/sospese: partecipanti non possono consumare risorse tramite attività concorrente; posizione narrativa separata da inArena.
- Concorrenza tra loot fisso, cambio clock, transfer, attività e cambi stato Entità: niente deadlock/duplicati/perdite; piano lock concordato.
- Test property: recipe_id unico, outcome threshold crescenti, output positivi e slug validi; nessun ciclo costruzione/riciclo che restituisce più materia prima (controllare anche cicli indiretti); nessun incremento statistiche tramite item creation; profili 6x10, whitelist, 0 successi sempre nulla.
- Test UI desktop/mobile secondo AGENTS: screenshot locali, focus, overflow, touch, annullamento, doppio tap, navigazione More/tattica. Non dichiarare pass finché realmente eseguiti.
